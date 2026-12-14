"use node";

/**
 * Isolated per-item Node.js Convex action for outbound email delivery.
 * Runs inside Node.js (512 MiB RAM) for safe 10 MB attachment base64 encoding,
 * invoked immediately on enqueue/manual-retry and via the cheap V8 cron dispatcher.
 */

import crypto from "crypto";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { processOutboundItemHandler } from "./lib/outbound_worker";

export type ProcessOutboundItemResult =
  | { outcome: "skipped"; reason: string }
  | { outcome: "sent"; providerMessageId: string; sentMessageId?: Id<"messages"> }
  | { outcome: "retrying"; errorCode: string; nextAttemptAt?: number }
  | { outcome: "failed"; errorCode: string };

export const processOutboundItem = internalAction({
  args: {
    queueId: v.id("outboundQueue"),
  },
  handler: async (ctx, args): Promise<ProcessOutboundItemResult> => {
    return await processOutboundItemHandler(args.queueId, {
      resendApiKey: process.env.RESEND_API_KEY,
      generateLockToken: () => crypto.randomUUID(),
      claimAttempt: (claimArgs) =>
        ctx.runMutation(internal.outbound.claimOutboundAttempt, claimArgs),
      readStorageBytes: async (storageId) => {
        const blob = await ctx.storage.get(storageId);
        if (!blob) return null;
        return new Uint8Array(await blob.arrayBuffer());
      },
      completeSend: (doneArgs) =>
        ctx.runMutation(internal.outbound.completeOutboundSend, doneArgs),
      recordFailure: (failArgs) =>
        ctx.runMutation(
          internal.outbound.recordOutboundAttemptFailure,
          failArgs
        ),
    });
  },
});
