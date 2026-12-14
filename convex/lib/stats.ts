/**
 * Denormalized O(1) mailbox unread counters and O(7) UTC daily rollups.
 * Eliminates full-message scans on listDomains, listMailboxes, getAnalytics,
 * getUnreadCounts, and messages.unreadCount.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import {
  MAX_TRACKED_SENDER_DOMAINS,
  MAX_UNREAD_SCAN,
  WEEKLY_STATS_DAYS,
  getRecentUtcDayRange,
  sanitizeSenderDomain,
  toUtcDayKey,
} from "./limits";

type MessageFlags = Pick<
  Doc<"messages">,
  | "domainId"
  | "mailboxId"
  | "isRead"
  | "isArchived"
  | "isTrashed"
  | "isSpam"
  | "isSent"
> & {
  statsRecorded?: boolean;
};

export function isUnreadInboxMessage(m: MessageFlags): boolean {
  return !m.isRead && !m.isArchived && !m.isTrashed && !m.isSpam && !m.isSent;
}

export function isUnreadSpamMessage(m: MessageFlags): boolean {
  return !m.isRead && m.isSpam && !m.isTrashed;
}

/**
 * Ensures a newly created mailbox starts with an O(1) unread counter row.
 */
export async function initMailboxCounter(
  ctx: MutationCtx,
  mailboxId: Id<"mailboxes">,
  domainId: Id<"domains">
) {
  const existing = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailboxId))
    .first();

  if (existing) return existing._id;

  return await ctx.db.insert("mailboxCounters", {
    mailboxId,
    domainId,
    unreadInbox: 0,
    unreadSpam: 0,
    updatedAt: Date.now(),
  });
}

/**
 * Bounded fallback scan used ONLY for single-mailbox unread queries or first-write
 * bootstrap on legacy mailboxes that predate mailboxCounters.
 */
export async function scanBoundedUnreadCounts(
  ctx: QueryCtx | MutationCtx,
  mailboxId: Id<"mailboxes">
): Promise<{
  inbox: number;
  spam: number;
  capped: boolean;
  inboxCapped: boolean;
  spamCapped: boolean;
}> {
  const inboxRows = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_unread_inbox", (q) =>
      q
        .eq("mailboxId", mailboxId)
        .eq("isRead", false)
        .eq("isArchived", false)
        .eq("isTrashed", false)
        .eq("isSpam", false)
        .eq("isSent", false)
    )
    .order("desc")
    .take(MAX_UNREAD_SCAN + 1);

  const spamRows = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_unread_spam", (q) =>
      q
        .eq("mailboxId", mailboxId)
        .eq("isRead", false)
        .eq("isSpam", true)
        .eq("isTrashed", false)
    )
    .order("desc")
    .take(MAX_UNREAD_SCAN + 1);

  const inboxCapped = inboxRows.length > MAX_UNREAD_SCAN;
  const spamCapped = spamRows.length > MAX_UNREAD_SCAN;

  return {
    inbox: Math.min(inboxRows.length, MAX_UNREAD_SCAN),
    spam: Math.min(spamRows.length, MAX_UNREAD_SCAN),
    capped: inboxCapped || spamCapped,
    inboxCapped,
    spamCapped,
  };
}

/**
 * Single idempotent counter delta helper used by ALL message create/state/delete mutations.
 * - Bootstraps missing legacy mailboxCounters once from bounded index counts before delta.
 * - Clamps counters at >= 0 so repeated or out-of-order patches never go negative.
 */
export async function applyMessageCounterDelta(
  ctx: MutationCtx,
  beforeDoc: MessageFlags | null,
  afterDoc: MessageFlags | null
): Promise<void> {
  const ref = afterDoc ?? beforeDoc;
  if (!ref) return;

  const existing = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", ref.mailboxId))
    .first();

  const now = Date.now();
  if (!existing) {
    // Bootstrap from current bounded index state (already reflects post-write DB state
    // when called after insert/patch/delete).
    const scanned = await scanBoundedUnreadCounts(ctx, ref.mailboxId);
    await ctx.db.insert("mailboxCounters", {
      mailboxId: ref.mailboxId,
      domainId: ref.domainId,
      unreadInbox: Math.max(0, scanned.inbox),
      unreadSpam: Math.max(0, scanned.spam),
      updatedAt: now,
    });
    return;
  }

  // While a mailbox counter is being backfilled from 0, count only messages already
  // recorded (`statsRecorded === true`) so concurrent mutations on unrecorded legacy
  // messages defer cleanly to the backfill "messages" stage without drift.
  const deferUnrecorded = existing.backfillPending === true;
  const countBefore = !deferUnrecorded || beforeDoc?.statsRecorded === true;
  const countAfter = !deferUnrecorded || afterDoc?.statsRecorded === true;

  const beforeInbox = countBefore && beforeDoc && isUnreadInboxMessage(beforeDoc) ? 1 : 0;
  const afterInbox = countAfter && afterDoc && isUnreadInboxMessage(afterDoc) ? 1 : 0;
  const beforeSpam = countBefore && beforeDoc && isUnreadSpamMessage(beforeDoc) ? 1 : 0;
  const afterSpam = countAfter && afterDoc && isUnreadSpamMessage(afterDoc) ? 1 : 0;

  const deltaInbox = afterInbox - beforeInbox;
  const deltaSpam = afterSpam - beforeSpam;

  if (deltaInbox === 0 && deltaSpam === 0) return;

  await ctx.db.patch(existing._id, {
    unreadInbox: Math.max(0, existing.unreadInbox + deltaInbox),
    unreadSpam: Math.max(0, existing.unreadSpam + deltaSpam),
    updatedAt: now,
  });
}

/**
 * Aggregated O(1) counter delta helper for bulk message mutations within a single mailbox.
 * - Short-circuits BEFORE querying `mailboxCounters` when `transitions` is empty or produces
 *   zero unread-inbox / unread-spam delta (prevents unnecessary OCC contention and avoids
 *   triggering `scanBoundedUnreadCounts` on legacy mailboxes during trashed deletes/no-ops).
 * - Preserves `backfillPending` (`statsRecorded === true`) semantics identically to
 *   `applyMessageCounterDelta`; callers MUST spread full message docs onto `after` so
 *   `statsRecorded` is retained.
 */
export async function applyBulkMessageCounterDelta(
  ctx: MutationCtx,
  mailboxId: Id<"mailboxes">,
  domainId: Id<"domains">,
  transitions: ReadonlyArray<{
    before: MessageFlags | null;
    after: MessageFlags | null;
  }>
): Promise<void> {
  if (transitions.length === 0) return;

  // Fast check: if NO transition changes unreadInbox or unreadSpam status, avoid touching mailboxCounters at all
  let hasAnyRawUnreadChange = false;
  for (const t of transitions) {
    const bInbox = t.before && isUnreadInboxMessage(t.before) ? 1 : 0;
    const aInbox = t.after && isUnreadInboxMessage(t.after) ? 1 : 0;
    const bSpam = t.before && isUnreadSpamMessage(t.before) ? 1 : 0;
    const aSpam = t.after && isUnreadSpamMessage(t.after) ? 1 : 0;
    if (bInbox !== aInbox || bSpam !== aSpam) {
      hasAnyRawUnreadChange = true;
      break;
    }
  }
  if (!hasAnyRawUnreadChange) return;

  const existing = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailboxId))
    .first();

  const now = Date.now();
  if (!existing) {
    // Bootstrap once from post-write bounded index state
    const scanned = await scanBoundedUnreadCounts(ctx, mailboxId);
    await ctx.db.insert("mailboxCounters", {
      mailboxId,
      domainId,
      unreadInbox: Math.max(0, scanned.inbox),
      unreadSpam: Math.max(0, scanned.spam),
      updatedAt: now,
    });
    return;
  }

  const deferUnrecorded = existing.backfillPending === true;
  let deltaInbox = 0;
  let deltaSpam = 0;

  for (const t of transitions) {
    const countBefore = !deferUnrecorded || t.before?.statsRecorded === true;
    const countAfter = !deferUnrecorded || t.after?.statsRecorded === true;
    const beforeInbox =
      countBefore && t.before && isUnreadInboxMessage(t.before) ? 1 : 0;
    const afterInbox =
      countAfter && t.after && isUnreadInboxMessage(t.after) ? 1 : 0;
    const beforeSpam =
      countBefore && t.before && isUnreadSpamMessage(t.before) ? 1 : 0;
    const afterSpam =
      countAfter && t.after && isUnreadSpamMessage(t.after) ? 1 : 0;

    deltaInbox += afterInbox - beforeInbox;
    deltaSpam += afterSpam - beforeSpam;
  }

  if (deltaInbox === 0 && deltaSpam === 0) return;

  await ctx.db.patch(existing._id, {
    unreadInbox: Math.max(0, existing.unreadInbox + deltaInbox),
    unreadSpam: Math.max(0, existing.unreadSpam + deltaSpam),
    updatedAt: now,
  });
}

/**
 * Exact, bounded single-message increment for mailboxCounters during backfill.
 * Never calls scanBoundedUnreadCounts so >100 unread counts are never truncated.
 */
export async function incrementMailboxCounterForMessage(
  ctx: MutationCtx,
  doc: MessageFlags
): Promise<void> {
  const incInbox = isUnreadInboxMessage(doc) ? 1 : 0;
  const incSpam = isUnreadSpamMessage(doc) ? 1 : 0;
  if (incInbox === 0 && incSpam === 0) return;

  const now = Date.now();
  const existing = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", doc.mailboxId))
    .first();

  if (existing) {
    await ctx.db.patch(existing._id, {
      unreadInbox: Math.max(0, existing.unreadInbox + incInbox),
      unreadSpam: Math.max(0, existing.unreadSpam + incSpam),
      updatedAt: now,
    });
  } else {
    await ctx.db.insert("mailboxCounters", {
      mailboxId: doc.mailboxId,
      domainId: doc.domainId,
      unreadInbox: incInbox,
      unreadSpam: incSpam,
      updatedAt: now,
    });
  }
}

/**
 * Merges a sanitized sender domain into a bounded (<= 50 entries) array.
 */
export function mergeTopSenderDomain(
  current: Array<{ domain: string; count: number }>,
  senderDomain: string | null,
  maxEntries: number = MAX_TRACKED_SENDER_DOMAINS
): Array<{ domain: string; count: number }> {
  if (!senderDomain) return current;

  const next = current.map((entry) => ({ ...entry }));
  const found = next.find((entry) => entry.domain === senderDomain);
  if (found) {
    found.count += 1;
    return next;
  }

  if (next.length < maxEntries) {
    next.push({ domain: senderDomain, count: 1 });
    return next;
  }

  // Already at cap: only retain tracked domains; never let document grow unbounded.
  return next;
}

/**
 * Records a message into O(7) domainDailyStats and (when mailbox exists) mailboxDailyStats rollups.
 */
export async function recordDailyMessageStat(
  ctx: MutationCtx,
  doc: Pick<
    Doc<"messages">,
    "domainId" | "mailboxId" | "from" | "isSent" | "isSpam" | "receivedAt"
  >,
  options: { includeMailbox?: boolean } = {}
): Promise<void> {
  const includeMailbox = options.includeMailbox ?? true;
  const day = toUtcDayKey(doc.receivedAt);
  const now = Date.now();
  const incSent = doc.isSent ? 1 : 0;
  const incSpam = !doc.isSent && doc.isSpam ? 1 : 0;
  const incReceived = !doc.isSent && !doc.isSpam ? 1 : 0;
  const senderDomain = !doc.isSent
    ? sanitizeSenderDomain(doc.from.address)
    : null;

  // 1. Update domain-level daily rollup
  const existingDomain = await ctx.db
    .query("domainDailyStats")
    .withIndex("by_domain_day", (q) =>
      q.eq("domainId", doc.domainId).eq("day", day)
    )
    .first();

  if (existingDomain) {
    await ctx.db.patch(existingDomain._id, {
      received: existingDomain.received + incReceived,
      sent: existingDomain.sent + incSent,
      spam: existingDomain.spam + incSpam,
      topSenderDomains: mergeTopSenderDomain(
        existingDomain.topSenderDomains,
        senderDomain
      ),
      updatedAt: now,
    });
  } else {
    await ctx.db.insert("domainDailyStats", {
      domainId: doc.domainId,
      day,
      received: incReceived,
      sent: incSent,
      spam: incSpam,
      topSenderDomains: senderDomain ? [{ domain: senderDomain, count: 1 }] : [],
      updatedAt: now,
    });
  }

  if (!includeMailbox) return;

  // 2. Update mailbox-level daily rollup
  const existingMailbox = await ctx.db
    .query("mailboxDailyStats")
    .withIndex("by_mailbox_day", (q) =>
      q.eq("mailboxId", doc.mailboxId).eq("day", day)
    )
    .first();

  if (existingMailbox) {
    await ctx.db.patch(existingMailbox._id, {
      received: existingMailbox.received + incReceived,
      sent: existingMailbox.sent + incSent,
      spam: existingMailbox.spam + incSpam,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert("mailboxDailyStats", {
      domainId: doc.domainId,
      mailboxId: doc.mailboxId,
      day,
      received: incReceived,
      sent: incSent,
      spam: incSpam,
      updatedAt: now,
    });
  }
}

/**
 * Idempotent daily rollup delta when a received message is reclassified between ham and spam.
 * Keeps domainDailyStats and mailboxDailyStats consistent with messages.isSpam.
 */
export async function applyDailySpamDelta(
  ctx: MutationCtx,
  beforeDoc: Pick<
    Doc<"messages">,
    "domainId" | "mailboxId" | "isSent" | "isSpam" | "receivedAt"
  > & { statsRecorded?: boolean },
  afterDoc: Pick<
    Doc<"messages">,
    "domainId" | "mailboxId" | "isSent" | "isSpam" | "receivedAt"
  >
): Promise<void> {
  if (
    beforeDoc.statsRecorded !== true ||
    beforeDoc.isSent ||
    beforeDoc.isSpam === afterDoc.isSpam
  ) {
    return;
  }

  const day = toUtcDayKey(beforeDoc.receivedAt);
  const now = Date.now();
  const deltaSpam = afterDoc.isSpam ? 1 : -1;
  const deltaReceived = -deltaSpam;

  const existingDomain = await ctx.db
    .query("domainDailyStats")
    .withIndex("by_domain_day", (q) =>
      q.eq("domainId", beforeDoc.domainId).eq("day", day)
    )
    .first();

  if (existingDomain) {
    await ctx.db.patch(existingDomain._id, {
      received: Math.max(0, existingDomain.received + deltaReceived),
      spam: Math.max(0, existingDomain.spam + deltaSpam),
      updatedAt: now,
    });
  }

  const existingMailbox = await ctx.db
    .query("mailboxDailyStats")
    .withIndex("by_mailbox_day", (q) =>
      q.eq("mailboxId", beforeDoc.mailboxId).eq("day", day)
    )
    .first();

  if (existingMailbox) {
    await ctx.db.patch(existingMailbox._id, {
      received: Math.max(0, existingMailbox.received + deltaReceived),
      spam: Math.max(0, existingMailbox.spam + deltaSpam),
      updatedAt: now,
    });
  }
}

/**
 * Reads O(7) weekly message total for a domain from domainDailyStats.
 * Zero messages-table scans; missing days count as 0.
 */
export async function readDomainWeeklyTotal(
  ctx: QueryCtx,
  domainId: Id<"domains">,
  startDay: string,
  endDay: string
): Promise<number> {
  const rows = await ctx.db
    .query("domainDailyStats")
    .withIndex("by_domain_day", (q) =>
      q.eq("domainId", domainId).gte("day", startDay).lte("day", endDay)
    )
    .take(WEEKLY_STATS_DAYS);

  return rows.reduce((sum, row) => sum + row.received + row.sent + row.spam, 0);
}

/**
 * Reads O(7) weekly message total for a mailbox from mailboxDailyStats.
 * Zero messages-table scans; missing days count as 0.
 */
export async function readMailboxWeeklyTotal(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">,
  startDay: string,
  endDay: string
): Promise<number> {
  const rows = await ctx.db
    .query("mailboxDailyStats")
    .withIndex("by_mailbox_day", (q) =>
      q.eq("mailboxId", mailboxId).gte("day", startDay).lte("day", endDay)
    )
    .take(WEEKLY_STATS_DAYS);

  return rows.reduce((sum, row) => sum + row.received + row.sent + row.spam, 0);
}

/**
 * Reads O(7) domain analytics exclusively from domainDailyStats.
 * Exact UTC 7-day range prevents weekday bucket collisions and Date.now() drift.
 */
export async function readDomainAnalytics(
  ctx: QueryCtx,
  domainId: Id<"domains">,
  sinceDay?: string
) {
  const { startDay, endDay, days } = getRecentUtcDayRange(sinceDay);

  const rows = await ctx.db
    .query("domainDailyStats")
    .withIndex("by_domain_day", (q) =>
      q.eq("domainId", domainId).gte("day", startDay).lte("day", endDay)
    )
    .take(WEEKLY_STATS_DAYS);

  const byDay = new Map(rows.map((r) => [r.day, r]));
  const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  let received = 0;
  let sent = 0;
  let spam = 0;
  const senderTotals = new Map<string, number>();

  const daily = days.map((isoDay) => {
    const row = byDay.get(isoDay);
    const dayReceived = row?.received ?? 0;
    const daySent = row?.sent ?? 0;
    const daySpam = row?.spam ?? 0;
    received += dayReceived;
    sent += daySent;
    spam += daySpam;

    if (row) {
      for (const entry of row.topSenderDomains) {
        senderTotals.set(
          entry.domain,
          (senderTotals.get(entry.domain) ?? 0) + entry.count
        );
      }
    }

    const weekday = weekdayLabels[new Date(`${isoDay}T00:00:00.000Z`).getUTCDay()];
    return {
      day: weekday,
      date: isoDay,
      received: dayReceived,
      sent: daySent,
      spam: daySpam,
    };
  });

  const topSenders = Array.from(senderTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([email, count]) => ({ email, count }));

  return {
    totals: { received: received + spam, sent, spam },
    daily,
    topSenders,
  };
}

export type OutboundQueueStatus =
  | "pending"
  | "queued"
  | "sending"
  | "retrying"
  | "sent"
  | "failed"
  | "cancelled";

export function isActiveOutboundStatus(
  status: OutboundQueueStatus | null | undefined
): boolean {
  return (
    status === "pending" ||
    status === "queued" ||
    status === "sending" ||
    status === "retrying"
  );
}

/**
 * Shared clamped O(1) delta helper for `mailboxCounters.outboundPending` and `outboundFailed`.
 * Bootstraps `mailboxCounters` cleanly if absent so Sidebar badges never drift or go negative.
 */
export async function applyOutboundCounterDelta(
  ctx: MutationCtx,
  mailboxId: Id<"mailboxes">,
  domainId: Id<"domains">,
  prevStatus: OutboundQueueStatus | null,
  nextStatus: OutboundQueueStatus | null,
  nowMs: number = Date.now()
): Promise<void> {
  const prevPending = isActiveOutboundStatus(prevStatus) ? 1 : 0;
  const nextPending = isActiveOutboundStatus(nextStatus) ? 1 : 0;
  const prevFailed = prevStatus === "failed" ? 1 : 0;
  const nextFailed = nextStatus === "failed" ? 1 : 0;

  const deltaPending = nextPending - prevPending;
  const deltaFailed = nextFailed - prevFailed;
  if (deltaPending === 0 && deltaFailed === 0) return;

  const existing = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailboxId))
    .first();

  if (existing) {
    await ctx.db.patch(existing._id, {
      outboundPending: Math.max(0, (existing.outboundPending ?? 0) + deltaPending),
      outboundFailed: Math.max(0, (existing.outboundFailed ?? 0) + deltaFailed),
      updatedAt: nowMs,
    });
    return;
  }

  // Bootstrap unread counters once if counter doc did not exist yet
  const scanned = await scanBoundedUnreadCounts(ctx, mailboxId);
  await ctx.db.insert("mailboxCounters", {
    mailboxId,
    domainId,
    unreadInbox: Math.max(0, scanned.inbox),
    unreadSpam: Math.max(0, scanned.spam),
    outboundPending: Math.max(0, deltaPending),
    outboundFailed: Math.max(0, deltaFailed),
    updatedAt: nowMs,
  });
}

/**
 * Shared clamped O(1) delta helper for `userDraftCounters` (called ONLY on draft create/delete,
 * NEVER on debounced draft autosave updates).
 */
export async function applyUserDraftCounterDelta(
  ctx: MutationCtx,
  ownerClerkId: string,
  mailboxId: Id<"mailboxes">,
  domainId: Id<"domains">,
  delta: number,
  nowMs: number = Date.now()
): Promise<void> {
  if (delta === 0) return;
  const existing = await ctx.db
    .query("userDraftCounters")
    .withIndex("by_owner_mailbox", (q) =>
      q.eq("ownerClerkId", ownerClerkId).eq("mailboxId", mailboxId)
    )
    .first();

  if (existing) {
    await ctx.db.patch(existing._id, {
      count: Math.max(0, existing.count + delta),
      updatedAt: nowMs,
    });
    return;
  }

  if (delta > 0) {
    await ctx.db.insert("userDraftCounters", {
      ownerClerkId,
      mailboxId,
      domainId,
      count: delta,
      updatedAt: nowMs,
    });
  }
}

/**
 * Reads O(1) per-user draft count for a mailbox.
 */
export async function readUserDraftCount(
  ctx: QueryCtx,
  ownerClerkId: string,
  mailboxId: Id<"mailboxes">
): Promise<number> {
  const row = await ctx.db
    .query("userDraftCounters")
    .withIndex("by_owner_mailbox", (q) =>
      q.eq("ownerClerkId", ownerClerkId).eq("mailboxId", mailboxId)
    )
    .first();
  return Math.max(0, row?.count ?? 0);
}

/**
 * Reads single-mailbox unread counts and O(1) outbound queue counters from `mailboxCounters`
 * with bounded index fallback only if counter row does not exist yet.
 */
export async function readSingleMailboxUnreadCounts(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">
): Promise<{
  inbox: number;
  spam: number;
  capped: boolean;
  inboxCapped: boolean;
  spamCapped: boolean;
  outboundPending: number;
  outboundFailed: number;
}> {
  const counter = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailboxId))
    .first();

  if (counter) {
    return {
      inbox: counter.unreadInbox,
      spam: counter.unreadSpam,
      capped: false,
      inboxCapped: false,
      spamCapped: false,
      outboundPending: Math.max(0, counter.outboundPending ?? 0),
      outboundFailed: Math.max(0, counter.outboundFailed ?? 0),
    };
  }

  const scanned = await scanBoundedUnreadCounts(ctx, mailboxId);
  return {
    ...scanned,
    outboundPending: 0,
    outboundFailed: 0,
  };
}
