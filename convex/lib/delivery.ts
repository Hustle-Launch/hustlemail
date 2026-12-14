/**
 * Pure, testable Resend outbound delivery webhook processing, per-recipient & aggregate
 * delivery state machine, BCC privacy preservation, and domain-scoped suppression helpers.
 *
 * Security & Reliability invariants:
 * - Zero `.collect()` calls; all DB reads are indexed and bounded.
 * - Deduplicates every webhook via `deliveryEvents.by_svix_id` before any mutation.
 * - Isolates HustleMail from sibling apps sharing the same Resend account: ignores events
 *   with no matching sent message AND `tags.app !== "hustlemail"` with 0 DB writes.
 * - Separates per-recipient temporal transitions from aggregate worst-case severity.
 * - Preserves BCC privacy: undisclosed/BCC recipients are NEVER written to
 *   `messages.recipientDeliveries`, and their raw SMTP diagnostics are NEVER copied into
 *   `messages.deliveryDetails` (generic non-PII text only; raw diagnostics live strictly
 *   in owner-only `suppressions` and internal `deliveryEvents`).
 * - Auto-suppresses ONLY hard/permanent bounces and complaints (never soft/transient
 *   bounces such as `Temporary`, `Undetermined`, `MailboxFull`, `AttachmentRejected`, or 4xx).
 */

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { requireDomainOwnership } from "./auth";
import { parseInboundAddress } from "./inbound";
import {
  MAX_DELIVERY_DETAILS_BYTES,
  MAX_RECIPIENT_REASON_BYTES,
  MAX_SUPPRESSIONS_PAGE,
  clampLimit,
  truncateUtf8Safe,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";
import type { VerifiedWebhookEventContext } from "./svix";

export type DeliveryStatus =
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "complained";

export type DeliveryBounceType = "hard" | "soft";
export type SuppressionReason = "hard_bounce" | "complaint" | "manual";

export interface RecipientDeliveryEntry {
  address: string;
  status: DeliveryStatus;
  bounceType?: DeliveryBounceType;
  reason?: string;
  updatedAt: number;
}

export interface DeliveryEventTransitionInput {
  eventType: DeliveryStatus;
  recipient?: string;
  bounceType?: DeliveryBounceType;
  reason?: string;
  occurredAt: number;
}

const RESEND_EMAIL_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const MAX_VISIBLE_RECIPIENT_DELIVERIES = 50;
const MAX_SUPPRESSION_CHECK_RECIPIENTS = 50;

export const RESEND_DELIVERY_EVENT_MAP: Record<string, DeliveryStatus> = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
};

const SOFT_BOUNCE_TYPES = new Set([
  "temporary",
  "transient",
  "undetermined",
  "soft",
]);

const HARD_BOUNCE_TYPES = new Set(["permanent", "hard"]);

const SOFT_BOUNCE_SUBTYPES = new Set([
  "mailboxfull",
  "messagetoolarge",
  "contentrejected",
  "attachmentrejected",
  "generaltransient",
  "greylisted",
]);

export function isResendDeliveryEventType(eventType: string): boolean {
  return Object.prototype.hasOwnProperty.call(
    RESEND_DELIVERY_EVENT_MAP,
    eventType
  );
}

function sanitizeDiagnostic(
  raw: string | undefined,
  maxBytes: number
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(CONTROL_CHAR_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return truncateUtf8Safe(cleaned, maxBytes).value || undefined;
}

/**
 * Classifies a Resend `data.bounce` object into hard vs soft bounce + sanitized reason.
 * Soft/transient bounces NEVER trigger auto-suppression.
 */
export function classifyResendBounce(rawBounce: unknown): {
  bounceType: DeliveryBounceType;
  shouldSuppress: boolean;
  reason?: string;
} {
  if (!rawBounce || typeof rawBounce !== "object" || Array.isArray(rawBounce)) {
    // Resend's `email.bounced` webhook is documented for permanent bounces when bounce object is absent
    return {
      bounceType: "hard",
      shouldSuppress: true,
      reason: "Recipient server permanently rejected the message",
    };
  }

  const b = rawBounce as {
    type?: unknown;
    subType?: unknown;
    sub_type?: unknown;
    message?: unknown;
    diagnosticCode?: unknown;
    diagnostic_code?: unknown;
  };

  const rawType = typeof b.type === "string" ? b.type.trim().toLowerCase() : "";
  const rawSubType =
    typeof b.subType === "string"
      ? b.subType.trim().toLowerCase()
      : typeof b.sub_type === "string"
        ? b.sub_type.trim().toLowerCase()
        : "";
  const rawMessage = typeof b.message === "string" ? b.message : "";
  const rawDiagList = Array.isArray(b.diagnosticCode)
    ? b.diagnosticCode
    : Array.isArray(b.diagnostic_code)
      ? b.diagnostic_code
      : typeof b.diagnosticCode === "string"
        ? [b.diagnosticCode]
        : [];
  const firstDiag =
    rawDiagList.find((item): item is string => typeof item === "string") ?? "";

  const reasonParts: string[] = [];
  if (rawMessage.trim()) reasonParts.push(rawMessage.trim());
  if (firstDiag.trim() && !rawMessage.includes(firstDiag.trim())) {
    reasonParts.push(firstDiag.trim());
  }
  const combinedReason = sanitizeDiagnostic(
    reasonParts.join(" — ") ||
      (rawSubType ? `Bounce (${rawSubType})` : undefined),
    MAX_DELIVERY_DETAILS_BYTES
  );

  // Explicit soft/transient classification wins over default
  if (SOFT_BOUNCE_TYPES.has(rawType) || SOFT_BOUNCE_SUBTYPES.has(rawSubType)) {
    return {
      bounceType: "soft",
      shouldSuppress: false,
      reason: combinedReason ?? "Temporary delivery bounce",
    };
  }

  if (HARD_BOUNCE_TYPES.has(rawType)) {
    return {
      bounceType: "hard",
      shouldSuppress: true,
      reason:
        combinedReason ?? "Recipient server permanently rejected the message",
    };
  }

  // Fallback when type is omitted: check for 4xx-only SMTP status codes -> soft bounce
  const probe = `${rawMessage} ${firstDiag}`;
  const has4xx = /\b4\d{2}\b|\b4\.\d+\.\d+\b/.test(probe);
  const has5xx = /\b5\d{2}\b|\b5\.\d+\.\d+\b/.test(probe);
  if (has4xx && !has5xx) {
    return {
      bounceType: "soft",
      shouldSuppress: false,
      reason: combinedReason ?? "Temporary SMTP 4xx delivery failure",
    };
  }

  return {
    bounceType: "hard",
    shouldSuppress: true,
    reason:
      combinedReason ?? "Recipient server permanently rejected the message",
  };
}

/**
 * Extracts `tags` from Resend webhook `data.tags`, supporting both object form
 * (`{ app: "hustlemail", domain_id: "..." }`) and array form (`[{ name, value }]`).
 */
export function extractResendWebhookTags(
  rawTags: unknown
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawTags) return out;

  if (Array.isArray(rawTags)) {
    for (const item of rawTags.slice(0, 20)) {
      if (!item || typeof item !== "object") continue;
      const entry = item as { name?: unknown; value?: unknown };
      if (typeof entry.name === "string" && typeof entry.value === "string") {
        const key = entry.name.trim().toLowerCase();
        const val = entry.value.trim();
        if (key && val) out[key] = val;
      }
    }
    return out;
  }

  if (typeof rawTags === "object") {
    for (const [k, v] of Object.entries(rawTags as Record<string, unknown>).slice(
      0,
      20
    )) {
      if (typeof v === "string") {
        const key = k.trim().toLowerCase();
        const val = v.trim();
        if (key && val) out[key] = val;
      }
    }
  }

  return out;
}

function parseEventTimestampMs(raw: unknown, fallbackMs: number): number {
  let candidate: number | null = null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    candidate = raw;
  } else if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) candidate = parsed;
  }
  if (candidate === null) return fallbackMs;
  const minMs = fallbackMs - 365 * 86_400_000;
  const maxMs = fallbackMs + 86_400_000;
  return candidate >= minMs && candidate <= maxMs ? candidate : fallbackMs;
}

/**
 * Worst-case severity rank for computing aggregate message `deliveryStatus`
 * across all recipients (visible + hidden BCC).
 */
function aggregateSeverityRank(
  status: DeliveryStatus,
  bounceType?: DeliveryBounceType
): number {
  switch (status) {
    case "complained":
      return 5;
    case "bounced":
      return bounceType === "soft" ? 3 : 4;
    case "delayed":
      return 2;
    case "delivered":
      return 1;
    case "sent":
      return 0;
  }
}

/**
 * Computes the next per-recipient state using temporal + terminal rules:
 * - `complained` is strictly terminal (never downgraded).
 * - `hard` bounce is terminal except `complained`.
 * - `delivered` can transition to `bounced` or `complained`; never downgraded to `sent`/`delayed`.
 * - `delayed` / `soft` bounce can advance to `delivered` when `occurredAt >= existing.updatedAt`,
 *   or escalate to `hard` bounce / `complained`.
 * - Out-of-order older non-terminal events (`occurredAt < existing.updatedAt`) do not clobber newer states.
 */
export function transitionSingleRecipientDelivery(
  existing:
    | {
        status: DeliveryStatus;
        bounceType?: DeliveryBounceType;
        reason?: string;
        updatedAt: number;
      }
    | undefined,
  incoming: {
    status: DeliveryStatus;
    bounceType?: DeliveryBounceType;
    reason?: string;
    occurredAt: number;
  }
): {
  status: DeliveryStatus;
  bounceType?: DeliveryBounceType;
  reason?: string;
  updatedAt: number;
  changed: boolean;
} {
  if (!existing) {
    return {
      status: incoming.status,
      bounceType: incoming.status === "bounced" ? incoming.bounceType : undefined,
      reason: incoming.reason,
      updatedAt: incoming.occurredAt,
      changed: true,
    };
  }

  // `complained` is strictly terminal
  if (existing.status === "complained") {
    return { ...existing, changed: false };
  }

  if (incoming.status === "complained") {
    return {
      status: "complained",
      bounceType: undefined,
      reason: incoming.reason ?? existing.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }

  // Hard bounce is terminal except for complaint (handled above)
  if (existing.status === "bounced" && existing.bounceType !== "soft") {
    return { ...existing, changed: false };
  }

  if (incoming.status === "bounced" && incoming.bounceType !== "soft") {
    return {
      status: "bounced",
      bounceType: "hard",
      reason: incoming.reason ?? existing.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }

  // `sent` never downgrades any existing state
  if (incoming.status === "sent") {
    return { ...existing, changed: false };
  }

  // Existing `delivered` can only escalate to soft bounce (if newer/equal) or hard/complained (above)
  if (existing.status === "delivered") {
    if (
      incoming.status === "bounced" &&
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "bounced",
        bounceType: incoming.bounceType ?? "soft",
        reason: incoming.reason ?? existing.reason,
        updatedAt: incoming.occurredAt,
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  // Existing is `sent`, `delayed`, or `soft` bounce
  if (incoming.status === "delivered") {
    if (
      existing.status === "sent" ||
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "delivered",
        bounceType: undefined,
        reason: undefined,
        updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  if (incoming.status === "bounced") {
    // Soft bounce supersedes `sent` or `delayed` (or updates an older soft bounce)
    if (
      existing.status === "sent" ||
      existing.status === "delayed" ||
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "bounced",
        bounceType: "soft",
        reason: incoming.reason ?? existing.reason,
        updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  // incoming.status === "delayed"
  if (existing.status === "sent") {
    return {
      status: "delayed",
      bounceType: undefined,
      reason: incoming.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }
  if (
    existing.status === "delayed" &&
    incoming.occurredAt >= existing.updatedAt
  ) {
    return {
      status: "delayed",
      bounceType: undefined,
      reason: incoming.reason ?? existing.reason,
      updatedAt: incoming.occurredAt,
      changed:
        incoming.occurredAt > existing.updatedAt ||
        incoming.reason !== existing.reason,
    };
  }

  return { ...existing, changed: false };
}

function genericUndisclosedDetail(
  status: DeliveryStatus,
  bounceType?: DeliveryBounceType
): string | undefined {
  switch (status) {
    case "complained":
      return "Spam complaint reported by an undisclosed recipient";
    case "bounced":
      return bounceType === "soft"
        ? "Temporary delivery bounce for an undisclosed recipient"
        : "Permanent delivery failure for an undisclosed recipient";
    case "delayed":
      return "Delivery temporarily delayed for an undisclosed recipient";
    default:
      return undefined;
  }
}

export interface MessageDeliveryStateSnapshot {
  to: ReadonlyArray<{ address: string }>;
  cc?: ReadonlyArray<{ address: string }>;
  deliveryStatus?: DeliveryStatus;
  deliveryUpdatedAt?: number;
  deliveryBounceType?: DeliveryBounceType;
  deliveryDetails?: string;
  recipientDeliveries?: ReadonlyArray<RecipientDeliveryEntry>;
  hiddenDeliveryStatus?: DeliveryStatus;
  hiddenDeliveryBounceType?: DeliveryBounceType;
  hiddenDeliveryUpdatedAt?: number;
}

export interface MessageDeliveryPatch {
  deliveryStatus: DeliveryStatus;
  deliveryUpdatedAt: number;
  deliveryBounceType?: DeliveryBounceType;
  deliveryDetails?: string;
  recipientDeliveries?: RecipientDeliveryEntry[];
  hiddenDeliveryStatus?: DeliveryStatus;
  hiddenDeliveryBounceType?: DeliveryBounceType;
  hiddenDeliveryUpdatedAt?: number;
}

/**
 * Pure reducer applying a single delivery event onto a Sent message snapshot while
 * preserving BCC privacy and separating per-recipient transitions from aggregate severity.
 */
export function applyDeliveryEventToMessage(
  msg: MessageDeliveryStateSnapshot,
  event: DeliveryEventTransitionInput
): MessageDeliveryPatch {
  const visibleAddresses = new Set<string>();
  for (const r of msg.to ?? []) {
    const clean = r.address.trim().toLowerCase();
    if (clean) visibleAddresses.add(clean);
  }
  for (const r of msg.cc ?? []) {
    const clean = r.address.trim().toLowerCase();
    if (clean) visibleAddresses.add(clean);
  }

  const nextRecipients: RecipientDeliveryEntry[] = (
    msg.recipientDeliveries ?? []
  ).map((r) => ({ ...r }));

  let hiddenStatus = msg.hiddenDeliveryStatus;
  let hiddenBounceType = msg.hiddenDeliveryBounceType;
  let hiddenUpdatedAt = msg.hiddenDeliveryUpdatedAt;

  const normalizedRecipient = event.recipient?.trim().toLowerCase();
  const isVisibleRecipient = Boolean(
    normalizedRecipient && visibleAddresses.has(normalizedRecipient)
  );
  const cleanRecipientReason = sanitizeDiagnostic(
    event.reason,
    MAX_RECIPIENT_REASON_BYTES
  );

  if (isVisibleRecipient && normalizedRecipient) {
    const existingIdx = nextRecipients.findIndex(
      (r) => r.address === normalizedRecipient
    );
    const existingEntry =
      existingIdx >= 0 ? nextRecipients[existingIdx] : undefined;
    const transitioned = transitionSingleRecipientDelivery(existingEntry, {
      status: event.eventType,
      bounceType: event.bounceType,
      reason: cleanRecipientReason,
      occurredAt: event.occurredAt,
    });

    const nextEntry: RecipientDeliveryEntry = {
      address: normalizedRecipient,
      status: transitioned.status,
      ...(transitioned.bounceType ? { bounceType: transitioned.bounceType } : {}),
      ...(transitioned.reason ? { reason: transitioned.reason } : {}),
      updatedAt: transitioned.updatedAt,
    };

    if (existingIdx >= 0) {
      nextRecipients[existingIdx] = nextEntry;
    } else if (nextRecipients.length < MAX_VISIBLE_RECIPIENT_DELIVERIES) {
      nextRecipients.push(nextEntry);
    }
  } else {
    // Undisclosed/BCC recipient (or webhook lacking recipient address):
    // Track aggregate non-PII status separately so later visible `delivered` never overwrites it,
    // and NEVER store the BCC email address or raw SMTP diagnostic on the message.
    const existingHidden = hiddenStatus
      ? {
          status: hiddenStatus,
          bounceType: hiddenBounceType,
          updatedAt: hiddenUpdatedAt ?? 0,
        }
      : undefined;
    const transitionedHidden = transitionSingleRecipientDelivery(
      existingHidden,
      {
        status: event.eventType,
        bounceType: event.bounceType,
        occurredAt: event.occurredAt,
      }
    );
    hiddenStatus = transitionedHidden.status;
    hiddenBounceType = transitionedHidden.bounceType;
    hiddenUpdatedAt = transitionedHidden.updatedAt;
  }

  // Compute aggregate worst-case severity across visible + hidden recipients
  let aggStatus: DeliveryStatus = msg.deliveryStatus ?? "sent";
  let aggBounceType: DeliveryBounceType | undefined = msg.deliveryBounceType;
  let aggDetails: string | undefined = msg.deliveryDetails;
  let aggRank = -1;

  // Recompute cleanly from all tracked states (visible recipients + hidden BCC slot)
  const candidates: Array<{
    status: DeliveryStatus;
    bounceType?: DeliveryBounceType;
    details?: string;
    updatedAt: number;
  }> = [];

  for (const r of nextRecipients) {
    candidates.push({
      status: r.status,
      bounceType: r.bounceType,
      details: r.reason,
      updatedAt: r.updatedAt,
    });
  }

  if (hiddenStatus) {
    candidates.push({
      status: hiddenStatus,
      bounceType: hiddenBounceType,
      details: genericUndisclosedDetail(hiddenStatus, hiddenBounceType),
      updatedAt: hiddenUpdatedAt ?? event.occurredAt,
    });
  }

  if (candidates.length > 0) {
    let best = candidates[0];
    aggRank = aggregateSeverityRank(best.status, best.bounceType);
    for (let i = 1; i < candidates.length; i++) {
      const c = candidates[i];
      const rank = aggregateSeverityRank(c.status, c.bounceType);
      if (
        rank > aggRank ||
        (rank === aggRank && c.updatedAt > best.updatedAt)
      ) {
        best = c;
        aggRank = rank;
      }
    }
    aggStatus = best.status;
    aggBounceType = best.status === "bounced" ? best.bounceType : undefined;
    aggDetails =
      best.status === "delivered" || best.status === "sent"
        ? undefined
        : sanitizeDiagnostic(best.details, MAX_DELIVERY_DETAILS_BYTES);
  }

  const nextUpdatedAt = Math.max(
    msg.deliveryUpdatedAt ?? 0,
    event.occurredAt
  );

  return {
    deliveryStatus: aggStatus,
    deliveryUpdatedAt: nextUpdatedAt,
    deliveryBounceType: aggBounceType,
    deliveryDetails: aggDetails,
    recipientDeliveries:
      nextRecipients.length > 0 ? nextRecipients : undefined,
    hiddenDeliveryStatus: hiddenStatus,
    hiddenDeliveryBounceType: hiddenBounceType,
    hiddenDeliveryUpdatedAt: hiddenUpdatedAt,
  };
}

export interface RecordDeliveryEventArgs {
  svixId: string;
  providerMessageId: string; // "sent:<email_id>"
  eventType: DeliveryStatus;
  recipient?: string;
  bounceType?: DeliveryBounceType;
  shouldSuppress: boolean;
  reason?: string;
  occurredAt: number;
  tagApp?: string;
  tagDomainId?: string;
}

async function upsertWorkspaceSuppression(
  ctx: MutationCtx,
  params: {
    domainId: Id<"domains">;
    email: string;
    reason: "hard_bounce" | "complaint";
    sourceProviderMessageId: string;
    diagnostic?: string;
    nowMs: number;
  }
): Promise<boolean> {
  const normalizedEmail = params.email.trim().toLowerCase();
  if (!isValidEmailAddress(normalizedEmail)) return false;

  const cleanDiag = sanitizeDiagnostic(
    params.diagnostic,
    MAX_DELIVERY_DETAILS_BYTES
  );

  const existing = await ctx.db
    .query("suppressions")
    .withIndex("by_domain_email", (q) =>
      q.eq("domainId", params.domainId).eq("email", normalizedEmail)
    )
    .first();

  if (existing) {
    // Escalate manual/hard_bounce -> complaint if complained, refresh timestamp/diagnostic
    const nextReason =
      existing.reason === "complaint" || params.reason === "complaint"
        ? "complaint"
        : params.reason;
    await ctx.db.patch(existing._id, {
      reason: nextReason,
      sourceProviderMessageId: params.sourceProviderMessageId,
      diagnostic: cleanDiag ?? existing.diagnostic,
      updatedAt: params.nowMs,
    });
    return false;
  }

  await ctx.db.insert("suppressions", {
    domainId: params.domainId,
    email: normalizedEmail,
    reason: params.reason,
    sourceProviderMessageId: params.sourceProviderMessageId,
    diagnostic: cleanDiag,
    createdAt: params.nowMs,
    updatedAt: params.nowMs,
  });
  return true;
}

/**
 * Pure testable handler for `internal.delivery.recordDeliveryEvent`.
 * - Deduplicates via `deliveryEvents.by_svix_id` before any write.
 * - Matches sent message via `messages.by_provider_message_id` (`isSent === true`),
 *   failing closed if `tagDomainId` conflicts with `message.domainId`.
 * - Ignores sibling-app events sharing the same Resend account with 0 DB writes.
 * - Buffers early-arriving HustleMail events when `tagApp === "hustlemail"` and
 *   `tagDomainId` resolves to an active domain, auto-suppressing immediately.
 */
export async function recordDeliveryEventHandler(
  ctx: MutationCtx,
  args: RecordDeliveryEventArgs,
  nowMs: number = Date.now()
): Promise<{
  deduplicated: boolean;
  ignored: boolean;
  buffered: boolean;
  updatedMessages: number;
  suppressed: boolean;
}> {
  const cleanSvixId = args.svixId.trim().slice(0, 256);
  const cleanProviderId = args.providerMessageId.trim().slice(0, 160);
  if (!cleanSvixId || !cleanProviderId) {
    return {
      deduplicated: false,
      ignored: true,
      buffered: false,
      updatedMessages: 0,
      suppressed: false,
    };
  }

  // 1. O(1) Svix replay deduplication BEFORE any state mutation or suppression write
  const alreadyProcessed = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_svix_id", (q) => q.eq("svixId", cleanSvixId))
    .first();

  if (alreadyProcessed) {
    return {
      deduplicated: true,
      ignored: false,
      buffered: false,
      updatedMessages: 0,
      suppressed: false,
    };
  }

  const normalizedRecipient =
    typeof args.recipient === "string" &&
    isValidEmailAddress(args.recipient.trim().toLowerCase())
      ? args.recipient.trim().toLowerCase()
      : undefined;

  const cleanReason = sanitizeDiagnostic(
    args.reason,
    MAX_DELIVERY_DETAILS_BYTES
  );

  // 2. Bounded indexed lookup of matching Sent message(s) by providerMessageId
  const candidates = await ctx.db
    .query("messages")
    .withIndex("by_provider_message_id", (q) =>
      q.eq("providerMessageId", cleanProviderId)
    )
    .take(10);
  const sentMessages = candidates.filter((m) => m.isSent === true);

  // 3. Matched existing Sent message(s)
  if (sentMessages.length > 0) {
    const authoritativeDomainId = sentMessages[0].domainId;

    // Fail closed if a conflicting tagDomainId was attached
    if (args.tagDomainId) {
      const normalizedTagDom = ctx.db.normalizeId("domains", args.tagDomainId);
      if (normalizedTagDom && normalizedTagDom !== authoritativeDomainId) {
        return {
          deduplicated: false,
          ignored: true,
          buffered: false,
          updatedMessages: 0,
          suppressed: false,
        };
      }
    }

    let updatedCount = 0;
    for (const msg of sentMessages) {
      if (msg.domainId !== authoritativeDomainId) continue;
      const patch = applyDeliveryEventToMessage(msg, {
        eventType: args.eventType,
        recipient: normalizedRecipient,
        bounceType: args.bounceType,
        reason: cleanReason,
        occurredAt: args.occurredAt,
      });
      await ctx.db.patch(msg._id, patch);
      updatedCount += 1;
    }

    let suppressed = false;
    if (
      args.shouldSuppress &&
      normalizedRecipient &&
      (args.eventType === "complained" ||
        (args.eventType === "bounced" && args.bounceType !== "soft"))
    ) {
      await upsertWorkspaceSuppression(ctx, {
        domainId: authoritativeDomainId,
        email: normalizedRecipient,
        reason: args.eventType === "complained" ? "complaint" : "hard_bounce",
        sourceProviderMessageId: cleanProviderId,
        diagnostic: cleanReason,
        nowMs,
      });
      suppressed = true;
    }

    await ctx.db.insert("deliveryEvents", {
      domainId: authoritativeDomainId,
      providerMessageId: cleanProviderId,
      svixId: cleanSvixId,
      eventType: args.eventType,
      recipient: normalizedRecipient,
      bounceType: args.eventType === "bounced" ? args.bounceType : undefined,
      reason: cleanReason,
      occurredAt: args.occurredAt,
      applied: true,
      createdAt: nowMs,
    });

    return {
      deduplicated: false,
      ignored: false,
      buffered: false,
      updatedMessages: updatedCount,
      suppressed,
    };
  }

  // 4. Shared Resend account isolation: no sent message match -> require explicit HustleMail tags
  if (args.tagApp !== "hustlemail" || !args.tagDomainId) {
    return {
      deduplicated: false,
      ignored: true,
      buffered: false,
      updatedMessages: 0,
      suppressed: false,
    };
  }

  // Validate tagDomainId via normalizeId BEFORE ctx.db.get (never throw on foreign tags)
  const normalizedDomainId = ctx.db.normalizeId("domains", args.tagDomainId);
  if (!normalizedDomainId) {
    return {
      deduplicated: false,
      ignored: true,
      buffered: false,
      updatedMessages: 0,
      suppressed: false,
    };
  }

  const domain = await ctx.db.get(normalizedDomainId);
  if (!domain || domain.status !== "active") {
    return {
      deduplicated: false,
      ignored: true,
      buffered: false,
      updatedMessages: 0,
      suppressed: false,
    };
  }

  // Early-arrival race window: buffer event for `recordSentMessage` to fold, and suppress immediately
  let suppressed = false;
  if (
    args.shouldSuppress &&
    normalizedRecipient &&
    (args.eventType === "complained" ||
      (args.eventType === "bounced" && args.bounceType !== "soft"))
  ) {
    await upsertWorkspaceSuppression(ctx, {
      domainId: domain._id,
      email: normalizedRecipient,
      reason: args.eventType === "complained" ? "complaint" : "hard_bounce",
      sourceProviderMessageId: cleanProviderId,
      diagnostic: cleanReason,
      nowMs,
    });
    suppressed = true;
  }

  await ctx.db.insert("deliveryEvents", {
    domainId: domain._id,
    providerMessageId: cleanProviderId,
    svixId: cleanSvixId,
    eventType: args.eventType,
    recipient: normalizedRecipient,
    bounceType: args.eventType === "bounced" ? args.bounceType : undefined,
    reason: cleanReason,
    occurredAt: args.occurredAt,
    applied: false,
    createdAt: nowMs,
  });

  return {
    deduplicated: false,
    ignored: false,
    buffered: true,
    updatedMessages: 0,
    suppressed,
  };
}

export interface ProcessDeliveryDeps {
  recordDeliveryEvent: (args: RecordDeliveryEventArgs) => Promise<{
    deduplicated: boolean;
    ignored: boolean;
    buffered: boolean;
    updatedMessages: number;
    suppressed: boolean;
  }>;
  nowMs?: number;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Orchestrates verified Resend outbound delivery webhooks (`email.sent`, `email.delivered`,
 * `email.delivery_delayed`, `email.bounced`, `email.complained`).
 * Returns 502 on unexpected/OCC mutation failure so Svix retries idempotently.
 */
export async function processResendDeliveryEvent(
  event: VerifiedWebhookEventContext,
  deps: ProcessDeliveryDeps
): Promise<Response> {
  const { svixId, eventType, payload } = event;
  const mappedStatus = RESEND_DELIVERY_EVENT_MAP[eventType];
  if (!mappedStatus) {
    return jsonResponse(
      { received: true, eventType, svixId, ignored: true },
      200
    );
  }

  const rawData = payload.data;
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return jsonResponse({ error: "Invalid delivery event payload" }, 400);
  }
  const data = rawData as Record<string, unknown>;

  const emailId =
    typeof data.email_id === "string" ? data.email_id.trim() : "";
  if (!emailId || !RESEND_EMAIL_ID_RE.test(emailId)) {
    return jsonResponse(
      { received: true, eventType, svixId, ignored: true, reason: "invalid_email_id" },
      200
    );
  }

  // Prefer top-level event timestamp `payload.created_at` over immutable `data.created_at`
  const nowMs = deps.nowMs ?? Date.now();
  const occurredAt = parseEventTimestampMs(
    payload.created_at ?? data.created_at,
    nowMs
  );

  // Extract normalized recipient(s) via parseInboundAddress
  const rawToList = Array.isArray(data.to)
    ? data.to
    : data.to !== undefined
      ? [data.to]
      : [];
  const normalizedRecipients: string[] = [];
  const seenRecipients = new Set<string>();
  for (const item of rawToList.slice(0, 50)) {
    const parsed = parseInboundAddress(item);
    if (parsed && !seenRecipients.has(parsed.address)) {
      seenRecipients.add(parsed.address);
      normalizedRecipients.push(parsed.address);
    }
  }

  // Only single-recipient events identify an unambiguous per-recipient state/suppression target.
  // Multi-recipient arrays (e.g. `email.sent`) never bulk-suppress.
  const singleRecipient =
    normalizedRecipients.length === 1 ? normalizedRecipients[0] : undefined;

  let bounceType: DeliveryBounceType | undefined;
  let shouldSuppress = false;
  let reason: string | undefined;

  if (mappedStatus === "bounced") {
    const classified = classifyResendBounce(data.bounce);
    bounceType = classified.bounceType;
    shouldSuppress = Boolean(classified.shouldSuppress && singleRecipient);
    reason = classified.reason;
  } else if (mappedStatus === "complained") {
    shouldSuppress = Boolean(singleRecipient);
    reason = "Recipient marked the message as spam";
  } else if (mappedStatus === "delayed") {
    reason = "Delivery temporarily delayed; provider will retry automatically";
  }

  const tags = extractResendWebhookTags(data.tags);
  const tagApp = tags.app;
  const tagDomainId = tags.domain_id;

  try {
    const result = await deps.recordDeliveryEvent({
      svixId,
      providerMessageId: `sent:${emailId}`,
      eventType: mappedStatus,
      recipient: singleRecipient,
      bounceType,
      shouldSuppress,
      reason,
      occurredAt,
      tagApp,
      tagDomainId,
    });

    return jsonResponse(
      {
        received: true,
        eventType,
        svixId,
        ...result,
      },
      200
    );
  } catch {
    return jsonResponse(
      { error: "Failed to persist delivery event" },
      502
    );
  }
}

/**
 * Checks a bounded list of normalized recipients against workspace `suppressions` via
 * O(1) indexed point lookups (`by_domain_email`). Never calls `.collect()`.
 */
export async function findSuppressedRecipientsForDomain(
  ctx: QueryCtx,
  domainId: Id<"domains">,
  rawRecipients: readonly string[] | undefined
): Promise<string[]> {
  if (!rawRecipients || rawRecipients.length === 0) return [];

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawRecipients.slice(0, MAX_SUPPRESSION_CHECK_RECIPIENTS)) {
    if (typeof raw !== "string") continue;
    const clean = raw.trim().toLowerCase();
    if (!clean || seen.has(clean) || !isValidEmailAddress(clean)) continue;
    seen.add(clean);
    unique.push(clean);
  }

  if (unique.length === 0) return [];

  const checks = await Promise.all(
    unique.map(async (email) => {
      const row = await ctx.db
        .query("suppressions")
        .withIndex("by_domain_email", (q) =>
          q.eq("domainId", domainId).eq("email", email)
        )
        .first();
      return row ? email : null;
    })
  );

  return checks.filter((e): e is string => e !== null);
}

/**
 * Owner-scoped bounded suppression list for `/dashboard/security`.
 * Returns `[]` gracefully when unauthenticated or not the domain owner.
 */
export async function listSuppressionsHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains">; limit?: number }
): Promise<Doc<"suppressions">[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return [];

  const cap = clampLimit(args.limit, 50, MAX_SUPPRESSIONS_PAGE);
  return await ctx.db
    .query("suppressions")
    .withIndex("by_domain_created", (q) => q.eq("domainId", args.domainId))
    .order("desc")
    .take(cap);
}

/**
 * Owner-scoped suppression removal (unsuppress).
 * Throws a uniform Unauthorized error for missing and unowned suppression IDs.
 */
export async function removeSuppressionHandler(
  ctx: MutationCtx,
  args: { suppressionId: Id<"suppressions"> }
): Promise<{ success: true }> {
  const row = await ctx.db.get(args.suppressionId);
  if (!row) {
    throw new Error("Unauthorized: Suppression not found or access denied");
  }

  try {
    await requireDomainOwnership(ctx, row.domainId);
  } catch {
    throw new Error("Unauthorized: Suppression not found or access denied");
  }

  await ctx.db.delete(args.suppressionId);
  return { success: true };
}
