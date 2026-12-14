/**
 * Convex mutations for modifying data.
 * All public mutations require authentication, enforce role/ownership checks,
 * maintain O(1) mailbox counters incrementally, and schedule bounded cleanup.
 */

import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { internalMutation, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  requireIdentity,
  requireMailboxAccess,
  requireMessageAccess,
  requireVerifiedIdentityEmail,
} from "./lib/auth";
import {
  applyMessageCounterDelta,
} from "./lib/stats";
import { deleteStorageBlobIfUnreferenced } from "./lib/attachments";
import { createDomainHandler } from "./lib/domains";
import { isDomainSendReady } from "./lib/dkim_shared";
import { createMailboxHandler, removeMailboxHandler } from "./lib/mailboxes";
import {
  acceptMailboxInvitationHandler,
  cancelMailboxInvitationHandler,
  inviteUserToMailboxHandler,
  revokeDomainUserAccessHandler,
} from "./lib/invitations";
import {
  archiveMessageHandler,
  bulkArchiveMessagesHandler,
  bulkDeleteMessagesHandler,
  bulkMarkAsReadHandler,
  bulkRestoreMessagesHandler,
  bulkTrashMessagesHandler,
  bulkUnarchiveMessagesHandler,
  markAsSpamHandler,
  recordSentMessageHandler,
  restoreMessageHandler,
  trashMessageHandler,
  unarchiveMessageHandler,
} from "./lib/messages";
import {
  deleteMessageLabelsForMessage,
  hardenedRemoveLegacyLabelsHandler,
} from "./lib/labels";

export const createDomain = mutation({
  args: {
    name: v.string(),
  },
  handler: async (ctx, args): Promise<Id<"domains">> => {
    return await createDomainHandler(
      ctx,
      { name: args.name },
      internal.dkimActions.generateAndStoreDKIMKeys
    );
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
    return await createMailboxHandler(ctx, args);
  },
});

export const deleteMailbox = mutation({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    // Delete mailbox first, clear matching catch-all, then drain access/stats/queue in
    // bounded batches (messages remain preserved for audit, matching existing semantics).
    await removeMailboxHandler(
      ctx,
      { id: args.mailboxId, deleteMessages: false },
      internal.cleanup.purgeMailboxData
    );
    return { success: true };
  },
});

export const markAsRead = mutation({
  args: {
    messageId: v.id("messages"),
    isRead: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(
      ctx,
      args.messageId,
      "member"
    );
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
    return await archiveMessageHandler(ctx, args);
  },
});

export const unarchiveMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    return await unarchiveMessageHandler(ctx, args);
  },
});

export const trashMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    return await trashMessageHandler(ctx, args);
  },
});

export const restoreMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    return await restoreMessageHandler(ctx, args);
  },
});

export const recordSentMessage = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    providerMessageId: v.string(),
    deliveryReceipt: v.string(),
    attachments: v.optional(
      v.array(
        v.object({
          filename: v.string(),
          contentType: v.string(),
          size: v.number(),
          storageId: v.optional(v.id("_storage")),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    return await recordSentMessageHandler(ctx, args);
  },
});

export const deleteMessage = mutation({
  args: { messageId: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.messageId, "member");

    if (!message.isTrashed) {
      throw new Error("Message must be in trash to delete permanently");
    }

    const storageIdsToCheck = new Set<typeof message.attachments[number]["storageId"]>();
    for (const att of message.attachments ?? []) {
      if (att.storageId) storageIdsToCheck.add(att.storageId);
    }

    const storedRows = await ctx.db
      .query("storedAttachments")
      .withIndex("by_message", (q) => q.eq("messageId", args.messageId))
      .take(50);

    for (const row of storedRows) {
      storageIdsToCheck.add(row.storageId);
      await ctx.db.delete(row._id);
    }

    await deleteMessageLabelsForMessage(ctx, args.messageId);

    await ctx.db.delete(args.messageId);

    for (const sid of storageIdsToCheck) {
      if (sid) {
        await deleteStorageBlobIfUnreferenced(ctx, sid);
      }
    }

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
    return await markAsSpamHandler(ctx, args);
  },
});

export const updateLabels = mutation({
  args: {
    messageId: v.id("messages"),
    labels: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    return await hardenedRemoveLegacyLabelsHandler(ctx, args);
  },
});

export const bulkMarkAsRead = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
    isRead: v.boolean(),
  },
  handler: async (ctx, args) => {
    return await bulkMarkAsReadHandler(ctx, args);
  },
});

export const bulkArchiveMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
  },
  handler: async (ctx, args) => {
    return await bulkArchiveMessagesHandler(ctx, args);
  },
});

export const bulkUnarchiveMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
  },
  handler: async (ctx, args) => {
    return await bulkUnarchiveMessagesHandler(ctx, args);
  },
});

export const bulkTrashMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
  },
  handler: async (ctx, args) => {
    return await bulkTrashMessagesHandler(ctx, args);
  },
});

export const bulkRestoreMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
  },
  handler: async (ctx, args) => {
    return await bulkRestoreMessagesHandler(ctx, args);
  },
});

export const bulkDeleteMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
  },
  handler: async (ctx, args) => {
    return await bulkDeleteMessagesHandler(ctx, args);
  },
});

/**
 * Internal outbound email queue helper (restricted to server-side callers).
 */
export const queueOutboundEmail = internalMutation({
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
    const { identity, user, mailbox, domain } = await requireMailboxAccess(
      ctx,
      args.mailboxId,
      "member"
    );

    if (mailbox.type === "alias") {
      throw new Error("Alias mailboxes cannot send email");
    }
    if (!isDomainSendReady(domain)) {
      throw new Error(
        "Domain must be active and DKIM-verified before sending email"
      );
    }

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
    return await inviteUserToMailboxHandler(ctx, args);
  },
});

/**
 * Cancels (hard-deletes) a pending mailbox invitation owned by the caller's domain.
 */
export const cancelMailboxInvitation = mutation({
  args: {
    invitationId: v.id("mailboxInvitations"),
  },
  handler: async (ctx, args) => {
    return await cancelMailboxInvitationHandler(ctx, args);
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
    return await acceptMailboxInvitationHandler(ctx, args);
  },
});

/**
 * Removes a non-owner user's access across all mailboxes on an owned domain
 * and clears any pending invitations for that user's email on the domain.
 */
export const revokeDomainUserAccess = mutation({
  args: {
    domainId: v.id("domains"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    return await revokeDomainUserAccessHandler(ctx, args);
  },
});
