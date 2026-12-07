/**
 * Authentication and authorization helpers for Convex mutations and queries.
 * Supports both mailboxAccess memberships and implicit domain-owner access
 * so domain owners are never locked out before a Convex users row exists.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";

export type MailboxRole = "owner" | "member" | "readonly";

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
 * Fail-closed extraction of a verified lowercase email from the Clerk JWT identity.
 * Rejects missing or explicitly unverified emails to prevent cross-tenant spoofing.
 */
export function requireVerifiedIdentityEmail(identity: {
  email?: unknown;
  emailVerified?: unknown;
}): string {
  if (
    typeof identity.email !== "string" ||
    identity.email.trim().length === 0 ||
    identity.emailVerified === false
  ) {
    throw new Error("Unauthorized: Verified email claim required");
  }
  return identity.email.trim().toLowerCase();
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
  user: Doc<"users"> | null;
}> {
  const mailbox = await ctx.db.get(mailboxId);
  if (!mailbox) {
    return { allowed: false, role: null, mailbox: null, user: null };
  }

  const domain = await ctx.db.get(mailbox.domainId);
  if (!domain) {
    return { allowed: false, role: null, mailbox: null, user: null };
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
      user,
    };
  }

  if (!user) {
    return { allowed: false, role: null, mailbox, user: null };
  }

  const access = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user_mailbox", (q) =>
      q.eq("userId", user._id).eq("mailboxId", mailboxId)
    )
    .first();

  if (!access) {
    return { allowed: false, role: null, mailbox, user };
  }

  return {
    allowed: hasSufficientRole(access.role, requiredRole),
    role: access.role,
    mailbox,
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

  if (!result.mailbox || !result.role) {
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
    throw new Error("Message not found");
  }

  const result = await resolveMailboxAccess(
    ctx,
    identity.subject,
    message.mailboxId,
    requiredRole
  );

  if (!result.mailbox || !result.role) {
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
    message,
    mailbox: result.mailbox,
    role: result.role,
  };
}

/**
 * Verifies the current user owns a domain.
 * @throws Error if unauthenticated, domain not found, or not owned.
 */
export async function requireDomainOwnership(
  ctx: QueryCtx | MutationCtx,
  domainId: Id<"domains">
) {
  const identity = await requireIdentity(ctx);

  const domain = await ctx.db.get(domainId);
  if (!domain) {
    throw new Error("Domain not found");
  }

  if (domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Must be domain owner");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .first();

  return { identity, user, domain };
}
