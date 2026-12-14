/**
 * Convex public & internal queries/mutations for the bounded outbound send retry queue.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/outbound.ts`.
 */

import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { type OutboundQueueStatus } from "./lib/stats";
import {
  cancelFailedOutboundHandler,
  claimOutboundAttemptHandler,
  completeOutboundSendHandler,
  dispatchDueOutboundBatchHandler,
  enqueueOutboundHandler,
  getOutboundRetryStateHandler,
  listOutboundByMailboxHandler,
  recordOutboundAttemptFailureHandler,
  retryFailedOutboundHandler,
} from "./lib/outbound";

export const enqueue = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    idempotencyKey: v.string(),
    fromAddress: v.string(),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    attachmentStorageIds: v.optional(v.array(v.id("_storage"))),
    draftId: v.optional(v.id("drafts")),
    composeKey: v.optional(v.string()),
    enqueueToken: v.string(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    queueId: Id<"outboundQueue">;
    status: OutboundQueueStatus;
    idempotencyKey: string;
    deduplicated: boolean;
  }> => {
    return await enqueueOutboundHandler(ctx, args, {
      processItemRef: internal.outboundActions.processOutboundItem,
    });
  },
});

export const listByMailbox = query({
  args: {
    mailboxId: v.id("mailboxes"),
  },
  handler: async (ctx, args) => {
    return await listOutboundByMailboxHandler(ctx, args);
  },
});

export const getRetryState = query({
  args: {
    queueId: v.string(),
  },
  handler: async (ctx, args) => {
    return await getOutboundRetryStateHandler(ctx, args);
  },
});

export const retryFailed = mutation({
  args: {
    queueId: v.id("outboundQueue"),
    retryToken: v.string(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: true;
    queueId: Id<"outboundQueue">;
    status: "queued";
    manualRetryCount: number;
  }> => {
    return await retryFailedOutboundHandler(ctx, args, {
      processItemRef: internal.outboundActions.processOutboundItem,
    });
  },
});

export const cancelFailed = mutation({
  args: {
    queueId: v.id("outboundQueue"),
  },
  handler: async (ctx, args) => {
    return await cancelFailedOutboundHandler(ctx, args);
  },
});

export const claimOutboundAttempt = internalMutation({
  args: {
    queueId: v.id("outboundQueue"),
    lockToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await claimOutboundAttemptHandler(ctx, args);
  },
});

export const completeOutboundSend = internalMutation({
  args: {
    queueId: v.id("outboundQueue"),
    providerMessageId: v.string(),
  },
  handler: async (ctx, args) => {
    return await completeOutboundSendHandler(ctx, args);
  },
});

export const recordOutboundAttemptFailure = internalMutation({
  args: {
    queueId: v.id("outboundQueue"),
    lockToken: v.string(),
    retryable: v.boolean(),
    deliveryUncertain: v.boolean(),
    errorCode: v.string(),
    safeMessage: v.string(),
    retryAfterMs: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    recorded: boolean;
    nextStatus?: "retrying" | "failed";
    nextAttemptAt?: number;
  }> => {
    return await recordOutboundAttemptFailureHandler(ctx, args, {
      processItemRef: internal.outboundActions.processOutboundItem,
    });
  },
});

export const dispatchDueOutboundBatch = internalMutation({
  args: {},
  handler: async (
    ctx
  ): Promise<{ dispatched: number; queueIds: Id<"outboundQueue">[] }> => {
    return await dispatchDueOutboundBatchHandler(
      ctx,
      internal.outboundActions.processOutboundItem
    );
  },
});
