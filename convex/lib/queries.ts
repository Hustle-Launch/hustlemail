/**
 * Pure testable Convex query handlers wrapped thinly by convex/queries.ts.
 * Enforces authentication, tenant isolation, DKIM private key stripping,
 * O(1)/O(7) counter/stats reads, and bounded N+1 deduplication.
 */

import { QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { hasMailboxAccess, MailboxRole, resolveMailboxAccess } from "./auth";
import {
  MAX_ACCESS_RECORDS,
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  MAX_MEMBERS_PER_MAILBOX,
  MAX_SECURITY_SPAM_LIST,
  MAX_STORAGE_URLS_PER_QUERY,
  MAX_USERS_PER_DOMAIN,
  getRecentUtcDayRange,
  stripAuthHeaders,
  toMessageSummary,
  toSafeDomain,
  toSafeMember,
} from "./limits";
import {
  applyThreadBodyBudget,
  countMailboxUnread,
  getThreadMessages,
  listMailboxMessages,
  listRecentMailboxMessages,
  MessageFolder,
  SearchFolderFilter,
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

  // Branch 1: all mailboxes the authenticated user can access (owned domains + explicit mailboxAccess)
  if (!args.domainId) {
    const [ownedDomains, user] = await Promise.all([
      ctx.db
        .query("domains")
        .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
        .take(MAX_DOMAINS),
      ctx.db
        .query("users")
        .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
        .first(),
    ]);

    type MemberSafeDomain = Omit<ReturnType<typeof toSafeDomain<Doc<"domains">>>, "ownerId">;
    const toMemberSafeDomain = (doc: Doc<"domains">): MemberSafeDomain => {
      const { ownerId: _ownerId, ...memberSafe } = toSafeDomain(doc);
      return memberSafe;
    };

    const byMailboxId = new Map<
      Id<"mailboxes">,
      Doc<"mailboxes"> & { domain: MemberSafeDomain; role: MailboxRole }
    >();
    const ownedDomainIds = new Set<Id<"domains">>();

    // Budget owned-domain mailbox reads sequentially so worst-case reads stay <= MAX_ACCESS_RECORDS
    for (const domain of ownedDomains) {
      ownedDomainIds.add(domain._id);
      const remaining = MAX_ACCESS_RECORDS - byMailboxId.size;
      if (remaining <= 0) break;

      const ownedMailboxes = await ctx.db
        .query("mailboxes")
        .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
        .take(Math.min(MAX_MAILBOXES_PER_DOMAIN, remaining));

      const safeDomain = toMemberSafeDomain(domain);
      for (const mb of ownedMailboxes) {
        byMailboxId.set(mb._id, { ...mb, domain: safeDomain, role: "owner" });
      }
    }

    if (user) {
      const access = await ctx.db
        .query("mailboxAccess")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .take(MAX_ACCESS_RECORDS);

      // Deduplicate mailboxAccess rows and compute highest role per mailbox
      const accessRoleByMailbox = new Map<Id<"mailboxes">, MailboxRole>();
      for (const item of access) {
        accessRoleByMailbox.set(
          item.mailboxId,
          higherRole(accessRoleByMailbox.get(item.mailboxId), item.role)
        );
      }

      const missingMailboxIds: Id<"mailboxes">[] = [];
      for (const mbId of accessRoleByMailbox.keys()) {
        if (byMailboxId.has(mbId)) continue;
        if (byMailboxId.size + missingMailboxIds.length >= MAX_ACCESS_RECORDS) {
          break;
        }
        missingMailboxIds.push(mbId);
      }

      if (missingMailboxIds.length > 0) {
        const mailboxDocs = await Promise.all(
          missingMailboxIds.map((id) => ctx.db.get(id))
        );

        const extraDomainIds = new Set<Id<"domains">>();
        for (const mb of mailboxDocs) {
          if (mb) extraDomainIds.add(mb.domainId);
        }

        const domainEntries = await Promise.all(
          Array.from(extraDomainIds).map(async (id) => {
            const doc = await ctx.db.get(id);
            return [id, doc] as const;
          })
        );
        const domainMap = new Map<Id<"domains">, Doc<"domains"> | null>(
          domainEntries
        );

        for (const mb of mailboxDocs) {
          if (!mb) continue;
          const domainDoc = domainMap.get(mb.domainId);
          if (!domainDoc) continue;
          const isOwned =
            ownedDomainIds.has(mb.domainId) ||
            domainDoc.ownerId === identity.subject;
          const effectiveRole: MailboxRole = isOwned
            ? "owner"
            : (accessRoleByMailbox.get(mb._id) ?? "readonly");
          byMailboxId.set(mb._id, {
            ...mb,
            domain: toMemberSafeDomain(domainDoc),
            role: effectiveRole,
          });
        }
      }
    }

    // Deterministic ordering: non-alias mailboxes first, then domain name, then mailbox name
    return Array.from(byMailboxId.values()).sort((a, b) => {
      const aAlias = a.type === "alias" ? 1 : 0;
      const bAlias = b.type === "alias" ? 1 : 0;
      if (aAlias !== bAlias) return aAlias - bAlias;
      const domCmp = a.domain.name.localeCompare(b.domain.name);
      if (domCmp !== 0) return domCmp;
      return a.name.localeCompare(b.name);
    });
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

export async function getWritableMailboxForSendHandler(
  ctx: QueryCtx,
  args: { mailboxId: string }
): Promise<{
  allowed: boolean;
  role: MailboxRole | null;
  address: string | null;
  type: "personal" | "shared" | "alias" | null;
  reason?: "unauthorized" | "alias" | "domain_inactive";
}> {
  const denied = (
    reason: "unauthorized" | "alias" | "domain_inactive" = "unauthorized"
  ) => ({
    allowed: false as const,
    role: null,
    address: null,
    type: null,
    reason,
  });

  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return denied("unauthorized");

  const trimmed =
    typeof args.mailboxId === "string" ? args.mailboxId.trim() : "";
  if (!trimmed) return denied("unauthorized");

  const normalizedId = ctx.db.normalizeId("mailboxes", trimmed);
  if (!normalizedId) return denied("unauthorized");

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    normalizedId,
    "member"
  );
  if (!access.allowed || !access.role || !access.mailbox || !access.domain) {
    return denied("unauthorized");
  }
  if (access.mailbox.type === "alias") {
    return {
      allowed: false,
      role: access.role,
      address: null,
      type: access.mailbox.type,
      reason: "alias",
    };
  }
  if (access.domain.status !== "active") {
    return {
      allowed: false,
      role: access.role,
      address: null,
      type: access.mailbox.type,
      reason: "domain_inactive",
    };
  }

  return {
    allowed: true,
    role: access.role,
    address: `${access.mailbox.name}@${access.domain.name}`,
    type: access.mailbox.type,
  };
}

export async function getMessageHandler(
  ctx: QueryCtx,
  args: { messageId: string; includeThread?: boolean }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const trimmed =
    typeof args.messageId === "string" ? args.messageId.trim() : "";
  if (!trimmed) return null;

  const normalizedId = ctx.db.normalizeId("messages", trimmed);
  if (!normalizedId) return null;

  const message = await ctx.db.get(normalizedId);
  if (!message) return null;

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    message.mailboxId
  );
  if (!access.allowed || !access.role || !access.mailbox || !access.domain) {
    return null;
  }

  const mailboxAddress = `${access.mailbox.name}@${access.domain.name}`;
  const includeThread = args.includeThread !== false;
  const safePrimary = stripAuthHeaders(message);

  // Compose quote path skips thread fetch and attachment storage URL resolution
  if (!includeThread) {
    return {
      ...safePrimary,
      attachments: safePrimary.attachments ?? [],
      thread: [],
      mailboxRole: access.role,
      mailboxAddress,
    };
  }

  const rawThread = message.threadId
    ? await getThreadMessages(ctx, message.mailboxId, message.threadId)
    : [];

  // Apply newest-first cumulative body budget and omit duplicate primary message body
  const budgetedThread = applyThreadBodyBudget(rawThread, {
    primaryMessage: message,
    deduplicatePrimaryId: message._id,
  });

  // Deduplicate & cap Convex storage download URLs ONLY after mailbox access passes.
  // Reserve primary message attachments first, then traverse thread newest-to-oldest.
  const uniqueStorageIds = new Set<Id<"_storage">>();
  for (const att of message.attachments ?? []) {
    if (uniqueStorageIds.size >= MAX_STORAGE_URLS_PER_QUERY) break;
    if (att.storageId) uniqueStorageIds.add(att.storageId);
  }
  for (
    let i = budgetedThread.length - 1;
    i >= 0 && uniqueStorageIds.size < MAX_STORAGE_URLS_PER_QUERY;
    i--
  ) {
    for (const att of budgetedThread[i].attachments ?? []) {
      if (uniqueStorageIds.size >= MAX_STORAGE_URLS_PER_QUERY) break;
      if (att.storageId) uniqueStorageIds.add(att.storageId);
    }
  }

  const storageUrlMap = new Map<Id<"_storage">, string | null>();
  if (uniqueStorageIds.size > 0 && ctx.storage?.getUrl) {
    const entries = await Promise.all(
      Array.from(uniqueStorageIds).map(async (sid) => {
        try {
          const url = await ctx.storage.getUrl(sid);
          return [sid, url] as const;
        } catch {
          return [sid, null] as const;
        }
      })
    );
    for (const [sid, url] of entries) {
      storageUrlMap.set(sid, url);
    }
  }

  const enrichAttachments = (
    attachments: Doc<"messages">["attachments"] | undefined
  ) =>
    (attachments ?? []).map((att) => {
      const downloadUrl = att.storageId
        ? (storageUrlMap.get(att.storageId) ?? undefined)
        : undefined;
      return downloadUrl ? { ...att, downloadUrl } : att;
    });

  return {
    ...safePrimary,
    attachments: enrichAttachments(safePrimary.attachments),
    thread: budgetedThread.map((threadMsg) => ({
      ...threadMsg,
      attachments: enrichAttachments(threadMsg.attachments),
    })),
    mailboxRole: access.role,
    mailboxAddress,
  };
}

export async function getUnreadCountsHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes"> }
) {
  const empty = {
    inbox: 0,
    spam: 0,
    capped: false,
    inboxCapped: false,
    spamCapped: false,
  };
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return empty;

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return empty;

  return await countMailboxUnread(ctx, args.mailboxId);
}

export async function searchMessagesHandler(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    query: string;
    limit?: number;
    trashFilter?: SearchFolderFilter;
    spamFilter?: SearchFolderFilter;
  }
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

/**
 * Bounded owner-scoped security overview for `/dashboard/security`.
 * Strips `dkimPrivateKey`, reads O(7) `domainDailyStats`, and fetches up to
 * MAX_SECURITY_SPAM_LIST (10) non-trashed spam summaries via zero-filter `by_domain_spam`.
 */
export async function getDomainSecuritySummaryHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains">; sinceDay?: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return null;

  const [analytics, recentSpamRows] = await Promise.all([
    readDomainAnalytics(ctx, args.domainId, args.sinceDay),
    ctx.db
      .query("messages")
      .withIndex("by_domain_spam", (q) =>
        q
          .eq("domainId", args.domainId)
          .eq("isSpam", true)
          .eq("isTrashed", false)
      )
      .order("desc")
      .take(MAX_SECURITY_SPAM_LIST),
  ]);

  return {
    domain: toSafeDomain(domain),
    analytics,
    recentBlocked: recentSpamRows.map(toMessageSummary),
  };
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
