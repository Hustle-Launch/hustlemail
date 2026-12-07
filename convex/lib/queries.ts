/**
 * Pure testable Convex query handlers wrapped thinly by convex/queries.ts.
 * Enforces authentication, tenant isolation, DKIM private key stripping,
 * O(1)/O(7) counter/stats reads, and bounded N+1 deduplication.
 */

import { QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { hasMailboxAccess } from "./auth";
import {
  MAX_ACCESS_RECORDS,
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  MAX_MEMBERS_PER_MAILBOX,
  MAX_USERS_PER_DOMAIN,
  getRecentUtcDayRange,
  toSafeDomain,
  toSafeMember,
} from "./limits";
import {
  countMailboxUnread,
  getThreadMessages,
  listMailboxMessages,
  listRecentMailboxMessages,
  MessageFolder,
  searchMailboxMessages,
} from "./messages";
import {
  readDomainAnalytics,
  readDomainWeeklyTotal,
  readMailboxWeeklyTotal,
} from "./stats";

export async function listDomainsHandler(
  ctx: QueryCtx,
  args: { sinceDay?: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const { startDay, endDay } = getRecentUtcDayRange(args.sinceDay);

  const domains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
    .take(MAX_DOMAINS);

  return await Promise.all(
    domains.map(async (domain) => {
      const [mailboxes, messagesThisWeek] = await Promise.all([
        ctx.db
          .query("mailboxes")
          .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
          .take(MAX_MAILBOXES_PER_DOMAIN),
        readDomainWeeklyTotal(ctx, domain._id, startDay, endDay),
      ]);

      return {
        ...toSafeDomain(domain),
        mailboxCount: mailboxes.length,
        messagesThisWeek,
      };
    })
  );
}

export async function getDomainHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return null;

  return toSafeDomain(domain);
}

export async function listMailboxesHandler(
  ctx: QueryCtx,
  args: { domainId?: Id<"domains">; sinceDay?: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  // Branch 1: all mailboxes the authenticated user has explicit access to
  if (!args.domainId) {
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .first();
    if (!user) return [];

    const access = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_ACCESS_RECORDS);

    const mailboxDocs = await Promise.all(
      access.map((a) => ctx.db.get(a.mailboxId))
    );

    const domainIds = new Set<Id<"domains">>();
    for (const mb of mailboxDocs) {
      if (mb) domainIds.add(mb.domainId);
    }

    const domainEntries = await Promise.all(
      Array.from(domainIds).map(async (id) => {
        const doc = await ctx.db.get(id);
        return [id, doc ? toSafeDomain(doc) : null] as const;
      })
    );
    const domainMap = new Map(domainEntries);

    const results = [];
    for (let i = 0; i < access.length; i++) {
      const mb = mailboxDocs[i];
      if (!mb) continue;
      const safeDomain = domainMap.get(mb.domainId);
      if (!safeDomain) continue;
      results.push({ ...mb, domain: safeDomain, role: access[i].role });
    }
    return results;
  }

  // Branch 2: mailboxes for a specific domain — must own the domain!
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return [];

  const safeDomain = toSafeDomain(domain);
  const { startDay, endDay } = getRecentUtcDayRange(args.sinceDay);

  const [mailboxes, domainCounters] = await Promise.all([
    ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
      .take(MAX_MAILBOXES_PER_DOMAIN),
    ctx.db
      .query("mailboxCounters")
      .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
      .take(MAX_MAILBOXES_PER_DOMAIN),
  ]);

  const counterMap = new Map(domainCounters.map((c) => [c.mailboxId, c]));

  // Fetch bounded access lists & O(7) weekly totals in parallel
  const [accessLists, weeklyTotals] = await Promise.all([
    Promise.all(
      mailboxes.map((mb) =>
        ctx.db
          .query("mailboxAccess")
          .withIndex("by_mailbox", (q) => q.eq("mailboxId", mb._id))
          .take(MAX_MEMBERS_PER_MAILBOX)
      )
    ),
    Promise.all(
      mailboxes.map((mb) =>
        readMailboxWeeklyTotal(ctx, mb._id, startDay, endDay)
      )
    ),
  ]);

  // Deduplicate user reads across all mailboxes in the domain
  const uniqueUserIds = new Set<Id<"users">>();
  for (const list of accessLists) {
    for (const item of list) {
      if (uniqueUserIds.size >= MAX_USERS_PER_DOMAIN) break;
      uniqueUserIds.add(item.userId);
    }
  }

  const userEntries = await Promise.all(
    Array.from(uniqueUserIds).map(async (id) => {
      const user = await ctx.db.get(id);
      return [id, user] as const;
    })
  );
  const userMap = new Map<Id<"users">, Doc<"users"> | null>(userEntries);

  return mailboxes.map((mailbox, idx) => {
    const counter = counterMap.get(mailbox._id);
    const members = accessLists[idx]
      .map((a) => {
        const user = userMap.get(a.userId);
        return user ? { ...toSafeMember(user), role: a.role } : null;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);

    return {
      ...mailbox,
      domain: safeDomain,
      unreadCount: counter?.unreadInbox ?? 0,
      messagesThisWeek: weeklyTotals[idx],
      members,
    };
  });
}

export async function listMessagesHandler(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    folder?: MessageFolder;
    limit?: number;
    cursor?: number;
  }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  return await listMailboxMessages(ctx, {
    mailboxId: args.mailboxId,
    folder: args.folder ?? "inbox",
    limit: args.limit,
    cursor: args.cursor,
  });
}

export async function getMessageHandler(
  ctx: QueryCtx,
  args: { messageId: Id<"messages"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const message = await ctx.db.get(args.messageId);
  if (!message) return null;

  const allowed = await hasMailboxAccess(
    ctx,
    identity.subject,
    message.mailboxId
  );
  if (!allowed) return null;

  const thread = message.threadId
    ? await getThreadMessages(ctx, message.mailboxId, message.threadId)
    : [];

  return {
    ...message,
    thread,
  };
}

export async function getUnreadCountsHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return { inbox: 0, spam: 0, capped: false };

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return { inbox: 0, spam: 0, capped: false };

  return await countMailboxUnread(ctx, args.mailboxId);
}

export async function searchMessagesHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes">; query: string; limit?: number }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  return await searchMailboxMessages(ctx, args);
}

export async function getAnalyticsHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains">; sinceDay?: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return null;

  return await readDomainAnalytics(ctx, args.domainId, args.sinceDay);
}

export async function listUsersHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return [];

  const mailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MAX_MAILBOXES_PER_DOMAIN);

  const accessPerMailbox = await Promise.all(
    mailboxes.map((mailbox) =>
      ctx.db
        .query("mailboxAccess")
        .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailbox._id))
        .take(MAX_MEMBERS_PER_MAILBOX)
    )
  );

  const userIds = new Set<Id<"users">>();
  const userRoles = new Map<Id<"users">, string>();
  const userMailboxes = new Map<Id<"users">, string[]>();

  for (let i = 0; i < mailboxes.length; i++) {
    const mailbox = mailboxes[i];
    for (const a of accessPerMailbox[i]) {
      if (!userIds.has(a.userId) && userIds.size >= MAX_USERS_PER_DOMAIN) {
        continue;
      }
      userIds.add(a.userId);
      if (!userRoles.has(a.userId) || a.role === "owner") {
        userRoles.set(a.userId, a.role);
      }
      const list = userMailboxes.get(a.userId) ?? [];
      list.push(mailbox.name);
      userMailboxes.set(a.userId, list);
    }
  }

  const users = await Promise.all(
    Array.from(userIds).map(async (id) => {
      const user = await ctx.db.get(id);
      if (!user) return null;
      return {
        ...toSafeMember(user),
        role: userRoles.get(id) ?? "readonly",
        mailboxes: userMailboxes.get(id) ?? [],
      };
    })
  );

  return users.filter((u): u is NonNullable<typeof u> => u !== null);
}

export async function getMessagesByMailboxHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes">; limit?: number }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  return await listRecentMailboxMessages(ctx, args.mailboxId, args.limit);
}
