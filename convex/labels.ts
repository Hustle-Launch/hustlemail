/**
 * Public Convex queries and mutations for mailbox-scoped custom webmail labels.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/labels.ts`.
 */

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  applyLabelToMessageHandler,
  bulkApplyLabelToMessagesHandler,
  bulkRemoveLabelFromMessagesHandler,
  createLabelHandler,
  getLabelHandler,
  listLabelsByMailboxHandler,
  listMessagesByLabelHandler,
  removeLabelFromMessageHandler,
  removeLabelHandler,
  renameLabelHandler,
} from "./lib/labels";

const labelColorValidator = v.union(
  v.literal("indigo"),
  v.literal("blue"),
  v.literal("emerald"),
  v.literal("amber"),
  v.literal("rose"),
  v.literal("purple"),
  v.literal("cyan"),
  v.literal("zinc")
);

export const listByMailbox = query({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    return await listLabelsByMailboxHandler(ctx, args);
  },
});

export const get = query({
  args: {
    mailboxId: v.id("mailboxes"),
    labelId: v.string(),
  },
  handler: async (ctx, args) => {
    return await getLabelHandler(ctx, args);
  },
});

export const listMessages = query({
  args: {
    mailboxId: v.id("mailboxes"),
    labelId: v.string(),
    limit: v.optional(v.number()),
    cursor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await listMessagesByLabelHandler(ctx, args);
  },
});

export const create = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    name: v.string(),
    color: labelColorValidator,
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await createLabelHandler(ctx, args);
  },
});

export const rename = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    labelId: v.id("labels"),
    name: v.string(),
    color: v.optional(labelColorValidator),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await renameLabelHandler(ctx, args);
  },
});

export const remove = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    labelId: v.id("labels"),
  },
  handler: async (
    ctx,
    args
  ): Promise<{ success: true; updatedRules: number }> => {
    return await removeLabelHandler(ctx, args, internal.cleanup.purgeLabelData);
  },
});

export const applyToMessage = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageId: v.id("messages"),
    labelId: v.id("labels"),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await applyLabelToMessageHandler(ctx, args);
  },
});

export const removeFromMessage = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageId: v.id("messages"),
    labelId: v.id("labels"),
  },
  handler: async (ctx, args) => {
    return await removeLabelFromMessageHandler(ctx, args);
  },
});

export const bulkApplyToMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
    labelId: v.id("labels"),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await bulkApplyLabelToMessagesHandler(ctx, args);
  },
});

export const bulkRemoveFromMessages = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    messageIds: v.array(v.id("messages")),
    labelId: v.id("labels"),
  },
  handler: async (ctx, args) => {
    return await bulkRemoveLabelFromMessagesHandler(ctx, args);
  },
});
