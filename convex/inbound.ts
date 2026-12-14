/**
 * Internal Convex queries for inbound email webhook routing.
 * Never publicly exposed; invoked exclusively by verified HTTP webhook actions.
 */

import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import { resolveInboundTargetsHandler } from "./lib/inbound";

export const resolveRecipientTargets = internalQuery({
  args: {
    recipients: v.array(v.string()),
    providerMessageId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await resolveInboundTargetsHandler(ctx, args);
  },
});
