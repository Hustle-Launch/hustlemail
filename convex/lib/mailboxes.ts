/**
 * Pure, testable mailbox validation, creation, update, deletion, and access-control handlers.
 * Enforces domain-owner authentication, uniform Unauthorized errors (no existence oracles),
 * RFC 5321/5322 safe local-part & forwarding email validation, self-forwarding prevention,
 * bounded per-domain/per-mailbox limits, O(1) counter initialization, and catch-all cleanup.
 */

import type { FunctionReference } from "convex/server";
import { MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import {
  ensureCurrentUser,
  MailboxRole,
  requireDomainOwnership,
  requireIdentity,
} from "./auth";
import { MAX_MAILBOXES_PER_DOMAIN, MAX_MEMBERS_PER_MAILBOX } from "./limits";
import { initMailboxCounter } from "./stats";

const MAILBOX_LOCAL_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const STRICT_EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export const MAX_DISPLAY_NAME_LEN = 100;
export const MAX_FORWARD_RECIPIENTS = 10;
export const MAX_FORWARD_EMAIL_LEN = 254;
const DUPLICATE_ACCESS_CLEANUP_LIMIT = 10;

export function isValidEmailAddress(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const clean = raw.trim().toLowerCase();
  if (
    !clean ||
    clean.length > MAX_FORWARD_EMAIL_LEN ||
    CONTROL_CHAR_RE.test(clean) ||
    !STRICT_EMAIL_RE.test(clean)
  ) {
    return false;
  }
  const atIdx = clean.indexOf("@");
  if (atIdx <= 0) return false;
  const local = clean.slice(0, atIdx);
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  return true;
}

export function normalizeAndValidateMailboxName(raw: string): string {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    !normalized ||
    normalized.includes("..") ||
    !MAILBOX_LOCAL_RE.test(normalized)
  ) {
    throw new Error(
      "Invalid mailbox name: use letters, numbers, dots, hyphens, or underscores without consecutive dots"
    );
  }
  return normalized;
}

export function normalizeDisplayName(raw?: string): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_DISPLAY_NAME_LEN || CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error(
      `Invalid display name (max ${MAX_DISPLAY_NAME_LEN} characters)`
    );
  }
  return trimmed;
}

export function normalizeForwardTo(
  raw?: string[],
  selfAddress?: string
): string[] | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > MAX_FORWARD_RECIPIENTS) {
    throw new Error(
      `Too many forwarding addresses (max ${MAX_FORWARD_RECIPIENTS})`
    );
  }
  const normalizedSelf = selfAddress?.trim().toLowerCase();
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const addr of raw) {
    const clean = typeof addr === "string" ? addr.trim().toLowerCase() : "";
    if (!isValidEmailAddress(clean)) {
      throw new Error("Invalid forwarding email address");
    }
    if (normalizedSelf && clean === normalizedSelf) {
      throw new Error("Mailbox cannot forward to itself");
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }
  return normalized;
}

/**
 * Loads a mailbox and verifies the authenticated caller owns its parent domain.
 * Throws a uniform Unauthorized error for missing or unowned mailboxes/domains
 * so callers cannot probe foreign mailbox IDs.
 */
async function requireOwnedMailbox(
  ctx: MutationCtx,
  mailboxId: Id<"mailboxes">
): Promise<{
  identity: Awaited<ReturnType<typeof requireIdentity>>;
  mailbox: Doc<"mailboxes">;
  domain: Doc<"domains">;
}> {
  const identity = await requireIdentity(ctx);
  const mailbox = await ctx.db.get(mailboxId);
  if (!mailbox) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }

  const domain = await ctx.db.get(mailbox.domainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }

  return { identity, mailbox, domain };
}

export async function createMailboxHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    name: string;
    displayName?: string;
    type: "personal" | "shared" | "alias";
    forwardTo?: string[];
  }
) {
  const { identity, user, domain } = await requireDomainOwnership(
    ctx,
    args.domainId
  );

  const normalizedName = normalizeAndValidateMailboxName(args.name);
  const selfAddress = `${normalizedName}@${domain.name}`;
  const displayName = normalizeDisplayName(args.displayName);
  const parsedForwardTo = normalizeForwardTo(args.forwardTo, selfAddress);

  if (args.type === "alias" && (!parsedForwardTo || parsedForwardTo.length === 0)) {
    throw new Error(
      "Alias mailboxes require at least one forwarding email address"
    );
  }

  const storedForwardTo =
    parsedForwardTo && parsedForwardTo.length > 0 ? parsedForwardTo : undefined;

  const existingMailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MAX_MAILBOXES_PER_DOMAIN);

  if (existingMailboxes.length >= MAX_MAILBOXES_PER_DOMAIN) {
    throw new Error(
      `Mailbox limit reached (max ${MAX_MAILBOXES_PER_DOMAIN} mailboxes per domain)`
    );
  }

  const existing = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain_name", (q) =>
      q.eq("domainId", args.domainId).eq("name", normalizedName)
    )
    .first();

  if (existing) {
    throw new Error(`Mailbox ${normalizedName} already exists`);
  }

  const mailboxId = await ctx.db.insert("mailboxes", {
    domainId: args.domainId,
    name: normalizedName,
    displayName,
    type: args.type,
    forwardTo: storedForwardTo,
    createdAt: Date.now(),
  });

  await initMailboxCounter(ctx, mailboxId, args.domainId);

  // Ensure newly signed-up domain owners get an owner mailboxAccess record
  // so webmail (`mailboxes:listForUser`) immediately lists created mailboxes.
  const ownerUser = user ?? (await ensureCurrentUser(ctx, identity));
  await ctx.db.insert("mailboxAccess", {
    mailboxId,
    userId: ownerUser._id,
    role: "owner",
    createdAt: Date.now(),
  });

  return mailboxId;
}

export async function updateMailboxHandler(
  ctx: MutationCtx,
  args: {
    id: Id<"mailboxes">;
    displayName?: string;
    type?: "personal" | "shared" | "alias";
    forwardTo?: string[];
  }
) {
  const { mailbox, domain } = await requireOwnedMailbox(ctx, args.id);
  const selfAddress = `${mailbox.name}@${domain.name}`;

  const effectiveType = args.type ?? mailbox.type;
  const parsedForwardTo =
    args.forwardTo !== undefined
      ? normalizeForwardTo(args.forwardTo, selfAddress)
      : undefined;
  const effectiveForwardTo =
    args.forwardTo !== undefined ? parsedForwardTo : mailbox.forwardTo;

  if (
    effectiveType === "alias" &&
    (!effectiveForwardTo || effectiveForwardTo.length === 0)
  ) {
    throw new Error(
      "Alias mailboxes require at least one forwarding email address"
    );
  }

  const patch: Partial<{
    displayName: string | undefined;
    type: "personal" | "shared" | "alias";
    forwardTo: string[] | undefined;
  }> = {};

  if (args.displayName !== undefined) {
    patch.displayName = normalizeDisplayName(args.displayName);
  }
  if (args.type !== undefined) {
    patch.type = args.type;
  }
  if (args.forwardTo !== undefined) {
    patch.forwardTo =
      parsedForwardTo && parsedForwardTo.length > 0
        ? parsedForwardTo
        : undefined;
  }

  await ctx.db.patch(args.id, patch);
}

export async function removeMailboxHandler(
  ctx: MutationCtx,
  args: { id: Id<"mailboxes">; deleteMessages: boolean },
  purgeRef: FunctionReference<
    "mutation",
    "internal",
    { mailboxId: Id<"mailboxes">; deleteMessages: boolean }
  >
) {
  const { mailbox, domain } = await requireOwnedMailbox(ctx, args.id);

  // Clear domain catch-all if it pointed at this mailbox so settings never retain a dangling target
  if (domain.config?.catchAllMailbox === mailbox.name) {
    await ctx.db.patch(domain._id, {
      config: {
        ...domain.config,
        catchAllMailbox: undefined,
      },
    });
  }

  await ctx.db.delete(args.id);
  await ctx.scheduler.runAfter(0, purgeRef, {
    mailboxId: args.id,
    deleteMessages: args.deleteMessages,
  });
}

export async function grantMailboxAccessHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    userId: Id<"users">;
    role: MailboxRole;
  }
) {
  const { mailbox, domain } = await requireOwnedMailbox(ctx, args.mailboxId);

  const targetUser = await ctx.db.get(args.userId);
  if (!targetUser) {
    // Uniform error matches non-member error to prevent cross-tenant users-ID existence oracles
    throw new Error(
      "Unauthorized: Use mailbox invitations to onboard users outside this domain"
    );
  }

  const isDomainOwner = targetUser.clerkId === domain.ownerId;
  if (isDomainOwner && args.role !== "owner") {
    throw new Error("Cannot change the domain owner's role");
  }

  const existing = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user_mailbox", (q) =>
      q.eq("userId", args.userId).eq("mailboxId", args.mailboxId)
    )
    .first();

  if (existing) {
    await ctx.db.patch(existing._id, { role: args.role });
    return existing._id;
  }

  // Only allow granting additional mailbox access to existing members of the same domain
  // (or the domain owner); external users must join via consent-based invitations.
  if (!isDomainOwner) {
    const domainMailboxes = await ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", mailbox.domainId))
      .take(MAX_MAILBOXES_PER_DOMAIN);

    const memberships = await Promise.all(
      domainMailboxes.map((mb) =>
        ctx.db
          .query("mailboxAccess")
          .withIndex("by_user_mailbox", (q) =>
            q.eq("userId", args.userId).eq("mailboxId", mb._id)
          )
          .first()
      )
    );

    if (!memberships.some(Boolean)) {
      throw new Error(
        "Unauthorized: Use mailbox invitations to onboard users outside this domain"
      );
    }
  }

  // Align write cap with read cap (MAX_MEMBERS_PER_MAILBOX) so members are never silently hidden
  const currentMembers = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MAX_MEMBERS_PER_MAILBOX);

  if (currentMembers.length >= MAX_MEMBERS_PER_MAILBOX) {
    throw new Error(
      `Mailbox member limit reached (max ${MAX_MEMBERS_PER_MAILBOX} members per mailbox)`
    );
  }

  return await ctx.db.insert("mailboxAccess", {
    mailboxId: args.mailboxId,
    userId: args.userId,
    role: args.role,
    createdAt: Date.now(),
  });
}

export async function revokeMailboxAccessHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    userId: Id<"users">;
  }
) {
  const { domain } = await requireOwnedMailbox(ctx, args.mailboxId);

  const targetUser = await ctx.db.get(args.userId);
  if (targetUser && targetUser.clerkId === domain.ownerId) {
    throw new Error("Cannot remove the domain owner");
  }

  // Delete all matching rows (up to 10) to eliminate any historical duplicate remnants
  const accessRows = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user_mailbox", (q) =>
      q.eq("userId", args.userId).eq("mailboxId", args.mailboxId)
    )
    .take(DUPLICATE_ACCESS_CLEANUP_LIMIT);

  for (const row of accessRows) {
    await ctx.db.delete(row._id);
  }
}
