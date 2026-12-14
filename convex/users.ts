/**
 * User management queries and mutations.
 * Strictly enforces self-only authentication on public functions,
 * restricts email lookup to internalQuery, and schedules bounded access cleanup.
 */

import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireIdentity, requireVerifiedIdentityEmail } from "./lib/auth";

export const getByClerkId = query({
  args: { clerkId: v.string() },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (args.clerkId !== identity.subject) {
      throw new Error("Unauthorized: Cannot access another user");
    }

    return await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .first();
  },
});

/**
 * Internal user lookup by email (never exposed publicly to prevent enumeration).
 */
export const getByEmail = internalQuery({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email.trim().toLowerCase()))
      .first();
  },
});

export const get = query({
  args: { id: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const user = await ctx.db.get(args.id);
    if (!user || user.clerkId !== identity.subject) {
      return null;
    }
    return user;
  },
});

export const upsert = mutation({
  args: {
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    avatarUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (args.clerkId !== identity.subject) {
      throw new Error("Unauthorized: Cannot upsert another user");
    }

    const verifiedEmail = requireVerifiedIdentityEmail(identity);
    const normalizedEmail = args.email.trim().toLowerCase();
    if (normalizedEmail !== verifiedEmail) {
      throw new Error("Unauthorized: Email must match authenticated user");
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: verifiedEmail,
        name: args.name,
        avatarUrl: args.avatarUrl,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: verifiedEmail,
      name: args.name,
      avatarUrl: args.avatarUrl,
      createdAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("users"),
    name: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const user = await ctx.db.get(args.id);
    if (!user || user.clerkId !== identity.subject) {
      throw new Error("Unauthorized: Cannot update another user");
    }

    const { id, ...updates } = args;
    await ctx.db.patch(id, updates);
  },
});

export const remove = mutation({
  args: { id: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    const user = await ctx.db.get(args.id);
    if (!user || user.clerkId !== identity.subject) {
      throw new Error("Unauthorized: Cannot delete another user");
    }

    await ctx.db.delete(args.id);
    await ctx.scheduler.runAfter(0, internal.cleanup.purgeUserAccess, {
      userId: args.id,
      clerkId: user.clerkId,
    });
  },
});
