/**
 * Pure, testable server-side inbox rule matching engine and CRUD handlers.
 *
 * Security & Bounded-Work Invariants:
 * - Zero `.collect()` calls; all reads are strictly indexed and capped (`<= 25` rules/mailbox).
 * - Pure case-insensitive substring matching ONLY (zero user-supplied RegExp -> zero ReDoS).
 * - Spoofing-safe: `fromContains` matches normalized `from.address` ONLY (never display name);
 *   `toContains` matches normalized `to[].address` and `cc[].address` per recipient (never
 *   display names, never concatenated across recipients).
 * - Empty/whitespace condition strings are rejected on write AND ignored in the evaluator;
 *   rules with 0 active conditions NEVER match (`[].every(...)` vacuous match prevented).
 * - Inbound execution runs strictly after idempotency checks and only when `!isSpam`,
 *   deduplicates `applyLabelId`s (`Set`) capped at `MAX_RULE_LABELS_APPLIED_PER_MESSAGE` (10),
 *   and re-verifies every label against `(mailboxId, domainId)` before insertion.
 * - Pro-gated writes (`create`, `update`, `reorder`) enforce `requireMailboxAccess(..., "member")`
 *   + `mailbox.type !== "alias"` FIRST, then `verifyProGateToken(...)`.
 * - Downgrade-safe cleanup (`disable`, `remove`) enforces `requireMailboxAccess(..., "member")`
 *   + exact mailbox ownership; `disable` is strictly unidirectional (`enabled: false`).
 */

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { hasMailboxAccess, requireMailboxAccess } from "./auth";
import {
  MAX_RULE_CONDITION_CHARS,
  MAX_RULE_LABELS_APPLIED_PER_MESSAGE,
  MAX_RULE_NAME_CHARS,
  MAX_RULES_EVALUATED_PER_MESSAGE,
  MAX_RULES_PER_MAILBOX,
} from "./limits";
import { resolveProGateSecret, verifyProGateToken } from "./pro_gate";
import type { ProGateDeps } from "./labels";

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export type RuleMatchMode = "all" | "any";

export interface RuleConditionsInput {
  fromContains?: string;
  toContains?: string;
  subjectContains?: string;
  hasAttachment?: boolean;
}

export interface RuleActionsInput {
  applyLabelId?: Id<"labels">;
  archive?: boolean;
  markRead?: boolean;
  star?: boolean;
}

export interface NormalizedRuleConditions {
  fromContains?: string;
  toContains?: string;
  subjectContains?: string;
  hasAttachment?: boolean;
}

export interface NormalizedRuleActions {
  applyLabelId?: Id<"labels">;
  archive?: boolean;
  markRead?: boolean;
  star?: boolean;
}

export interface InboundRuleCandidateMessage {
  from: { name?: string; address: string };
  to: Array<{ name?: string; address: string }>;
  cc?: Array<{ name?: string; address: string }>;
  subject: string;
  hasAttachment: boolean;
}

export interface EvaluatableInboxRule {
  _id: string;
  enabled: boolean;
  priority: number;
  matchMode: RuleMatchMode;
  conditions: NormalizedRuleConditions;
  actions: {
    applyLabelId?: string;
    archive?: boolean;
    markRead?: boolean;
    star?: boolean;
  };
  stopProcessing?: boolean;
}

export interface RuleEvaluationResult {
  matchedRuleIds: string[];
  appliedLabelIds: string[];
  isArchived: boolean;
  isRead: boolean;
  isStarred: boolean;
}

function resolveSecret(deps?: ProGateDeps): string | null {
  return deps?.proGateSecret !== undefined
    ? deps.proGateSecret
    : resolveProGateSecret(process.env);
}

function sanitizeOptionalConditionText(
  raw: string | undefined,
  fieldLabel: string
): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") {
    throw new Error(`Invalid ${fieldLabel} condition`);
  }
  if (CONTROL_CHAR_RE.test(raw)) {
    throw new Error(`Invalid ${fieldLabel} condition`);
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (trimmed.length > MAX_RULE_CONDITION_CHARS) {
    throw new Error(
      `Rule condition exceeds ${MAX_RULE_CONDITION_CHARS} characters`
    );
  }
  return trimmed;
}

/**
 * Validates and normalizes rule inputs (wholesale conditions & actions replacement).
 */
export function validateRuleInput(input: {
  name: string;
  enabled: boolean;
  matchMode: RuleMatchMode;
  conditions: RuleConditionsInput;
  actions: RuleActionsInput;
  stopProcessing?: boolean;
}): {
  name: string;
  enabled: boolean;
  matchMode: RuleMatchMode;
  conditions: NormalizedRuleConditions;
  actions: NormalizedRuleActions;
  stopProcessing: boolean;
} {
  if (typeof input.name !== "string" || CONTROL_CHAR_RE.test(input.name)) {
    throw new Error("Invalid rule name");
  }
  const name = input.name.trim();
  if (name.length === 0 || name.length > MAX_RULE_NAME_CHARS) {
    throw new Error(
      `Rule name must be 1-${MAX_RULE_NAME_CHARS} characters without control characters`
    );
  }

  if (input.matchMode !== "all" && input.matchMode !== "any") {
    throw new Error("Invalid rule match mode");
  }

  const fromContains = sanitizeOptionalConditionText(
    input.conditions?.fromContains,
    "from"
  );
  const toContains = sanitizeOptionalConditionText(
    input.conditions?.toContains,
    "to"
  );
  const subjectContains = sanitizeOptionalConditionText(
    input.conditions?.subjectContains,
    "subject"
  );
  const hasAttachment =
    typeof input.conditions?.hasAttachment === "boolean"
      ? input.conditions.hasAttachment
      : undefined;

  const conditions: NormalizedRuleConditions = {
    ...(fromContains !== undefined ? { fromContains } : {}),
    ...(toContains !== undefined ? { toContains } : {}),
    ...(subjectContains !== undefined ? { subjectContains } : {}),
    ...(hasAttachment !== undefined ? { hasAttachment } : {}),
  };

  const activeConditionCount =
    (fromContains !== undefined ? 1 : 0) +
    (toContains !== undefined ? 1 : 0) +
    (subjectContains !== undefined ? 1 : 0) +
    (hasAttachment !== undefined ? 1 : 0);

  if (activeConditionCount === 0) {
    throw new Error("Rule requires at least one condition");
  }

  const applyLabelId = input.actions?.applyLabelId;
  const archive = input.actions?.archive === true ? true : undefined;
  const markRead = input.actions?.markRead === true ? true : undefined;
  const star = input.actions?.star === true ? true : undefined;

  const actions: NormalizedRuleActions = {
    ...(applyLabelId !== undefined ? { applyLabelId } : {}),
    ...(archive ? { archive: true } : {}),
    ...(markRead ? { markRead: true } : {}),
    ...(star ? { star: true } : {}),
  };

  const activeActionCount =
    (applyLabelId !== undefined ? 1 : 0) +
    (archive ? 1 : 0) +
    (markRead ? 1 : 0) +
    (star ? 1 : 0);

  if (activeActionCount === 0) {
    throw new Error("Rule requires at least one action");
  }

  return {
    name,
    enabled: Boolean(input.enabled),
    matchMode: input.matchMode,
    conditions,
    actions,
    stopProcessing: Boolean(input.stopProcessing),
  };
}

interface NormalizedRuleMessageCache {
  fromAddr?: string;
  recipientAddrs?: string[];
  subjectLower?: string;
  hasAttachment: boolean;
}

function matchesInboxRuleWithCache(
  message: InboundRuleCandidateMessage,
  cache: NormalizedRuleMessageCache,
  rule: Pick<EvaluatableInboxRule, "enabled" | "matchMode" | "conditions">
): boolean {
  if (!rule.enabled) return false;

  const isAny = rule.matchMode === "any";
  let activeCount = 0;

  const fromNeedle = rule.conditions.fromContains?.trim().toLowerCase();
  if (fromNeedle) {
    activeCount++;
    if (cache.fromAddr === undefined) {
      cache.fromAddr = (message.from?.address ?? "").trim().toLowerCase();
    }
    const matched = cache.fromAddr.includes(fromNeedle);
    if (isAny ? matched : !matched) return matched;
  }

  const toNeedle = rule.conditions.toContains?.trim().toLowerCase();
  if (toNeedle) {
    activeCount++;
    if (cache.recipientAddrs === undefined) {
      const addrs: string[] = [];
      const toList = message.to;
      if (toList) {
        for (let i = 0; i < toList.length; i++) {
          addrs.push((toList[i]?.address ?? "").trim().toLowerCase());
        }
      }
      const ccList = message.cc;
      if (ccList) {
        for (let i = 0; i < ccList.length; i++) {
          addrs.push((ccList[i]?.address ?? "").trim().toLowerCase());
        }
      }
      cache.recipientAddrs = addrs;
    }
    let matched = false;
    for (let i = 0; i < cache.recipientAddrs.length; i++) {
      if (cache.recipientAddrs[i].includes(toNeedle)) {
        matched = true;
        break;
      }
    }
    if (isAny ? matched : !matched) return matched;
  }

  const subjectNeedle = rule.conditions.subjectContains?.trim().toLowerCase();
  if (subjectNeedle) {
    activeCount++;
    if (cache.subjectLower === undefined) {
      cache.subjectLower = (message.subject ?? "").toLowerCase();
    }
    const matched = cache.subjectLower.includes(subjectNeedle);
    if (isAny ? matched : !matched) return matched;
  }

  if (typeof rule.conditions.hasAttachment === "boolean") {
    activeCount++;
    const matched = cache.hasAttachment === rule.conditions.hasAttachment;
    if (isAny ? matched : !matched) return matched;
  }

  // Prevent vacuous match ([].every(...) === true) on rules with 0 active conditions
  if (activeCount === 0) return false;

  // For "any": none matched -> false. For "all": all matched -> true.
  return !isAny;
}

/**
 * Pure deterministic matcher for a single inbox rule against an inbound message.
 * - Matches `fromContains` strictly against `from.address` (prevents display-name spoofing).
 * - Matches `toContains` strictly against each address in `to` & `cc` (per recipient).
 * - Returns `false` if rule is disabled or has 0 active conditions.
 */
export function matchesInboxRule(
  message: InboundRuleCandidateMessage,
  rule: Pick<EvaluatableInboxRule, "enabled" | "matchMode" | "conditions">
): boolean {
  return matchesInboxRuleWithCache(
    message,
    { hasAttachment: Boolean(message.hasAttachment) },
    rule
  );
}

/**
 * Pure bounded evaluator over ordered mailbox rules.
 * - Evaluates at most `MAX_RULES_EVALUATED_PER_MESSAGE` (25) rules.
 * - Deduplicates matched `applyLabelId`s (`Set`) and caps at `MAX_RULE_LABELS_APPLIED_PER_MESSAGE` (10).
 * - Respects `stopProcessing` ONLY when a rule actually matches.
 */
export function evaluateInboxRules(
  message: InboundRuleCandidateMessage,
  rules: readonly EvaluatableInboxRule[]
): RuleEvaluationResult {
  const matchedRuleIds: string[] = [];
  const labelSet = new Set<string>();
  const appliedLabelIds: string[] = [];
  let isArchived = false;
  let isRead = false;
  let isStarred = false;

  const limit = Math.min(rules.length, MAX_RULES_EVALUATED_PER_MESSAGE);
  const cache: NormalizedRuleMessageCache = {
    hasAttachment: Boolean(message.hasAttachment),
  };

  for (let i = 0; i < limit; i++) {
    const rule = rules[i];
    if (!matchesInboxRuleWithCache(message, cache, rule)) continue;

    matchedRuleIds.push(rule._id);

    const candidateLabel = rule.actions.applyLabelId;
    if (
      candidateLabel &&
      !labelSet.has(candidateLabel) &&
      appliedLabelIds.length < MAX_RULE_LABELS_APPLIED_PER_MESSAGE
    ) {
      labelSet.add(candidateLabel);
      appliedLabelIds.push(candidateLabel);
    }

    if (rule.actions.archive === true) isArchived = true;
    if (rule.actions.markRead === true) isRead = true;
    if (rule.actions.star === true) isStarred = true;

    if (rule.stopProcessing === true) {
      break;
    }
  }

  return {
    matchedRuleIds,
    appliedLabelIds,
    isArchived,
    isRead,
    isStarred,
  };
}

/**
 * Server-side inbound rule execution called inside `createInboundMessageHandler`
 * strictly after idempotency checks and only for non-spam inbound messages.
 * Re-verifies every matched `applyLabelId` against `(mailboxId, domainId)` for TOCTOU safety.
 */
export async function applyInboundRulesForMessage(
  ctx: MutationCtx,
  params: {
    domainId: Id<"domains">;
    mailboxId: Id<"mailboxes">;
    message: InboundRuleCandidateMessage;
  }
): Promise<{
  labelIds: Id<"labels">[];
  isArchived: boolean;
  isRead: boolean;
  isStarred: boolean;
  matchedRuleIds: string[];
}> {
  const enabledRules = await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox_enabled", (q) =>
      q.eq("mailboxId", params.mailboxId).eq("enabled", true)
    )
    .order("asc")
    .take(MAX_RULES_EVALUATED_PER_MESSAGE);

  if (enabledRules.length === 0) {
    return {
      labelIds: [],
      isArchived: false,
      isRead: false,
      isStarred: false,
      matchedRuleIds: [],
    };
  }

  const evaluated = evaluateInboxRules(
    params.message,
    enabledRules.map((r) => ({
      _id: String(r._id),
      enabled: r.enabled,
      priority: r.priority,
      matchMode: r.matchMode,
      conditions: r.conditions,
      actions: {
        ...(r.actions.applyLabelId
          ? { applyLabelId: String(r.actions.applyLabelId) }
          : {}),
        ...(r.actions.archive ? { archive: true } : {}),
        ...(r.actions.markRead ? { markRead: true } : {}),
        ...(r.actions.star ? { star: true } : {}),
      },
      stopProcessing: r.stopProcessing,
    }))
  );

  // TOCTOU-safe verification of <= 10 matched labels against mailbox & domain
  const verifiedLabelIds: Id<"labels">[] = [];
  if (evaluated.appliedLabelIds.length > 0) {
    const labelDocs = await Promise.all(
      evaluated.appliedLabelIds.map((rawId) =>
        ctx.db.get(rawId as Id<"labels">)
      )
    );
    for (const doc of labelDocs) {
      if (
        doc &&
        doc.mailboxId === params.mailboxId &&
        doc.domainId === params.domainId
      ) {
        verifiedLabelIds.push(doc._id);
      }
    }
  }

  return {
    labelIds: verifiedLabelIds,
    isArchived: evaluated.isArchived,
    isRead: evaluated.isRead,
    isStarred: evaluated.isStarred,
    matchedRuleIds: evaluated.matchedRuleIds,
  };
}

/**
 * Lists mailbox inbox rules ordered by `(priority asc, createdAt asc)` (bounded <= 25).
 */
export async function listRulesByMailboxHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes"> }
): Promise<Doc<"inboxRules">[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  return await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .order("asc")
    .take(MAX_RULES_PER_MAILBOX);
}

/**
 * Pro-gated inbox rule creation (cap 25 total rules per mailbox; monotonic priority).
 */
export async function createRuleHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    name: string;
    enabled: boolean;
    matchMode: RuleMatchMode;
    conditions: RuleConditionsInput;
    actions: RuleActionsInput;
    stopProcessing?: boolean;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<Doc<"inboxRules">> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage inbox rules");
  }

  const validated = validateRuleInput(args);

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "rules:create",
      targetId: validated.name.toLowerCase(),
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  if (validated.actions.applyLabelId) {
    const label = await ctx.db.get(validated.actions.applyLabelId);
    if (
      !label ||
      label.mailboxId !== args.mailboxId ||
      label.domainId !== mailbox.domainId
    ) {
      throw new Error("Unauthorized: Label not found or access denied");
    }
  }

  const existingRules = await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MAX_RULES_PER_MAILBOX);

  if (existingRules.length >= MAX_RULES_PER_MAILBOX) {
    throw new Error(
      `Rule limit reached (maximum ${MAX_RULES_PER_MAILBOX} per mailbox)`
    );
  }

  let maxPriority = -1;
  for (const r of existingRules) {
    if (r.priority > maxPriority) maxPriority = r.priority;
  }

  const now = deps?.nowMs ?? Date.now();
  const ruleId = await ctx.db.insert("inboxRules", {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    name: validated.name,
    enabled: validated.enabled,
    priority: maxPriority + 1,
    matchMode: validated.matchMode,
    conditions: validated.conditions,
    actions: validated.actions,
    stopProcessing: validated.stopProcessing,
    createdAt: now,
    updatedAt: now,
  });

  const created = await ctx.db.get(ruleId);
  if (!created) {
    throw new Error("Failed to create inbox rule");
  }
  return created;
}

/**
 * Pro-gated wholesale inbox rule update (re-verifies `applyLabelId` and enforces >= 1 action).
 */
export async function updateRuleHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    ruleId: Id<"inboxRules">;
    name: string;
    enabled: boolean;
    matchMode: RuleMatchMode;
    conditions: RuleConditionsInput;
    actions: RuleActionsInput;
    stopProcessing?: boolean;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<Doc<"inboxRules">> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage inbox rules");
  }

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "rules:update",
      targetId: String(args.ruleId),
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const existing = await ctx.db.get(args.ruleId);
  if (!existing || existing.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Rule not found or access denied");
  }

  const validated = validateRuleInput(args);

  if (validated.actions.applyLabelId) {
    const label = await ctx.db.get(validated.actions.applyLabelId);
    if (
      !label ||
      label.mailboxId !== args.mailboxId ||
      label.domainId !== mailbox.domainId
    ) {
      throw new Error("Unauthorized: Label not found or access denied");
    }
  }

  const now = deps?.nowMs ?? Date.now();
  await ctx.db.patch(existing._id, {
    name: validated.name,
    enabled: validated.enabled,
    matchMode: validated.matchMode,
    conditions: validated.conditions,
    actions: validated.actions,
    stopProcessing: validated.stopProcessing,
    updatedAt: now,
  });

  const updated = await ctx.db.get(existing._id);
  if (!updated) {
    throw new Error("Unauthorized: Rule not found or access denied");
  }
  return updated;
}

/**
 * Downgrade-safe unidirectional rule disable (`enabled: false` only; never re-enables).
 */
export async function disableRuleHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    ruleId: Id<"inboxRules">;
  },
  nowMs: number = Date.now()
): Promise<{ success: true }> {
  await requireMailboxAccess(ctx, args.mailboxId, "member");

  const existing = await ctx.db.get(args.ruleId);
  if (!existing || existing.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Rule not found or access denied");
  }

  if (existing.enabled) {
    await ctx.db.patch(existing._id, {
      enabled: false,
      updatedAt: nowMs,
    });
  }

  return { success: true };
}

/**
 * Pro-gated rule priority reorder (rejects duplicates & foreign/missing IDs uniformly;
 * writes dense priorities 0..N-1).
 */
export async function reorderRulesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    orderedRuleIds: Id<"inboxRules">[];
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<{ success: true }> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage inbox rules");
  }

  if (
    !Array.isArray(args.orderedRuleIds) ||
    args.orderedRuleIds.length === 0 ||
    args.orderedRuleIds.length > MAX_RULES_PER_MAILBOX
  ) {
    throw new Error("Invalid rule order");
  }

  const seen = new Set<string>();
  for (const id of args.orderedRuleIds) {
    const key = String(id);
    if (seen.has(key)) {
      throw new Error("Duplicate rule identifier in order");
    }
    seen.add(key);
  }

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "rules:reorder",
      targetId: args.orderedRuleIds.map(String).join(","),
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const existingRules = await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .order("asc")
    .take(MAX_RULES_PER_MAILBOX);

  const ownedById = new Map<string, Doc<"inboxRules">>();
  for (const r of existingRules) {
    ownedById.set(String(r._id), r);
  }

  // Verify every supplied ID belongs to this mailbox with a uniform Unauthorized error
  for (const id of args.orderedRuleIds) {
    if (!ownedById.has(String(id))) {
      throw new Error("Unauthorized: Rule not found or access denied");
    }
  }

  const finalOrder: Doc<"inboxRules">[] = [];
  for (const id of args.orderedRuleIds) {
    const doc = ownedById.get(String(id));
    if (doc) finalOrder.push(doc);
  }
  // Append any concurrently created mailbox rules not present in orderedRuleIds
  for (const doc of existingRules) {
    if (!seen.has(String(doc._id))) {
      finalOrder.push(doc);
    }
  }

  const now = deps?.nowMs ?? Date.now();
  for (let i = 0; i < finalOrder.length; i++) {
    if (finalOrder[i].priority !== i) {
      await ctx.db.patch(finalOrder[i]._id, { priority: i, updatedAt: now });
    }
  }

  return { success: true };
}

/**
 * Downgrade-safe inbox rule deletion.
 */
export async function removeRuleHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    ruleId: Id<"inboxRules">;
  }
): Promise<{ success: true }> {
  await requireMailboxAccess(ctx, args.mailboxId, "member");

  const existing = await ctx.db.get(args.ruleId);
  if (!existing || existing.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Rule not found or access denied");
  }

  await ctx.db.delete(existing._id);
  return { success: true };
}
