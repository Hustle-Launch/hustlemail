/**
 * Pure, testable mailbox-scoped custom label queries, mutations, and join-table helpers.
 *
 * Security & Bounded-Egress Invariants:
 * - Zero `.collect()` calls; all reads use explicit indexes + bounded `.take()`.
 * - Pro-gated writes (`create`, `rename`, `applyToMessage`) verify `requireMailboxAccess`
 *   + `mailbox.type !== "alias"` FIRST, then verify server-minted HMAC `proGateToken`.
 * - Downgrade-safe cleanup (`removeFromMessage`, `remove`) enforces `requireMailboxAccess`
 *   and exact mailbox ownership without blocking downgraded users or converted aliases.
 * - Label folder queries accept `labelId: v.string()` + `ctx.db.normalizeId` so invalid
 *   or deleted URL segments degrade cleanly without throwing `ArgumentValidationError`.
 * - Label rename is O(1) (messages reference `labelIds` + `messageLabels` join rows).
 * - Deleting a label removes the parent `labels` doc first, synchronously updates affected
 *   `inboxRules` (<= 25, disabling any rule left with 0 active actions), and schedules
 *   bounded `purgeLabelData`.
 */

import { FunctionReference } from "convex/server";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import {
  hasMailboxAccess,
  requireMailboxAccess,
  requireMessageAccess,
} from "./auth";
import {
  DEFAULT_MESSAGES_PAGE,
  DELETE_BATCH_SIZE,
  MAX_BULK_MESSAGE_BATCH,
  MAX_LABEL_NAME_CHARS,
  MAX_LABELS_PER_MAILBOX,
  MAX_LABELS_PER_MESSAGE,
  MAX_MESSAGES_PAGE,
  MAX_RULES_PER_MAILBOX,
  clampLimit,
  toMessageSummary,
} from "./limits";
import {
  buildBulkLabelTargetId,
  resolveProGateSecret,
  verifyProGateToken,
} from "./pro_gate";

export const LABEL_COLORS = [
  "indigo",
  "blue",
  "emerald",
  "amber",
  "rose",
  "purple",
  "cyan",
  "zinc",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

const LABEL_COLOR_SET = new Set<string>(LABEL_COLORS);
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export interface ProGateDeps {
  proGateSecret?: string | null;
  nowMs?: number;
}

export function normalizeLabelName(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateLabelName(raw: unknown): {
  valid: boolean;
  name: string;
  normalizedName: string;
  error?: string;
} {
  if (typeof raw !== "string") {
    return {
      valid: false,
      name: "",
      normalizedName: "",
      error: "Invalid label name",
    };
  }
  const trimmed = raw.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_LABEL_NAME_CHARS ||
    CONTROL_CHAR_RE.test(raw)
  ) {
    return {
      valid: false,
      name: trimmed,
      normalizedName: trimmed.toLowerCase(),
      error: `Label name must be 1-${MAX_LABEL_NAME_CHARS} characters without control characters`,
    };
  }
  return {
    valid: true,
    name: trimmed,
    normalizedName: trimmed.toLowerCase(),
  };
}

export function validateLabelColor(raw: unknown): LabelColor {
  if (typeof raw === "string" && LABEL_COLOR_SET.has(raw)) {
    return raw as LabelColor;
  }
  throw new Error("Invalid label color");
}

function resolveSecret(deps?: ProGateDeps): string | null {
  return deps?.proGateSecret !== undefined
    ? deps.proGateSecret
    : resolveProGateSecret(process.env);
}

/**
 * Lists custom labels for a mailbox (bounded <= 50, non-throwing on unauthorized).
 */
export async function listLabelsByMailboxHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes"> }
): Promise<Doc<"labels">[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  const rows = await ctx.db
    .query("labels")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .order("asc")
    .take(MAX_LABELS_PER_MAILBOX);

  return rows.sort((a, b) => a.normalizedName.localeCompare(b.normalizedName));
}

/**
 * Fetches a single custom label by raw string ID (URL-safe via `normalizeId`).
 */
export async function getLabelHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes">; labelId: string }
): Promise<Doc<"labels"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return null;

  const trimmed = typeof args.labelId === "string" ? args.labelId.trim() : "";
  if (!trimmed) return null;

  const normalizedId = ctx.db.normalizeId("labels", trimmed);
  if (!normalizedId) return null;

  const label = await ctx.db.get(normalizedId);
  if (!label || label.mailboxId !== args.mailboxId) {
    return null;
  }

  return label;
}

/**
 * Lists bounded non-trashed, non-spam message summaries assigned to a custom label
 * using zero-filter `messageLabels.by_mailbox_label_received`.
 */
export async function listMessagesByLabelHandler(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    labelId: string;
    limit?: number;
    cursor?: number;
  }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const allowed = await hasMailboxAccess(ctx, identity.subject, args.mailboxId);
  if (!allowed) return [];

  const trimmed = typeof args.labelId === "string" ? args.labelId.trim() : "";
  if (!trimmed) return [];

  const normalizedId = ctx.db.normalizeId("labels", trimmed);
  if (!normalizedId) return [];

  const label = await ctx.db.get(normalizedId);
  if (!label || label.mailboxId !== args.mailboxId) {
    return [];
  }

  const limit = clampLimit(args.limit, DEFAULT_MESSAGES_PAGE, MAX_MESSAGES_PAGE);
  const validCursor =
    typeof args.cursor === "number" && Number.isFinite(args.cursor)
      ? args.cursor
      : undefined;

  const joinRows = await ctx.db
    .query("messageLabels")
    .withIndex("by_mailbox_label_received", (q) => {
      const base = q
        .eq("mailboxId", args.mailboxId)
        .eq("labelId", normalizedId)
        .eq("isTrashed", false);
      return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
    })
    .order("desc")
    .take(limit);

  if (joinRows.length === 0) return [];

  const seenMsgIds = new Set<string>();
  const uniqueMsgIds: Id<"messages">[] = [];
  for (const row of joinRows) {
    const key = String(row.messageId);
    if (!seenMsgIds.has(key)) {
      seenMsgIds.add(key);
      uniqueMsgIds.push(row.messageId);
    }
  }

  const docs = await Promise.all(uniqueMsgIds.map((id) => ctx.db.get(id)));

  return docs
    .filter(
      (msg): msg is Doc<"messages"> =>
        msg !== null &&
        msg.mailboxId === args.mailboxId &&
        !msg.isTrashed &&
        !msg.isSpam
    )
    .map(toMessageSummary);
}

/**
 * Pro-gated custom label creation (unique case-insensitively per mailbox, cap 50).
 */
export async function createLabelHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    name: string;
    color: LabelColor;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<Doc<"labels">> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage labels");
  }

  const nameCheck = validateLabelName(args.name);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error ?? "Invalid label name");
  }
  const color = validateLabelColor(args.color);

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "labels:create",
      targetId: nameCheck.normalizedName,
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const existingDuplicate = await ctx.db
    .query("labels")
    .withIndex("by_mailbox_normalized_name", (q) =>
      q
        .eq("mailboxId", args.mailboxId)
        .eq("normalizedName", nameCheck.normalizedName)
    )
    .first();

  if (existingDuplicate) {
    throw new Error("Label name already exists in this mailbox");
  }

  const existingAll = await ctx.db
    .query("labels")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MAX_LABELS_PER_MAILBOX);

  if (existingAll.length >= MAX_LABELS_PER_MAILBOX) {
    throw new Error(
      `Label limit reached (maximum ${MAX_LABELS_PER_MAILBOX} per mailbox)`
    );
  }

  const now = deps?.nowMs ?? Date.now();
  const labelId = await ctx.db.insert("labels", {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    name: nameCheck.name,
    normalizedName: nameCheck.normalizedName,
    color,
    createdAt: now,
    updatedAt: now,
  });

  const created = await ctx.db.get(labelId);
  if (!created) {
    throw new Error("Failed to create label");
  }
  return created;
}

/**
 * Pro-gated O(1) label rename & recolor (allows case-only renames on the same label).
 */
export async function renameLabelHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    labelId: Id<"labels">;
    name: string;
    color?: LabelColor;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<Doc<"labels">> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage labels");
  }

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "labels:rename",
      targetId: String(args.labelId),
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const label = await ctx.db.get(args.labelId);
  if (!label || label.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Label not found or access denied");
  }

  const nameCheck = validateLabelName(args.name);
  if (!nameCheck.valid) {
    throw new Error(nameCheck.error ?? "Invalid label name");
  }
  const color =
    args.color !== undefined ? validateLabelColor(args.color) : label.color;

  const duplicate = await ctx.db
    .query("labels")
    .withIndex("by_mailbox_normalized_name", (q) =>
      q
        .eq("mailboxId", args.mailboxId)
        .eq("normalizedName", nameCheck.normalizedName)
    )
    .first();

  if (duplicate && duplicate._id !== label._id) {
    throw new Error("Label name already exists in this mailbox");
  }

  const now = deps?.nowMs ?? Date.now();
  await ctx.db.patch(label._id, {
    name: nameCheck.name,
    normalizedName: nameCheck.normalizedName,
    color,
    updatedAt: now,
  });

  const updated = await ctx.db.get(label._id);
  if (!updated) {
    throw new Error("Unauthorized: Label not found or access denied");
  }
  return updated;
}

/**
 * Downgrade-safe custom label deletion:
 * 1. Deletes parent `labels` doc first (OCC-safe against concurrent applies/inbound rules).
 * 2. Synchronously clears `applyLabelId` from referencing `inboxRules` (<= 25) and disables
 *    any rule left with 0 active actions (prevents silent `stopProcessing` blackholes).
 * 3. Schedules bounded `purgeLabelData` to drain `messageLabels` and strip `messages.labelIds`.
 */
export async function removeLabelHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    labelId: Id<"labels">;
  },
  purgeRef: FunctionReference<"mutation", "internal", { labelId: Id<"labels"> }>,
  nowMs: number = Date.now()
): Promise<{ success: true; updatedRules: number }> {
  await requireMailboxAccess(ctx, args.mailboxId, "member");

  const label = await ctx.db.get(args.labelId);
  if (!label || label.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Label not found or access denied");
  }

  // Delete parent doc first so concurrent apply/inbound OCC checks reject it immediately
  await ctx.db.delete(label._id);

  // Clean up any mailbox inboxRules referencing this label synchronously (bounded <= 25)
  const rules = await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MAX_RULES_PER_MAILBOX);

  let updatedRules = 0;
  for (const rule of rules) {
    if (rule.actions.applyLabelId !== label._id) continue;
    const nextActions: {
      applyLabelId?: Id<"labels">;
      archive?: boolean;
      markRead?: boolean;
      star?: boolean;
    } = {
      ...(rule.actions.archive ? { archive: true } : {}),
      ...(rule.actions.markRead ? { markRead: true } : {}),
      ...(rule.actions.star ? { star: true } : {}),
    };
    const hasRemainingAction = Boolean(
      nextActions.archive || nextActions.markRead || nextActions.star
    );
    await ctx.db.patch(rule._id, {
      actions: nextActions,
      enabled: hasRemainingAction ? rule.enabled : false,
      updatedAt: nowMs,
    });
    updatedRules++;
  }

  await ctx.scheduler.runAfter(0, purgeRef, { labelId: label._id });

  return { success: true, updatedRules };
}

/**
 * Pro-gated label application onto a message (idempotent, cross-mailbox isolated, cap 20).
 */
export async function applyLabelToMessageHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageId: Id<"messages">;
    labelId: Id<"labels">;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<{ success: true; alreadyApplied: boolean }> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage labels");
  }

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "labels:apply",
      targetId: `${args.messageId}:${args.labelId}`,
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const [message, label] = await Promise.all([
    ctx.db.get(args.messageId),
    ctx.db.get(args.labelId),
  ]);

  if (
    !message ||
    message.mailboxId !== args.mailboxId ||
    message.domainId !== mailbox.domainId
  ) {
    throw new Error("Unauthorized: Message not found or access denied");
  }

  if (
    !label ||
    label.mailboxId !== args.mailboxId ||
    label.domainId !== mailbox.domainId
  ) {
    throw new Error("Unauthorized: Label not found or access denied");
  }

  const existingIds = message.labelIds ?? [];
  const existingJoin = await ctx.db
    .query("messageLabels")
    .withIndex("by_message_label", (q) =>
      q.eq("messageId", message._id).eq("labelId", label._id)
    )
    .first();

  if (existingIds.includes(label._id)) {
    if (!existingJoin) {
      await ctx.db.insert("messageLabels", {
        domainId: message.domainId,
        mailboxId: message.mailboxId,
        labelId: label._id,
        messageId: message._id,
        isTrashed: message.isTrashed,
        receivedAt: message.receivedAt,
      });
    } else if (existingJoin.isTrashed !== message.isTrashed) {
      await ctx.db.patch(existingJoin._id, { isTrashed: message.isTrashed });
    }
    return { success: true, alreadyApplied: true };
  }

  // If at cap, lazily prune any deleted labelIds awaiting async purgeLabelData
  let liveIds: Id<"labels">[] = [...existingIds];
  if (liveIds.length >= MAX_LABELS_PER_MESSAGE) {
    const checked = await Promise.all(
      liveIds.slice(0, MAX_LABELS_PER_MESSAGE).map(async (id) => {
        const doc = await ctx.db.get(id);
        return doc && doc.mailboxId === args.mailboxId ? id : null;
      })
    );
    liveIds = checked.filter((id): id is Id<"labels"> => id !== null);
    if (liveIds.length >= MAX_LABELS_PER_MESSAGE) {
      throw new Error(
        `Message label limit reached (maximum ${MAX_LABELS_PER_MESSAGE} per message)`
      );
    }
  }

  const nextLabelIds = [...liveIds, label._id];
  await ctx.db.patch(message._id, { labelIds: nextLabelIds });

  if (!existingJoin) {
    await ctx.db.insert("messageLabels", {
      domainId: message.domainId,
      mailboxId: message.mailboxId,
      labelId: label._id,
      messageId: message._id,
      isTrashed: message.isTrashed,
      receivedAt: message.receivedAt,
    });
  } else if (existingJoin.isTrashed !== message.isTrashed) {
    await ctx.db.patch(existingJoin._id, { isTrashed: message.isTrashed });
  }

  return { success: true, alreadyApplied: false };
}

/**
 * Downgrade-safe removal of a label from a message.
 * Succeeds even if the label doc was already deleted (mid-purge cleanup).
 */
export async function removeLabelFromMessageHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageId: Id<"messages">;
    labelId: Id<"labels">;
  }
): Promise<{ success: true }> {
  await requireMailboxAccess(ctx, args.mailboxId, "member");

  const message = await ctx.db.get(args.messageId);
  if (!message || message.mailboxId !== args.mailboxId) {
    throw new Error("Unauthorized: Message not found or access denied");
  }

  const existingIds = message.labelIds ?? [];
  if (existingIds.includes(args.labelId)) {
    const nextIds = existingIds.filter((id) => id !== args.labelId);
    await ctx.db.patch(message._id, { labelIds: nextIds });
  }

  const joinRows = await ctx.db
    .query("messageLabels")
    .withIndex("by_message_label", (q) =>
      q.eq("messageId", message._id).eq("labelId", args.labelId)
    )
    .take(10);

  for (const row of joinRows) {
    await ctx.db.delete(row._id);
  }

  return { success: true };
}

/**
 * Deduplicates a bounded message ID array while validating raw length FIRST
 * so duplicate-ID padding cannot bypass server batch limits.
 */
function validateAndDedupeBulkLabelMessageIds(
  rawMessageIds: readonly Id<"messages">[]
): Id<"messages">[] {
  if (rawMessageIds.length === 0) {
    throw new Error("At least one message is required");
  }
  if (rawMessageIds.length > MAX_BULK_MESSAGE_BATCH) {
    throw new Error(
      `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
    );
  }
  const seen = new Set<string>();
  const unique: Id<"messages">[] = [];
  for (const id of rawMessageIds) {
    const key = String(id);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(id);
    }
  }
  return unique;
}

/**
 * Pro-gated bulk label application onto up to MAX_BULK_MESSAGE_BATCH (15) messages.
 * - Enforces `requireMailboxAccess(ctx, mailboxId, "member")` and blocks alias mailboxes.
 * - Validates raw batch size BEFORE deduplicating.
 * - Verifies HMAC `proGateToken` bound to collision-proof `buildBulkLabelTargetId(labelId, uniqueIds)`.
 * - Atomically verifies label + EVERY message's `(mailboxId, domainId)` ownership AND all
 *   `MAX_LABELS_PER_MESSAGE` (20) caps (using a batch-shared dead-label cache) BEFORE ANY WRITES.
 */
export async function bulkApplyLabelToMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
    labelId: Id<"labels">;
    proGateToken: string;
  },
  deps?: ProGateDeps
): Promise<{
  success: true;
  appliedCount: number;
  alreadyAppliedCount: number;
}> {
  const { identity, mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage labels");
  }

  const uniqueMessageIds = validateAndDedupeBulkLabelMessageIds(
    args.messageIds
  );

  const gateCheck = await verifyProGateToken({
    secret: resolveSecret(deps),
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      action: "labels:bulkApply",
      targetId: buildBulkLabelTargetId(
        String(args.labelId),
        uniqueMessageIds.map((id) => String(id))
      ),
    },
    nowMs: deps?.nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  const [label, ...loadedMessages] = await Promise.all([
    ctx.db.get(args.labelId),
    ...uniqueMessageIds.map((id) => ctx.db.get(id)),
  ]);

  if (
    !label ||
    label.mailboxId !== args.mailboxId ||
    label.domainId !== mailbox.domainId
  ) {
    throw new Error("Unauthorized: Label not found or access denied");
  }

  const messages: Doc<"messages">[] = [];
  for (const msg of loadedMessages) {
    if (
      !msg ||
      msg.mailboxId !== args.mailboxId ||
      msg.domainId !== mailbox.domainId
    ) {
      throw new Error("Unauthorized: Message not found or access denied");
    }
    messages.push(msg);
  }

  // Phase 1 (read-only): pre-check MAX_LABELS_PER_MESSAGE across ALL messages needing the label
  // BEFORE ANY WRITES (including stale join-row repairs), sharing a dead-label lookup cache.
  const liveLabelCache = new Map<string, boolean>();
  liveLabelCache.set(String(label._id), true);

  const isLabelLiveForMailbox = async (
    candidateId: Id<"labels">
  ): Promise<boolean> => {
    const key = String(candidateId);
    const cached = liveLabelCache.get(key);
    if (cached !== undefined) return cached;
    const doc = await ctx.db.get(candidateId);
    const live = Boolean(
      doc &&
        doc.mailboxId === args.mailboxId &&
        doc.domainId === mailbox.domainId
    );
    liveLabelCache.set(key, live);
    return live;
  };

  const plannedWrites: Array<{
    message: Doc<"messages">;
    alreadyApplied: boolean;
    nextLabelIds?: Id<"labels">[];
  }> = [];

  for (const message of messages) {
    const existingIds = message.labelIds ?? [];
    if (existingIds.includes(label._id)) {
      plannedWrites.push({ message, alreadyApplied: true });
      continue;
    }

    let liveIds: Id<"labels">[] = [...existingIds];
    if (liveIds.length >= MAX_LABELS_PER_MESSAGE) {
      const checked = await Promise.all(
        liveIds.slice(0, MAX_LABELS_PER_MESSAGE).map(async (id) => {
          return (await isLabelLiveForMailbox(id)) ? id : null;
        })
      );
      liveIds = checked.filter((id): id is Id<"labels"> => id !== null);
      if (liveIds.length >= MAX_LABELS_PER_MESSAGE) {
        throw new Error(
          `Message label limit reached (maximum ${MAX_LABELS_PER_MESSAGE} per message)`
        );
      }
    }

    plannedWrites.push({
      message,
      alreadyApplied: false,
      nextLabelIds: [...liveIds, label._id],
    });
  }

  // Phase 2 (writes): all ownership & cap invariants verified; apply patches & sync join rows
  let appliedCount = 0;
  let alreadyAppliedCount = 0;

  for (const item of plannedWrites) {
    const { message, alreadyApplied, nextLabelIds } = item;
    const existingJoin = await ctx.db
      .query("messageLabels")
      .withIndex("by_message_label", (q) =>
        q.eq("messageId", message._id).eq("labelId", label._id)
      )
      .first();

    if (alreadyApplied) {
      alreadyAppliedCount++;
      if (!existingJoin) {
        await ctx.db.insert("messageLabels", {
          domainId: message.domainId,
          mailboxId: message.mailboxId,
          labelId: label._id,
          messageId: message._id,
          isTrashed: message.isTrashed,
          receivedAt: message.receivedAt,
        });
      } else if (existingJoin.isTrashed !== message.isTrashed) {
        await ctx.db.patch(existingJoin._id, { isTrashed: message.isTrashed });
      }
      continue;
    }

    await ctx.db.patch(message._id, { labelIds: nextLabelIds! });
    if (!existingJoin) {
      await ctx.db.insert("messageLabels", {
        domainId: message.domainId,
        mailboxId: message.mailboxId,
        labelId: label._id,
        messageId: message._id,
        isTrashed: message.isTrashed,
        receivedAt: message.receivedAt,
      });
    } else if (existingJoin.isTrashed !== message.isTrashed) {
      await ctx.db.patch(existingJoin._id, { isTrashed: message.isTrashed });
    }
    appliedCount++;
  }

  return { success: true, appliedCount, alreadyAppliedCount };
}

/**
 * Downgrade-safe bulk removal of a label from up to MAX_BULK_MESSAGE_BATCH (15) messages.
 * - Enforces `requireMailboxAccess(ctx, mailboxId, "member")` and raw batch bounds BEFORE deduplicating.
 * - Atomically verifies EVERY message's `(mailboxId, domainId)` BEFORE any writes.
 * - Does not require the parent `labels` doc to exist (safe during downgrade or mid-purge cleanup).
 */
export async function bulkRemoveLabelFromMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
    labelId: Id<"labels">;
  }
): Promise<{ success: true; removedCount: number }> {
  const { mailbox } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  const uniqueMessageIds = validateAndDedupeBulkLabelMessageIds(
    args.messageIds
  );

  const loadedMessages = await Promise.all(
    uniqueMessageIds.map((id) => ctx.db.get(id))
  );

  const messages: Doc<"messages">[] = [];
  for (const msg of loadedMessages) {
    if (
      !msg ||
      msg.mailboxId !== args.mailboxId ||
      msg.domainId !== mailbox.domainId
    ) {
      throw new Error("Unauthorized: Message not found or access denied");
    }
    messages.push(msg);
  }

  let removedCount = 0;
  for (const message of messages) {
    const existingIds = message.labelIds ?? [];
    let hadLabel = false;

    if (existingIds.includes(args.labelId)) {
      const nextIds = existingIds.filter((id) => id !== args.labelId);
      await ctx.db.patch(message._id, { labelIds: nextIds });
      hadLabel = true;
    }

    const joinRows = await ctx.db
      .query("messageLabels")
      .withIndex("by_message_label", (q) =>
        q.eq("messageId", message._id).eq("labelId", args.labelId)
      )
      .take(10);

    for (const row of joinRows) {
      await ctx.db.delete(row._id);
      hadLabel = true;
    }

    if (hadLabel) {
      removedCount++;
    }
  }

  return { success: true, removedCount };
}

/**
 * Syncs `messageLabels.isTrashed` whenever a message is trashed or restored.
 * Uses the `by_message_label` prefix index (bounded <= DELETE_BATCH_SIZE).
 */
export async function syncMessageLabelsTrashState(
  ctx: MutationCtx,
  messageId: Id<"messages">,
  isTrashed: boolean
): Promise<void> {
  const rows = await ctx.db
    .query("messageLabels")
    .withIndex("by_message_label", (q) => q.eq("messageId", messageId))
    .take(DELETE_BATCH_SIZE);

  for (const row of rows) {
    if (row.isTrashed !== isTrashed) {
      await ctx.db.patch(row._id, { isTrashed });
    }
  }
}

/**
 * Deletes all `messageLabels` join rows for a permanently deleted message.
 */
export async function deleteMessageLabelsForMessage(
  ctx: MutationCtx,
  messageId: Id<"messages">
): Promise<number> {
  const rows = await ctx.db
    .query("messageLabels")
    .withIndex("by_message_label", (q) => q.eq("messageId", messageId))
    .take(DELETE_BATCH_SIZE);

  for (const row of rows) {
    await ctx.db.delete(row._id);
  }
  return rows.length;
}

/**
 * Hardened removal-only handler for legacy `messages:updateLabels` / `mutations:updateLabels`.
 * Prevents arbitrary unbounded writes and Pro-gate bypasses while preserving removal of any
 * pre-existing legacy string labels.
 */
export async function hardenedRemoveLegacyLabelsHandler(
  ctx: MutationCtx,
  args: {
    messageId: Id<"messages">;
    labels: string[];
  }
): Promise<{ success: true }> {
  const { message, mailbox } = await requireMessageAccess(
    ctx,
    args.messageId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot manage labels");
  }

  if (args.labels.length > MAX_LABELS_PER_MESSAGE) {
    throw new Error(
      `Message label limit reached (maximum ${MAX_LABELS_PER_MESSAGE} per message)`
    );
  }

  const existingSet = new Set(message.labels ?? []);
  const seen = new Set<string>();
  const nextLabels: string[] = [];

  for (const raw of args.labels) {
    if (
      typeof raw !== "string" ||
      raw.trim().length === 0 ||
      raw.length > MAX_LABEL_NAME_CHARS ||
      CONTROL_CHAR_RE.test(raw)
    ) {
      throw new Error("Invalid label name");
    }
    if (!existingSet.has(raw)) {
      throw new Error(
        "Use the Pro custom labels API to add new labels to messages"
      );
    }
    if (!seen.has(raw)) {
      seen.add(raw);
      nextLabels.push(raw);
    }
  }

  await ctx.db.patch(args.messageId, { labels: nextLabels });
  return { success: true };
}
