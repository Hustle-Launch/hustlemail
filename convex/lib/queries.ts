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
  MAX_ACTIVATION_ADDED_ROWS,
  MAX_ACTIVATION_EVENTS_PER_ACTION,
  MAX_ACTIVATION_MILESTONE_ROWS,
  MAX_ACTIVATION_RECENT_EVENTS,
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  MAX_MEMBERS_PER_MAILBOX,
  MAX_SECURITY_SPAM_LIST,
  MAX_USERS_PER_DOMAIN,
  getRecentUtcDayRange,
  resolveActivationWindow,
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
import {
  ACTIVATION_CTA_ACTIONS,
  ACTIVATION_EVENT_NAMES,
  ACTIVATION_EVENT_SURFACES,
  ACTIVATION_MILESTONE_ACTIONS,
  ACTIVATION_MILESTONE_STAGES,
  enrichOwnedDomains,
  type ActivationEventName,
  type ActivationEventSurface,
  type ActivationMilestoneStage,
} from "./domains";
import {
  isDomainDkimVerified,
  isDomainResendVerified,
  isDomainSendReady,
} from "./dkim_shared";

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

interface SafeParsedActivationDetails {
  mode?: "custom" | "fallback";
  source?: "sync" | "manual_verify" | "scheduled_verify";
  firstTime?: boolean;
  fromFallback?: boolean;
}

function parseSafeActivationDetails(raw: string): SafeParsedActivationDetails {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: SafeParsedActivationDetails = {};
    if (parsed.mode === "custom" || parsed.mode === "fallback") {
      out.mode = parsed.mode;
    } else if (
      parsed.testEmailMode === "custom" ||
      parsed.testEmailMode === "fallback"
    ) {
      out.mode = parsed.testEmailMode;
    }
    if (
      parsed.source === "sync" ||
      parsed.source === "manual_verify" ||
      parsed.source === "scheduled_verify"
    ) {
      out.source = parsed.source;
    }
    if (typeof parsed.firstTime === "boolean") {
      out.firstTime = parsed.firstTime;
    }
    if (typeof parsed.fromFallback === "boolean") {
      out.fromFallback = parsed.fromFallback;
    }
    return out;
  } catch {
    return {};
  }
}

export interface ActivationFunnelRecentEvent {
  kind: "cta" | "milestone";
  action: string;
  event: string;
  surface: ActivationEventSurface | null;
  createdAt: number;
  mode?: "custom" | "fallback";
  source?: "sync" | "manual_verify" | "scheduled_verify";
  fromFallback?: boolean;
}

export interface DomainActivationFunnelResult {
  domainId: Id<"domains">;
  domainName: string;
  isSuspended: boolean;
  mailboxCount: number;
  writableMailboxCount: number;
  stages: {
    domainAdded: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    domainVerified: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    resendVerified: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    testEmailSent: {
      completed: boolean;
      customCompleted: boolean;
      fallbackCompleted: boolean;
      mode: "custom" | "fallback" | "none";
      completedAt: number | null;
      loggedCount: number;
    };
  };
  activity: {
    sinceDay: string;
    windowDays: number;
    totalEvents: number;
    totalCtaClicks: number;
    totalMilestones: number;
    truncated: boolean;
    byEvent: Array<{
      event: ActivationEventName;
      count: number;
      lastAt: number | null;
    }>;
    bySurface: Array<{
      surface: ActivationEventSurface;
      count: number;
      lastAt: number | null;
    }>;
    recentEvents: ActivationFunnelRecentEvent[];
  };
}

/**
 * Owner-only, strictly bounded activation funnel & `activation:*` `activityLog` read-out
 * for a single owned domain on `/dashboard/analytics`.
 *
 * Performance, Security & Privacy Invariants:
 * - Uniform `null` on unauthenticated, malformed (>128 chars or non-domain ID), missing, or
 *   unowned `domainId` BEFORE any child table reads (zero cross-tenant existence oracle).
 * - Zero `domains.by_owner` scan (avoids duplicate reads & cross-domain reactive invalidation;
 *   account-wide funnel counts derive client-side from already-subscribed `domains:listBasic`).
 * - Scans ONLY the 22 pruned allowlisted `activation:*` actions (4 milestones + 18 valid CTA
 *   pairs) via `by_domain_action` with tight per-action caps (1/10/10/25/25 + 1 probe <= 518
 *   tiny rows), slicing before counting and setting `truncated` truthfully.
 * - Zero PII: projects only allowlisted enums/booleans from `details`, never returning raw
 *   `details`, `activityLog._id`, `userId`, `ipAddress`, `userAgent`, `ownerId`, or `resendDomainId`.
 */
export async function getActivationFunnelHandler(
  ctx: QueryCtx,
  args: { domainId: string; sinceDay?: string },
  nowMs: number = Date.now()
): Promise<DomainActivationFunnelResult | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const trimmed = typeof args.domainId === "string" ? args.domainId.trim() : "";
  if (!trimmed || trimmed.length > 128) return null;

  const normalizedId = ctx.db.normalizeId("domains", trimmed);
  if (!normalizedId) return null;

  const domain = await ctx.db.get(normalizedId);
  if (!domain || domain.ownerId !== identity.subject) return null;

  const { sinceDay, windowStartMs, windowDays } = resolveActivationWindow(
    args.sinceDay,
    nowMs
  );

  const milestoneCapFor = (stage: ActivationMilestoneStage): number => {
    if (stage === "domain_added") return MAX_ACTIVATION_ADDED_ROWS;
    if (stage === "test_email_sent") return MAX_ACTIVATION_EVENTS_PER_ACTION;
    return MAX_ACTIVATION_MILESTONE_ROWS;
  };

  const [mailboxes, milestoneBuckets, ctaBuckets] = await Promise.all([
    ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
      .take(MAX_MAILBOXES_PER_DOMAIN),
    Promise.all(
      ACTIVATION_MILESTONE_STAGES.map(async (stage) => {
        const cap = milestoneCapFor(stage);
        const action = ACTIVATION_MILESTONE_ACTIONS[stage];
        const rows = await ctx.db
          .query("activityLog")
          .withIndex("by_domain_action", (q) =>
            q
              .eq("domainId", domain._id)
              .eq("action", action)
              .gte("createdAt", windowStartMs)
          )
          .order("desc")
          .take(cap + 1);
        const truncated = rows.length > cap;
        const bounded = truncated ? rows.slice(0, cap) : rows;
        return { stage, action, rows: bounded, truncated };
      })
    ),
    Promise.all(
      ACTIVATION_CTA_ACTIONS.map(async (entry) => {
        const cap = MAX_ACTIVATION_EVENTS_PER_ACTION;
        const rows = await ctx.db
          .query("activityLog")
          .withIndex("by_domain_action", (q) =>
            q
              .eq("domainId", domain._id)
              .eq("action", entry.action)
              .gte("createdAt", windowStartMs)
          )
          .order("desc")
          .take(cap + 1);
        const truncated = rows.length > cap;
        const bounded = truncated ? rows.slice(0, cap) : rows;
        return { ...entry, rows: bounded, truncated };
      })
    ),
  ]);

  let truncated = false;
  let totalMilestones = 0;
  let totalCtaClicks = 0;

  const milestoneCountByStage = new Map<ActivationMilestoneStage, number>();
  const milestoneLastAtByStage = new Map<
    ActivationMilestoneStage,
    number | null
  >();
  const allProjectedEvents: ActivationFunnelRecentEvent[] = [];

  for (const bucket of milestoneBuckets) {
    if (bucket.truncated) truncated = true;
    totalMilestones += bucket.rows.length;
    milestoneCountByStage.set(bucket.stage, bucket.rows.length);
    milestoneLastAtByStage.set(
      bucket.stage,
      bucket.rows.length > 0 ? bucket.rows[0].createdAt : null
    );
    for (const row of bucket.rows) {
      const parsed = parseSafeActivationDetails(row.details);
      allProjectedEvents.push({
        kind: "milestone",
        action: bucket.action,
        event: bucket.stage,
        surface: null,
        createdAt: row.createdAt,
        ...(parsed.mode ? { mode: parsed.mode } : {}),
        ...(parsed.source ? { source: parsed.source } : {}),
        ...(parsed.fromFallback !== undefined
          ? { fromFallback: parsed.fromFallback }
          : {}),
      });
    }
  }

  const eventStats = new Map<
    ActivationEventName,
    { count: number; lastAt: number | null }
  >(ACTIVATION_EVENT_NAMES.map((event) => [event, { count: 0, lastAt: null }]));
  const surfaceStats = new Map<
    ActivationEventSurface,
    { count: number; lastAt: number | null }
  >(
    ACTIVATION_EVENT_SURFACES.map((surface) => [
      surface,
      { count: 0, lastAt: null },
    ])
  );

  for (const bucket of ctaBuckets) {
    if (bucket.truncated) truncated = true;
    if (bucket.rows.length === 0) continue;

    totalCtaClicks += bucket.rows.length;
    const latestAt = bucket.rows[0].createdAt;

    const evStat = eventStats.get(bucket.event)!;
    evStat.count += bucket.rows.length;
    if (evStat.lastAt === null || latestAt > evStat.lastAt) {
      evStat.lastAt = latestAt;
    }

    const surfStat = surfaceStats.get(bucket.surface)!;
    surfStat.count += bucket.rows.length;
    if (surfStat.lastAt === null || latestAt > surfStat.lastAt) {
      surfStat.lastAt = latestAt;
    }

    for (const row of bucket.rows) {
      const parsed = parseSafeActivationDetails(row.details);
      allProjectedEvents.push({
        kind: "cta",
        action: bucket.action,
        event: bucket.event,
        surface: bucket.surface,
        createdAt: row.createdAt,
        ...(parsed.mode ? { mode: parsed.mode } : {}),
      });
    }
  }

  allProjectedEvents.sort(
    (a, b) => b.createdAt - a.createdAt || b.action.localeCompare(a.action)
  );
  const recentEvents = allProjectedEvents.slice(0, MAX_ACTIVATION_RECENT_EVENTS);

  const isSuspended = domain.status === "suspended";
  const sendReady = !isSuspended && isDomainSendReady(domain);
  const resendVerified = sendReady && isDomainResendVerified(domain);
  const hasConfirmedTestStamp =
    sendReady &&
    typeof domain.lastTestEmailSentAt === "number" &&
    Number.isFinite(domain.lastTestEmailSentAt) &&
    domain.lastTestEmailSentAt > 0 &&
    (domain.lastTestEmailMode === "custom" ||
      domain.lastTestEmailMode === "fallback");
  const testMode: "custom" | "fallback" | "none" = hasConfirmedTestStamp
    ? domain.lastTestEmailMode!
    : "none";
  const customCompleted = resendVerified && testMode === "custom";
  const fallbackCompleted = hasConfirmedTestStamp && testMode === "fallback";
  const writableMailboxCount = mailboxes.filter(
    (mb) => mb.type !== "alias"
  ).length;

  return {
    domainId: domain._id,
    domainName: domain.name,
    isSuspended,
    mailboxCount: mailboxes.length,
    writableMailboxCount,
    stages: {
      domainAdded: {
        completed: true,
        completedAt:
          typeof domain.createdAt === "number" && domain.createdAt > 0
            ? domain.createdAt
            : (milestoneLastAtByStage.get("domain_added") ?? null),
        loggedCount: milestoneCountByStage.get("domain_added") ?? 0,
      },
      domainVerified: {
        completed: sendReady,
        completedAt: sendReady
          ? (domain.verifiedAt ??
            milestoneLastAtByStage.get("domain_verified") ??
            null)
          : null,
        loggedCount: milestoneCountByStage.get("domain_verified") ?? 0,
      },
      resendVerified: {
        completed: resendVerified,
        completedAt: resendVerified
          ? (domain.resendLastVerifiedAt ??
            milestoneLastAtByStage.get("resend_verified") ??
            null)
          : null,
        loggedCount: milestoneCountByStage.get("resend_verified") ?? 0,
      },
      testEmailSent: {
        completed: customCompleted,
        customCompleted,
        fallbackCompleted,
        mode: testMode,
        completedAt: hasConfirmedTestStamp
          ? domain.lastTestEmailSentAt!
          : null,
        loggedCount: milestoneCountByStage.get("test_email_sent") ?? 0,
      },
    },
    activity: {
      sinceDay,
      windowDays,
      totalEvents: totalMilestones + totalCtaClicks,
      totalCtaClicks,
      totalMilestones,
      truncated,
      byEvent: ACTIVATION_EVENT_NAMES.map((event) => ({
        event,
        count: eventStats.get(event)!.count,
        lastAt: eventStats.get(event)!.lastAt,
      })),
      bySurface: ACTIVATION_EVENT_SURFACES.map((surface) => ({
        surface,
        count: surfaceStats.get(surface)!.count,
        lastAt: surfaceStats.get(surface)!.lastAt,
      })),
      recentEvents,
    },
  };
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
