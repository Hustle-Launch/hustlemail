"use node";

/**
 * Node.js Convex actions for server-side domain DNS verification.
 * Performs authoritative DNS checks before calling `internal.domains.markVerified`
 * so browsers can never self-assert verified `active` domain status.
 */

import dns from "dns/promises";
import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  DomainVerificationResult,
  verifyOwnedDomainActionHandler,
} from "./lib/dns_verify";

const DNS_PER_QUERY_TIMEOUT_MS = 3000;
const DNS_OVERALL_TIMEOUT_MS = 5000;

export const verify = action({
  args: { id: v.id("domains") },
  handler: async (ctx, args): Promise<DomainVerificationResult> => {
    const resolver = new dns.Resolver({
      timeout: DNS_PER_QUERY_TIMEOUT_MS,
      tries: 1,
    });
    const overallTimer = setTimeout(() => {
      try {
        resolver.cancel();
      } catch {
        // ignore cancel errors
      }
    }, DNS_OVERALL_TIMEOUT_MS);

    try {
      return await verifyOwnedDomainActionHandler(args.id, {
        getIdentity: () => ctx.auth.getUserIdentity(),
        loadDomain: (id) => ctx.runQuery(internal.domains.getById, { id }),
        markVerified: async (id) => {
          await ctx.runMutation(internal.domains.markVerified, { id });
        },
        resolver,
      });
    } finally {
      clearTimeout(overallTimer);
    }
  },
});
