/**
 * Bounded query limits, projections, and UTC day helpers to prevent unbounded
 * Convex egress and protect private keys / message bodies in list views.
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
export const MAX_THREAD_MESSAGES = 50;
export const MAX_UNREAD_SCAN = 100;

export const MAX_TRACKED_SENDER_DOMAINS = 50;
export const WEEKLY_STATS_DAYS = 7;

/** Safe under Convex 16 MiB BytesRead even for worst-case 1 MiB HTML emails. */
export const MESSAGE_DELETE_BATCH_SIZE = 15;
export const SPAM_EVAL_DELETE_BATCH = 10;
export const DELETE_BATCH_SIZE = 100;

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
 * Strips heavy body/header fields from message records for list, search, and polling views.
 * Cuts wire egress by 90-99% when messages contain rich HTML bodies.
 */
export function toMessageSummary<
  T extends {
    bodyHtml?: unknown;
    bodyText?: unknown;
    authHeaders?: unknown;
    references?: unknown;
  },
>(doc: T): Omit<T, "bodyHtml" | "bodyText" | "authHeaders" | "references"> {
  const {
    bodyHtml: _bodyHtml,
    bodyText: _bodyText,
    authHeaders: _authHeaders,
    references: _references,
    ...summary
  } = doc;
  return summary;
}

/**
 * Strips encrypted DKIM private key material from all public domain query responses.
 */
export function toSafeDomain<T extends { dkimPrivateKey?: unknown }>(
  doc: T
): Omit<T, "dkimPrivateKey"> {
  const { dkimPrivateKey: _dkimPrivateKey, ...safe } = doc;
  return safe;
}

/**
 * Strips internal clerkId from member projections returned by domain/mailbox queries.
 */
export function toSafeMember<T extends { clerkId?: unknown }>(
  doc: T
): Omit<T, "clerkId"> {
  const { clerkId: _clerkId, ...safe } = doc;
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
