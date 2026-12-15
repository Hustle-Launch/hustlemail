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
  MAX_USERS_PER_DOMAIN,
  getRecentUtcDayRange,
  stripAuthHeaders,
  toMessageSummary,
  toSafeDomain,
  toSafeMember,
} from "./limits";
import { clampEffectiveSingleAttachmentMax } from "./attachments";
import { findSuppressedRecipientsForDomain } from "./delivery";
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
  readUserDraftCount,
} from "./stats";
import { enrichOwnedDomains } from "./domains";
import { isDomainDkimVerified, isDomainResendVerified } from "./dkim_shared";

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

    type MemberSafeDomain = Omit<
      ReturnType<typeof toSafeDomain<Doc<"domains">>>,
      | "ownerId"
      | "dkimGenerationStartedAt"
      | "dkimRotationLastPreparedAt"
      | "pendingDkimSelector"
      | "pendingDkimPublicKey"
      | "pendingDkimCreatedAt"
      | "dnsVerificationAttempts"
      | "dnsLastCheckedAt"
      | "dnsNextCheckAt"
      | "lastManualVerifyAt"
      | "dnsLastError"
      | "dnsLastChecks"
      | "resendDomainId"
      | "resendRegion"
      | "resendRawStatus"
      | "resendReturnPath"
      | "resendRecords"
      | "resendSyncedAt"
      | "resendLastVerifiedAt"
      | "resendVerifyAttempts"
      | "resendNextCheckAt"
      | "resendLastSyncAttemptAt"
      | "resendLastError"
      | "lastTestEmailSentAt"
      | "lastTestEmailMode"
    > & {
      resendVerified: boolean;
    };
    const toMemberSafeDomain = (doc: Doc<"domains">): MemberSafeDomain => {
      const {
        ownerId: _ownerId,
        dkimGenerationStartedAt: _dkimGenerationStartedAt,
        dkimRotationLastPreparedAt: _dkimRotationLastPreparedAt,
        pendingDkimSelector: _pendingDkimSelector,
        pendingDkimPublicKey: _pendingDkimPublicKey,
        pendingDkimCreatedAt: _pendingDkimCreatedAt,
        dnsVerificationAttempts: _dnsVerificationAttempts,
        dnsLastCheckedAt: _dnsLastCheckedAt,
        dnsNextCheckAt: _dnsNextCheckAt,
        lastManualVerifyAt: _lastManualVerifyAt,
        dnsLastError: _dnsLastError,
        dnsLastChecks: _dnsLastChecks,
        resendDomainId: _resendDomainId,
        resendRegion: _resendRegion,
        resendRawStatus: _resendRawStatus,
        resendReturnPath: _resendReturnPath,
        resendRecords: _resendRecords,
        resendSyncedAt: _resendSyncedAt,
        resendLastVerifiedAt: _resendLastVerifiedAt,
        resendVerifyAttempts: _resendVerifyAttempts,
        resendNextCheckAt: _resendNextCheckAt,
        resendLastSyncAttemptAt: _resendLastSyncAttemptAt,
        resendLastError: _resendLastError,
        lastTestEmailSentAt: _lastTestEmailSentAt,
        lastTestEmailMode: _lastTestEmailMode,
        ...memberSafe
      } = toSafeDomain(doc);
      return {
        ...memberSafe,
        resendVerified: isDomainResendVerified(doc),
      };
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
  args: { mailboxId: string; recipients?: string[] }
): Promise<{
  allowed: boolean;
  role: MailboxRole | null;
  address: string | null;
  type: "personal" | "shared" | "alias" | null;
  domainId?: Id<"domains">;
  dkimVerified?: boolean;
  dkimSelector?: string;
  resendVerified?: boolean;
  maxAttachmentSize?: number;
  suppressedRecipients?: string[];
  reason?: "unauthorized" | "alias" | "domain_inactive" | "dkim_unverified";
}> {
  const denied = (
    reason:
      | "unauthorized"
      | "alias"
      | "domain_inactive"
      | "dkim_unverified" = "unauthorized"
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
  if (!isDomainDkimVerified(access.domain)) {
    return {
      allowed: false,
      role: access.role,
      address: null,
      type: access.mailbox.type,
      domainId: access.domain._id,
      dkimVerified: false,
      reason: "dkim_unverified",
    };
  }

  // Only check workspace suppressions AFTER full RBAC + non-alias + active + DKIM-verified checks pass
  const suppressedRecipients =
    args.recipients && args.recipients.length > 0
      ? await findSuppressedRecipientsForDomain(
          ctx,
          access.domain._id,
          args.recipients
        )
      : [];

  return {
    allowed: true,
    role: access.role,
    address: `${access.mailbox.name}@${access.domain.name}`,
    type: access.mailbox.type,
    domainId: access.domain._id,
    dkimVerified: true,
    dkimSelector: access.domain.dkimSelector,
    resendVerified: isDomainResendVerified(access.domain),
    maxAttachmentSize: clampEffectiveSingleAttachmentMax(
      access.domain.config?.maxAttachmentSize
    ),
    suppressedRecipients,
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

  // Compose quote path skips thread fetch and downloadPath generation, while STILL stripping
  // raw storageId, externalUrl, authHeaders, and internal hidden-BCC tracking fields.
  if (!includeThread) {
    const safePrimary = stripAuthHeaders(message, {
      includeDownloadPath: false,
    });
    return {
      ...safePrimary,
      thread: [],
      mailboxRole: access.role,
      mailboxAddress,
    };
  }

  const safePrimary = stripAuthHeaders(message, {
    includeDownloadPath: true,
  });

  const rawThread = message.threadId
    ? await getThreadMessages(ctx, message.mailboxId, message.threadId)
    : [];

  // Apply newest-first cumulative body budget, omit duplicate primary body, strip storageId/externalUrl,
  // and emit per-message auth-scoped downloadPath (`/api/attachments/<msg._id>/<index>`). Zero public URLs!
  const budgetedThread = applyThreadBodyBudget(rawThread, {
    primaryMessage: message,
    deduplicatePrimaryId: message._id,
    includeDownloadPath: true,
  });

  return {
    ...safePrimary,
    thread: budgetedThread,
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
    draftCount: 0,
    outboundPending: 0,
    outboundFailed: 0,
  };
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return empty;

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    args.mailboxId
  );
  if (!access.allowed || !access.role || !access.mailbox) return empty;

  const [counts, draftCount] = await Promise.all([
    countMailboxUnread(ctx, args.mailboxId),
    access.role !== "readonly" && access.mailbox.type !== "alias"
      ? readUserDraftCount(ctx, identity.subject, args.mailboxId)
      : Promise.resolve(0),
  ]);

  return {
    ...counts,
    draftCount,
  };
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
