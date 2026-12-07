/**
 * Domain management queries and mutations.
 * Enforces owner authentication, strips dkimPrivateKey from all public queries,
 * and schedules bounded single-budget cascade cleanup on removal.
 */

import { v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { generateDKIMKeys } from "./lib/dkim_stub";
import { requireDomainOwnership, requireIdentity } from "./lib/auth";
import { MAX_DOMAINS, toSafeDomain } from "./lib/limits";

export const list = query({
  args: { ownerId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (args.ownerId && args.ownerId !== identity.subject) {
      throw new Error("Unauthorized: Cannot list domains for another user");
    }

    const domains = await ctx.db
      .query("domains")
      .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
      .take(MAX_DOMAINS);

    return domains.map(toSafeDomain);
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
    const { domain } = await requireDomainOwnership(ctx, args.id);
    return toSafeDomain(domain);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    ownerId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await requireIdentity(ctx);
    if (args.ownerId && args.ownerId !== identity.subject) {
      throw new Error("Unauthorized: Cannot create domain for another user");
    }

    const normalizedName = args.name.trim().toLowerCase();
    const existing = await ctx.db
      .query("domains")
      .withIndex("by_name", (q) => q.eq("name", normalizedName))
      .first();

    if (existing) {
      throw new Error(`Domain ${normalizedName} already exists`);
    }

    const { selector, publicKey, privateKey } =
      await generateDKIMKeys(normalizedName);

    return await ctx.db.insert("domains", {
      name: normalizedName,
      ownerId: identity.subject,
      status: "pending",
      dkimSelector: selector,
      dkimPublicKey: publicKey,
      dkimPrivateKey: privateKey,
      spfRecord: `v=spf1 include:_spf.resend.com ~all`,
      dmarcRecord: `v=DMARC1; p=none; rua=mailto:dmarc@${normalizedName}`,
      config: {
        spamThreshold: 0.7,
        largeFileStrategy: "bounce",
        maxAttachmentSize: 10 * 1024 * 1024,
        catchAllMailbox: undefined,
      },
      createdAt: Date.now(),
    });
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
    const { domain } = await requireDomainOwnership(ctx, args.id);

    await ctx.db.patch(args.id, {
      config: {
        ...domain.config,
        ...args.config,
      },
    });
  },
});

export const verify = mutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    await requireDomainOwnership(ctx, args.id);

    await ctx.db.patch(args.id, {
      status: "active",
      verifiedAt: Date.now(),
    });
  },
});

export const getDnsRecords = query({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    const { domain } = await requireDomainOwnership(ctx, args.id);

    return {
      mx: {
        type: "MX",
        host: "@",
        value: `mail.${domain.name}`,
        priority: 10,
        description: "Routes incoming email to hustlemail",
      },
      spf: {
        type: "TXT",
        host: "@",
        value: domain.spfRecord,
        description: "Authorizes hustlemail to send email for your domain",
      },
      dkim: {
        type: "TXT",
        host: `${domain.dkimSelector}._domainkey`,
        value: `v=DKIM1; k=rsa; p=${domain.dkimPublicKey}`,
        description: "DKIM signature verification",
      },
      dmarc: {
        type: "TXT",
        host: "_dmarc",
        value: domain.dmarcRecord,
        description: "DMARC policy for email authentication",
      },
      webmail: {
        type: "CNAME",
        host: "mail",
        value: "mail.hustlelaunch.com",
        description: "Web mail interface at mail.yourdomain.com",
      },
    };
  },
});

export const remove = mutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    await requireDomainOwnership(ctx, args.id);

    // Delete parent first to prevent concurrent double-deletes and new child writes,
    // then drain child records in bounded scheduled batches.
    await ctx.db.delete(args.id);
    await ctx.scheduler.runAfter(0, internal.cleanup.purgeDomainData, {
      domainId: args.id,
    });
  },
});

/**
 * Internal domain lookup by ID (used exclusively by internal DKIM signing actions).
 */
export const getById = internalQuery({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});
