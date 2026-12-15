/**
 * Convex queries for reading data.
 * All public queries require authentication, enforce ownership/mailbox access,
 * strip sensitive fields (dkimPrivateKey, message bodies in lists), and bound reads.
 */

import { v } from "convex/values";
import { internalQuery, query } from "./_generated/server";
import {
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  clampLimit,
  toSafeDomain,
} from "./lib/limits";
import {
  getActivationFunnelHandler,
  getAnalyticsHandler,
  getDomainHandler,
  getDomainSecuritySummaryHandler,
  getMessageHandler,
  getMessagesByMailboxHandler,
  getUnreadCountsHandler,
  getWritableMailboxForSendHandler,
  listDomainsHandler,
  listMailboxesHandler,
  listMessagesHandler,
  listUsersHandler,
  searchMessagesHandler,
} from "./lib/queries";
import {
  listDomainInvitationsHandler,
  listMyInvitationsHandler,
} from "./lib/invitations";

export const listDomains = query({
  args: {
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await listDomainsHandler(ctx, args);
  },
});

export const getDomain = query({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    return await getDomainHandler(ctx, args);
  },
});

export const listMailboxes = query({
  args: {
    domainId: v.optional(v.id("domains")),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await listMailboxesHandler(ctx, args);
  },
});

export const getWritableMailboxForSend = query({
  args: {
    mailboxId: v.string(),
    recipients: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    return await getWritableMailboxForSendHandler(ctx, args);
  },
});

export const listMessages = query({
  args: {
    mailboxId: v.id("mailboxes"),
    folder: v.optional(
      v.union(
        v.literal("inbox"),
        v.literal("unread"),
        v.literal("sent"),
        v.literal("starred"),
        v.literal("archive"),
        v.literal("trash"),
        v.literal("spam")
      )
    ),
    limit: v.optional(v.number()),
    cursor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await listMessagesHandler(ctx, args);
  },
});

export const getMessage = query({
  args: {
    messageId: v.string(),
    includeThread: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await getMessageHandler(ctx, args);
  },
});

export const getUnreadCounts = query({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    return await getUnreadCountsHandler(ctx, args);
  },
});

const searchFolderFilterValidator = v.union(
  v.literal("exclude"),
  v.literal("only"),
  v.literal("all")
);

export const searchMessages = query({
  args: {
    mailboxId: v.id("mailboxes"),
    query: v.string(),
    limit: v.optional(v.number()),
    trashFilter: v.optional(searchFolderFilterValidator),
    spamFilter: v.optional(searchFolderFilterValidator),
  },
  handler: async (ctx, args) => {
    return await searchMessagesHandler(ctx, args);
  },
});

export const getAnalytics = query({
  args: {
    domainId: v.id("domains"),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await getAnalyticsHandler(ctx, args);
  },
});

export const getActivationFunnel = query({
  args: {
    domainId: v.string(),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await getActivationFunnelHandler(ctx, args);
  },
});

export const getDomainSecuritySummary = query({
  args: {
    domainId: v.id("domains"),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await getDomainSecuritySummaryHandler(ctx, args);
  },
});

export const listUsers = query({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    return await listUsersHandler(ctx, args);
  },
});

export const listDomainInvitations = query({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    return await listDomainInvitationsHandler(ctx, args);
  },
});

export const listMyInvitations = query({
  args: {},
  handler: async (ctx) => {
    return await listMyInvitationsHandler(ctx);
  },
});

/**
 * Internal bounded query for server-side actions only (never public).
 */
export const getAllDomains = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const cap = clampLimit(args.limit, MAX_DOMAINS, MAX_DOMAINS);
    const domains = await ctx.db.query("domains").take(cap);
    return domains.map(toSafeDomain);
  },
});

/**
 * Internal bounded query for server-side actions only (never public).
 */
export const getAllMailboxes = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const cap = clampLimit(
      args.limit,
      MAX_MAILBOXES_PER_DOMAIN,
      MAX_MAILBOXES_PER_DOMAIN
    );
    return await ctx.db.query("mailboxes").take(cap);
  },
});

export const getMessagesByMailbox = query({
  args: {
    mailboxId: v.id("mailboxes"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    return await getMessagesByMailboxHandler(ctx, args);
  },
});
