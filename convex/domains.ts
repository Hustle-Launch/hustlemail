/**
 * Domain management queries and mutations.
 * Thin Convex wrappers over pure testable handlers in `convex/lib/domains.ts`.
 * Verification patching is restricted to `internalMutation` (`markVerified`),
 * invoked exclusively by server-side DNS verification (`domainActions:verify`).
 */

import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import {
  createDomainHandler,
  getDomainDnsRecordsHandler,
  getDomainSetupStateHandler,
  getOwnedDomainHandler,
  listBasicDomainsByOwnerHandler,
  listDomainsByOwnerHandler,
  markDomainVerifiedHandler,
  removeDomainHandler,
  updateDomainConfigHandler,
} from "./lib/domains";

export const list = query({
  args: {
    ownerId: v.optional(v.string()),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await listDomainsByOwnerHandler(ctx, args);
  },
});

/**
 * Lightweight domain selector query (`<= MAX_DOMAINS` reads, zero stats/mailbox fan-out).
 */
export const listBasic = query({
  args: {},
  handler: async (ctx) => {
    return await listBasicDomainsByOwnerHandler(ctx);
  },
});

/**
 * Internal domain lookup by name (for SMTP/server-side routing only).
 */
export const getByName = internalQuery({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("domains")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .first();
  },
});

export const get = query({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await getOwnedDomainHandler(ctx, args);
  },
});

/**
 * Non-throwing setup-state query for `?domainId=` deep links.
 * Returns `null` if unauthenticated, malformed, missing, or unowned.
 */
export const getSetupState = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    return await getDomainSetupStateHandler(ctx, args);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    ownerId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await createDomainHandler(ctx, args);
  },
});

export const updateConfig = mutation({
  args: {
    id: v.id("domains"),
    config: v.object({
      spamThreshold: v.optional(v.number()),
      largeFileStrategy: v.optional(
        v.union(v.literal("store"), v.literal("bounce"), v.literal("byo"))
      ),
      maxAttachmentSize: v.optional(v.number()),
      catchAllMailbox: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    return await updateDomainConfigHandler(ctx, args);
  },
});

/**
 * Internal-only mutation called by `domainActions:verify` after server-side
 * DNS records pass verification. Never directly callable from client browsers.
 */
export const markVerified = internalMutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await markDomainVerifiedHandler(ctx, args);
  },
});

export const getDnsRecords = query({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await getDomainDnsRecordsHandler(ctx, args);
  },
});

export const remove = mutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args): Promise<void> => {
    await removeDomainHandler(
      ctx,
      args,
      internal.cleanup.purgeDomainData
    );
  },
});

/**
 * Internal domain lookup by ID (used exclusively by internal DKIM & DNS actions).
 */
export const getById = internalQuery({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});
