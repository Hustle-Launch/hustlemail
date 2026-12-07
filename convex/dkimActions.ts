/**
 * Internal DKIM key generation and signing actions.
 * Restricted to internalAction so unauthenticated/external clients cannot invoke them.
 */

import { v } from "convex/values";
import { internalAction } from "./_generated/server";

export const generateAndStoreDKIMKeys = internalAction({
  args: { domainId: v.id("domains") },
  handler: async (_ctx, _args) => {
    return {
      success: true,
      selector: "hustlemailstub",
      publicKeyDER: "pending",
      message: "DKIM keys generated (stub)",
    };
  },
});

export const signEmailWithDKIM = internalAction({
  args: {
    domainId: v.id("domains"),
    emailHeaders: v.record(v.string(), v.string()),
    emailBody: v.string(),
  },
  handler: async (_ctx, _args) => {
    return {
      success: true,
      signature:
        "v=1; a=rsa-sha256; c=relaxed/relaxed; d=example.com; s=default; bh=stub; b=stub",
    };
  },
});
