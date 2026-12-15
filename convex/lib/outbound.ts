/**
 * Pure, testable Convex handlers & retry primitives for resilient outbound email delivery.
 *
 * Security, Exactly-Once & Bounded-Egress Invariants:
 * - Zero `.collect()` calls; zero `ctx.storage.getUrl` calls; every optional-number index
 *   range scan uses a positive lower bound to avoid Convex's `undefined`-sorts-first trap.
 * - Server-to-server HMAC-SHA256 tokens (`hustlemail:outbound-enqueue:v1` /
 *   `hustlemail:outbound-retry:v1`, 5m TTL) guarantee Clerk Pro `managed_outbound`
 *   entitlement and non-test-mode enforcement without modifying billing/prices.
 * - O(1) idempotency via `outboundQueue.by_mailbox_idempotency_key` BEFORE cap/attachment
 *   checks, freezing `fromAddress`, `replyToAddress`, `payloadHash`, headers & tags so
 *   retries transmit byte-identical payloads with the same Resend `Idempotency-Key`.
 * - Tracks `firstAttemptAt` + `deliveryUncertain` (timeout/network/expired-lease/5xx/408/409)
 *   and refuses blind retry after 23h (safety margin inside Resend's 24h key window).
 * - Re-verifies live mailbox RBAC, non-alias, `isDomainSendReady(domain)`, and workspace
 *   `suppressions` on EVERY attempt (TOCTOU safe; reads DKIM verified state only).
 * - Strips `bcc`, bodies, `lockToken`, raw `storageId`s, and BCC-quoting provider errors
 *   from all public reads; wipes `bcc` & bodies on completion/cancellation.
 * - Maintains O(1) `mailboxCounters.outboundPending` / `outboundFailed` deltas accurately.
 */

import { FunctionReference } from "convex/server";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import {
  ensureCurrentUser,
  requireIdentity,
  requireMailboxAccess,
  resolveMailboxAccess,
} from "./auth";
import {
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  deleteStorageBlobIfUnreferenced,
} from "./attachments";
import { findSuppressedRecipientsForDomain } from "./delivery";
import { isDomainResendVerified, isDomainSendReady } from "./dkim_shared";
import { insertActivationMilestone } from "./domains";
import {
  MAX_ACTIVE_OUTBOUND_PER_MAILBOX,
  MAX_DRAFT_COMPOSE_KEY_CHARS,
  MAX_MESSAGE_BODY_BYTES,
  MAX_OUTBOUND_BATCH_SIZE,
  MAX_OUTBOUND_LIST_PER_STATUS,
  MAX_OUTBOUND_QUEUE_LIST,
  utf8ByteLength,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";
import { insertSentMessageFromQueue } from "./messages";
import {
  computeOutboundPayloadHash,
  resolveSentReceiptSecret,
  verifyOutboundEnqueueToken,
  verifyOutboundRetryToken,
} from "./sent_receipt";
import {
  applyOutboundCounterDelta,
  applyUserDraftCounterDelta,
  isActiveOutboundStatus,
  type OutboundQueueStatus,
} from "./stats";

export const MAX_OUTBOUND_ATTEMPTS = 5;
export const MAX_MANUAL_RETRIES = 10;
export const OUTBOUND_LOCK_LEASE_MS = 120 * 1000; // 120s >> 15s Resend timeout
export const OUTBOUND_BASE_DELAY_MS = 15 * 1000; // 15s -> 30s -> 60s -> 120s -> 240s (capped 300s)
export const OUTBOUND_MAX_DELAY_MS = 5 * 60 * 1000;
export const OUTBOUND_MIN_RETRY_AFTER_MS = 5 * 1000;
export const OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS = 5 * 1000;
export const OUTBOUND_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000; // 23h safety margin inside Resend's 24h TTL

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9._:-]{8,128}$/;
const COMPOSE_KEY_RE = /^[a-zA-Z0-9._:-]{1,160}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;
const PROVIDER_MSG_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const MAX_OUTBOUND_RECIPIENTS = 50;
const MAX_OUTBOUND_SUBJECT_CHARS = 998;
const MAX_OUTBOUND_REFERENCES = 20;
const MAX_FROM_ADDRESS_CHARS = 320;

export function isValidOutboundIdempotencyKey(raw: string): boolean {
  return typeof raw === "string" && IDEMPOTENCY_KEY_RE.test(raw.trim());
}

const STRICT_FROM_FORBIDDEN_CHAR_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const DISPLAY_NAME_RFC5322_SPECIALS_RE = /[@,;:"\\()[\]<>]/;

/**
 * Strictly parses a `fromAddress` into a validated lowercase email address.
 * Accepts ONLY:
 * - bare email (`user@domain.com`), OR
 * - safe display name (no RFC 5322 address/header specials, single space before `<`)
 *   followed by exact `<user@domain.com>` with zero whitespace inside angle brackets,
 *   zero ASCII/C1 control chars, and zero Unicode line separators.
 * Returns `null` on any malformed or ambiguous input (fail closed).
 */
export function parseStrictOutboundFromEmail(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_FROM_ADDRESS_CHARS ||
    STRICT_FROM_FORBIDDEN_CHAR_RE.test(trimmed)
  ) {
    return null;
  }

  let candidate = trimmed;
  if (trimmed.includes("<") || trimmed.includes(">")) {
    const openIdx = trimmed.indexOf("<");
    const closeIdx = trimmed.indexOf(">");
    if (
      openIdx <= 0 ||
      closeIdx !== trimmed.length - 1 ||
      openIdx !== trimmed.lastIndexOf("<") ||
      closeIdx !== trimmed.lastIndexOf(">") ||
      closeIdx <= openIdx + 1 ||
      trimmed[openIdx - 1] !== " "
    ) {
      return null;
    }
    const displayName = trimmed.slice(0, openIdx - 1).trim();
    if (!displayName || DISPLAY_NAME_RFC5322_SPECIALS_RE.test(displayName)) {
      return null;
    }
    candidate = trimmed.slice(openIdx + 1, closeIdx);
    if (/\s/.test(candidate)) {
      return null;
    }
  }

  const normalized = candidate.toLowerCase();
  if (normalized.indexOf("@") !== normalized.lastIndexOf("@")) {
    return null;
  }
  if (!isValidEmailAddress(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Read-only sender-domain status allowlist for outbound sending:
 * Allows ONLY:
 * 1. Exact platform fallback `HustleMail <noreply@${platformSenderDomain}>`, OR
 * 2. Exact bare mailbox address `${mailbox.name}@${domain.name}` IFF `isDomainResendVerified(domain)` is `true`.
 * Fails closed on any unverified custom domain, mismatched address, display-name custom sender, or malformed header.
 */
export function getPlatformFallbackFromAddress(
  env: Record<string, string | undefined> = process.env
): string {
  const platformDomain = (
    env.HUSTLEMAIL_DOMAIN?.trim() ||
    env.hustlemail_DOMAIN?.trim() ||
    "mail.hustlelaunch.com"
  ).toLowerCase();
  return `HustleMail <noreply@${platformDomain}>`;
}

export function checkOutboundFromAddressAllowed(params: {
  fromAddress: string;
  mailboxName: string;
  domain: Pick<Doc<"domains">, "name" | "resendDomainId" | "resendStatus"> & {
    status?: Doc<"domains">["status"];
  };
  env?: Record<string, string | undefined>;
}): { ok: true; isCustomDomain: boolean } | { ok: false; reason: "invalid_from" | "resend_unverified" } {
  const trimmed = typeof params.fromAddress === "string" ? params.fromAddress.trim() : "";
  const parsedEmail = parseStrictOutboundFromEmail(trimmed);
  if (!parsedEmail) {
    return { ok: false, reason: "invalid_from" };
  }

  const expectedFallback = getPlatformFallbackFromAddress(params.env);
  if (
    trimmed.startsWith("HustleMail <") &&
    trimmed.toLowerCase() === expectedFallback.toLowerCase()
  ) {
    return { ok: true, isCustomDomain: false };
  }

  const expectedMailboxEmail = `${params.mailboxName.trim().toLowerCase()}@${params.domain.name.trim().toLowerCase()}`;
  // Custom-domain sends must use the exact bare mailbox address (never display-name angle syntax)
  if (trimmed.toLowerCase() === expectedMailboxEmail) {
    if (!isDomainResendVerified(params.domain)) {
      return { ok: false, reason: "resend_unverified" };
    }
    return { ok: true, isCustomDomain: true };
  }

  if (parsedEmail === expectedMailboxEmail) {
    return { ok: false, reason: "invalid_from" };
  }

  const atIdx = parsedEmail.lastIndexOf("@");
  const fromDomain = atIdx >= 0 ? parsedEmail.slice(atIdx + 1) : "";
  if (fromDomain === params.domain.name.trim().toLowerCase()) {
    return {
      ok: false,
      reason: isDomainResendVerified(params.domain)
        ? "invalid_from"
        : "resend_unverified",
    };
  }

  return { ok: false, reason: "invalid_from" };
}

/**
 * Builds the Resend `Idempotency-Key` header (strictly <= 256 chars).
 */
export function buildResendIdempotencyHeader(
  mailboxId: string,
  idempotencyKey: string
): string {
  const combined = `hustlemail:${mailboxId.trim()}:${idempotencyKey.trim()}`;
  return combined.slice(0, 256);
}

/**
 * Computes exponential backoff with equal jitter (50%–100% of capped delay),
 * respecting an optional provider `Retry-After` value clamped to [5s, 5m].
 */
export function computeOutboundRetryDelayMs(
  attemptCount: number,
  randomFloat: number = Math.random(),
  retryAfterMs?: number | null
): number {
  const safeAttempt = Math.max(1, Math.floor(attemptCount));
  const rawExp = OUTBOUND_BASE_DELAY_MS * Math.pow(2, safeAttempt - 1);
  const capped = Math.min(OUTBOUND_MAX_DELAY_MS, rawExp);
  const clampedRand = Number.isFinite(randomFloat)
    ? Math.max(0, Math.min(1, randomFloat))
    : 0.5;
  const jittered = Math.round(capped * (0.5 + 0.5 * clampedRand));

  if (
    typeof retryAfterMs === "number" &&
    Number.isFinite(retryAfterMs) &&
    retryAfterMs > 0
  ) {
    const clampedRetryAfter = Math.max(
      OUTBOUND_MIN_RETRY_AFTER_MS,
      Math.min(OUTBOUND_MAX_DELAY_MS, Math.round(retryAfterMs))
    );
    return Math.max(jittered, clampedRetryAfter);
  }

  return jittered;
}

export interface ProviderFailureClassification {
  retryable: boolean;
  deliveryUncertain: boolean;
  errorCode: string;
  safeMessage: string;
}

/**
 * Classifies a provider error into transient vs permanent, tracks delivery uncertainty,
 * and produces a strictly non-PII message (never echoes raw provider errors that could
 * quote a BCC recipient address to shared-mailbox viewers).
 */
export function classifyProviderFailure(input: {
  statusCode?: number | null;
  errorName?: string | null;
  isNetworkOrTimeout?: boolean;
  isTimeout?: boolean;
}): ProviderFailureClassification {
  if (input.isNetworkOrTimeout) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: input.isTimeout ? "timeout" : "network_error",
      safeMessage: input.isTimeout
        ? "Email provider timed out while accepting the message."
        : "Temporary network error contacting the email provider.",
    };
  }

  const status =
    typeof input.statusCode === "number" && Number.isFinite(input.statusCode)
      ? Math.floor(input.statusCode)
      : 0;
  const name =
    typeof input.errorName === "string"
      ? input.errorName.trim().toLowerCase()
      : "";

  if (status === 409) {
    if (name === "concurrent_idempotent_requests") {
      return {
        retryable: true,
        deliveryUncertain: true,
        errorCode: "http_409_concurrent",
        safeMessage:
          "Email provider is still processing an earlier attempt for this message.",
      };
    }
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode: name === "invalid_idempotent_request" ? "http_409_mismatch" : "http_409",
      safeMessage:
        "Email provider rejected a duplicate send key mismatch. Compose a new message if needed.",
    };
  }

  if (status === 429) {
    return {
      retryable: true,
      deliveryUncertain: false,
      errorCode: "http_429",
      safeMessage: "Email provider rate limit reached temporarily.",
    };
  }

  if (status === 408 || status === 425) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: `http_${status}`,
      safeMessage: `Email provider request timed out temporarily (HTTP ${status}).`,
    };
  }

  if (status >= 500 && status <= 599) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: `http_${status}`,
      safeMessage: `Email provider temporarily unavailable (HTTP ${status}).`,
    };
  }

  if (status === 401 || status === 403) {
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode: `http_${status}`,
      safeMessage:
        "Email provider rejected relay authentication or sender domain authorization.",
    };
  }

  if (status === 400 || status === 404 || status === 422) {
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode: `http_${status}`,
      safeMessage:
        "Email provider rejected the message payload (HTTP " +
        status +
        "). Verify recipients and attachments.",
    };
  }

  return {
    retryable: false,
    deliveryUncertain: status === 0,
    errorCode: status > 0 ? `http_${status}` : "provider_error",
    safeMessage: "Email provider could not deliver this message.",
  };
}

export function isUncertainWindowExpired(
  item: Pick<Doc<"outboundQueue">, "deliveryUncertain" | "firstAttemptAt">,
  nowMs: number = Date.now()
): boolean {
  return Boolean(
    item.deliveryUncertain === true &&
      typeof item.firstAttemptAt === "number" &&
      item.firstAttemptAt > 0 &&
      nowMs - item.firstAttemptAt >= OUTBOUND_IDEMPOTENCY_WINDOW_MS
  );
}

export interface OutboundQueueSummaryItem {
  _id: Id<"outboundQueue">;
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  to: string[];
  cc: string[];
  bccCount: number;
  subject: string;
  status: OutboundQueueStatus;
  attemptCount: number;
  maxAttempts: number;
  totalAttempts: number;
  manualRetryCount: number;
  nextAttemptAt?: number;
  lastAttemptAt?: number;
  firstAttemptAt?: number;
  deliveryUncertain: boolean;
  isUncertainExpired: boolean;
  error?: string;
  lastErrorCode?: string;
  lastErrorRetryable?: boolean;
  attachmentCount: number;
  createdAt: number;
  updatedAt: number;
  sentAt?: number;
  sentMessageId?: Id<"messages">;
  isSender: boolean;
  canRetry: boolean;
  canCancel: boolean;
}

export interface EnqueueOutboundArgs {
  mailboxId: Id<"mailboxes">;
  idempotencyKey: string;
  fromAddress: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  inReplyTo?: string;
  references?: string[];
  attachmentStorageIds?: Id<"_storage">[];
  draftId?: Id<"drafts">;
  composeKey?: string;
  enqueueToken: string;
}

export interface EnqueueOutboundDeps {
  receiptSecret?: string | null;
  nowMs?: number;
  processItemRef?: FunctionReference<
    "action",
    "internal",
    { queueId: Id<"outboundQueue"> }
  >;
}

function normalizeRecipientList(rawList: string[] | undefined): string[] {
  if (!rawList || rawList.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawList) {
    const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!isValidEmailAddress(clean)) {
      throw new Error("Invalid recipient email address");
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Pure testable handler for `outbound:enqueue`.
 * Verifies live RBAC, active DKIM-verified domain, server-to-server HMAC `enqueueToken`,
 * O(1) idempotency BEFORE cap/attachment checks, workspace suppressions, attachment ownership,
 * atomic draft cleanup (preserving promoted blobs), O(1) counter deltas, and schedules immediate send.
 */
export async function enqueueOutboundHandler(
  ctx: MutationCtx,
  args: EnqueueOutboundArgs,
  deps: EnqueueOutboundDeps = {}
): Promise<{
  queueId: Id<"outboundQueue">;
  status: OutboundQueueStatus;
  idempotencyKey: string;
  deduplicated: boolean;
}> {
  const nowMs = deps.nowMs ?? Date.now();
  const { identity, mailbox, domain } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot send email");
  }
  if (domain.status !== "active") {
    throw new Error("Domain must be active and verified before sending email");
  }
  if (!isDomainSendReady(domain)) {
    throw new Error(
      "Domain DKIM DNS record must be verified before sending email"
    );
  }

  const cleanIdempotencyKey =
    typeof args.idempotencyKey === "string" ? args.idempotencyKey.trim() : "";
  if (!isValidOutboundIdempotencyKey(cleanIdempotencyKey)) {
    throw new Error("Invalid idempotency key");
  }

  const cleanFromAddress =
    typeof args.fromAddress === "string" ? args.fromAddress.trim() : "";
  if (
    !cleanFromAddress ||
    cleanFromAddress.length > MAX_FROM_ADDRESS_CHARS ||
    CONTROL_CHAR_RE.test(cleanFromAddress)
  ) {
    throw new Error("Invalid sender address");
  }
  const fromCheck = checkOutboundFromAddressAllowed({
    fromAddress: cleanFromAddress,
    mailboxName: mailbox.name,
    domain,
  });
  if (!fromCheck.ok) {
    if (fromCheck.reason === "resend_unverified") {
      throw new Error(
        "Domain must be verified in Resend before sending from this custom domain"
      );
    }
    throw new Error("Invalid sender address");
  }

  const toAddresses = normalizeRecipientList(args.to);
  const ccAddresses = normalizeRecipientList(args.cc);
  const bccAddresses = normalizeRecipientList(args.bcc);
  if (toAddresses.length === 0) {
    throw new Error("At least one valid recipient is required");
  }
  if (
    toAddresses.length + ccAddresses.length + bccAddresses.length >
    MAX_OUTBOUND_RECIPIENTS
  ) {
    throw new Error(`Maximum ${MAX_OUTBOUND_RECIPIENTS} recipients allowed`);
  }

  const rawSubject = typeof args.subject === "string" ? args.subject : "";
  const subject = rawSubject.trim();
  if (
    !subject ||
    subject.length > MAX_OUTBOUND_SUBJECT_CHARS ||
    CONTROL_CHAR_RE.test(rawSubject)
  ) {
    throw new Error("Missing or invalid subject");
  }

  const bodyText =
    typeof args.bodyText === "string" ? args.bodyText : undefined;
  const bodyHtml =
    typeof args.bodyHtml === "string" ? args.bodyHtml : undefined;
  if (!bodyText?.trim() && !bodyHtml?.trim()) {
    throw new Error("Message body is required");
  }
  const totalBodyBytes =
    utf8ByteLength(bodyText ?? "") + utf8ByteLength(bodyHtml ?? "");
  if (totalBodyBytes > MAX_MESSAGE_BODY_BYTES) {
    throw new Error("Message body exceeds 256 KB limit");
  }

  let cleanInReplyTo: string | undefined;
  if (args.inReplyTo !== undefined && args.inReplyTo !== "") {
    const trimmed = args.inReplyTo.trim();
    if (!HEADER_MESSAGE_ID_RE.test(trimmed)) {
      throw new Error("Invalid inReplyTo header");
    }
    cleanInReplyTo = trimmed;
  }

  let cleanReferences: string[] | undefined;
  if (args.references && args.references.length > 0) {
    if (args.references.length > MAX_OUTBOUND_REFERENCES) {
      throw new Error("Invalid references header");
    }
    const seenRefs = new Set<string>();
    const refs: string[] = [];
    for (const r of args.references) {
      const trimmed = typeof r === "string" ? r.trim() : "";
      if (!HEADER_MESSAGE_ID_RE.test(trimmed)) {
        throw new Error("Invalid references header");
      }
      if (!seenRefs.has(trimmed)) {
        seenRefs.add(trimmed);
        refs.push(trimmed);
      }
    }
    if (refs.length > 0) cleanReferences = refs;
  }

  let cleanComposeKey: string | undefined;
  if (args.composeKey !== undefined && args.composeKey !== "") {
    const trimmed = args.composeKey.trim();
    if (
      trimmed.length > MAX_DRAFT_COMPOSE_KEY_CHARS ||
      !COMPOSE_KEY_RE.test(trimmed)
    ) {
      throw new Error("Invalid draft compose key");
    }
    cleanComposeKey = trimmed;
  }

  const orderedStorageIds: Id<"_storage">[] = [];
  const seenStorage = new Set<string>();
  for (const sid of args.attachmentStorageIds ?? []) {
    const key = String(sid).trim();
    if (!key || seenStorage.has(key)) {
      throw new Error("Duplicate or invalid attachment storage identifier");
    }
    seenStorage.add(key);
    orderedStorageIds.push(sid);
  }
  if (orderedStorageIds.length > MAX_OUTBOUND_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_OUTBOUND_ATTACHMENTS} attachments allowed`);
  }

  // Verify server-to-server HMAC enqueue token BEFORE any idempotency lookup or DB write
  const receiptSecret =
    deps.receiptSecret !== undefined
      ? deps.receiptSecret
      : resolveSentReceiptSecret(process.env);
  const tokenPayload = {
    userId: identity.subject,
    mailboxId: String(args.mailboxId),
    idempotencyKey: cleanIdempotencyKey,
    fromAddress: cleanFromAddress,
    to: toAddresses,
    cc: ccAddresses,
    bcc: bccAddresses,
    subject,
    bodyText,
    bodyHtml,
    inReplyTo: cleanInReplyTo ?? null,
    references: cleanReferences,
    attachmentStorageIds: orderedStorageIds.map((s) => String(s)),
    draftId: args.draftId ? String(args.draftId) : null,
    composeKey: cleanComposeKey ?? null,
  };

  const tokenCheck = await verifyOutboundEnqueueToken({
    secret: receiptSecret,
    token: args.enqueueToken,
    payload: tokenPayload,
    nowMs,
  });
  if (!tokenCheck.ok) {
    throw new Error(`Unauthorized: ${tokenCheck.reason}`);
  }

  const payloadHash = await computeOutboundPayloadHash(tokenPayload);

  // 1. O(1) Idempotency dedupe BEFORE active-queue cap & attachment status checks!
  const existingByKey = await ctx.db
    .query("outboundQueue")
    .withIndex("by_mailbox_idempotency_key", (q) =>
      q
        .eq("mailboxId", args.mailboxId)
        .eq("idempotencyKey", cleanIdempotencyKey)
    )
    .first();

  if (existingByKey) {
    // Reject cross-sender key reuse BEFORE checking payloadHash to prevent
    // shared-mailbox peers from probing another member's BCC/payload hash or queueId
    if (existingByKey.createdByClerkId !== identity.subject) {
      throw new Error(
        "Conflict: Idempotency key already used with different message content"
      );
    }
    if (
      existingByKey.payloadHash &&
      existingByKey.payloadHash !== payloadHash
    ) {
      throw new Error(
        "Conflict: Idempotency key already used with different message content"
      );
    }
    return {
      queueId: existingByKey._id,
      status: existingByKey.status,
      idempotencyKey: cleanIdempotencyKey,
      deduplicated: true,
    };
  }

  // 2. Re-check workspace suppressions across To, Cc, and Bcc
  const allRecipients = Array.from(
    new Set([...toAddresses, ...ccAddresses, ...bccAddresses])
  );
  const suppressed = await findSuppressedRecipientsForDomain(
    ctx,
    domain._id,
    allRecipients
  );
  if (suppressed.length > 0) {
    throw new Error(
      `Cannot send to suppressed recipient(s): ${suppressed.join(", ")}`
    );
  }

  // 3. Enforce bounded active outbound queue cap (<= 30 active per mailbox)
  const counterRow = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .first();
  if (
    counterRow &&
    typeof counterRow.outboundPending === "number" &&
    counterRow.outboundPending >= MAX_ACTIVE_OUTBOUND_PER_MAILBOX
  ) {
    throw new Error(
      `Outbound queue is full (maximum ${MAX_ACTIVE_OUTBOUND_PER_MAILBOX} queued messages per mailbox). Wait for pending sends to complete.`
    );
  } else if (!counterRow || counterRow.outboundPending === undefined) {
    let activeCount = 0;
    for (const activeStatus of ["queued", "sending", "retrying"] as const) {
      const remaining = MAX_ACTIVE_OUTBOUND_PER_MAILBOX - activeCount;
      if (remaining <= 0) break;
      const rows = await ctx.db
        .query("outboundQueue")
        .withIndex("by_mailbox_status", (q) =>
          q.eq("mailboxId", args.mailboxId).eq("status", activeStatus)
        )
        .take(remaining);
      activeCount += rows.length;
    }
    if (activeCount >= MAX_ACTIVE_OUTBOUND_PER_MAILBOX) {
      throw new Error(
        `Outbound queue is full (maximum ${MAX_ACTIVE_OUTBOUND_PER_MAILBOX} queued messages per mailbox). Wait for pending sends to complete.`
      );
    }
  }

  // Resolve matching draft (by args.draftId OR composeKey) BEFORE attachment verification so a
  // cross-connection first autosave that committed while client omitted draftId still succeeds
  let draftToDelete: Doc<"drafts"> | null = null;
  if (args.draftId) {
    const byId = await ctx.db.get(args.draftId);
    if (
      byId &&
      byId.ownerClerkId === identity.subject &&
      byId.mailboxId === args.mailboxId
    ) {
      draftToDelete = byId;
    }
  }
  if (!draftToDelete && cleanComposeKey) {
    draftToDelete = await ctx.db
      .query("drafts")
      .withIndex("by_owner_mailbox_key", (q) =>
        q
          .eq("ownerClerkId", identity.subject)
          .eq("mailboxId", args.mailboxId)
          .eq("composeKey", cleanComposeKey!)
      )
      .first();
  }

  // 4. Verify attachments strictly (pending OR draft owned by this user + matched draft)
  const effectiveMaxSingle = clampEffectiveSingleAttachmentMax(
    domain.config?.maxAttachmentSize
  );
  const verifiedAttachments: Array<{
    filename: string;
    contentType: string;
    storageId: Id<"_storage">;
    size: number;
  }> = [];
  const storedRowsToQueue: Array<Doc<"storedAttachments">> = [];
  let totalAttBytes = 0;

  for (const sid of orderedStorageIds) {
    const row = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", sid))
      .first();
    if (!row) {
      throw new Error(
        "One or more uploaded attachments are missing or expired"
      );
    }
    const isOwned =
      row.direction === "outbound" &&
      row.mailboxId === args.mailboxId &&
      row.domainId === domain._id &&
      row.uploadedByClerkId === identity.subject &&
      !row.outboundId;

    const validStatus =
      (row.status === "pending" &&
        !row.draftId &&
        (typeof row.expiresAt !== "number" || row.expiresAt > nowMs)) ||
      (row.status === "draft" &&
        Boolean(draftToDelete) &&
        row.draftId === draftToDelete!._id);

    if (!isOwned || !validStatus) {
      throw new Error("Unauthorized: Invalid or already-attached file reference");
    }

    const blobMeta = await ctx.db.system.get(sid);
    if (!blobMeta) {
      throw new Error(
        "One or more uploaded attachments are missing or expired"
      );
    }

    if (row.size > effectiveMaxSingle) {
      throw new Error("Attachment exceeds per-file size limit");
    }
    totalAttBytes += row.size;
    if (totalAttBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      throw new Error("Total attachment size exceeds 10 MB limit");
    }

    verifiedAttachments.push({
      filename: row.filename,
      contentType: row.contentType,
      storageId: row.storageId,
      size: row.size,
    });
    storedRowsToQueue.push(row);
  }

  // 5. Ensure user record exists for schema-required userId
  const userDoc = await ensureCurrentUser(ctx, identity);
  const replyToAddress = `${mailbox.name}@${domain.name}`;

  const queueId = await ctx.db.insert("outboundQueue", {
    domainId: domain._id,
    mailboxId: args.mailboxId,
    userId: userDoc._id,
    createdByClerkId: identity.subject,
    idempotencyKey: cleanIdempotencyKey,
    composeKey: cleanComposeKey,
    payloadHash,
    fromAddress: cleanFromAddress,
    replyToAddress,
    inReplyTo: cleanInReplyTo,
    references: cleanReferences,
    to: toAddresses,
    cc: ccAddresses.length > 0 ? ccAddresses : undefined,
    bcc: bccAddresses.length > 0 ? bccAddresses : undefined,
    subject,
    bodyText,
    bodyHtml,
    attachments: verifiedAttachments,
    status: "queued",
    attemptCount: 0,
    maxAttempts: MAX_OUTBOUND_ATTEMPTS,
    totalAttempts: 0,
    manualRetryCount: 0,
    deliveryUncertain: false,
    nextAttemptAt: nowMs,
    createdAt: nowMs,
    updatedAt: nowMs,
  });

  await applyOutboundCounterDelta(
    ctx,
    args.mailboxId,
    domain._id,
    null,
    "queued",
    nowMs
  );

  // 6. Promote included attachments FIRST ("pending"|"draft" -> "queued", clearing draftId/expiresAt)
  //    so draft cleanup below NEVER deletes blobs promoted to this outbound queue item!
  for (const row of storedRowsToQueue) {
    await ctx.db.patch(row._id, {
      status: "queued",
      outboundId: queueId,
      draftId: undefined,
      expiresAt: undefined,
    });
  }

  // 7. Atomically clean up matched draft and any unincluded draft-only blobs
  if (draftToDelete) {
    const leftoverDraftAtts = await ctx.db
      .query("storedAttachments")
      .withIndex("by_draft", (q) => q.eq("draftId", draftToDelete!._id))
      .take(MAX_OUTBOUND_ATTACHMENTS + 5);

    const sidsToDelete = new Set<Id<"_storage">>();
    for (const attRow of leftoverDraftAtts) {
      if (attRow.status === "draft") {
        sidsToDelete.add(attRow.storageId);
        await ctx.db.delete(attRow._id);
      }
    }
    await ctx.db.delete(draftToDelete._id);
    for (const sid of sidsToDelete) {
      await deleteStorageBlobIfUnreferenced(ctx, sid);
    }
    await applyUserDraftCounterDelta(
      ctx,
      draftToDelete.ownerClerkId,
      draftToDelete.mailboxId,
      draftToDelete.domainId,
      -1,
      nowMs
    );
  }

  // 8. Schedule immediate isolated Node worker delivery
  if (deps.processItemRef) {
    await ctx.scheduler.runAfter(0, deps.processItemRef, { queueId });
  }

  return {
    queueId,
    status: "queued",
    idempotencyKey: cleanIdempotencyKey,
    deduplicated: false,
  };
}

/**
 * Pure testable handler for `outbound:listByMailbox`.
 * Bounded <= 40 docs read across 4 statuses (~10.4 MiB worst case vs 16 MiB Convex cap).
 * Strips `bcc`, `bodyHtml`, `bodyText`, `lockToken`, and raw `storageId`s.
 */
export async function listOutboundByMailboxHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes"> },
  nowMs: number = Date.now()
): Promise<OutboundQueueSummaryItem[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    args.mailboxId
  );
  if (!access.allowed || !access.role || !access.mailbox) return [];

  const statuses: ReadonlyArray<"queued" | "sending" | "retrying" | "failed"> = [
    "queued",
    "sending",
    "retrying",
    "failed",
  ];

  const buckets = await Promise.all(
    statuses.map((st) =>
      ctx.db
        .query("outboundQueue")
        .withIndex("by_mailbox_status", (q) =>
          q.eq("mailboxId", args.mailboxId).eq("status", st)
        )
        .order("desc")
        .take(MAX_OUTBOUND_LIST_PER_STATUS)
    )
  );

  const merged = buckets
    .flat()
    .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))
    .slice(0, MAX_OUTBOUND_QUEUE_LIST);

  return merged.map((item) => {
    const isSender = Boolean(
      item.createdByClerkId && item.createdByClerkId === identity.subject
    );
    const uncertainExpired = isUncertainWindowExpired(item, nowMs);
    const manualRetryCount = item.manualRetryCount ?? 0;
    const canRetry =
      isSender &&
      access.role !== "readonly" &&
      (item.status === "failed" || item.status === "retrying") &&
      !item.resendId &&
      !item.sentMessageId &&
      manualRetryCount < MAX_MANUAL_RETRIES &&
      !uncertainExpired;
    const canCancel =
      item.status === "failed" &&
      ((isSender && access.role !== "readonly") || access.role === "owner");

    return {
      _id: item._id,
      domainId: item.domainId,
      mailboxId: item.mailboxId,
      to: item.to,
      cc: item.cc ?? [],
      bccCount: item.bcc?.length ?? 0,
      subject: item.subject,
      status: item.status,
      attemptCount: item.attemptCount ?? 0,
      maxAttempts: item.maxAttempts ?? MAX_OUTBOUND_ATTEMPTS,
      totalAttempts: item.totalAttempts ?? item.attemptCount ?? 0,
      manualRetryCount,
      ...(item.nextAttemptAt !== undefined
        ? { nextAttemptAt: item.nextAttemptAt }
        : {}),
      ...(item.lastAttemptAt !== undefined
        ? { lastAttemptAt: item.lastAttemptAt }
        : {}),
      ...(item.firstAttemptAt !== undefined
        ? { firstAttemptAt: item.firstAttemptAt }
        : {}),
      deliveryUncertain: Boolean(item.deliveryUncertain),
      isUncertainExpired: uncertainExpired,
      ...(item.error ? { error: item.error } : {}),
      ...(item.lastErrorCode ? { lastErrorCode: item.lastErrorCode } : {}),
      ...(item.lastErrorRetryable !== undefined
        ? { lastErrorRetryable: item.lastErrorRetryable }
        : {}),
      attachmentCount: (item.attachments ?? []).length,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt ?? item.createdAt,
      ...(item.sentAt !== undefined ? { sentAt: item.sentAt } : {}),
      ...(item.sentMessageId ? { sentMessageId: item.sentMessageId } : {}),
      isSender,
      canRetry,
      canCancel,
    };
  });
}

/**
 * Pure testable handler for `outbound:getRetryState`.
 * Used server-side by `POST /api/send/retry` to read the sender's monotonic
 * `manualRetryCount` before minting a single-use HMAC retry token.
 * Returns uniform `{ allowed: false }` on missing/foreign/readonly items (no existence oracle).
 */
export async function getOutboundRetryStateHandler(
  ctx: QueryCtx,
  args: { queueId: string },
  nowMs: number = Date.now()
): Promise<{
  allowed: boolean;
  queueId?: Id<"outboundQueue">;
  status?: OutboundQueueStatus;
  manualRetryCount?: number;
  isUncertainExpired?: boolean;
  reason?:
    | "unauthorized"
    | "already_sent"
    | "not_retryable"
    | "max_manual_retries"
    | "uncertain_expired"
    | "cooldown"
    | "domain_inactive"
    | "dkim_unverified"
    | "resend_unverified"
    | "invalid_from"
    | "suppressed";
  suppressedRecipients?: string[];
}> {
  const denied = () => ({
    allowed: false as const,
    reason: "unauthorized" as const,
  });

  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return denied();

  const trimmed = typeof args.queueId === "string" ? args.queueId.trim() : "";
  if (!trimmed) return denied();

  const normalizedId = ctx.db.normalizeId("outboundQueue", trimmed);
  if (!normalizedId) return denied();

  const item = await ctx.db.get(normalizedId);
  if (!item || item.createdByClerkId !== identity.subject) {
    return denied();
  }

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    item.mailboxId,
    "member"
  );
  if (!access.allowed || !access.mailbox || !access.domain) {
    return denied();
  }
  if (access.mailbox.type === "alias") {
    return denied();
  }

  if (item.status === "sent" || item.resendId || item.sentMessageId) {
    return { allowed: false, reason: "already_sent" };
  }
  if (item.status !== "failed" && item.status !== "retrying") {
    return { allowed: false, reason: "not_retryable" };
  }
  if ((item.manualRetryCount ?? 0) >= MAX_MANUAL_RETRIES) {
    return { allowed: false, reason: "max_manual_retries" };
  }
  if (isUncertainWindowExpired(item, nowMs)) {
    return {
      allowed: false,
      isUncertainExpired: true,
      reason: "uncertain_expired",
    };
  }
  if (
    item.status === "retrying" &&
    typeof item.lastAttemptAt === "number" &&
    nowMs - item.lastAttemptAt < OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS
  ) {
    return { allowed: false, reason: "cooldown" };
  }
  if (access.domain.status !== "active") {
    return { allowed: false, reason: "domain_inactive" };
  }
  if (!isDomainSendReady(access.domain)) {
    return { allowed: false, reason: "dkim_unverified" };
  }
  const effectiveRetryFrom =
    item.fromAddress || getPlatformFallbackFromAddress();
  const retryFromCheck = checkOutboundFromAddressAllowed({
    fromAddress: effectiveRetryFrom,
    mailboxName: access.mailbox.name,
    domain: access.domain,
  });
  if (!retryFromCheck.ok) {
    return {
      allowed: false,
      reason:
        retryFromCheck.reason === "resend_unverified"
          ? "resend_unverified"
          : "invalid_from",
    };
  }

  const allRecipients = Array.from(
    new Set([...item.to, ...(item.cc ?? []), ...(item.bcc ?? [])])
  );
  const suppressed = await findSuppressedRecipientsForDomain(
    ctx,
    access.domain._id,
    allRecipients
  );
  if (suppressed.length > 0) {
    return {
      allowed: false,
      reason: "suppressed",
      // Exclude BCC addresses from client-facing suppression details
      suppressedRecipients: suppressed.filter(
        (addr) => item.to.includes(addr) || (item.cc ?? []).includes(addr)
      ),
    };
  }

  return {
    allowed: true,
    queueId: item._id,
    status: item.status,
    manualRetryCount: item.manualRetryCount ?? 0,
    isUncertainExpired: false,
  };
}

/**
 * Pure testable handler for `outbound:retryFailed`.
 * Sender-only, Pro-HMAC-verified (`expectedManualRetryCount` prevents replay),
 * preserves `idempotencyKey`, `firstAttemptAt`, and `deliveryUncertain`.
 */
export async function retryFailedOutboundHandler(
  ctx: MutationCtx,
  args: { queueId: Id<"outboundQueue">; retryToken: string },
  deps: EnqueueOutboundDeps = {}
): Promise<{
  success: true;
  queueId: Id<"outboundQueue">;
  status: "queued";
  manualRetryCount: number;
}> {
  const nowMs = deps.nowMs ?? Date.now();
  const identity = await requireIdentity(ctx);

  const item = await ctx.db.get(args.queueId);
  if (!item || item.createdByClerkId !== identity.subject) {
    throw new Error("Unauthorized: Outbound message not found or access denied");
  }

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    item.mailboxId,
    "member"
  );
  if (!access.allowed || !access.mailbox || !access.domain) {
    throw new Error("Unauthorized: Outbound message not found or access denied");
  }
  if (access.mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot send email");
  }

  const currentManualCount = item.manualRetryCount ?? 0;

  // Verify single-use monotonic HMAC retry token BEFORE mutating state
  const receiptSecret =
    deps.receiptSecret !== undefined
      ? deps.receiptSecret
      : resolveSentReceiptSecret(process.env);
  const tokenCheck = await verifyOutboundRetryToken({
    secret: receiptSecret,
    token: args.retryToken,
    payload: {
      userId: identity.subject,
      queueId: String(item._id),
      expectedManualRetryCount: currentManualCount,
    },
    nowMs,
  });
  if (!tokenCheck.ok) {
    throw new Error(`Unauthorized: ${tokenCheck.reason}`);
  }

  if (item.status === "sent" || item.resendId || item.sentMessageId) {
    throw new Error("Outbound message was already delivered and cannot be retried");
  }
  if (item.status !== "failed" && item.status !== "retrying") {
    throw new Error("Outbound message is not in a retryable state");
  }
  if (currentManualCount >= MAX_MANUAL_RETRIES) {
    throw new Error(
      `Maximum manual retry limit (${MAX_MANUAL_RETRIES}) reached for this message`
    );
  }
  if (isUncertainWindowExpired(item, nowMs)) {
    throw new Error(
      "Delivery status is uncertain after 24 hours; verify Sent or with the recipient before composing a new message"
    );
  }
  if (
    item.status === "retrying" &&
    typeof item.lastAttemptAt === "number" &&
    nowMs - item.lastAttemptAt < OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS
  ) {
    throw new Error("Please wait a few seconds before retrying again");
  }
  if (access.domain.status !== "active") {
    throw new Error("Domain must be active and verified before sending email");
  }
  if (!isDomainSendReady(access.domain)) {
    throw new Error(
      "Domain DKIM DNS record must be verified before sending email"
    );
  }
  const effectiveManualRetryFrom =
    item.fromAddress || getPlatformFallbackFromAddress();
  const manualRetryFromCheck = checkOutboundFromAddressAllowed({
    fromAddress: effectiveManualRetryFrom,
    mailboxName: access.mailbox.name,
    domain: access.domain,
  });
  if (!manualRetryFromCheck.ok) {
    throw new Error(
      manualRetryFromCheck.reason === "resend_unverified"
        ? "Domain must be verified in Resend before retrying this message"
        : "Invalid sender address for this mailbox"
    );
  }

  const allRecipients = Array.from(
    new Set([...item.to, ...(item.cc ?? []), ...(item.bcc ?? [])])
  );
  const suppressed = await findSuppressedRecipientsForDomain(
    ctx,
    access.domain._id,
    allRecipients
  );
  if (suppressed.length > 0) {
    throw new Error(
      "Cannot retry because one or more recipients are now suppressed"
    );
  }

  const prevStatus = item.status;
  const nextManualCount = currentManualCount + 1;
  const nextAttemptCount = prevStatus === "failed" ? 0 : (item.attemptCount ?? 0);

  // IMPORTANT: Preserve `idempotencyKey`, `firstAttemptAt`, and `deliveryUncertain`!
  await ctx.db.patch(item._id, {
    status: "queued",
    attemptCount: nextAttemptCount,
    manualRetryCount: nextManualCount,
    nextAttemptAt: nowMs,
    error: undefined,
    lastErrorCode: undefined,
    lastErrorRetryable: undefined,
    lockToken: undefined,
    lockExpiresAt: undefined,
    updatedAt: nowMs,
  });

  await applyOutboundCounterDelta(
    ctx,
    item.mailboxId,
    item.domainId,
    prevStatus,
    "queued",
    nowMs
  );

  if (deps.processItemRef) {
    await ctx.scheduler.runAfter(0, deps.processItemRef, { queueId: item._id });
  }

  return {
    success: true,
    queueId: item._id,
    status: "queued",
    manualRetryCount: nextManualCount,
  };
}

/**
 * Pure testable handler for `outbound:cancelFailed`.
 * Allowed ONLY when `status === "failed"` (never interrupts in-flight `sending`/`queued`/`retrying`),
 * by the original sender (with live `member`+ RBAC) OR the domain `owner`.
 * Immediately deletes `"queued"` attachment rows + unreferenced blobs and wipes PII (`bcc`/bodies).
 */
export async function cancelFailedOutboundHandler(
  ctx: MutationCtx,
  args: { queueId: Id<"outboundQueue"> },
  nowMs: number = Date.now()
): Promise<{ success: true }> {
  const identity = await requireIdentity(ctx);

  const item = await ctx.db.get(args.queueId);
  if (!item) {
    throw new Error("Unauthorized: Outbound message not found or access denied");
  }

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    item.mailboxId,
    "member"
  );
  if (!access.allowed || !access.role) {
    throw new Error("Unauthorized: Outbound message not found or access denied");
  }

  const isSender = item.createdByClerkId === identity.subject;
  if (!isSender && access.role !== "owner") {
    throw new Error("Unauthorized: Outbound message not found or access denied");
  }

  if (item.status !== "failed") {
    throw new Error("Only failed outbound messages can be dismissed");
  }

  // Immediately reclaim queued attachment rows & unreferenced blobs
  const queuedAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_outbound", (q) => q.eq("outboundId", item._id))
    .take(MAX_OUTBOUND_ATTACHMENTS + 5);

  const sids = new Set<Id<"_storage">>();
  for (const attRow of queuedAtts) {
    if (attRow.status === "queued") {
      sids.add(attRow.storageId);
      await ctx.db.delete(attRow._id);
    }
  }
  for (const sid of sids) {
    await deleteStorageBlobIfUnreferenced(ctx, sid);
  }

  await ctx.db.patch(item._id, {
    status: "cancelled",
    bcc: undefined,
    bodyText: undefined,
    bodyHtml: undefined,
    attachments: [],
    lockToken: undefined,
    lockExpiresAt: undefined,
    nextAttemptAt: undefined,
    updatedAt: nowMs,
  });

  await applyOutboundCounterDelta(
    ctx,
    item.mailboxId,
    item.domainId,
    "failed",
    "cancelled",
    nowMs
  );

  return { success: true };
}

export interface ClaimedOutboundJob {
  queueId: Id<"outboundQueue">;
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  lockToken: string;
  idempotencyKey: string;
  fromAddress: string;
  replyToAddress: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  inReplyTo?: string;
  references?: string[];
  attachments: Array<{
    filename: string;
    contentType: string;
    storageId: Id<"_storage">;
    size: number;
  }>;
  maxSingleAttachmentBytes: number;
  attemptCount: number;
  maxAttempts: number;
}

/**
 * Pure testable handler for `internal.outbound.claimOutboundAttempt`.
 * Atomically claims a due `queued` / `retrying` / expired-`sending` item with a 120s
 * lease, increments `attemptCount` on claim (preventing crash loops), and performs full
 * TOCTOU re-verification (mailbox non-alias, domain active + DKIM verified, live sender
 * member RBAC, and workspace suppressions) before every Resend request.
 */
export async function claimOutboundAttemptHandler(
  ctx: MutationCtx,
  args: { queueId: Id<"outboundQueue">; lockToken: string },
  nowMs: number = Date.now()
): Promise<
  | { claimed: true; job: ClaimedOutboundJob }
  | { claimed: false; reason: string }
> {
  const item = await ctx.db.get(args.queueId);
  if (!item) return { claimed: false, reason: "not_found" };

  if (
    item.status === "sent" ||
    item.status === "cancelled" ||
    item.resendId ||
    item.sentMessageId
  ) {
    return { claimed: false, reason: "already_terminal" };
  }

  const maxAttempts = item.maxAttempts ?? MAX_OUTBOUND_ATTEMPTS;
  const currentAttempts = item.attemptCount ?? 0;

  let recoveredExpiredLease = false;
  if (item.status === "sending") {
    if (
      typeof item.lockExpiresAt === "number" &&
      item.lockExpiresAt > nowMs
    ) {
      return { claimed: false, reason: "locked" };
    }
    recoveredExpiredLease = true;
  } else if (item.status === "retrying") {
    if (
      typeof item.nextAttemptAt === "number" &&
      item.nextAttemptAt > nowMs
    ) {
      return { claimed: false, reason: "not_due_yet" };
    }
  } else if (item.status !== "queued" && item.status !== "pending") {
    return { claimed: false, reason: "not_claimable" };
  }

  const nextUncertain = Boolean(item.deliveryUncertain) || recoveredExpiredLease;
  const effectiveFirstAttemptAt = item.firstAttemptAt ?? nowMs;

  const failTerminally = async (errorCode: string, safeMessage: string) => {
    const prevStatus = item.status;
    await ctx.db.patch(item._id, {
      status: "failed",
      deliveryUncertain: nextUncertain,
      firstAttemptAt: effectiveFirstAttemptAt,
      error: safeMessage,
      lastErrorCode: errorCode,
      lastErrorRetryable: false,
      nextAttemptAt: undefined,
      lockToken: undefined,
      lockExpiresAt: undefined,
      updatedAt: nowMs,
    });
    await applyOutboundCounterDelta(
      ctx,
      item.mailboxId,
      item.domainId,
      prevStatus,
      "failed",
      nowMs
    );
    return { claimed: false as const, reason: errorCode };
  };

  // Guard 1: Exhausted attempts (especially after expired-lease crash recovery!)
  if (currentAttempts >= maxAttempts) {
    return await failTerminally(
      recoveredExpiredLease ? "worker_lease_expired" : "max_attempts_reached",
      recoveredExpiredLease
        ? "Delivery attempt timed out before confirmation after reaching maximum retries."
        : "Message failed after reaching the maximum number of delivery attempts."
    );
  }

  // Guard 2: Uncertain delivery outside 23h Resend idempotency window
  if (
    nextUncertain &&
    item.firstAttemptAt !== undefined &&
    nowMs - item.firstAttemptAt >= OUTBOUND_IDEMPOTENCY_WINDOW_MS
  ) {
    return await failTerminally(
      "idempotency_window_expired",
      "Delivery status is uncertain after 24 hours; retries stopped to prevent duplicate sending."
    );
  }

  // Guard 3: TOCTOU re-verify mailbox, domain active+DKIM, live sender RBAC, and suppressions
  const [mailbox, domain] = await Promise.all([
    ctx.db.get(item.mailboxId),
    ctx.db.get(item.domainId),
  ]);
  if (!mailbox || mailbox.domainId !== item.domainId || mailbox.type === "alias") {
    return await failTerminally(
      "mailbox_unavailable",
      "Sender mailbox is no longer available for sending."
    );
  }
  if (!domain || !isDomainSendReady(domain)) {
    return await failTerminally(
      "domain_not_send_ready",
      "Sender domain must remain active and DKIM-verified to send email."
    );
  }
  const effectiveClaimFrom =
    item.fromAddress || getPlatformFallbackFromAddress();
  const claimFromCheck = checkOutboundFromAddressAllowed({
    fromAddress: effectiveClaimFrom,
    mailboxName: mailbox.name,
    domain,
  });
  if (!claimFromCheck.ok) {
    return await failTerminally(
      claimFromCheck.reason === "resend_unverified"
        ? "domain_not_send_ready"
        : "invalid_sender_address",
      claimFromCheck.reason === "resend_unverified"
        ? "Sender domain must remain verified in Resend to send directly from this custom domain."
        : "Queued sender address is invalid for this mailbox."
    );
  }

  let actorClerkId = item.createdByClerkId;
  if (!actorClerkId && item.userId) {
    const legacyUser = await ctx.db.get(item.userId);
    actorClerkId = legacyUser?.clerkId;
  }
  if (!actorClerkId) {
    return await failTerminally(
      "sender_access_revoked",
      "Sender identity could not be verified for this mailbox."
    );
  }
  const access = await resolveMailboxAccess(
    ctx,
    actorClerkId,
    item.mailboxId,
    "member"
  );
  if (!access.allowed) {
    return await failTerminally(
      "sender_access_revoked",
      "Sender no longer has write permission on this mailbox."
    );
  }

  const allRecipients = Array.from(
    new Set([...item.to, ...(item.cc ?? []), ...(item.bcc ?? [])])
  );
  const suppressed = await findSuppressedRecipientsForDomain(
    ctx,
    domain._id,
    allRecipients
  );
  if (suppressed.length > 0) {
    return await failTerminally(
      "recipient_suppressed",
      "Delivery blocked because a recipient is suppressed due to a prior bounce or complaint."
    );
  }

  // Claim atomically
  const nextAttempts = currentAttempts + 1;
  const nextTotal = (item.totalAttempts ?? currentAttempts) + 1;
  const idempotencyKey = item.idempotencyKey ?? String(item._id);
  const fromAddress = effectiveClaimFrom;
  const replyToAddress =
    item.replyToAddress || `${mailbox.name}@${domain.name}`;

  await ctx.db.patch(item._id, {
    status: "sending",
    attemptCount: nextAttempts,
    totalAttempts: nextTotal,
    firstAttemptAt: effectiveFirstAttemptAt,
    deliveryUncertain: nextUncertain,
    lastAttemptAt: nowMs,
    nextAttemptAt: undefined,
    lockToken: args.lockToken,
    lockExpiresAt: nowMs + OUTBOUND_LOCK_LEASE_MS,
    updatedAt: nowMs,
  });

  // Note: pending -> sending, queued -> sending, retrying -> sending all stay activePending=1
  if (!isActiveOutboundStatus(item.status)) {
    await applyOutboundCounterDelta(
      ctx,
      item.mailboxId,
      item.domainId,
      item.status,
      "sending",
      nowMs
    );
  }

  return {
    claimed: true,
    job: {
      queueId: item._id,
      domainId: item.domainId,
      mailboxId: item.mailboxId,
      lockToken: args.lockToken,
      idempotencyKey,
      fromAddress,
      replyToAddress,
      to: item.to,
      cc: item.cc ?? [],
      bcc: item.bcc ?? [],
      subject: item.subject,
      bodyText: item.bodyText,
      bodyHtml: item.bodyHtml,
      inReplyTo: item.inReplyTo,
      references: item.references,
      attachments: (item.attachments ?? []).map((att) => ({
        filename: att.filename,
        contentType: att.contentType,
        storageId: att.storageId,
        size: att.size ?? 0,
      })),
      maxSingleAttachmentBytes: clampEffectiveSingleAttachmentMax(
        domain.config?.maxAttachmentSize
      ),
      attemptCount: nextAttempts,
      maxAttempts,
    },
  };
}

/**
 * Pure testable handler for `internal.outbound.completeOutboundSend`.
 * Accepts a confirmed `resendId` whenever `item.status !== "sent"` (even if the 120s lease
 * barely expired while Resend was returning 2xx — never drops confirmed proof of delivery).
 * Idempotently inserts the Sent message, promotes queued attachments -> attached, wipes
 * BCC/bodies from the queue row, and updates `mailboxCounters` from the row's actual prior status.
 */
export async function completeOutboundSendHandler(
  ctx: MutationCtx,
  args: {
    queueId: Id<"outboundQueue">;
    providerMessageId: string;
  },
  nowMs: number = Date.now()
): Promise<{
  completed: boolean;
  deduplicated: boolean;
  sentMessageId?: Id<"messages">;
}> {
  const item = await ctx.db.get(args.queueId);
  if (!item) {
    return { completed: false, deduplicated: false };
  }

  if (item.status === "sent") {
    return {
      completed: true,
      deduplicated: true,
      sentMessageId: item.sentMessageId,
    };
  }

  const cleanProviderId = args.providerMessageId.trim();
  const safeProviderId = PROVIDER_MSG_ID_RE.test(cleanProviderId)
    ? cleanProviderId
    : `srv-${String(item._id)}`;

  const [mailbox, domain] = await Promise.all([
    ctx.db.get(item.mailboxId),
    ctx.db.get(item.domainId),
  ]);

  let sentMessageId = item.sentMessageId;
  let deduplicated = false;

  if (mailbox && domain) {
    // Load queued storedAttachments bound to this outbound item
    const queuedAttRows = await ctx.db
      .query("storedAttachments")
      .withIndex("by_outbound", (q) => q.eq("outboundId", item._id))
      .take(MAX_OUTBOUND_ATTACHMENTS + 5);
    const byStorageId = new Map(
      queuedAttRows.map((row) => [String(row.storageId), row])
    );

    const finalAttachments: Array<{
      filename: string;
      contentType: string;
      size: number;
      storageId?: Id<"_storage">;
      skippedReason?: string;
    }> = [];
    const storedRowsToAttach: Array<Id<"storedAttachments">> = [];

    for (const att of item.attachments ?? []) {
      const row = byStorageId.get(String(att.storageId));
      const blobExists = row ? await ctx.db.system.get(att.storageId) : null;
      if (row && blobExists && row.status === "queued") {
        storedRowsToAttach.push(row._id);
        finalAttachments.push({
          filename: row.filename,
          contentType: row.contentType,
          size: row.size,
          storageId: row.storageId,
        });
      } else {
        finalAttachments.push({
          filename: att.filename,
          contentType: att.contentType,
          size: att.size ?? 0,
          skippedReason: "expired",
        });
      }
    }

    const inserted = await insertSentMessageFromQueue(ctx, {
      domainId: domain._id,
      mailboxId: mailbox._id,
      domainName: domain.name,
      mailboxName: mailbox.name,
      mailboxDisplayName: mailbox.displayName,
      to: item.to,
      cc: item.cc,
      subject: item.subject,
      bodyText: item.bodyText,
      bodyHtml: item.bodyHtml,
      inReplyTo: item.inReplyTo,
      providerMessageId: safeProviderId,
      attachments: finalAttachments,
      storedAttachmentRowIds: storedRowsToAttach,
      nowMs,
    });
    sentMessageId = inserted.messageId;
    deduplicated = inserted.deduplicated;

    // Stamp confirmed owner test-email readiness & milestone strictly after provider 2xx completion.
    // Uses the exact dispatched `item.fromAddress` so fallback vs custom-domain mode is ground truth,
    // skips deduplicated replays and suspended domains, and guards against out-of-order retrying
    // fallback jobs overwriting a newer or custom-domain stamp.
    const isOwnerTestEmail =
      typeof item.idempotencyKey === "string" &&
      item.idempotencyKey.startsWith("test:") &&
      item.createdByClerkId === domain.ownerId;
    if (isOwnerTestEmail && !deduplicated && domain.status !== "suspended") {
      const trimmedFrom = (item.fromAddress ?? "").trim();
      const parsedFrom = parseStrictOutboundFromEmail(trimmedFrom);
      const expectedMailboxEmail = `${mailbox.name.trim().toLowerCase()}@${domain.name.trim().toLowerCase()}`;
      const nextMode: "custom" | "fallback" =
        parsedFrom === expectedMailboxEmail &&
        trimmedFrom.toLowerCase() === expectedMailboxEmail
          ? "custom"
          : "fallback";
      const prevSentAt = domain.lastTestEmailSentAt ?? 0;
      const isUpgradeToCustom =
        domain.lastTestEmailMode !== "custom" && nextMode === "custom";
      const isOlderThanRecorded =
        !isUpgradeToCustom && prevSentAt > 0 && item.createdAt < prevSentAt;
      const wouldDowngradeCustom =
        domain.lastTestEmailMode === "custom" &&
        nextMode === "fallback" &&
        isDomainResendVerified(domain);
      if (!isOlderThanRecorded && !wouldDowngradeCustom) {
        await ctx.db.patch(domain._id, {
          lastTestEmailSentAt: nowMs,
          lastTestEmailMode: nextMode,
        });
      }
      await insertActivationMilestone(
        ctx,
        domain._id,
        "test_email_sent",
        { mode: nextMode },
        nowMs
      );
    }
  }

  const prevStatus = item.status;

  // Wipe BCC & heavy body fields on terminal sent row
  await ctx.db.patch(item._id, {
    status: "sent",
    resendId: safeProviderId,
    sentMessageId,
    sentAt: nowMs,
    bcc: undefined,
    bodyText: undefined,
    bodyHtml: undefined,
    error: undefined,
    lastErrorCode: undefined,
    lastErrorRetryable: undefined,
    lockToken: undefined,
    lockExpiresAt: undefined,
    nextAttemptAt: undefined,
    deliveryUncertain: false,
    updatedAt: nowMs,
  });

  await applyOutboundCounterDelta(
    ctx,
    item.mailboxId,
    item.domainId,
    prevStatus,
    "sent",
    nowMs
  );

  return { completed: true, deduplicated, sentMessageId };
}

/**
 * Pure testable handler for `internal.outbound.recordOutboundAttemptFailure`.
 * Strict CAS on `lockToken && status === "sending"`.
 * Schedules bounded exponential backoff + jitter if retryable, below `maxAttempts`, and
 * inside the 23h idempotency window; otherwise marks terminally `"failed"`.
 */
export async function recordOutboundAttemptFailureHandler(
  ctx: MutationCtx,
  args: {
    queueId: Id<"outboundQueue">;
    lockToken: string;
    retryable: boolean;
    deliveryUncertain: boolean;
    errorCode: string;
    safeMessage: string;
    retryAfterMs?: number;
  },
  deps: {
    nowMs?: number;
    randomFloat?: number;
    processItemRef?: FunctionReference<
      "action",
      "internal",
      { queueId: Id<"outboundQueue"> }
    >;
  } = {}
): Promise<{
  recorded: boolean;
  nextStatus?: "retrying" | "failed";
  nextAttemptAt?: number;
}> {
  const nowMs = deps.nowMs ?? Date.now();
  const item = await ctx.db.get(args.queueId);
  if (!item) return { recorded: false };

  // Strict CAS fencing: ignore stale worker results after lease expiry or completion
  if (item.status !== "sending" || item.lockToken !== args.lockToken) {
    return { recorded: false };
  }

  const maxAttempts = item.maxAttempts ?? MAX_OUTBOUND_ATTEMPTS;
  const attempts = item.attemptCount ?? 1;
  const nextUncertain = Boolean(item.deliveryUncertain) || args.deliveryUncertain;
  const firstAttemptAt = item.firstAttemptAt ?? nowMs;
  const withinIdempotencyWindow =
    !nextUncertain || nowMs - firstAttemptAt < OUTBOUND_IDEMPOTENCY_WINDOW_MS;

  const shouldRetry =
    args.retryable && attempts < maxAttempts && withinIdempotencyWindow;

  if (shouldRetry) {
    const delayMs = computeOutboundRetryDelayMs(
      attempts,
      deps.randomFloat ?? Math.random(),
      args.retryAfterMs
    );
    const nextAttemptAt = nowMs + delayMs;
    await ctx.db.patch(item._id, {
      status: "retrying",
      deliveryUncertain: nextUncertain,
      nextAttemptAt,
      error: args.safeMessage,
      lastErrorCode: args.errorCode,
      lastErrorRetryable: true,
      lockToken: undefined,
      lockExpiresAt: undefined,
      updatedAt: nowMs,
    });
    if (deps.processItemRef) {
      await ctx.scheduler.runAfter(delayMs, deps.processItemRef, {
        queueId: item._id,
      });
    }
    return { recorded: true, nextStatus: "retrying", nextAttemptAt };
  }

  const finalMessage =
    !withinIdempotencyWindow && args.retryable
      ? "Delivery status is uncertain after 24 hours; retries stopped to prevent duplicate sending."
      : args.safeMessage;

  await ctx.db.patch(item._id, {
    status: "failed",
    deliveryUncertain: nextUncertain,
    nextAttemptAt: undefined,
    error: finalMessage,
    lastErrorCode: args.errorCode,
    lastErrorRetryable: false,
    lockToken: undefined,
    lockExpiresAt: undefined,
    updatedAt: nowMs,
  });

  await applyOutboundCounterDelta(
    ctx,
    item.mailboxId,
    item.domainId,
    "sending",
    "failed",
    nowMs
  );

  return { recorded: true, nextStatus: "failed" };
}

/**
 * Pure testable V8 cron safety-net dispatcher (`internal.outbound.dispatchDueOutboundBatch`).
 * Zero Node cold starts when empty! Runs 3 tiny indexed probes (positive lower bounds!)
 * and fans out up to `MAX_OUTBOUND_BATCH_SIZE` (10) isolated per-item Node actions.
 */
export async function dispatchDueOutboundBatchHandler(
  ctx: MutationCtx,
  processItemRef: FunctionReference<
    "action",
    "internal",
    { queueId: Id<"outboundQueue"> }
  >,
  nowMs: number = Date.now()
): Promise<{ dispatched: number; queueIds: Id<"outboundQueue">[] }> {
  const dueIds: Id<"outboundQueue">[] = [];
  const seen = new Set<string>();

  const addIfRoom = (rows: ReadonlyArray<Doc<"outboundQueue">>) => {
    for (const row of rows) {
      if (dueIds.length >= MAX_OUTBOUND_BATCH_SIZE) break;
      const key = String(row._id);
      if (seen.has(key)) continue;
      seen.add(key);
      dueIds.push(row._id);
    }
  };

  // 1. Due queued items (positive lower bound avoids Convex undefined-sorts-first trap)
  const dueQueued = await ctx.db
    .query("outboundQueue")
    .withIndex("by_status_next_attempt", (q) =>
      q
        .eq("status", "queued")
        .gte("nextAttemptAt", 1)
        .lte("nextAttemptAt", nowMs)
    )
    .take(MAX_OUTBOUND_BATCH_SIZE);
  addIfRoom(dueQueued);

  // 2. Due retrying items
  if (dueIds.length < MAX_OUTBOUND_BATCH_SIZE) {
    const remaining = MAX_OUTBOUND_BATCH_SIZE - dueIds.length;
    const dueRetrying = await ctx.db
      .query("outboundQueue")
      .withIndex("by_status_next_attempt", (q) =>
        q
          .eq("status", "retrying")
          .gte("nextAttemptAt", 1)
          .lte("nextAttemptAt", nowMs)
      )
      .take(remaining);
    addIfRoom(dueRetrying);
  }

  // 3. Stale expired-lease sending items (worker crash recovery)
  if (dueIds.length < MAX_OUTBOUND_BATCH_SIZE) {
    const remaining = MAX_OUTBOUND_BATCH_SIZE - dueIds.length;
    const staleSending = await ctx.db
      .query("outboundQueue")
      .withIndex("by_status_lock_expires", (q) =>
        q
          .eq("status", "sending")
          .gte("lockExpiresAt", 1)
          .lte("lockExpiresAt", nowMs)
      )
      .take(remaining);
    addIfRoom(staleSending);
  }

  for (const queueId of dueIds) {
    await ctx.scheduler.runAfter(0, processItemRef, { queueId });
  }

  return { dispatched: dueIds.length, queueIds: dueIds };
}
