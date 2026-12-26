/**
 * Bounded query limits, projections, UTF-8 safe byte helpers, and UTC day helpers
 * to prevent unbounded Convex egress and protect private keys / raw headers / large bodies.
 */

export const MAX_DOMAINS = 50;
export const MAX_MAILBOXES_PER_DOMAIN = 100;
export const MAX_ACCESS_RECORDS = 100;
export const MAX_MEMBERS_PER_MAILBOX = 25;
export const MAX_USERS_PER_DOMAIN = 100;
export const MAX_INVITATIONS_PER_DOMAIN = 100;

export const DEFAULT_MESSAGES_PAGE = 50;
export const MAX_MESSAGES_PAGE = 100;
export const DEFAULT_SEARCH_PAGE = 20;
export const MAX_SEARCH_PAGE = 50;
/** Aligned with MESSAGE_DELETE_BATCH_SIZE to stay safely below Convex 8 MiB return / 16 MiB read limits. */
export const MAX_THREAD_MESSAGES = 15;
export const MAX_UNREAD_SCAN = 100;
export const MAX_STORAGE_URLS_PER_QUERY = 50;
export const MAX_THREAD_BODY_BYTES = 2 * 1024 * 1024;
export const MAX_MESSAGE_BODY_BYTES = 256 * 1024;
export const MAX_AUTH_HEADERS_BYTES = 4 * 1024;
export const MAX_INBOUND_ATTACHMENTS = 25;
export const MAX_SECURITY_SPAM_LIST = 10;
export const MAX_DELIVERY_DETAILS_BYTES = 500;
export const MAX_RECIPIENT_REASON_BYTES = 300;
export const MAX_BUFFERED_DELIVERY_EVENTS = 64;
export const MAX_SUPPRESSIONS_PAGE = 100;

/** Bounded draft & outbound retry queue caps (keeps worst-case BytesRead safely under 16 MiB). */
export const MAX_DRAFTS_PER_USER_MAILBOX = 20;
export const MAX_DRAFT_ATTACHMENTS_PER_MAILBOX = 50;
export const MAX_DRAFT_FIELD_CHARS = 4096;
export const MAX_DRAFT_COMPOSE_KEY_CHARS = 160;
export const MAX_ACTIVE_OUTBOUND_PER_MAILBOX = 30;
export const MAX_OUTBOUND_LIST_PER_STATUS = 10;
export const MAX_OUTBOUND_QUEUE_LIST = 25;
export const MAX_OUTBOUND_BATCH_SIZE = 10;

/** Bounded custom webmail labels & inbound inbox rules caps. */
export const MAX_LABELS_PER_MAILBOX = 50;
export const MAX_LABELS_PER_MESSAGE = 20;
export const MAX_LABEL_NAME_CHARS = 40;
export const MAX_RULES_PER_MAILBOX = 25;
export const MAX_RULE_NAME_CHARS = 80;
export const MAX_RULE_CONDITION_CHARS = 200;
export const MAX_RULES_EVALUATED_PER_MESSAGE = 25;
export const MAX_RULE_LABELS_APPLIED_PER_MESSAGE = 10;

export const MAX_TRACKED_SENDER_DOMAINS = 50;
export const WEEKLY_STATS_DAYS = 7;

/** Bounded activation funnel query window & per-action scan caps. */
export const ACTIVATION_DEFAULT_WINDOW_DAYS = 30;
export const ACTIVATION_MAX_WINDOW_DAYS = 90;
export const MAX_ACTIVATION_ADDED_ROWS = 1;
export const MAX_ACTIVATION_MILESTONE_ROWS = 10;
export const MAX_ACTIVATION_EVENTS_PER_ACTION = 25;
export const MAX_ACTIVATION_RECENT_EVENTS = 10;

/** Safe under Convex 16 MiB BytesRead even for worst-case 1 MiB HTML emails. */
export const MESSAGE_DELETE_BATCH_SIZE = 15;
export const STORAGE_DELETE_BATCH_SIZE = 20;
export const SPAM_EVAL_DELETE_BATCH = 10;
export const DELETE_BATCH_SIZE = 100;

/** Bounded bulk webmail triage caps (keeps worst-case BytesRead & BytesWritten safely under 16 MiB). */
export const MAX_BULK_MESSAGE_BATCH = 15;
export const MAX_BULK_DELETE_BATCH = 10;

const UTC_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SENDER_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;

/**
 * Validates and clamps a caller-supplied limit into [1, maxLimit].
 * Prevents Convex .take() errors on NaN, Infinity, floats, or <= 0.
 */
export function clampLimit(
  limit: number | undefined | null,
  defaultLimit: number,
  maxLimit: number
): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) {
    return defaultLimit;
  }
  const floored = Math.floor(limit);
  if (floored < 1) return 1;
  if (floored > maxLimit) return maxLimit;
  return floored;
}

/**
 * Zero-allocation UTF-8 byte length calculation over a JS UTF-16 string.
 * Avoids allocating large Uint8Arrays inside reactive Convex queries.
 */
export function utf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (4 UTF-8 bytes) if followed by a valid low surrogate
      if (i + 1 < str.length) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          bytes += 4;
          i += 1;
          continue;
        }
      }
      // Unpaired surrogate counts as replacement char (3 UTF-8 bytes)
      bytes += 3;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

/**
 * Truncates a string to at most `maxBytes` UTF-8 bytes without splitting
 * a UTF-16 surrogate pair and replaces any pre-existing lone surrogates
 * (which Convex runtime validation rejects).
 */
export function truncateUtf8Safe(
  str: string,
  maxBytes: number
): { value: string; truncated: boolean } {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  const len = str.length;
  let bytes = 0;
  let out = "";
  let chunkStart = 0;
  let endIdx = len;
  let truncated = false;

  for (let i = 0; i < len; i++) {
    const code = str.charCodeAt(i);

    if (code <= 0x7f) {
      if (bytes + 1 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 1;
    } else if (code <= 0x7ff) {
      if (bytes + 2 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < len) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          if (bytes + 4 > safeMax) {
            truncated = true;
            endIdx = i;
            break;
          }
          bytes += 4;
          i += 1;
          continue;
        }
      }
      // Replace lone high surrogate with U+FFFD
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      if (i > chunkStart) out += str.slice(chunkStart, i);
      out += "\ufffd";
      chunkStart = i + 1;
      bytes += 3;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      // Replace lone low surrogate with U+FFFD
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      if (i > chunkStart) out += str.slice(chunkStart, i);
      out += "\ufffd";
      chunkStart = i + 1;
      bytes += 3;
    } else {
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 3;
    }
  }

  if (chunkStart === 0) {
    return {
      value: truncated ? str.slice(0, endIdx) : str,
      truncated,
    };
  }

  if (endIdx > chunkStart) {
    out += str.slice(chunkStart, endIdx);
  }
  return { value: out, truncated };
}

export interface PublicAttachmentProjection {
  filename: string;
  contentType: string;
  size: number;
  skippedReason?: string;
  downloadPath?: string;
}

/**
 * Strips raw storageId and externalUrl from attachments for all public message queries.
 * Emits an auth-scoped relative `downloadPath` (`/api/attachments/<messageId>/<index>`)
 * ONLY when `includeDownloadPath` is true and `storageId` is present (zero public URLs).
 */
export function sanitizePublicAttachments(
  attachments:
    | ReadonlyArray<{
        filename: string;
        contentType: string;
        size: number;
        storageId?: unknown;
        externalUrl?: unknown;
        skippedReason?: string;
      }>
    | undefined,
  messageId?: string,
  includeDownloadPath: boolean = false
): PublicAttachmentProjection[] {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  const encodedMsgId = messageId ? encodeURIComponent(messageId) : "";
  return attachments.map((att, index) => {
    const out: PublicAttachmentProjection = {
      filename: att.filename,
      contentType: att.contentType,
      size: att.size,
    };
    if (att.skippedReason) {
      out.skippedReason = att.skippedReason;
    }
    if (includeDownloadPath && encodedMsgId && att.storageId) {
      out.downloadPath = `/api/attachments/${encodedMsgId}/${index}`;
    }
    return out;
  });
}

/**
 * Strips raw transport authentication headers, internal hidden-BCC tracking fields,
 * and raw attachment storageId/externalUrl before returning messages on public queries.
 */
export function stripAuthHeaders<
  T extends {
    _id?: unknown;
    authHeaders?: unknown;
    hiddenDeliveryStatus?: unknown;
    hiddenDeliveryBounceType?: unknown;
    hiddenDeliveryUpdatedAt?: unknown;
    attachments?: ReadonlyArray<{
      filename: string;
      contentType: string;
      size: number;
      storageId?: unknown;
      externalUrl?: unknown;
      skippedReason?: string;
    }>;
  },
>(
  doc: T,
  options: { includeDownloadPath?: boolean } = {}
): Omit<
  T,
  | "authHeaders"
  | "hiddenDeliveryStatus"
  | "hiddenDeliveryBounceType"
  | "hiddenDeliveryUpdatedAt"
  | "attachments"
> & { attachments: PublicAttachmentProjection[] } {
  const {
    authHeaders: _authHeaders,
    hiddenDeliveryStatus: _hiddenDeliveryStatus,
    hiddenDeliveryBounceType: _hiddenDeliveryBounceType,
    hiddenDeliveryUpdatedAt: _hiddenDeliveryUpdatedAt,
    attachments,
    ...rest
  } = doc;
  const msgId = typeof doc._id === "string" ? doc._id : undefined;
  return {
    ...rest,
    attachments: sanitizePublicAttachments(
      attachments,
      msgId,
      Boolean(options.includeDownloadPath)
    ),
  };
}

/**
 * Strips heavy body/header/diagnostic/storageId fields from message records for list, search, and polling views.
 * Retains lightweight `deliveryStatus`, `deliveryBounceType`, and `deliveryUpdatedAt` for `/mail/sent` badges.
 * Cuts wire egress by 90-99% when messages contain rich HTML bodies or multi-recipient diagnostics.
 */
export function toMessageSummary<
  T extends {
    bodyHtml?: unknown;
    bodyText?: unknown;
    authHeaders?: unknown;
    references?: unknown;
    recipientDeliveries?: unknown;
    deliveryDetails?: unknown;
    hiddenDeliveryStatus?: unknown;
    hiddenDeliveryBounceType?: unknown;
    hiddenDeliveryUpdatedAt?: unknown;
    attachments?: ReadonlyArray<{
      filename: string;
      contentType: string;
      size: number;
      storageId?: unknown;
      externalUrl?: unknown;
      skippedReason?: string;
    }>;
  },
>(
  doc: T
): Omit<
  T,
  | "bodyHtml"
  | "bodyText"
  | "authHeaders"
  | "references"
  | "recipientDeliveries"
  | "deliveryDetails"
  | "hiddenDeliveryStatus"
  | "hiddenDeliveryBounceType"
  | "hiddenDeliveryUpdatedAt"
  | "attachments"
> & { attachments: PublicAttachmentProjection[] } {
  const {
    bodyHtml: _bodyHtml,
    bodyText: _bodyText,
    authHeaders: _authHeaders,
    references: _references,
    recipientDeliveries: _recipientDeliveries,
    deliveryDetails: _deliveryDetails,
    hiddenDeliveryStatus: _hiddenDeliveryStatus,
    hiddenDeliveryBounceType: _hiddenDeliveryBounceType,
    hiddenDeliveryUpdatedAt: _hiddenDeliveryUpdatedAt,
    attachments,
    ...summary
  } = doc;
  return {
    ...summary,
    attachments: sanitizePublicAttachments(attachments, undefined, false),
  };
}

/**
 * Strips legacy DKIM private key material and internal CAS/fencing tokens
 * from all public domain query responses.
 */
export function toSafeDomain<
  T extends {
    dkimPrivateKey?: unknown;
    dnsVerifyLockId?: unknown;
    dkimGenerationNonce?: unknown;
    resendVerifyLockId?: unknown;
    resendVerifyLeaseUntil?: unknown;
  },
>(
  doc: T
): Omit<
  T,
  | "dkimPrivateKey"
  | "dnsVerifyLockId"
  | "dkimGenerationNonce"
  | "resendVerifyLockId"
  | "resendVerifyLeaseUntil"
> {
  const {
    dkimPrivateKey: _dkimPrivateKey,
    dnsVerifyLockId: _dnsVerifyLockId,
    dkimGenerationNonce: _dkimGenerationNonce,
    resendVerifyLockId: _resendVerifyLockId,
    resendVerifyLeaseUntil: _resendVerifyLeaseUntil,
    ...safe
  } = doc;
  return safe;
}

/**
 * Strips internal clerkId and per-owner Resend sync rate-limit fields
 * from member projections returned by domain/mailbox queries.
 */
export function toSafeMember<
  T extends {
    clerkId?: unknown;
    lastResendSyncAt?: unknown;
    resendSyncDayKey?: unknown;
    resendSyncDailyCount?: unknown;
  },
>(
  doc: T
): Omit<
  T,
  "clerkId" | "lastResendSyncAt" | "resendSyncDayKey" | "resendSyncDailyCount"
> {
  const {
    clerkId: _clerkId,
    lastResendSyncAt: _lastResendSyncAt,
    resendSyncDayKey: _resendSyncDayKey,
    resendSyncDailyCount: _resendSyncDailyCount,
    ...safe
  } = doc;
  return safe;
}

/**
 * Converts a timestamp (ms) into an exact UTC day key "YYYY-MM-DD".
 */
export function toUtcDayKey(timestampMs: number): string {
  const safeTs = Number.isFinite(timestampMs) ? timestampMs : Date.now();
  return new Date(safeTs).toISOString().slice(0, 10);
}

/**
 * Returns the exact 7-day UTC range [startDay, endDay] plus ordered day keys.
 * Uses quantized UTC day boundaries so reactive Convex queries stay stable across time.
 */
export function getRecentUtcDayRange(
  sinceDay?: string,
  nowMs: number = Date.now()
): { startDay: string; endDay: string; days: string[] } {
  let startDate: Date;
  if (sinceDay && UTC_DAY_RE.test(sinceDay)) {
    const parsed = new Date(`${sinceDay}T00:00:00.000Z`);
    startDate = Number.isNaN(parsed.getTime())
      ? getUtcMidnight(nowMs - (WEEKLY_STATS_DAYS - 1) * 86_400_000)
      : parsed;
  } else {
    startDate = getUtcMidnight(nowMs - (WEEKLY_STATS_DAYS - 1) * 86_400_000);
  }

  const days: string[] = [];
  for (let i = 0; i < WEEKLY_STATS_DAYS; i++) {
    const d = new Date(startDate.getTime() + i * 86_400_000);
    days.push(d.toISOString().slice(0, 10));
  }

  return {
    startDay: days[0],
    endDay: days[days.length - 1],
    days,
  };
}

function getUtcMidnight(timestampMs: number): Date {
  const d = new Date(timestampMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Resolves a validated, quantized UTC activation funnel window clamped strictly to
 * `[todayUtcMidnight - (ACTIVATION_MAX_WINDOW_DAYS - 1)d, todayUtcMidnight]` (aligned
 * with the 90-day `activityLog` TTL). Rejects JS calendar rollover strings (e.g. "2026-02-31").
 */
export function resolveActivationWindow(
  sinceDay?: string,
  nowMs: number = Date.now()
): { sinceDay: string; windowStartMs: number; windowDays: number } {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayMidnightMs = getUtcMidnight(safeNow).getTime();
  const minStartMs =
    todayMidnightMs - (ACTIVATION_MAX_WINDOW_DAYS - 1) * 86_400_000;
  const defaultStartMs =
    todayMidnightMs - (ACTIVATION_DEFAULT_WINDOW_DAYS - 1) * 86_400_000;

  let candidateStartMs = defaultStartMs;
  if (typeof sinceDay === "string") {
    const trimmed = sinceDay.trim();
    if (UTC_DAY_RE.test(trimmed)) {
      const parsed = new Date(`${trimmed}T00:00:00.000Z`);
      if (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === trimmed
      ) {
        candidateStartMs = parsed.getTime();
      }
    }
  }

  const clampedStartMs = Math.max(
    minStartMs,
    Math.min(todayMidnightMs, candidateStartMs)
  );
  const windowDays =
    Math.floor((todayMidnightMs - clampedStartMs) / 86_400_000) + 1;

  return {
    sinceDay: new Date(clampedStartMs).toISOString().slice(0, 10),
    windowStartMs: clampedStartMs,
    windowDays,
  };
}

/**
 * Extracts and validates a lowercase ASCII sender domain from an email address.
 */
export function sanitizeSenderDomain(address: string): string | null {
  const atIdx = address.lastIndexOf("@");
  if (atIdx < 0) return null;
  const raw = address.slice(atIdx + 1).trim().toLowerCase();
  if (!raw || raw.startsWith("$") || raw.startsWith("_")) return null;
  if (!SENDER_DOMAIN_RE.test(raw)) return null;
  return raw;
}
