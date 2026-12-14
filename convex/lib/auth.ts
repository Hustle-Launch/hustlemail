/**
 * Authentication and authorization helpers for Convex mutations and queries.
 * Supports both mailboxAccess memberships and implicit domain-owner access
 * so domain owners are never locked out before a Convex users row exists.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import type { UserIdentity } from "convex/server";

export type MailboxRole = "owner" | "member" | "readonly";

const ROLE_RANK: Record<MailboxRole, number> = {
  readonly: 1,
  member: 2,
  owner: 3,
};

function pickHigherRole(a: MailboxRole | null, b: MailboxRole): MailboxRole {
  if (!a) return b;
  return ROLE_RANK[b] > ROLE_RANK[a] ? b : a;
}

function hasSufficientRole(
  actual: MailboxRole,
  required?: MailboxRole
): boolean {
  if (!required || required === "readonly") return true;
  if (required === "owner") return actual === "owner";
  return actual === "owner" || actual === "member";
}

/**
 * Returns the authenticated Clerk identity or throws.
 */
export async function requireIdentity(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthorized: Must be logged in");
  }
  return identity;
}

/**
 * Non-throwing fail-closed extraction of a verified lowercase email from the Clerk JWT identity.
 * Returns `null` when missing or explicitly unverified so read-only queries can degrade safely.
 */
export function getVerifiedIdentityEmail(identity: {
  email?: unknown;
  emailVerified?: unknown;
}): string | null {
  if (
    typeof identity.email !== "string" ||
    identity.email.trim().length === 0 ||
    identity.emailVerified === false
  ) {
    return null;
  }
  return identity.email.trim().toLowerCase();
}

/**
 * Fail-closed extraction of a verified lowercase email from the Clerk JWT identity.
 * Rejects missing or explicitly unverified emails to prevent cross-tenant spoofing.
 */
export function requireVerifiedIdentityEmail(identity: {
  email?: unknown;
  emailVerified?: unknown;
}): string {
  const email = getVerifiedIdentityEmail(identity);
  if (!email) {
    throw new Error("Unauthorized: Verified email claim required");
  }
  return email;
}

/**
 * Gets the current user's Convex user record from Clerk identity.
 * @throws Error if not authenticated or user not found.
 */
export async function requireCurrentUser(ctx: QueryCtx | MutationCtx) {
  const identity = await requireIdentity(ctx);

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .first();

  if (!user) {
    throw new Error("Unauthorized: User not found");
  }

  return user;
}

/**
 * Non-throwing mailbox authorization check.
 * Grants "owner" access if the authenticated user owns the mailbox's parent domain,
 * otherwise checks the mailboxAccess table for the user's Convex record.
 */
export async function resolveMailboxAccess(
  ctx: QueryCtx | MutationCtx,
  clerkId: string,
  mailboxId: Id<"mailboxes">,
  requiredRole?: MailboxRole
): Promise<{
  allowed: boolean;
  role: MailboxRole | null;
  mailbox: Doc<"mailboxes"> | null;
  domain: Doc<"domains"> | null;
  user: Doc<"users"> | null;
}> {
  const mailbox = await ctx.db.get(mailboxId);
  if (!mailbox) {
    return { allowed: false, role: null, mailbox: null, domain: null, user: null };
  }

  const domain = await ctx.db.get(mailbox.domainId);
  if (!domain) {
    return { allowed: false, role: null, mailbox: null, domain: null, user: null };
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
    .first();

  if (domain.ownerId === clerkId) {
    return {
      allowed: hasSufficientRole("owner", requiredRole),
      role: "owner",
      mailbox,
      domain,
      user,
    };
  }

  if (!user) {
    return { allowed: false, role: null, mailbox, domain, user: null };
  }

  // Bounded read aligns with listMailboxesHandler (higherRole across any legacy duplicate rows)
  const accessRows = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user_mailbox", (q) =>
      q.eq("userId", user._id).eq("mailboxId", mailboxId)
    )
    .take(10);

  if (accessRows.length === 0) {
    return { allowed: false, role: null, mailbox, domain, user };
  }

  let effectiveRole: MailboxRole | null = null;
  for (const row of accessRows) {
    effectiveRole = pickHigherRole(effectiveRole, row.role);
  }

  if (!effectiveRole) {
    return { allowed: false, role: null, mailbox, domain, user };
  }

  return {
    allowed: hasSufficientRole(effectiveRole, requiredRole),
    role: effectiveRole,
    mailbox,
    domain,
    user,
  };
}

/**
 * Non-throwing boolean helper for graceful empty-return queries.
 */
export async function hasMailboxAccess(
  ctx: QueryCtx | MutationCtx,
  clerkId: string,
  mailboxId: Id<"mailboxes">,
  requiredRole?: MailboxRole
): Promise<boolean> {
  const result = await resolveMailboxAccess(ctx, clerkId, mailboxId, requiredRole);
  return result.allowed;
}

/**
 * Verifies the current user has access to a mailbox.
 * Authorizes both parent domain owners (as "owner") and explicit mailboxAccess members.
 * @throws Error if unauthenticated or unauthorized.
 */
export async function requireMailboxAccess(
  ctx: QueryCtx | MutationCtx,
  mailboxId: Id<"mailboxes">,
  requiredRole?: MailboxRole
) {
  const identity = await requireIdentity(ctx);
  const result = await resolveMailboxAccess(
    ctx,
    identity.subject,
    mailboxId,
    requiredRole
  );

  if (!result.mailbox || !result.domain || !result.role) {
    throw new Error("Unauthorized: No access to this mailbox");
  }

  if (!result.allowed) {
    if (requiredRole === "owner") {
      throw new Error("Unauthorized: Owner access required");
    }
    throw new Error("Unauthorized: Member access required");
  }

  return {
    identity,
    user: result.user,
    mailbox: result.mailbox,
    domain: result.domain,
    role: result.role,
  };
}

/**
 * Verifies the current user has access to a message via its mailbox.
 * Performs a single user/ownership lookup (no duplicate users query).
 * @throws Error if unauthenticated, message not found, or unauthorized.
 */
export async function requireMessageAccess(
  ctx: QueryCtx | MutationCtx,
  messageId: Id<"messages">,
  requiredRole?: MailboxRole
) {
  const identity = await requireIdentity(ctx);

  const message = await ctx.db.get(messageId);
  if (!message) {
    throw new Error("Unauthorized: Message not found or access denied");
  }

  const result = await resolveMailboxAccess(
    ctx,
    identity.subject,
    message.mailboxId,
    requiredRole
  );

  if (!result.mailbox || !result.domain || !result.role) {
    throw new Error("Unauthorized: Message not found or access denied");
  }

  if (!result.allowed) {
    if (requiredRole === "owner") {
      throw new Error("Unauthorized: Owner access required");
    }
    throw new Error("Unauthorized: Member access required");
  }

  return {
    identity,
    user: result.user,
    message,
    mailbox: result.mailbox,
    domain: result.domain,
    role: result.role,
  };
}

/**
 * Resolves or lazily creates the authenticated user's Convex `users` row inside a mutation.
 * Ensures newly signed-up Clerk users immediately receive owner `mailboxAccess` rows when
 * creating mailboxes, even before an external webhook syncs their profile.
 */
export async function ensureCurrentUser(
  ctx: MutationCtx,
  identity: UserIdentity
): Promise<Doc<"users">> {
  const existing = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .first();

  if (existing) {
    return existing;
  }

  const verifiedEmail =
    typeof identity.email === "string" &&
    identity.email.trim().length > 0 &&
    identity.emailVerified !== false
      ? identity.email.trim().toLowerCase()
      : `${identity.subject}@users.hustlemail.local`;

  const displayName =
    typeof identity.name === "string" && identity.name.trim().length > 0
      ? identity.name.trim()
      : verifiedEmail.split("@")[0] || "User";

  const userId = await ctx.db.insert("users", {
    clerkId: identity.subject,
    email: verifiedEmail,
    name: displayName,
    avatarUrl:
      typeof identity.pictureUrl === "string" && identity.pictureUrl.length > 0
        ? identity.pictureUrl
        : undefined,
    createdAt: Date.now(),
  });

  const created = await ctx.db.get(userId);
  if (!created) {
    throw new Error("Failed to resolve user");
  }
  return created;
}

/**
 * Verifies the current user owns a domain.
 * Throws a uniform Unauthorized error for missing and unowned IDs to prevent
 * cross-tenant domain-ID existence oracles.
 * @throws Error if unauthenticated, domain not found, or not owned.
 */
export async function requireDomainOwnership(
  ctx: QueryCtx | MutationCtx,
  domainId: Id<"domains">
) {
  const identity = await requireIdentity(ctx);

  const domain = await ctx.db.get(domainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .first();

  return { identity, user, domain };
}
