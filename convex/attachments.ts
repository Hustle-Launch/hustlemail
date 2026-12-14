/**
 * Convex mutations & internal helpers for Convex File Storage attachments.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/attachments.ts`.
 */

import { v } from "convex/values";
import { internalMutation, internalQuery, mutation } from "./_generated/server";
import {
  authorizeMessageAttachmentDownloadHandler,
  claimPendingAttachmentForSendHandler,
  deletePendingAttachmentHandler,
  generateAttachmentUploadUrlHandler,
  registerInboundPendingBlobHandler,
  registerPendingAttachmentHandler,
  releaseUnattachedInboundBlobsHandler,
} from "./lib/attachments";

export const generateUploadUrl = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
  },
  handler: async (ctx, args) => {
    return await generateAttachmentUploadUrlHandler(ctx, args);
  },
});

export const registerPendingAttachment = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await registerPendingAttachmentHandler(ctx, args);
  },
});

export const deletePendingAttachment = mutation({
  args: {
    storageId: v.id("_storage"),
  },
  handler: async (ctx, args) => {
    return await deletePendingAttachmentHandler(ctx, args);
  },
});

export const authorizeMessageAttachmentDownload = internalQuery({
  args: {
    clerkId: v.string(),
    messageId: v.string(),
    index: v.number(),
  },
  handler: async (ctx, args) => {
    return await authorizeMessageAttachmentDownloadHandler(ctx, args);
  },
});

export const claimPendingAttachmentForSend = internalMutation({
  args: {
    clerkId: v.string(),
    mailboxId: v.string(),
    storageId: v.string(),
  },
  handler: async (ctx, args) => {
    return await claimPendingAttachmentForSendHandler(ctx, args);
  },
});

export const registerInboundPendingBlob = internalMutation({
  args: {
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    storageId: v.id("_storage"),
    filename: v.string(),
    contentType: v.string(),
    size: v.number(),
  },
  handler: async (ctx, args) => {
    return await registerInboundPendingBlobHandler(ctx, args);
  },
});

export const releaseUnattachedInboundBlobs = internalMutation({
  args: {
    storageIds: v.array(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    return await releaseUnattachedInboundBlobsHandler(ctx, args);
  },
});
