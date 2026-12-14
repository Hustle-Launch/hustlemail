/**
 * Convex queries and mutations for private per-user compose drafts.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/drafts.ts`.
 */

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  discardDraftHandler,
  getDraftHandler,
  listDraftsByMailboxHandler,
  saveDraftHandler,
} from "./lib/drafts";

const draftModeValidator = v.union(
  v.literal("new"),
  v.literal("reply"),
  v.literal("replyAll"),
  v.literal("forward")
);

export const save = mutation({
  args: {
    draftId: v.optional(v.id("drafts")),
    mailboxId: v.id("mailboxes"),
    composeKey: v.string(),
    mode: draftModeValidator,
    sourceMessageId: v.optional(v.id("messages")),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    to: v.string(),
    cc: v.string(),
    subject: v.string(),
    bodyHtml: v.string(),
    bodyText: v.string(),
    attachmentStorageIds: v.array(v.id("_storage")),
    expectedRevision: v.optional(v.number()),
    forceOverwrite: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await saveDraftHandler(ctx, args);
  },
});

export const listByMailbox = query({
  args: {
    mailboxId: v.id("mailboxes"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await listDraftsByMailboxHandler(ctx, args);
  },
});

export const get = query({
  args: {
    draftId: v.string(),
  },
  handler: async (ctx, args) => {
    return await getDraftHandler(ctx, args);
  },
});

export const discard = mutation({
  args: {
    draftId: v.optional(v.id("drafts")),
    mailboxId: v.optional(v.id("mailboxes")),
    composeKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await discardDraftHandler(ctx, args);
  },
});
