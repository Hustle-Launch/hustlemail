/**
 * Pure, testable Resend inbound email parsing, active-domain/mailbox routing,
 * Resend Receiving API content hydration, and idempotent `messages:create` dispatch.
 *
 * Security & Reliability invariants:
 * - Zero `.collect()` calls; all DB reads are indexed and strictly bounded.
 * - Only `status === "active"` domains receive inbound mail (fail-closed if >1 active
 *   row matches a domain name; pending/verifying/suspended domains are ignored).
 * - Resolves exact mailbox -> domain catch-all -> 1-hop same-domain alias targets
 *   (`personal`/`shared` only; never writes unreadable mail into hidden `alias` mailboxes).
 * - Resolves recipient targets BEFORE fetching from Resend Receiving API so emails for
 *   other domains sharing the same Resend account are ignored with HTTP 200 and 0 API calls.
 * - Fails closed when `RESEND_API_KEY` is missing (503) or Resend Receiving API returns
 *   401/403/429/5xx/timeout/oversized (502) so Svix retries without body loss.
 * - Surrogate-safe UTF-8 pre-mutation truncation prevents Convex 1 MiB arg crashes.
 * - Executes `messages:create` sequentially per resolved target mailbox (zero intra-webhook
 *   OCC contention on `domainDailyStats`), returning 502 on partial failure so Svix retries
 *   idempotently via `by_mailbox_provider_message_id`.
 * - Never logs PII (no sender/recipient addresses, subjects, or email bodies).
 */

import { QueryCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import {
  MAX_INBOUND_STORED_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  hasDisallowedActiveContentSignature,
  isSafeAttachmentFetchUrl,
  readBoundedChunks,
  validateAttachmentPolicy,
} from "./attachments";
import {
  MAX_AUTH_HEADERS_BYTES,
  MAX_INBOUND_ATTACHMENTS,
  MAX_MESSAGE_BODY_BYTES,
  STORAGE_DELETE_BATCH_SIZE,
  truncateUtf8Safe,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";
import type { CreateInboundMessageArgs } from "./messages";
import { readBoundedText, type VerifiedWebhookEventContext } from "./svix";

export const MAX_INBOUND_WEBHOOK_RECIPIENTS = 50;
export const MAX_INBOUND_WEBHOOK_DOMAINS = 10;
export const MAX_RECEIVING_RESPONSE_BYTES = 4 * 1024 * 1024;
export const RESEND_RECEIVING_TIMEOUT_MS = 8000;
export const INBOUND_HYDRATION_DEADLINE_MS = 12_000;

const RESEND_EMAIL_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const ALLOWED_AUTH_RESULTS = new Set([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "temperror",
  "permerror",
]);

export interface ParsedEmailAddress {
  name?: string;
  address: string;
}

export interface ResolvedInboundTarget {
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  spamThreshold: number;
  maxAttachmentSize: number;
}

/**
 * Extracts a validated lowercase email address and optional display name from
 * RFC 5322 strings (`"Display Name" <user@domain.com>`, `user@domain.com`) or
 * structured objects (`{ name?, address? }`).
 * Correctly ignores `@` characters inside quoted display names like
 * `"admin@victim.com" <attacker@evil.com>`.
 */
export function parseInboundAddress(raw: unknown): ParsedEmailAddress | null {
  if (!raw) return null;

  if (typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as { name?: unknown; address?: unknown; email?: unknown };
    const addrRaw =
      typeof obj.address === "string"
        ? obj.address
        : typeof obj.email === "string"
          ? obj.email
          : "";
    const addr = addrRaw.trim().toLowerCase();
    if (!isValidEmailAddress(addr)) return null;
    const name =
      typeof obj.name === "string"
        ? obj.name.replace(CONTROL_CHAR_RE, " ").trim().slice(0, 200)
        : "";
    return name ? { name, address: addr } : { address: addr };
  }

  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(CONTROL_CHAR_RE, " ").trim();
  if (!cleaned || cleaned.length > 512) return null;

  // Scan outside quoted display names for angle-bracketed <addr-spec>
  let inQuotes = false;
  let escaped = false;
  let openAngle = -1;
  let closeAngle = -1;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (ch === "<") {
        openAngle = i;
        closeAngle = -1;
      } else if (ch === ">" && openAngle >= 0) {
        closeAngle = i;
      }
    }
  }

  if (openAngle >= 0 && closeAngle > openAngle) {
    const addr = cleaned.slice(openAngle + 1, closeAngle).trim().toLowerCase();
    if (!isValidEmailAddress(addr)) return null;
    let displayName = cleaned.slice(0, openAngle).trim();
    if (
      displayName.length >= 2 &&
      displayName.startsWith('"') &&
      displayName.endsWith('"')
    ) {
      displayName = displayName
        .slice(1, -1)
        .replace(/\\(["\\])/g, "$1")
        .trim();
    }
    displayName = displayName.slice(0, 200);
    return displayName ? { name: displayName, address: addr } : { address: addr };
  }

  const bare = cleaned.toLowerCase();
  if (!isValidEmailAddress(bare)) return null;
  return { address: bare };
}

export function parseInboundAddressList(
  raw: unknown,
  maxItems: number = MAX_INBOUND_WEBHOOK_RECIPIENTS
): ParsedEmailAddress[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const seen = new Set<string>();
  const out: ParsedEmailAddress[] = [];
  for (const item of list) {
    if (out.length >= maxItems) break;
    const parsed = parseInboundAddress(item);
    if (!parsed) continue;
    if (seen.has(parsed.address)) continue;
    seen.add(parsed.address);
    out.push(parsed);
  }
  return out;
}

/**
 * Splits a validated lowercase email address into `{ localPart, domain }`.
 */
function splitEmailAddress(
  address: string
): { localPart: string; domain: string } | null {
  const atIdx = address.lastIndexOf("@");
  if (atIdx <= 0 || atIdx >= address.length - 1) return null;
  const localPart = address.slice(0, atIdx).trim().toLowerCase();
  const domain = address.slice(atIdx + 1).trim().toLowerCase();
  if (!localPart || !domain) return null;
  return { localPart, domain };
}

/**
 * Pure testable handler for `internal.inbound.resolveRecipientTargets`.
 * Maps normalized recipient addresses onto active verified HustleMail domains and
 * non-alias (`personal`/`shared`) mailboxes with catch-all and 1-hop same-domain
 * alias expansion. Zero `.collect()` calls.
 */
export async function resolveInboundTargetsHandler(
  ctx: QueryCtx,
  args: { recipients: string[]; providerMessageId?: string }
): Promise<ResolvedInboundTarget[]> {
  const byDomain = new Map<string, Set<string>>();

  for (const raw of (args.recipients ?? []).slice(
    0,
    MAX_INBOUND_WEBHOOK_RECIPIENTS
  )) {
    const parsed = parseInboundAddress(raw);
    if (!parsed) continue;
    const split = splitEmailAddress(parsed.address);
    if (!split) continue;

    let locals = byDomain.get(split.domain);
    if (!locals) {
      if (byDomain.size >= MAX_INBOUND_WEBHOOK_DOMAINS) continue;
      locals = new Set<string>();
      byDomain.set(split.domain, locals);
    }
    locals.add(split.localPart);
  }

  const targetsByMailbox = new Map<Id<"mailboxes">, ResolvedInboundTarget>();

  for (const [domainName, localParts] of byDomain.entries()) {
    // Bounded .take(10) prevents a pending/suspended duplicate from blackholing an active domain,
    // while failing closed if >1 active domain somehow shares the same name.
    const domainRows = await ctx.db
      .query("domains")
      .withIndex("by_name", (q) => q.eq("name", domainName))
      .take(10);

    const activeDomains = domainRows.filter((d) => d.status === "active");
    if (activeDomains.length !== 1) continue;
    const domain = activeDomains[0];

    const spamThreshold =
      typeof domain.config?.spamThreshold === "number" &&
      Number.isFinite(domain.config.spamThreshold)
        ? domain.config.spamThreshold
        : 0.7;
    const maxAttachmentSize = clampEffectiveSingleAttachmentMax(
      domain.config?.maxAttachmentSize
    );

    const addTargetIfDeliverable = async (
      mailbox: {
        _id: Id<"mailboxes">;
        domainId: Id<"domains">;
        name: string;
        type: "personal" | "shared" | "alias";
        forwardTo?: string[];
      } | null
    ) => {
      if (!mailbox || mailbox.domainId !== domain._id) return;

      if (mailbox.type === "personal" || mailbox.type === "shared") {
        if (!targetsByMailbox.has(mailbox._id)) {
          targetsByMailbox.set(mailbox._id, {
            domainId: domain._id,
            mailboxId: mailbox._id,
            spamThreshold,
            maxAttachmentSize,
          });
        }
        return;
      }

      // 1-hop same-domain alias expansion into personal/shared mailboxes only (loop-safe)
      if (mailbox.type === "alias" && Array.isArray(mailbox.forwardTo)) {
        const seenForwardLocals = new Set<string>([mailbox.name]);
        for (const rawFwd of mailbox.forwardTo.slice(0, 10)) {
          const parsedFwd = parseInboundAddress(rawFwd);
          if (!parsedFwd) continue;
          const splitFwd = splitEmailAddress(parsedFwd.address);
          if (!splitFwd || splitFwd.domain !== domain.name) continue;
          if (seenForwardLocals.has(splitFwd.localPart)) continue;
          seenForwardLocals.add(splitFwd.localPart);

          const fwdMailbox = await ctx.db
            .query("mailboxes")
            .withIndex("by_domain_name", (q) =>
              q.eq("domainId", domain._id).eq("name", splitFwd.localPart)
            )
            .first();
          if (
            fwdMailbox &&
            fwdMailbox.domainId === domain._id &&
            (fwdMailbox.type === "personal" || fwdMailbox.type === "shared") &&
            !targetsByMailbox.has(fwdMailbox._id)
          ) {
            targetsByMailbox.set(fwdMailbox._id, {
              domainId: domain._id,
              mailboxId: fwdMailbox._id,
              spamThreshold,
              maxAttachmentSize,
            });
          }
        }
      }
    };

    const rawCatchAll =
      typeof domain.config?.catchAllMailbox === "string"
        ? domain.config.catchAllMailbox.trim().toLowerCase()
        : "";
    const catchAllName = rawCatchAll.endsWith(`@${domain.name}`)
      ? rawCatchAll.slice(0, -(domain.name.length + 1))
      : rawCatchAll;

    for (const localPart of localParts) {
      const exactMailbox = await ctx.db
        .query("mailboxes")
        .withIndex("by_domain_name", (q) =>
          q.eq("domainId", domain._id).eq("name", localPart)
        )
        .first();

      if (exactMailbox) {
        await addTargetIfDeliverable(exactMailbox);
        continue;
      }

      if (catchAllName) {
        const catchAllMailbox = await ctx.db
          .query("mailboxes")
          .withIndex("by_domain_name", (q) =>
            q.eq("domainId", domain._id).eq("name", catchAllName)
          )
          .first();
        await addTargetIfDeliverable(catchAllMailbox);
      }
    }
  }

  const resolved = Array.from(targetsByMailbox.values());

  // Pre-filter already-ingested targets when providerMessageId is supplied so Svix retries
  // avoid redundant Resend API calls and duplicate attachment downloads/storage writes.
  const cleanProviderId =
    typeof args.providerMessageId === "string" &&
    args.providerMessageId.trim().length > 0
      ? args.providerMessageId.trim().slice(0, 160)
      : undefined;

  if (!cleanProviderId || resolved.length === 0) {
    return resolved;
  }

  const uningested: ResolvedInboundTarget[] = [];
  for (const target of resolved) {
    const existing = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_provider_message_id", (q) =>
        q
          .eq("mailboxId", target.mailboxId)
          .eq("providerMessageId", cleanProviderId)
      )
      .first();
    if (!existing) {
      uningested.push(target);
    }
  }
  return uningested;
}

/**
 * Case-insensitive header lookup over Resend's `headers` map (object or array of `{ name, value }`).
 */
export function extractEmailHeaders(rawHeaders: unknown): {
  inReplyTo?: string;
  references?: string[];
  spfResult?: string;
  dkimResult?: string;
  authHeaders?: string;
} {
  const headerMap = new Map<string, string>();

  if (Array.isArray(rawHeaders)) {
    for (const entry of rawHeaders) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as { name?: unknown; value?: unknown };
      if (typeof e.name === "string" && typeof e.value === "string") {
        const key = e.name.trim().toLowerCase();
        if (!headerMap.has(key)) {
          headerMap.set(key, e.value);
        }
      }
    }
  } else if (rawHeaders && typeof rawHeaders === "object") {
    for (const [k, v] of Object.entries(rawHeaders as Record<string, unknown>)) {
      const key = k.trim().toLowerCase();
      if (typeof v === "string") {
        headerMap.set(key, v);
      } else if (Array.isArray(v) && typeof v[0] === "string") {
        // Use the topmost header (closest to receiving MTA)
        headerMap.set(key, v[0]);
      }
    }
  }

  const rawInReplyTo = headerMap.get("in-reply-to")?.trim();
  let inReplyTo: string | undefined;
  if (rawInReplyTo) {
    const firstToken = rawInReplyTo.split(/\s+/)[0];
    if (firstToken && HEADER_MESSAGE_ID_RE.test(firstToken)) {
      inReplyTo = firstToken;
    }
  }

  const rawReferences = headerMap.get("references")?.trim();
  let references: string[] | undefined;
  if (rawReferences) {
    const parsedRefs = rawReferences
      .split(/\s+/)
      .map((s) => s.trim())
      .filter((s) => HEADER_MESSAGE_ID_RE.test(s))
      .slice(-20);
    if (parsedRefs.length > 0) {
      references = parsedRefs;
    }
  }

  const authResultsHeader = headerMap.get("authentication-results") ?? "";
  const receivedSpfHeader = headerMap.get("received-spf") ?? "";

  const parseAuthToken = (value: string | undefined): string | undefined => {
    if (!value) return undefined;
    const lower = value.trim().toLowerCase();
    return ALLOWED_AUTH_RESULTS.has(lower) ? lower : undefined;
  };

  let spfResult = parseAuthToken(
    authResultsHeader.match(/\bspf=([a-z]+)\b/i)?.[1]
  );
  if (!spfResult && receivedSpfHeader) {
    spfResult = parseAuthToken(receivedSpfHeader.trim().split(/[\s;(]/)[0]);
  }
  const dkimResult = parseAuthToken(
    authResultsHeader.match(/\bdkim=([a-z]+)\b/i)?.[1]
  );

  const authHeaderLines: string[] = [];
  if (authResultsHeader.trim()) {
    authHeaderLines.push(`Authentication-Results: ${authResultsHeader.trim()}`);
  }
  if (receivedSpfHeader.trim()) {
    authHeaderLines.push(`Received-SPF: ${receivedSpfHeader.trim()}`);
  }
  const rawAuthHeaders = authHeaderLines.join("\n");
  const authHeaders = rawAuthHeaders
    ? truncateUtf8Safe(rawAuthHeaders, MAX_AUTH_HEADERS_BYTES).value
    : undefined;

  return {
    inReplyTo,
    references,
    spfResult,
    dkimResult,
    authHeaders,
  };
}

export type FetchReceivedEmailResult =
  | { kind: "ok"; data: Record<string, unknown> }
  | { kind: "not_found" }
  | { kind: "config_error"; status: 503; reason: string }
  | { kind: "upstream_error"; status: 502; reason: string };

/**
 * Fetches full inbound email content (`html`, `text`, `headers`, `reply_to`, `attachments`)
 * from Resend's Receiving Emails API with strict email_id validation, `redirect: "error"`,
 * bounded timeout, streaming byte cap, and fail-closed error mapping.
 */
export async function fetchResendReceivedEmail(params: {
  emailId: string;
  apiKey: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}): Promise<FetchReceivedEmailResult> {
  const cleanId = params.emailId.trim();
  if (!RESEND_EMAIL_ID_RE.test(cleanId)) {
    return {
      kind: "upstream_error",
      status: 502,
      reason: "Invalid provider email identifier",
    };
  }

  const cleanKey = typeof params.apiKey === "string" ? params.apiKey.trim() : "";
  if (!cleanKey) {
    return {
      kind: "config_error",
      status: 503,
      reason: "Resend API key not configured for inbound content hydration",
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = params.timeoutMs ?? RESEND_RECEIVING_TIMEOUT_MS;
  const maxBytes = params.maxResponseBytes ?? MAX_RECEIVING_RESPONSE_BYTES;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: controller.signal,
      }
    );

    if (response.status === 404) {
      return { kind: "not_found" };
    }

    if (!response.ok) {
      return {
        kind: "upstream_error",
        status: 502,
        reason: `Resend receiving API returned HTTP ${response.status}`,
      };
    }

    const bounded = await readBoundedText(response, maxBytes);
    if (!bounded.ok) {
      return {
        kind: "upstream_error",
        status: 502,
        reason: "Resend receiving API response exceeded size limit",
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bounded.text);
    } catch {
      return {
        kind: "upstream_error",
        status: 502,
        reason: "Resend receiving API returned invalid JSON",
      };
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        kind: "upstream_error",
        status: 502,
        reason: "Resend receiving API returned unexpected payload",
      };
    }

    return { kind: "ok", data: parsed as Record<string, unknown> };
  } catch {
    return {
      kind: "upstream_error",
      status: 502,
      reason: "Resend receiving API request failed or timed out",
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface ResendReceivedAttachmentItem {
  id?: string;
  filename: string;
  contentType: string;
  size?: number;
  downloadUrl?: string;
}

export type FetchReceivedAttachmentsResult =
  | { kind: "ok"; items: ResendReceivedAttachmentItem[] }
  | { kind: "not_found" }
  | { kind: "config_error"; status: 503; reason: string }
  | { kind: "upstream_error"; status: 502; reason: string };

/**
 * Fetches inbound attachment metadata + temporary `download_url`s from Resend's
 * Receiving Attachments API (`GET /emails/receiving/{email_id}/attachments`).
 * Strictly `redirect: "error"` and bounded JSON size; never reads `download_url` from webhook JSON.
 */
export async function fetchResendReceivedAttachmentsList(params: {
  emailId: string;
  apiKey: string | undefined;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
}): Promise<FetchReceivedAttachmentsResult> {
  const cleanId = params.emailId.trim();
  if (!RESEND_EMAIL_ID_RE.test(cleanId)) {
    return {
      kind: "upstream_error",
      status: 502,
      reason: "Invalid provider email identifier",
    };
  }

  const cleanKey = typeof params.apiKey === "string" ? params.apiKey.trim() : "";
  if (!cleanKey) {
    return {
      kind: "config_error",
      status: 503,
      reason: "Resend API key not configured for attachment hydration",
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const timeoutMs = Math.max(500, params.timeoutMs ?? RESEND_RECEIVING_TIMEOUT_MS);
  const maxBytes = params.maxResponseBytes ?? MAX_RECEIVING_RESPONSE_BYTES;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(cleanId)}/attachments`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          Accept: "application/json",
        },
        redirect: "error",
        signal: controller.signal,
      }
    );

    if (response.status === 404) {
      return { kind: "not_found" };
    }

    if (!response.ok) {
      return {
        kind: "upstream_error",
        status: 502,
        reason: `Resend attachments API returned HTTP ${response.status}`,
      };
    }

    const bounded = await readBoundedText(response, maxBytes);
    if (!bounded.ok) {
      return {
        kind: "upstream_error",
        status: 502,
        reason: "Resend attachments API response exceeded size limit",
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(bounded.text);
    } catch {
      return {
        kind: "upstream_error",
        status: 502,
        reason: "Resend attachments API returned invalid JSON",
      };
    }

    const rawItems = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { data?: unknown }).data)
        ? ((parsed as { data: unknown[] }).data)
        : [];

    const items: ResendReceivedAttachmentItem[] = [];
    for (const raw of rawItems.slice(0, MAX_INBOUND_ATTACHMENTS)) {
      if (!raw || typeof raw !== "object") continue;
      const obj = raw as {
        id?: unknown;
        filename?: unknown;
        content_type?: unknown;
        contentType?: unknown;
        size?: unknown;
        download_url?: unknown;
        downloadUrl?: unknown;
      };
      const filename =
        typeof obj.filename === "string" && obj.filename.trim().length > 0
          ? obj.filename.trim().slice(0, 255)
          : "attachment";
      const contentType =
        typeof obj.content_type === "string" && obj.content_type.trim().length > 0
          ? obj.content_type.trim()
          : typeof obj.contentType === "string" && obj.contentType.trim().length > 0
            ? obj.contentType.trim()
            : "application/octet-stream";
      const size =
        typeof obj.size === "number" && Number.isFinite(obj.size) && obj.size >= 0
          ? Math.floor(obj.size)
          : undefined;
      const downloadUrl =
        typeof obj.download_url === "string" && obj.download_url.trim().length > 0
          ? obj.download_url.trim()
          : typeof obj.downloadUrl === "string" && obj.downloadUrl.trim().length > 0
            ? obj.downloadUrl.trim()
            : undefined;
      items.push({
        id: typeof obj.id === "string" ? obj.id : undefined,
        filename,
        contentType,
        size,
        downloadUrl,
      });
    }

    return { kind: "ok", items };
  } catch {
    return {
      kind: "upstream_error",
      status: 502,
      reason: "Resend attachments API request failed or timed out",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads an inbound attachment from a temporary Resend `download_url` WITHOUT
 * sending `Authorization` or cookies, enforcing strict SSRF validation (with at most
 * 1 SSRF-revalidated redirect hop) and streaming chunk byte limits (no contiguous copy).
 */
async function fetchInboundAttachmentBytes(params: {
  downloadUrl: string;
  maxBytes: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; chunks: Uint8Array[]; totalBytes: number }
  | { ok: false; reason: "too_large" | "unsafe_url" | "download_failed" }
> {
  if (!isSafeAttachmentFetchUrl(params.downloadUrl)) {
    return { ok: false, reason: "unsafe_url" };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    Math.max(500, params.timeoutMs)
  );

  try {
    let currentUrl = params.downloadUrl;
    let response: Response | null = null;

    for (let hop = 0; hop < 2; hop++) {
      const res = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
      });

      if (
        res.status >= 300 &&
        res.status < 400 &&
        hop === 0
      ) {
        const location = res.headers.get("location");
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        if (!location) return { ok: false, reason: "download_failed" };
        let resolved: string;
        try {
          resolved = new URL(location, currentUrl).toString();
        } catch {
          return { ok: false, reason: "unsafe_url" };
        }
        if (!isSafeAttachmentFetchUrl(resolved)) {
          return { ok: false, reason: "unsafe_url" };
        }
        currentUrl = resolved;
        continue;
      }

      response = res;
      break;
    }

    if (!response || !response.ok) {
      try {
        await response?.body?.cancel();
      } catch {
        // ignore
      }
      return { ok: false, reason: "download_failed" };
    }

    const bounded = await readBoundedChunks(response, params.maxBytes);
    if (!bounded.ok) {
      return { ok: false, reason: "too_large" };
    }
    return { ok: true, chunks: bounded.chunks, totalBytes: bounded.totalBytes };
  } catch {
    return { ok: false, reason: "download_failed" };
  } finally {
    clearTimeout(timer);
  }
}

export interface ProcessInboundDeps {
  resendApiKey: string | undefined;
  resolveTargets: (
    recipients: string[],
    providerMessageId?: string
  ) => Promise<ResolvedInboundTarget[]>;
  createMessage: (args: CreateInboundMessageArgs) => Promise<{
    messageId: Id<"messages"> | null;
    deduplicated: boolean;
    skipped: boolean;
  }>;
  storeAttachmentBlob?: (
    chunks: Uint8Array[],
    contentType: string
  ) => Promise<Id<"_storage">>;
  registerInboundPendingBlob?: (args: {
    domainId: Id<"domains">;
    mailboxId: Id<"mailboxes">;
    storageId: Id<"_storage">;
    filename: string;
    contentType: string;
    size: number;
  }) => Promise<unknown>;
  releaseUnattachedInboundBlobs?: (
    storageIds: Id<"_storage">[]
  ) => Promise<unknown>;
  fetchImpl?: typeof fetch;
  nowMs?: number;
  hydrationDeadlineMs?: number;
}

function normalizeAttachmentsFromPayload(
  raw: unknown
): CreateInboundMessageArgs["attachments"] {
  if (!Array.isArray(raw)) return [];
  const out: CreateInboundMessageArgs["attachments"] = [];
  for (const item of raw.slice(0, MAX_INBOUND_ATTACHMENTS)) {
    if (!item || typeof item !== "object") continue;
    const obj = item as {
      filename?: unknown;
      content_type?: unknown;
      contentType?: unknown;
      size?: unknown;
    };
    const filename =
      typeof obj.filename === "string" && obj.filename.trim().length > 0
        ? obj.filename.trim().slice(0, 255)
        : "attachment";
    const contentType =
      typeof obj.content_type === "string" && obj.content_type.trim().length > 0
        ? obj.content_type.trim()
        : typeof obj.contentType === "string" && obj.contentType.trim().length > 0
          ? obj.contentType.trim()
          : "application/octet-stream";
    const size =
      typeof obj.size === "number" && Number.isFinite(obj.size) && obj.size >= 0
        ? Math.floor(obj.size)
        : 0;
    out.push({ filename, contentType, size });
  }
  return out;
}

function parseTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackMs;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Orchestrates verified Resend webhook events (`email.received` -> target lookup ->
 * content hydration -> pre-mutation truncation -> sequential idempotent `messages:create`).
 */
export async function processResendInboundEvent(
  event: VerifiedWebhookEventContext,
  deps: ProcessInboundDeps
): Promise<Response> {
  const { svixId, eventType, payload } = event;

  // Non-inbound events (email.delivered, email.bounced, etc.) succeed as no-ops
  if (eventType !== "email.received") {
    return jsonResponse(
      { received: true, eventType, svixId, ignored: true },
      200
    );
  }

  const rawData = payload.data;
  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return jsonResponse({ error: "Invalid inbound email payload" }, 400);
  }
  const webhookData = rawData as Record<string, unknown>;

  const toList = parseInboundAddressList(webhookData.to);
  const ccList = parseInboundAddressList(webhookData.cc);
  const bccList = parseInboundAddressList(webhookData.bcc);

  const routingRecipients = Array.from(
    new Set([
      ...toList.map((a) => a.address),
      ...ccList.map((a) => a.address),
      ...bccList.map((a) => a.address),
    ])
  ).slice(0, MAX_INBOUND_WEBHOOK_RECIPIENTS);

  if (routingRecipients.length === 0) {
    return jsonResponse(
      {
        received: true,
        eventType,
        svixId,
        ingested: 0,
        deduplicated: 0,
        reason: "no_recipients",
      },
      200
    );
  }

  const emailId =
    typeof webhookData.email_id === "string"
      ? webhookData.email_id.trim()
      : "";

  const providerMessageId =
    emailId && RESEND_EMAIL_ID_RE.test(emailId)
      ? `resend:${emailId}`
      : `svix:${svixId}`;

  // Resolve active-domain un-ingested mailbox targets BEFORE calling Resend Receiving API
  const targets = await deps.resolveTargets(routingRecipients, providerMessageId);
  if (targets.length === 0) {
    return jsonResponse(
      {
        received: true,
        eventType,
        svixId,
        ingested: 0,
        deduplicated: 0,
        reason: "no_matching_mailbox",
      },
      200
    );
  }

  const startedAt = Date.now();
  const deadlineMs =
    startedAt + (deps.hydrationDeadlineMs ?? INBOUND_HYDRATION_DEADLINE_MS);
  const remainingTimeoutMs = () =>
    Math.max(500, Math.min(RESEND_RECEIVING_TIMEOUT_MS, deadlineMs - Date.now()));

  const hasInlineBody =
    typeof webhookData.html === "string" || typeof webhookData.text === "string";

  let mergedData: Record<string, unknown> = webhookData;

  if (!hasInlineBody && emailId) {
    const fetched = await fetchResendReceivedEmail({
      emailId,
      apiKey: deps.resendApiKey,
      fetchImpl: deps.fetchImpl,
      timeoutMs: remainingTimeoutMs(),
    });

    if (fetched.kind === "not_found") {
      return jsonResponse(
        {
          received: true,
          eventType,
          svixId,
          ingested: 0,
          deduplicated: 0,
          ignored: true,
          reason: "email_not_found",
        },
        200
      );
    }

    if (fetched.kind === "config_error") {
      return jsonResponse({ error: fetched.reason }, fetched.status);
    }

    if (fetched.kind === "upstream_error") {
      return jsonResponse({ error: fetched.reason }, fetched.status);
    }

    // Merge only non-nullish keys from Receiving API so explicit nulls never clobber webhook metadata
    const merged: Record<string, unknown> = { ...webhookData };
    for (const [k, v] of Object.entries(fetched.data)) {
      if (v !== null && v !== undefined) {
        merged[k] = v;
      }
    }
    mergedData = merged;
  }

  const nowMs = deps.nowMs ?? Date.now();
  const fromParsed = parseInboundAddress(mergedData.from);
  if (!fromParsed) {
    return jsonResponse({ error: "Invalid sender address" }, 400);
  }

  const finalTo = parseInboundAddressList(mergedData.to);
  const finalCc = parseInboundAddressList(mergedData.cc);
  const replyToList = parseInboundAddressList(mergedData.reply_to, 1);
  const replyTo = replyToList[0];

  const subjectRaw =
    typeof mergedData.subject === "string" ? mergedData.subject : "";
  const subject =
    truncateUtf8Safe(subjectRaw.replace(CONTROL_CHAR_RE, " ").trim(), 998)
      .value || "(No subject)";

  // Pre-mutation surrogate-safe UTF-8 truncation prevents Convex 1 MiB arg limit crashes
  const bodyText =
    typeof mergedData.text === "string"
      ? truncateUtf8Safe(mergedData.text, MAX_MESSAGE_BODY_BYTES).value
      : undefined;
  const bodyHtml =
    typeof mergedData.html === "string"
      ? truncateUtf8Safe(mergedData.html, MAX_MESSAGE_BODY_BYTES).value
      : undefined;

  const extractedHeaders = extractEmailHeaders(mergedData.headers);
  const rawMetadataAttachments = normalizeAttachmentsFromPayload(
    mergedData.attachments
  );

  // Hydrate inbound attachments into Convex File Storage (isolated per target mailbox)
  // Do NOT gate on !hasInlineBody — Resend webhooks omit download_url even when body is inline.
  const perTargetAttachments = new Map<
    Id<"mailboxes">,
    CreateInboundMessageArgs["attachments"]
  >();
  const perTargetStorageIds = new Map<Id<"mailboxes">, Id<"_storage">[]>();
  const perTargetBudgetUsed = new Map<Id<"mailboxes">, number>();
  const perTargetStoredCount = new Map<Id<"mailboxes">, number>();
  for (const target of targets) {
    perTargetAttachments.set(target.mailboxId, []);
    perTargetStorageIds.set(target.mailboxId, []);
    perTargetBudgetUsed.set(target.mailboxId, 0);
    perTargetStoredCount.set(target.mailboxId, 0);
  }

  const releaseStorageIdsSafely = async (ids: Id<"_storage">[]) => {
    if (ids.length === 0 || !deps.releaseUnattachedInboundBlobs) return;
    // Chunk by STORAGE_DELETE_BATCH_SIZE (20) so every Convex mutation stays well under 1s
    for (let i = 0; i < ids.length; i += STORAGE_DELETE_BATCH_SIZE) {
      const chunk = ids.slice(i, i + STORAGE_DELETE_BATCH_SIZE);
      try {
        await deps.releaseUnattachedInboundBlobs(chunk);
      } catch {
        // Best-effort cleanup; pending rows also expire via hourly cron
      }
    }
  };

  if (
    rawMetadataAttachments.length > 0 &&
    emailId &&
    deps.storeAttachmentBlob
  ) {
    const attListResult = await fetchResendReceivedAttachmentsList({
      emailId,
      apiKey: deps.resendApiKey,
      fetchImpl: deps.fetchImpl,
      timeoutMs: remainingTimeoutMs(),
    });

    if (attListResult.kind === "config_error") {
      return jsonResponse({ error: attListResult.reason }, attListResult.status);
    }
    if (attListResult.kind === "upstream_error") {
      return jsonResponse({ error: attListResult.reason }, attListResult.status);
    }

    const apiItems = attListResult.kind === "ok" ? attListResult.items : [];
    const maxTargetSingleCap = Math.max(
      ...targets.map((t) =>
        clampEffectiveSingleAttachmentMax(t.maxAttachmentSize)
      )
    );

    // Download and store STRICTLY sequentially (1 attachment in memory at a time -> safe in 64 MiB V8)
    for (let idx = 0; idx < apiItems.length; idx++) {
      const item = apiItems[idx];

      if (idx >= MAX_INBOUND_STORED_ATTACHMENTS) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: item.filename,
            contentType: item.contentType,
            size: item.size ?? 0,
            skippedReason: "attachment_limit",
          });
        }
        continue;
      }

      // Pre-check type/filename/declared-size before hitting download_url
      const preCheck = validateAttachmentPolicy({
        filename: item.filename,
        contentType: item.contentType,
        size: item.size ?? 1,
        maxSingleBytes: maxTargetSingleCap,
        allowZeroBytes: item.size === 0,
      });

      if (!preCheck.ok) {
        const reason =
          preCheck.code === "exceeds_size_limit"
            ? "exceeds_size_limit"
            : preCheck.code === "empty_file"
              ? "empty_file"
              : "disallowed_type";
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: item.filename,
            contentType: item.contentType,
            size: item.size ?? 0,
            skippedReason: reason,
          });
        }
        continue;
      }

      if (item.size === 0) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: 0,
            skippedReason: "empty_file",
          });
        }
        continue;
      }

      // Compute max remaining budget across targets that still accept this file
      let maxDownloadBudget = 0;
      for (const target of targets) {
        const targetCap = clampEffectiveSingleAttachmentMax(
          target.maxAttachmentSize
        );
        const remaining =
          MAX_TOTAL_ATTACHMENT_BYTES -
          (perTargetBudgetUsed.get(target.mailboxId) ?? 0);
        const targetAllowed = Math.min(targetCap, remaining);
        if (targetAllowed > maxDownloadBudget) {
          maxDownloadBudget = targetAllowed;
        }
      }

      if (maxDownloadBudget <= 0) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: item.size ?? 0,
            skippedReason: "exceeds_size_limit",
          });
        }
        continue;
      }

      if (!item.downloadUrl || Date.now() >= deadlineMs) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: item.size ?? 0,
            skippedReason: "download_failed",
          });
        }
        continue;
      }

      const downloaded = await fetchInboundAttachmentBytes({
        downloadUrl: item.downloadUrl,
        maxBytes: maxDownloadBudget,
        timeoutMs: remainingTimeoutMs(),
        fetchImpl: deps.fetchImpl,
      });

      if (!downloaded.ok) {
        const reason =
          downloaded.reason === "too_large"
            ? "exceeds_size_limit"
            : "download_failed";
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: item.size ?? 0,
            skippedReason: reason,
          });
        }
        continue;
      }

      if (downloaded.totalBytes === 0) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: 0,
            skippedReason: "empty_file",
          });
        }
        continue;
      }

      // Inspect leading bytes (up to 512 bytes) without copying the full attachment
      const firstProbe = new Uint8Array(Math.min(512, downloaded.totalBytes));
      let copied = 0;
      for (const chunk of downloaded.chunks) {
        if (copied >= firstProbe.byteLength) break;
        const take = Math.min(chunk.byteLength, firstProbe.byteLength - copied);
        firstProbe.set(chunk.subarray(0, take), copied);
        copied += take;
      }

      if (hasDisallowedActiveContentSignature(firstProbe)) {
        for (const target of targets) {
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: downloaded.totalBytes,
            skippedReason: "disallowed_type",
          });
        }
        continue;
      }

      // Store an isolated Convex File Storage blob per target mailbox so each mailbox
      // has its own 1:1 storedAttachments row and deletion never affects another mailbox/tenant.
      try {
        for (const target of targets) {
          if (Date.now() >= deadlineMs) {
            perTargetAttachments.get(target.mailboxId)!.push({
              filename: preCheck.filename,
              contentType: preCheck.contentType,
              size: downloaded.totalBytes,
              skippedReason: "download_failed",
            });
            continue;
          }

          const targetCap = clampEffectiveSingleAttachmentMax(
            target.maxAttachmentSize
          );
          const used = perTargetBudgetUsed.get(target.mailboxId) ?? 0;
          const storedCount = perTargetStoredCount.get(target.mailboxId) ?? 0;

          if (storedCount >= MAX_INBOUND_STORED_ATTACHMENTS) {
            perTargetAttachments.get(target.mailboxId)!.push({
              filename: preCheck.filename,
              contentType: preCheck.contentType,
              size: downloaded.totalBytes,
              skippedReason: "attachment_limit",
            });
            continue;
          }

          if (
            downloaded.totalBytes > targetCap ||
            used + downloaded.totalBytes > MAX_TOTAL_ATTACHMENT_BYTES
          ) {
            perTargetAttachments.get(target.mailboxId)!.push({
              filename: preCheck.filename,
              contentType: preCheck.contentType,
              size: downloaded.totalBytes,
              skippedReason: "exceeds_size_limit",
            });
            continue;
          }

          const storageId = await deps.storeAttachmentBlob(
            downloaded.chunks,
            preCheck.contentType
          );
          perTargetStorageIds.get(target.mailboxId)!.push(storageId);

          if (deps.registerInboundPendingBlob) {
            await deps.registerInboundPendingBlob({
              domainId: target.domainId,
              mailboxId: target.mailboxId,
              storageId,
              filename: preCheck.filename,
              contentType: preCheck.contentType,
              size: downloaded.totalBytes,
            });
          }

          perTargetBudgetUsed.set(
            target.mailboxId,
            used + downloaded.totalBytes
          );
          perTargetStoredCount.set(target.mailboxId, storedCount + 1);
          perTargetAttachments.get(target.mailboxId)!.push({
            filename: preCheck.filename,
            contentType: preCheck.contentType,
            size: downloaded.totalBytes,
            storageId,
          });
        }
      } catch {
        // Storage write failed mid-hydration: clean up all newly stored pending blobs & retry via 502
        const allCreated: Id<"_storage">[] = [];
        for (const ids of perTargetStorageIds.values()) {
          allCreated.push(...ids);
        }
        await releaseStorageIdsSafely(allCreated);
        return jsonResponse(
          { error: "Failed to store inbound attachment" },
          502
        );
      }
    }

    // If API returned 404/empty while webhook had metadata, preserve metadata-only entries
    if (apiItems.length === 0) {
      for (const target of targets) {
        perTargetAttachments.set(target.mailboxId, rawMetadataAttachments);
      }
    }
  } else {
    for (const target of targets) {
      perTargetAttachments.set(target.mailboxId, rawMetadataAttachments);
    }
  }

  const dateMs = parseTimestampMs(
    mergedData.created_at ?? payload.created_at,
    nowMs
  );

  const rfcMessageIdRaw =
    typeof mergedData.message_id === "string"
      ? mergedData.message_id.replace(CONTROL_CHAR_RE, "").trim()
      : "";
  const rfcMessageId =
    rfcMessageIdRaw && rfcMessageIdRaw.length <= 998
      ? rfcMessageIdRaw
      : `<${providerMessageId.replace(/[^a-zA-Z0-9._:-]/g, "_")}@inbound.hustlemail>`;

  const rawSpamScore =
    typeof mergedData.spam_score === "number" &&
    Number.isFinite(mergedData.spam_score)
      ? Math.max(0, Math.min(1, mergedData.spam_score))
      : undefined;
  const rawSpamReason =
    typeof mergedData.spam_reason === "string"
      ? mergedData.spam_reason.replace(CONTROL_CHAR_RE, " ").trim().slice(0, 200)
      : undefined;

  let ingested = 0;
  let deduplicated = 0;
  let skipped = 0;
  const ingestedMailboxIds = new Set<Id<"mailboxes">>();

  // Execute sequentially to avoid intra-webhook OCC contention on domainDailyStats.
  // If any write fails mid-batch, release ONLY unattached blobs from non-ingested targets
  // (never touching blobs already attached to an ingested target) and return 502 for Svix retry.
  try {
    for (const target of targets) {
      const isSpam =
        rawSpamScore !== undefined && rawSpamScore >= target.spamThreshold;
      const targetAttachments =
        perTargetAttachments.get(target.mailboxId) ?? rawMetadataAttachments;

      const result = await deps.createMessage({
        domainId: target.domainId,
        mailboxId: target.mailboxId,
        messageId: rfcMessageId,
        providerMessageId,
        inReplyTo: extractedHeaders.inReplyTo,
        references: extractedHeaders.references,
        from: fromParsed,
        to: finalTo.length > 0 ? finalTo : toList,
        cc: finalCc.length > 0 ? finalCc : ccList.length > 0 ? ccList : undefined,
        replyTo,
        subject,
        bodyText,
        bodyHtml,
        attachments: targetAttachments,
        date: dateMs,
        isSpam,
        spamScore: rawSpamScore,
        spamReason: rawSpamReason,
        spfResult: extractedHeaders.spfResult,
        dkimResult: extractedHeaders.dkimResult,
        authHeaders: extractedHeaders.authHeaders,
      });

      if (result.skipped) {
        skipped += 1;
        await releaseStorageIdsSafely(
          perTargetStorageIds.get(target.mailboxId) ?? []
        );
      } else if (result.deduplicated) {
        deduplicated += 1;
        await releaseStorageIdsSafely(
          perTargetStorageIds.get(target.mailboxId) ?? []
        );
      } else {
        ingested += 1;
        ingestedMailboxIds.add(target.mailboxId);
      }
    }
  } catch {
    const unattachedIds: Id<"_storage">[] = [];
    for (const target of targets) {
      if (!ingestedMailboxIds.has(target.mailboxId)) {
        unattachedIds.push(...(perTargetStorageIds.get(target.mailboxId) ?? []));
      }
    }
    await releaseStorageIdsSafely(unattachedIds);
    return jsonResponse(
      { error: "Failed to persist inbound message" },
      502
    );
  }

  return jsonResponse(
    {
      received: true,
      eventType,
      svixId,
      ingested,
      deduplicated,
      skipped,
    },
    200
  );
}
