/**
 * Internal scheduled cascade cleanup & backfill mutations.
 * Thin wrappers delegating to pure testable helpers in convex/lib/cleanup.ts.
 */

import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  backfillStatsStep,
  pruneOldActivityLogBatch,
  pruneOldDeliveryEventsBatch,
  pruneStaleDraftsAndQueueBatch,
  purgeDomainDataBatch,
  purgeExpiredPendingAttachmentsBatch,
  purgeLabelDataBatch,
  purgeMailboxDataBatch,
  purgeUserAccessBatch,
} from "./lib/cleanup";

export const purgeDomainData = internalMutation({
  args: { domainId: v.id("domains") },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; stage: string; deleted: number }> => {
    return await purgeDomainDataBatch(ctx, args, internal.cleanup.purgeDomainData);
  },
});

export const purgeMailboxData = internalMutation({
  args: {
    mailboxId: v.id("mailboxes"),
    deleteMessages: v.boolean(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; stage: string; deleted: number }> => {
    return await purgeMailboxDataBatch(
      ctx,
      args,
      internal.cleanup.purgeMailboxData
    );
  },
});

export const purgeLabelData = internalMutation({
  args: { labelId: v.id("labels") },
  handler: async (ctx, args): Promise<{ done: boolean; deleted: number }> => {
    return await purgeLabelDataBatch(ctx, args, internal.cleanup.purgeLabelData);
  },
});

export const purgeUserAccess = internalMutation({
  args: { userId: v.id("users"), clerkId: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ done: boolean; deleted: number }> => {
    return await purgeUserAccessBatch(ctx, args, internal.cleanup.purgeUserAccess);
  },
});

export const backfillStatsBatch = internalMutation({
  args: {
    stage: v.optional(
      v.union(
        v.literal("mailboxes"),
        v.literal("messages"),
        v.literal("finalize")
      )
    ),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{ stage: string; processed: number; isDone: boolean }> => {
    return await backfillStatsStep(
      ctx,
      { stage: args.stage, cursor: args.cursor },
      internal.cleanup.backfillStatsBatch
    );
  },
});

export const purgeExpiredPendingAttachments = internalMutation({
  args: { depth: v.optional(v.number()) },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; deleted: number }> => {
    return await purgeExpiredPendingAttachmentsBatch(
      ctx,
      args,
      internal.cleanup.purgeExpiredPendingAttachments
    );
  },
});

export const pruneOldDeliveryEvents = internalMutation({
  args: { depth: v.optional(v.number()) },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; stage: string; deleted: number }> => {
    return await pruneOldDeliveryEventsBatch(
      ctx,
      args,
      internal.cleanup.pruneOldDeliveryEvents
    );
  },
});

export const pruneStaleDraftsAndQueue = internalMutation({
  args: { depth: v.optional(v.number()) },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; stage: string; deleted: number }> => {
    return await pruneStaleDraftsAndQueueBatch(
      ctx,
      args,
      internal.cleanup.pruneStaleDraftsAndQueue
    );
  },
});

export const pruneOldActivityLog = internalMutation({
  args: { depth: v.optional(v.number()) },
  handler: async (
    ctx,
    args
  ): Promise<{ done: boolean; deleted: number }> => {
    return await pruneOldActivityLogBatch(
      ctx,
      args,
      internal.cleanup.pruneOldActivityLog
    );
  },
});
