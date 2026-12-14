/**
 * Mailbox management queries and mutations.
 * Thin Convex wrappers delegating to pure testable handlers in `convex/lib/mailboxes.ts`.
 */

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  requireCurrentUser,
  requireDomainOwnership,
  requireMailboxAccess,
} from "./lib/auth";
import { MAX_ACCESS_RECORDS, MAX_MAILBOXES_PER_DOMAIN } from "./lib/limits";
import {
  createMailboxHandler,
  grantMailboxAccessHandler,
  removeMailboxHandler,
  revokeMailboxAccessHandler,
  updateMailboxHandler,
} from "./lib/mailboxes";

export const listByDomain = query({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    await requireDomainOwnership(ctx, args.domainId);

    return await ctx.db
      .query("mailboxes")
      .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
      .take(MAX_MAILBOXES_PER_DOMAIN);
  },
});

export const getByName = query({
  args: {
    domainId: v.id("domains"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    await requireDomainOwnership(ctx, args.domainId);
    const normalizedName = args.name.trim().toLowerCase();

    return await ctx.db
      .query("mailboxes")
      .withIndex("by_domain_name", (q) =>
        q.eq("domainId", args.domainId).eq("name", normalizedName)
      )
      .first();
  },
});

export const get = query({
  args: { id: v.id("mailboxes") },
  handler: async (ctx, args) => {
    const { mailbox } = await requireMailboxAccess(ctx, args.id);
    return mailbox;
  },
});

export const listForUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireCurrentUser(ctx);

    const access = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .take(MAX_ACCESS_RECORDS);

    const mailboxes = await Promise.all(
      access.map(async (a) => {
        const mailbox = await ctx.db.get(a.mailboxId);
        return mailbox ? { ...mailbox, role: a.role } : null;
      })
    );

    return mailboxes.filter((m): m is NonNullable<typeof m> => m !== null);
  },
});

export const create = mutation({
  args: {
    domainId: v.id("domains"),
    name: v.string(),
    displayName: v.optional(v.string()),
    type: v.union(v.literal("personal"), v.literal("shared"), v.literal("alias")),
    forwardTo: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    return await createMailboxHandler(ctx, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("mailboxes"),
    displayName: v.optional(v.string()),
    type: v.optional(
      v.union(v.literal("personal"), v.literal("shared"), v.literal("alias"))
    ),
    forwardTo: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await updateMailboxHandler(ctx, args);
  },
});

export const remove = mutation({
  args: { id: v.id("mailboxes") },
  handler: async (ctx, args) => {
    await removeMailboxHandler(
      ctx,
      { id: args.id, deleteMessages: true },
      internal.cleanup.purgeMailboxData
    );
  },
});

export const grantAccess = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    userId: v.id("users"),
    role: v.union(v.literal("owner"), v.literal("member"), v.literal("readonly")),
  },
  handler: async (ctx, args) => {
    return await grantMailboxAccessHandler(ctx, args);
  },
});

export const revokeAccess = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    await revokeMailboxAccessHandler(ctx, args);
  },
});
