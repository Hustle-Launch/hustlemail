/**
 * Pure testable Convex query handlers wrapped thinly by convex/queries.ts.
 * Enforces authentication, tenant isolation, DKIM private key stripping,
 * O(1)/O(7) counter/stats reads, and bounded N+1 deduplication.
 */

import { QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { hasMailboxAccess, MailboxRole } from "./auth";
import {
  MAX_ACCESS_RECORDS,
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
  readMailboxWeeklyTotal,
} from "./stats";
import { enrichOwnedDomains } from "./domains";

export async function listDomainsHandler(
  ctx: QueryCtx,
  args: { sinceDay?: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  return await enrichOwnedDomains(ctx, identity.subject, args.sinceDay);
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
        if (!doc) return [id, null] as const;
        // Strip both dkimPrivateKey and ownerId (Clerk ID) for non-owner member views
        const { ownerId: _ownerId, ...memberSafeDomain } = toSafeDomain(doc);
        return [id, memberSafeDomain] as const;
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
        if (!user) return null;
        const isDomainOwner = user.clerkId === domain.ownerId;
        return { ...toSafeMember(user), role: a.role, isDomainOwner };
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

const ROLE_RANK: Record<MailboxRole, number> = {
  readonly: 1,
  member: 2,
  owner: 3,
};

function higherRole(a: MailboxRole | undefined, b: MailboxRole): MailboxRole {
  if (!a) return b;
  return ROLE_RANK[b] > ROLE_RANK[a] ? b : a;
}

export async function listUsersHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return [];

  const [ownerUser, mailboxes] = await Promise.all([
    ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", domain.ownerId))
      .first(),
    ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
      .take(MAX_MAILBOXES_PER_DOMAIN),
  ]);

  const accessPerMailbox = await Promise.all(
    mailboxes.map((mailbox) =>
      ctx.db
        .query("mailboxAccess")
        .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailbox._id))
        .take(MAX_MEMBERS_PER_MAILBOX)
    )
  );

  const userIds = new Set<Id<"users">>();
  const userRoles = new Map<Id<"users">, MailboxRole>();
  const userAccessByMailbox = new Map<
    Id<"users">,
    Map<
      Id<"mailboxes">,
      { mailboxId: Id<"mailboxes">; mailboxName: string; role: MailboxRole }
    >
  >();

  // Reserve owner first (if they have a Convex users row) so MAX_USERS_PER_DOMAIN never crowds them out
  if (ownerUser) {
    userIds.add(ownerUser._id);
    userRoles.set(ownerUser._id, "owner");
    userAccessByMailbox.set(ownerUser._id, new Map());
  }

  for (let i = 0; i < mailboxes.length; i++) {
    const mailbox = mailboxes[i];
    for (const a of accessPerMailbox[i]) {
      if (!userIds.has(a.userId) && userIds.size >= MAX_USERS_PER_DOMAIN) {
        continue;
      }
      userIds.add(a.userId);
      userRoles.set(a.userId, higherRole(userRoles.get(a.userId), a.role));

      let mbMap = userAccessByMailbox.get(a.userId);
      if (!mbMap) {
        mbMap = new Map();
        userAccessByMailbox.set(a.userId, mbMap);
      }
      const prevEntry = mbMap.get(mailbox._id);
      mbMap.set(mailbox._id, {
        mailboxId: mailbox._id,
        mailboxName: mailbox.name,
        role: higherRole(prevEntry?.role, a.role),
      });
    }
  }

  const users = await Promise.all(
    Array.from(userIds).map(async (id) => {
      const user =
        ownerUser && ownerUser._id === id ? ownerUser : await ctx.db.get(id);
      if (!user) return null;
      const isDomainOwner = user.clerkId === domain.ownerId;
      const accessEntries = Array.from(
        userAccessByMailbox.get(id)?.values() ?? []
      );
      return {
        ...toSafeMember(user),
        role: isDomainOwner ? ("owner" as const) : (userRoles.get(id) ?? "readonly"),
        isDomainOwner,
        mailboxes: accessEntries.map((entry) => entry.mailboxName),
        mailboxAccess: accessEntries,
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
