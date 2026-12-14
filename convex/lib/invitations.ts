/**
 * Pure, testable consent-based mailbox invitation and domain-user revocation handlers.
 * Enforces anti-enumeration (never queries global `users` on invite), uniform Unauthorized
 * errors (closing invitation-ID and users-ID existence oracles), zero-filter status composite
 * indexes (`by_domain_status`, `by_email_status`), write caps (`MAX_INVITATIONS_PER_DOMAIN`,
 * `MAX_MEMBERS_PER_MAILBOX`), and explicit field allowlists (never exposing `invitedByClerkId`,
 * `ownerId`, or `dkimPrivateKey`).
 */

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import {
  ensureCurrentUser,
  getVerifiedIdentityEmail,
  requireDomainOwnership,
  requireIdentity,
  requireVerifiedIdentityEmail,
} from "./auth";
import {
  MAX_ACCESS_RECORDS,
  MAX_INVITATIONS_PER_DOMAIN,
  MAX_MAILBOXES_PER_DOMAIN,
  MAX_MEMBERS_PER_MAILBOX,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";

const DUPLICATE_ACCESS_CLEANUP_LIMIT = 10;

export async function inviteUserToMailboxHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    email: string;
    role: "member" | "readonly";
  }
) {
  const identity = await requireIdentity(ctx);
  const mailbox = await ctx.db.get(args.mailboxId);
  if (!mailbox) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }

  const domain = await ctx.db.get(mailbox.domainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }

  const normalizedEmail =
    typeof args.email === "string" ? args.email.trim().toLowerCase() : "";
  if (!isValidEmailAddress(normalizedEmail)) {
    throw new Error("Valid email address required");
  }

  const callerEmail = getVerifiedIdentityEmail(identity);
  if (callerEmail && normalizedEmail === callerEmail) {
    throw new Error("You already own this domain");
  }

  const existingInvite = await ctx.db
    .query("mailboxInvitations")
    .withIndex("by_mailbox_email", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("email", normalizedEmail)
    )
    .first();

  // Updating an already-pending invite's role succeeds even when at the pending cap
  if (existingInvite && existingInvite.status === "pending") {
    await ctx.db.patch(existingInvite._id, {
      role: args.role,
      invitedByClerkId: identity.subject,
      createdAt: Date.now(),
    });
    return { success: true, invitationId: existingInvite._id, pending: true };
  }

  // Enforce pending invitation cap for both new invites and accepted -> pending re-opens
  const pendingInvites = await ctx.db
    .query("mailboxInvitations")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", mailbox.domainId).eq("status", "pending")
    )
    .take(MAX_INVITATIONS_PER_DOMAIN);

  if (pendingInvites.length >= MAX_INVITATIONS_PER_DOMAIN) {
    throw new Error(
      `Invitation limit reached (max ${MAX_INVITATIONS_PER_DOMAIN} pending invitations per domain)`
    );
  }

  if (existingInvite) {
    await ctx.db.patch(existingInvite._id, {
      role: args.role,
      status: "pending",
      invitedByClerkId: identity.subject,
      createdAt: Date.now(),
    });
    return { success: true, invitationId: existingInvite._id, pending: true };
  }

  const invitationId = await ctx.db.insert("mailboxInvitations", {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    email: normalizedEmail,
    role: args.role,
    invitedByClerkId: identity.subject,
    status: "pending",
    createdAt: Date.now(),
  });

  return { success: true, invitationId, pending: true };
}

export async function cancelMailboxInvitationHandler(
  ctx: MutationCtx,
  args: { invitationId: Id<"mailboxInvitations"> }
) {
  const identity = await requireIdentity(ctx);
  const invitation = await ctx.db.get(args.invitationId);
  if (!invitation) {
    throw new Error("Unauthorized: Invitation not found or access denied");
  }

  const domain = await ctx.db.get(invitation.domainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Invitation not found or access denied");
  }

  if (invitation.status !== "pending") {
    throw new Error("Invitation is no longer pending");
  }

  await ctx.db.delete(invitation._id);
  return { success: true };
}

export async function acceptMailboxInvitationHandler(
  ctx: MutationCtx,
  args: { invitationId: Id<"mailboxInvitations"> }
) {
  const identity = await requireIdentity(ctx);
  const verifiedEmail = requireVerifiedIdentityEmail(identity);

  const invitation = await ctx.db.get(args.invitationId);
  // Uniform error closes cross-tenant invitation-ID existence & status oracles
  if (
    !invitation ||
    invitation.status !== "pending" ||
    invitation.email !== verifiedEmail
  ) {
    throw new Error("Unauthorized: Invitation not found or access denied");
  }

  const [domain, mailbox] = await Promise.all([
    ctx.db.get(invitation.domainId),
    ctx.db.get(invitation.mailboxId),
  ]);
  if (!domain || !mailbox || mailbox.domainId !== invitation.domainId) {
    throw new Error("Invitation target mailbox no longer exists");
  }

  const user = await ensureCurrentUser(ctx, identity);

  const existingAccess = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user_mailbox", (q) =>
      q.eq("userId", user._id).eq("mailboxId", invitation.mailboxId)
    )
    .first();

  if (domain.ownerId === identity.subject) {
    // Domain owner always retains owner privileges; never insert/downgrade to non-owner role
    if (existingAccess && existingAccess.role !== "owner") {
      await ctx.db.patch(existingAccess._id, { role: "owner" });
    }
  } else if (existingAccess) {
    if (existingAccess.role !== "owner") {
      await ctx.db.patch(existingAccess._id, { role: invitation.role });
    }
  } else {
    const currentMembers = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_mailbox", (q) => q.eq("mailboxId", invitation.mailboxId))
      .take(MAX_MEMBERS_PER_MAILBOX);

    if (currentMembers.length >= MAX_MEMBERS_PER_MAILBOX) {
      throw new Error(
        `Mailbox member limit reached (max ${MAX_MEMBERS_PER_MAILBOX} members per mailbox)`
      );
    }

    await ctx.db.insert("mailboxAccess", {
      userId: user._id,
      mailboxId: invitation.mailboxId,
      role: invitation.role,
      createdAt: Date.now(),
    });
  }

  await ctx.db.patch(invitation._id, { status: "accepted" });
  return { success: true, mailboxId: invitation.mailboxId };
}

export async function listDomainInvitationsHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains"> }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== identity.subject) return [];

  const [invitations, mailboxes] = await Promise.all([
    ctx.db
      .query("mailboxInvitations")
      .withIndex("by_domain_status", (q) =>
        q.eq("domainId", domain._id).eq("status", "pending")
      )
      .order("desc")
      .take(MAX_INVITATIONS_PER_DOMAIN),
    ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
      .take(MAX_MAILBOXES_PER_DOMAIN),
  ]);

  const mailboxMap = new Map(mailboxes.map((mb) => [mb._id, mb]));

  // Explicit field allowlist (omits invitedByClerkId) and skips orphaned mailboxes
  const results = [];
  for (const inv of invitations) {
    if (inv.status !== "pending") continue;
    const mailbox = mailboxMap.get(inv.mailboxId);
    if (!mailbox) continue;
    results.push({
      _id: inv._id,
      domainId: inv.domainId,
      mailboxId: inv.mailboxId,
      mailboxName: mailbox.name,
      email: inv.email,
      role: inv.role,
      createdAt: inv.createdAt,
    });
  }
  return results;
}

export async function listMyInvitationsHandler(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const verifiedEmail = getVerifiedIdentityEmail(identity);
  if (!verifiedEmail) return [];

  const invitations = await ctx.db
    .query("mailboxInvitations")
    .withIndex("by_email_status", (q) =>
      q.eq("email", verifiedEmail).eq("status", "pending")
    )
    .order("desc")
    .take(MAX_ACCESS_RECORDS);

  const uniqueMailboxIds = new Set<Id<"mailboxes">>();
  const uniqueDomainIds = new Set<Id<"domains">>();
  for (const inv of invitations) {
    if (inv.status !== "pending") continue;
    uniqueMailboxIds.add(inv.mailboxId);
    uniqueDomainIds.add(inv.domainId);
  }

  const [mailboxEntries, domainEntries] = await Promise.all([
    Promise.all(
      Array.from(uniqueMailboxIds).map(async (id) => {
        const doc = await ctx.db.get(id);
        return [id, doc] as const;
      })
    ),
    Promise.all(
      Array.from(uniqueDomainIds).map(async (id) => {
        const doc = await ctx.db.get(id);
        return [id, doc] as const;
      })
    ),
  ]);

  const mailboxMap = new Map<Id<"mailboxes">, Doc<"mailboxes"> | null>(
    mailboxEntries
  );
  const domainMap = new Map<Id<"domains">, Doc<"domains"> | null>(domainEntries);

  // Explicit field allowlist: never exposes invitedByClerkId, ownerId, or dkimPrivateKey
  const results = [];
  for (const inv of invitations) {
    if (inv.status !== "pending") continue;
    const mailbox = mailboxMap.get(inv.mailboxId);
    const domain = domainMap.get(inv.domainId);
    if (!mailbox || !domain || mailbox.domainId !== domain._id) continue;
    results.push({
      _id: inv._id,
      domainId: domain._id,
      domainName: domain.name,
      mailboxId: mailbox._id,
      mailboxName: mailbox.name,
      email: inv.email,
      role: inv.role,
      createdAt: inv.createdAt,
    });
  }

  return results;
}

export async function revokeDomainUserAccessHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    userId: Id<"users">;
  }
) {
  const { domain } = await requireDomainOwnership(ctx, args.domainId);

  const targetUser = await ctx.db.get(args.userId);
  if (!targetUser) {
    // Idempotent no-op matches valid non-member to close cross-tenant users-ID existence oracle
    return { removedCount: 0, cancelledInvites: 0 };
  }

  if (targetUser.clerkId === domain.ownerId) {
    throw new Error("Cannot remove the domain owner");
  }

  const [mailboxes, pendingInvites] = await Promise.all([
    ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
      .take(MAX_MAILBOXES_PER_DOMAIN),
    ctx.db
      .query("mailboxInvitations")
      .withIndex("by_domain_status", (q) =>
        q.eq("domainId", args.domainId).eq("status", "pending")
      )
      .take(MAX_INVITATIONS_PER_DOMAIN),
  ]);

  const accessBatches = await Promise.all(
    mailboxes.map((mb) =>
      ctx.db
        .query("mailboxAccess")
        .withIndex("by_user_mailbox", (q) =>
          q.eq("userId", args.userId).eq("mailboxId", mb._id)
        )
        .take(DUPLICATE_ACCESS_CLEANUP_LIMIT)
    )
  );

  let removedCount = 0;
  for (const batch of accessBatches) {
    for (const row of batch) {
      await ctx.db.delete(row._id);
      removedCount++;
    }
  }

  // Only clear pending invitations if this user actually held domain membership
  // (prevents any theoretical foreign userId -> email correlation via cancelledInvites).
  let cancelledInvites = 0;
  if (removedCount > 0) {
    const targetEmail = targetUser.email.trim().toLowerCase();
    for (const inv of pendingInvites) {
      if (inv.status === "pending" && inv.email === targetEmail) {
        await ctx.db.delete(inv._id);
        cancelledInvites++;
      }
    }
  }

  return { removedCount, cancelledInvites };
}
