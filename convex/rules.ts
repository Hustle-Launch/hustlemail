/**
 * Public Convex queries and mutations for mailbox-scoped inbound inbox rules.
 * Thin wrappers delegating to pure testable handlers in `convex/lib/rules.ts`.
 */

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  createRuleHandler,
  disableRuleHandler,
  listRulesByMailboxHandler,
  removeRuleHandler,
  reorderRulesHandler,
  updateRuleHandler,
} from "./lib/rules";

const matchModeValidator = v.union(v.literal("all"), v.literal("any"));

const ruleConditionsValidator = v.object({
  fromContains: v.optional(v.string()),
  toContains: v.optional(v.string()),
  subjectContains: v.optional(v.string()),
  hasAttachment: v.optional(v.boolean()),
});

const ruleActionsValidator = v.object({
  applyLabelId: v.optional(v.id("labels")),
  archive: v.optional(v.boolean()),
  markRead: v.optional(v.boolean()),
  star: v.optional(v.boolean()),
});

export const listByMailbox = query({
  args: { mailboxId: v.id("mailboxes") },
  handler: async (ctx, args) => {
    return await listRulesByMailboxHandler(ctx, args);
  },
});

export const create = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    name: v.string(),
    enabled: v.boolean(),
    matchMode: matchModeValidator,
    conditions: ruleConditionsValidator,
    actions: ruleActionsValidator,
    stopProcessing: v.optional(v.boolean()),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await createRuleHandler(ctx, args);
  },
});

export const update = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    ruleId: v.id("inboxRules"),
    name: v.string(),
    enabled: v.boolean(),
    matchMode: matchModeValidator,
    conditions: ruleConditionsValidator,
    actions: ruleActionsValidator,
    stopProcessing: v.optional(v.boolean()),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await updateRuleHandler(ctx, args);
  },
});

export const disable = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    ruleId: v.id("inboxRules"),
  },
  handler: async (ctx, args) => {
    return await disableRuleHandler(ctx, args);
  },
});

export const reorder = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    orderedRuleIds: v.array(v.id("inboxRules")),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await reorderRulesHandler(ctx, args);
  },
});

export const remove = mutation({
  args: {
    mailboxId: v.id("mailboxes"),
    ruleId: v.id("inboxRules"),
  },
  handler: async (ctx, args) => {
    return await removeRuleHandler(ctx, args);
  },
});
