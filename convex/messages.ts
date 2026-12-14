/**
 * Message-specific queries and mutations.
 * Bounded zero-filter index queries, lossless native pagination,
 * and incremental O(1) counter/daily rollup updates.
 */

import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireMailboxAccess, requireMessageAccess } from "./lib/auth";
import {
  countMailboxUnread,
  getThreadMessages,
  listMailboxMessages,
  listMailboxMessagesPaginated,
  searchMailboxMessages,
} from "./lib/messages";
import {
  applyDailySpamDelta,
  applyMessageCounterDelta,
  recordDailyMessageStat,
} from "./lib/stats";

const filterValidator = v.union(
  v.literal("all"),
  v.literal("unread"),
  v.literal("starred"),
  v.literal("archived"),
  v.literal("spam"),
  v.literal("trash")
);

export const list = query({
  args: {
    mailboxId: v.id("mailboxes"),
    limit: v.optional(v.number()),
    cursor: v.optional(v.number()),
    filter: v.optional(filterValidator),
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    return await listMailboxMessages(ctx, {
      mailboxId: args.mailboxId,
      folder: args.filter ?? "all",
      limit: args.limit,
      cursor: args.cursor,
    });
  },
});

export const listPaginated = query({
  args: {
    mailboxId: v.id("mailboxes"),
    filter: v.optional(filterValidator),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    return await listMailboxMessagesPaginated(ctx, {
      mailboxId: args.mailboxId,
      folder: args.filter ?? "all",
      paginationOpts: args.paginationOpts,
    });
  },
});

export const get = query({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id);
    return message;
  },
});

export const getThread = query({
  args: {
    threadId: v.string(),
    mailboxId: v.id("mailboxes"),
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    return await getThreadMessages(ctx, args.mailboxId, args.threadId);
  },
});

export const search = query({
  args: {
    mailboxId: v.id("mailboxes"),
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    return await searchMailboxMessages(ctx, args);
  },
});

export const create = internalMutation({
  args: {
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    messageId: v.string(),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    from: v.object({
      name: v.optional(v.string()),
      address: v.string(),
    }),
    to: v.array(
      v.object({
        name: v.optional(v.string()),
        address: v.string(),
      })
    ),
    cc: v.optional(
      v.array(
        v.object({
          name: v.optional(v.string()),
          address: v.string(),
        })
      )
    ),
    replyTo: v.optional(
      v.object({
        name: v.optional(v.string()),
        address: v.string(),
      })
    ),
    subject: v.string(),
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    attachments: v.array(
      v.object({
        filename: v.string(),
        contentType: v.string(),
        size: v.number(),
        storageId: v.optional(v.id("_storage")),
        externalUrl: v.optional(v.string()),
      })
    ),
    date: v.number(),
    isSpam: v.boolean(),
    spamScore: v.optional(v.number()),
    spamReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const snippet = (args.bodyText || args.bodyHtml || "")
      .replace(/<[^>]*>/g, "")
      .slice(0, 150)
      .trim();

    // Mailbox-scoped indexed lookup for threading (no full-table scan or cross-tenant link)
    let threadId = args.messageId;
    if (args.inReplyTo) {
      const replyToId = args.inReplyTo;
      const original = await ctx.db
        .query("messages")
        .withIndex("by_mailbox_message_id", (q) =>
          q.eq("mailboxId", args.mailboxId).eq("messageId", replyToId)
        )
        .first();
      if (original?.threadId) {
        threadId = original.threadId;
      }
    }

    const receivedAt = Date.now();
    const newDoc = {
      domainId: args.domainId,
      mailboxId: args.mailboxId,
      messageId: args.messageId,
      inReplyTo: args.inReplyTo,
      references: args.references,
      threadId,
      from: args.from,
      to: args.to,
      cc: args.cc,
      replyTo: args.replyTo,
      subject: args.subject,
      bodyText: args.bodyText,
      bodyHtml: args.bodyHtml,
      snippet,
      attachments: args.attachments,
      labels: [],
      isRead: false,
      isStarred: false,
      isArchived: false,
      isDraft: false,
      isSent: false,
      isSpam: args.isSpam,
      isTrashed: false,
      spamScore: args.spamScore,
      spamReason: args.spamReason,
      date: args.date,
      receivedAt,
      statsRecorded: true,
    };

    const messageId = await ctx.db.insert("messages", newDoc);
    await applyMessageCounterDelta(ctx, null, newDoc);
    await recordDailyMessageStat(ctx, newDoc);

    return messageId;
  },
});

export const markRead = mutation({
  args: {
    id: v.id("messages"),
    isRead: v.boolean(),
  },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id, "member");
    await ctx.db.patch(args.id, { isRead: args.isRead });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isRead: args.isRead,
    });
  },
});

export const toggleStar = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id, "member");
    await ctx.db.patch(args.id, { isStarred: !message.isStarred });
  },
});

export const archive = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id, "member");
    await ctx.db.patch(args.id, { isArchived: true });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isArchived: true,
    });
  },
});

export const trash = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id, "member");
    await ctx.db.patch(args.id, { isTrashed: true });
    await applyMessageCounterDelta(ctx, message, {
      ...message,
      isTrashed: true,
    });
  },
});

export const markSpam = mutation({
  args: { id: v.id("messages") },
  handler: async (ctx, args) => {
    const { message } = await requireMessageAccess(ctx, args.id, "member");
    const updated = { ...message, isSpam: true };
    await ctx.db.patch(args.id, { isSpam: true });
    await applyMessageCounterDelta(ctx, message, updated);
    await applyDailySpamDelta(ctx, message, updated);
  },
});

export const updateLabels = mutation({
  args: {
    id: v.id("messages"),
    labels: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requireMessageAccess(ctx, args.id, "member");
    await ctx.db.patch(args.id, { labels: args.labels });
  },
});

export const unreadCount = query({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    const counts = await countMailboxUnread(ctx, args.mailboxId);
    return counts.inbox;
  },
});
