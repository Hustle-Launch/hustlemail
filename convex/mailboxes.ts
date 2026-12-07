/**
 * Mailbox management queries and mutations.
 * Bounded queries, O(1) unread counter initialization, and scheduled batch cleanup.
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
import { initMailboxCounter } from "./lib/stats";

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

    return await ctx.db
      .query("mailboxes")
      .withIndex("by_domain_name", (q) =>
        q.eq("domainId", args.domainId).eq("name", args.name)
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
    const { user } = await requireDomainOwnership(ctx, args.domainId);

    const existing = await ctx.db
      .query("mailboxes")
      .withIndex("by_domain_name", (q) =>
        q.eq("domainId", args.domainId).eq("name", args.name)
      )
      .first();

    if (existing) {
      throw new Error(`Mailbox ${args.name} already exists`);
    }

    const mailboxId = await ctx.db.insert("mailboxes", {
      domainId: args.domainId,
      name: args.name,
      displayName: args.displayName,
      type: args.type,
      forwardTo: args.forwardTo,
      createdAt: Date.now(),
    });

    await initMailboxCounter(ctx, mailboxId, args.domainId);

    if (user) {
      await ctx.db.insert("mailboxAccess", {
        mailboxId,
        userId: user._id,
        role: "owner",
        createdAt: Date.now(),
      });
    }

    return mailboxId;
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
    await requireMailboxAccess(ctx, args.id, "owner");

    const { id, ...updates } = args;
    await ctx.db.patch(id, updates);
  },
});

export const remove = mutation({
  args: { id: v.id("mailboxes") },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.id, "owner");

    await ctx.db.delete(args.id);
    await ctx.scheduler.runAfter(0, internal.cleanup.purgeMailboxData, {
      mailboxId: args.id,
      deleteMessages: true,
    });
  },
});

export const grantAccess = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    userId: v.id("users"),
    role: v.union(v.literal("owner"), v.literal("member"), v.literal("readonly")),
  },
  handler: async (ctx, args) => {
    const { mailbox } = await requireMailboxAccess(ctx, args.mailboxId, "owner");

    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) {
      throw new Error("User not found");
    }

    const existing = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_user_mailbox", (q) =>
        q.eq("userId", args.userId).eq("mailboxId", args.mailboxId)
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, { role: args.role });
      return existing._id;
    }

    // Only allow granting additional mailbox access to existing members of the same domain
    // (or the domain owner); external users must join via consent-based invitations.
    const domain = await ctx.db.get(mailbox.domainId);
    const isDomainOwner = Boolean(domain && targetUser.clerkId === domain.ownerId);

    if (!isDomainOwner) {
      const domainMailboxes = await ctx.db
        .query("mailboxes")
        .withIndex("by_domain", (q) => q.eq("domainId", mailbox.domainId))
        .take(MAX_MAILBOXES_PER_DOMAIN);

      const memberships = await Promise.all(
        domainMailboxes.map((mb) =>
          ctx.db
            .query("mailboxAccess")
            .withIndex("by_user_mailbox", (q) =>
              q.eq("userId", args.userId).eq("mailboxId", mb._id)
            )
            .first()
        )
      );

      if (!memberships.some(Boolean)) {
        throw new Error(
          "Unauthorized: Use mailbox invitations to onboard users outside this domain"
        );
      }
    }

    return await ctx.db.insert("mailboxAccess", {
      mailboxId: args.mailboxId,
      userId: args.userId,
      role: args.role,
      createdAt: Date.now(),
    });
  },
});

export const revokeAccess = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    userId: v.id("users"),
  },
  handler: async (ctx, args) => {
    await requireMailboxAccess(ctx, args.mailboxId, "owner");

    const access = await ctx.db
      .query("mailboxAccess")
      .withIndex("by_user_mailbox", (q) =>
        q.eq("userId", args.userId).eq("mailboxId", args.mailboxId)
      )
      .first();

    if (access) {
      await ctx.db.delete(access._id);
    }
  },
});
