/**
 * Convex mutations for modifying data.
 * All public mutations require authentication, enforce role/ownership checks,
 * maintain O(1) mailbox counters incrementally, and schedule bounded cleanup.
 */

import { v } from "convex/values";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  requireDomainOwnership,
  requireIdentity,
  requireMailboxAccess,
  requireMessageAccess,
  requireVerifiedIdentityEmail,
} from "./lib/auth";
import {
  applyDailySpamDelta,
  applyMessageCounterDelta,
  initMailboxCounter,
} from "./lib/stats";

function generateSelector(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let result = "hustlemail";
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const createDomain = mutation({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const normalizedName = args.name.trim().toLowerCase();

    const existing = await ctx.db
      .query("domains")
      .withIndex("by_name", (q) => q.eq("name", normalizedName))
      .first();

    if (existing) {
      throw new Error("Domain already registered");
    }

    const dkimSelector = generateSelector();

    return await ctx.db.insert("domains", {
      name: normalizedName,
      ownerId: identity.subject,
      status: "pending",
      dkimSelector,
      dkimPublicKey: "pending",
      dkimPrivateKey: "pending",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: `v=DMARC1; p=none; rua=mailto:dmarc@${normalizedName}`,
      config: {
        spamThreshold: 0.7,
        largeFileStrategy: "bounce",
        maxAttachmentSize: 25 * 1024 * 1024,
      },
      createdAt: Date.now(),
    });
  },
});

export const verifyDomain = mutation({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    await requireDomainOwnership(ctx, args.domainId);

    await ctx.db.patch(args.domainId, {
      status: "active",
      verifiedAt: Date.now(),
    });

    return { success: true };
  },
});

export const createMailbox = mutation({
  args: {
    domainId: v.id("domains"),
    name: v.string(),
    displayName: v.optional(v.string()),
    type: v.union(
      v.literal("personal"),
      v.literal("shared"),
      v.literal("alias")
    ),
    forwardTo: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const { user } = await requireDomainOwnership(ctx, args.domainId);

    const existing = await ctx.db
      .query("mailboxes")
      .withIndex("by_domain_name", (q) =>
        q.eq("domainId", args.domainId).eq("name", args.name)
      )
      .first();

    if (existing) {
      throw new Error("Mailbox already exists");
    }

    const mailboxId = await ctx.db.insert("mailboxes", {
      domainId: args.domainId,
      name: args.name,
      displayName: args.displayName,
      type: args.type,
      forwardTo: args.forwardTo,
      createdAt: Date.now(),
    });

    await initMailboxCounter(ctx, mailboxId, args.domainId);

    if (user) {
      await ctx.db.insert("mailboxAccess", {
        userId: user._id,
        mailboxId,
        role: "owner",
        createdAt: Date.now(),
      });
    }

    return mailboxId;
  },
});

export const deleteMailbox = mutation({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);

    const mailbox = await ctx.db.get(args.mailboxId);
    if (!mailbox) throw new Error("Mailbox not found");

    const domain = await ctx.db.get(mailbox.domainId);
    if (!domain || domain.ownerId !== identity.subject) {
      throw new Error("Not authorized");
    }

    // Delete mailbox first, then drain access/stats/queue in bounded batches
    // (messages remain preserved for audit, matching existing semantics).
    await ctx.db.delete(args.mailboxId);
    await ctx.scheduler.runAfter(0, internal.cleanup.purgeMailboxData, {
      mailboxId: args.mailboxId,
      deleteMessages: false,
    });

    return { success: true };
  },
});

export const markAsRead = mutation({
  args: {
    messageId: v.id("messages"),
    isRead: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId);
    await ctx.db.patch(args.messageId, { isRead: args.isRead });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isRead: args.isRead,
    });
    return { success: true };
  },
});

export const toggleStar = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");
    await ctx.db.patch(args.messageId, { isStarred: !message.isStarred });
    return { success: true, isStarred: !message.isStarred };
  },
});

export const archiveMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");
    await ctx.db.patch(args.messageId, { isArchived: true });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isArchived: true,
    });
    return { success: true };
  },
});

export const trashMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");
    await ctx.db.patch(args.messageId, { isTrashed: true });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isTrashed: true,
    });
    return { success: true };
  },
});

export const deleteMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");

    if (!message.isTrashed) {
      throw new Error("Message must be in trash to delete permanently");
    }

    await ctx.db.delete(args.messageId);
    await applyMessageCounterDelta(ctx, message, null);
    return { success: true };
  },
});

export const markAsSpam = mutation({
  args: {
    messageId: v.id("messages"),
    isSpam: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");
    const updated = { ...message, isSpam: args.isSpam };
    await ctx.db.patch(args.messageId, { isSpam: args.isSpam });
    await applyMessageCounterDelta(ctx, message, updated);
    await applyDailySpamDelta(ctx, message, updated);
    return { success: true };
  },
});

export const updateLabels = mutation({
  args: {
    messageId: v.id("messages"),
    labels: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMessageAccess(ctx, args.messageId, "member");
    await ctx.db.patch(args.messageId, { labels: args.labels });
    return { success: true };
  },
});

export const queueOutboundEmail = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    attachments: v.optional(
      v.array(
        v.object({
          filename: v.string(),
          contentType: v.string(),
          storageId: v.id("_storage"),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const { identity, user, mailbox } = await requireMailboxAccess(
      ctx,
      args.mailboxId,
      "member"
    );

    let senderUserId = user?._id;
    if (!senderUserId) {
      const verifiedEmail =
        typeof identity.email === "string" &&
        identity.email.trim().length > 0 &&
        identity.emailVerified !== false
          ? identity.email.trim().toLowerCase()
          : `${identity.subject}@users.hustlemail.local`;
      senderUserId = await ctx.db.insert("users", {
        clerkId: identity.subject,
        email: verifiedEmail,
        name:
          typeof identity.name === "string" && identity.name.length > 0
            ? identity.name
            : "User",
        createdAt: Date.now(),
      });
    }

    return await ctx.db.insert("outboundQueue", {
      domainId: mailbox.domainId,
      mailboxId: args.mailboxId,
      userId: senderUserId,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      subject: args.subject,
      bodyText: args.bodyText,
      bodyHtml: args.bodyHtml,
      attachments: args.attachments ?? [],
      status: "pending",
      createdAt: Date.now(),
    });
  },
});

export const syncUser = mutation({
  args: {
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    avatarUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (args.clerkId !== identity.subject) {
      throw new Error("Unauthorized: Cannot sync another user");
    }

    const verifiedEmail = requireVerifiedIdentityEmail(identity);
    const normalizedEmail = args.email.trim().toLowerCase();
    if (normalizedEmail !== verifiedEmail) {
      throw new Error("Unauthorized: Email must match authenticated user");
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: verifiedEmail,
        name: args.name,
        avatarUrl: args.avatarUrl,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: verifiedEmail,
      name: args.name,
      avatarUrl: args.avatarUrl,
      createdAt: Date.now(),
    });
  },
});

/**
 * Creates a pending consent-based mailbox invitation without querying global users
 * or immediately injecting into another tenant's mailboxAccess (prevents cross-tenant
 * user enumeration and unconsented mailbox injection).
 */
export const inviteUserToMailbox = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    email: v.string(),
    role: v.union(v.literal("member"), v.literal("readonly")),
  },
  handler: async (ctx, args) => {
    const { identity, mailbox } = await requireMailboxAccess(
      ctx,
      args.mailboxId,
      "owner"
    );

    const normalizedEmail = args.email.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      throw new Error("Valid email address required");
    }

    const existingInvite = await ctx.db
      .query("mailboxInvitations")
      .withIndex("by_mailbox_email", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("email", normalizedEmail)
      )
      .first();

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
  },
});

/**
 * Explicit consent acceptance of a pending mailbox invitation by the invited user.
 * Requires a JWT-verified email matching the invitation email.
 */
export const acceptMailboxInvitation = mutation({
  args: {
    invitationId: v.id("mailboxInvitations"),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const verifiedEmail = requireVerifiedIdentityEmail(identity);

    const invitation = await ctx.db.get(args.invitationId);
    if (!invitation || invitation.status !== "pending") {
      throw new Error("Invitation not found or already accepted");
    }

    if (invitation.email !== verifiedEmail) {
      throw new Error("Unauthorized: Invitation email does not match user");
    }

    const [domain, mailbox] = await Promise.all([
      ctx.db.get(invitation.domainId),
      ctx.db.get(invitation.mailboxId),
    ]);
    if (!domain || !mailbox) {
      throw new Error("Invitation target mailbox no longer exists");
    }

    let user = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .first();

    if (!user) {
      const userId = await ctx.db.insert("users", {
        clerkId: identity.subject,
        email: verifiedEmail,
        name:
          typeof identity.name === "string" && identity.name.length > 0
            ? identity.name
            : verifiedEmail.split("@")[0],
        createdAt: Date.now(),
      });
      user = await ctx.db.get(userId);
    }

    if (!user) throw new Error("Failed to resolve user");

    const existingAccess = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_user_mailbox", (q) =>
        q.eq("userId", user!._id).eq("mailboxId", invitation.mailboxId)
      )
      .first();

    if (existingAccess) {
      await ctx.db.patch(existingAccess._id, { role: invitation.role });
    } else {
      await ctx.db.insert("mailboxAccess", {
        userId: user._id,
        mailboxId: invitation.mailboxId,
        role: invitation.role,
        createdAt: Date.now(),
      });
    }

    await ctx.db.patch(invitation._id, { status: "accepted" });
    return { success: true, mailboxId: invitation.mailboxId };
  },
});

/**
 * Internal mutation for updating DKIM keys (callable only from internal dkimActions).
 */
export const updateDomainDKIM = internalMutation({
  args: {
    domainId: v.id("domains"),
    selector: v.string(),
    publicKey: v.string(),
    encryptedPrivateKey: v.string(),
  },
  handler: async (ctx, args) => {
    const domain = await ctx.db.get(args.domainId);
    if (!domain) {
      throw new Error("Domain not found");
    }

    await ctx.db.patch(args.domainId, {
      dkimSelector: args.selector,
      dkimPublicKey: args.publicKey,
      dkimPrivateKey: args.encryptedPrivateKey,
    });
  },
});
