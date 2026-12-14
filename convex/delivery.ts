/**
 * Convex queries & mutations for outbound delivery tracking and domain-scoped suppressions.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/delivery.ts`.
 */

import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  listSuppressionsHandler,
  recordDeliveryEventHandler,
  removeSuppressionHandler,
} from "./lib/delivery";

export const recordDeliveryEvent = internalMutation({
  args: {
    svixId: v.string(),
    providerMessageId: v.string(),
    eventType: v.union(
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("delayed"),
      v.literal("bounced"),
      v.literal("complained")
    ),
    recipient: v.optional(v.string()),
    bounceType: v.optional(v.union(v.literal("hard"), v.literal("soft"))),
    shouldSuppress: v.boolean(),
    reason: v.optional(v.string()),
    occurredAt: v.number(),
    tagApp: v.optional(v.string()),
    tagDomainId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await recordDeliveryEventHandler(ctx, args);
  },
});

export const listSuppressions = query({
  args: {
    domainId: v.id("domains"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await listSuppressionsHandler(ctx, args);
  },
});

export const removeSuppression = mutation({
  args: {
    suppressionId: v.id("suppressions"),
  },
  handler: async (ctx, args) => {
    return await removeSuppressionHandler(ctx, args);
  },
});
