/**
 * Message-specific queries and mutations.
 * Bounded zero-filter index queries, lossless native pagination,
 * authHeaders stripping, guarded folder transitions, and idempotent inbound creation.
 */

import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireMailboxAccess, requireMessageAccess } from "./lib/auth";
import { stripAuthHeaders } from "./lib/limits";
import {
  applyThreadBodyBudget,
  archiveMessageHandler,
  countMailboxUnread,
  createInboundMessageHandler,
  getThreadMessages,
  listMailboxMessages,
  listMailboxMessagesPaginated,
  markAsSpamHandler,
  searchMailboxMessages,
} from "./lib/messages";
import { applyMessageCounterDelta } from "./lib/stats";

const filterValidator = v.union(
  v.literal("all"),
  v.literal("unread"),
  v.literal("starred"),
  v.literal("archived"),
  v.literal("spam"),
  v.literal("trash")
);

const searchFolderFilterValidator = v.union(
  v.literal("exclude"),
  v.literal("only"),
  v.literal("all")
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
    return stripAuthHeaders(message, { includeDownloadPath: true });
  },
});

export const getThread = query({
  args: {
    threadId: v.string(),
    mailboxId: v.id("mailboxes"),
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId);
    const thread = await getThreadMessages(ctx, args.mailboxId, args.threadId);
    return applyThreadBodyBudget(thread, { includeDownloadPath: true });
  },
});

export const search = query({
  args: {
    mailboxId: v.id("mailboxes"),
    query: v.string(),
    limit: v.optional(v.number()),
    trashFilter: v.optional(searchFolderFilterValidator),
    spamFilter: v.optional(searchFolderFilterValidator),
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
    providerMessageId: v.optional(v.string()),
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
        skippedReason: v.optional(v.string()),
      })
    ),
    date: v.number(),
    isSpam: v.boolean(),
    spamScore: v.optional(v.number()),
    spamReason: v.optional(v.string()),
    spfResult: v.optional(v.string()),
    dkimResult: v.optional(v.string()),
    authHeaders: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await createInboundMessageHandler(ctx, args);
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
    await archiveMessageHandler(ctx, { messageId: args.id });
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
    await markAsSpamHandler(ctx, { messageId: args.id, isSpam: true });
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
