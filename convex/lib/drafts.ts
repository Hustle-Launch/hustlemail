/**
 * Pure, testable Convex handlers for private per-user webmail compose drafts.
 *
 * Security, Reliability & Bounded-Egress Invariants:
 * - Zero `.collect()` calls; zero `ctx.storage.getUrl` calls.
 * - Strictly private to `ownerClerkId === identity.subject` AND live `member`+ RBAC on a
 *   non-alias mailbox (shared-mailbox members NEVER see each other's drafts).
 * - BCC is intentionally NEVER persisted in `drafts` (consistent with Sent BCC privacy).
 * - Text-only drafts work even on pending-DNS domains so users can draft while DNS propagates.
 * - Enforces combined `utf8ByteLength(bodyText) + utf8ByteLength(bodyHtml) <= 256 KiB`,
 *   `MAX_DRAFTS_PER_USER_MAILBOX = 20` (checked ONLY on insert to avoid autosave read-amp),
 *   and `MAX_DRAFT_ATTACHMENTS_PER_MAILBOX = 50` (closes Free-tier storage bypass).
 * - Cross-connection resurrection guard: `saveDraftHandler` never re-inserts when `draftId`
 *   is missing from DB or when `outboundQueue.by_mailbox_compose_key` already recorded a send
 *   for that session's `composeKey` (returns `{ deleted: true }`).
 * - Optimistic concurrency via monotonic `revision` + `expectedRevision` / `forceOverwrite`.
 * - Atomic `storedAttachments` promotion (`"pending" -> "draft"`, clearing `expiresAt`) and
 *   unreferenced blob cleanup when attachments are removed or drafts are discarded.
 * - Maintains O(1) `userDraftCounters` ONLY on draft create/delete (zero churn on autosaves).
 */

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { requireMailboxAccess, resolveMailboxAccess } from "./auth";
import {
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  deleteStorageBlobIfUnreferenced,
} from "./attachments";
import {
  MAX_DRAFTS_PER_USER_MAILBOX,
  MAX_DRAFT_ATTACHMENTS_PER_MAILBOX,
  MAX_DRAFT_COMPOSE_KEY_CHARS,
  MAX_DRAFT_FIELD_CHARS,
  MAX_MESSAGE_BODY_BYTES,
  clampLimit,
  utf8ByteLength,
} from "./limits";
import { buildMessageSnippet } from "./messages";
import { applyUserDraftCounterDelta } from "./stats";

export type DraftComposeMode = "new" | "reply" | "replyAll" | "forward";

const COMPOSE_KEY_RE = /^[a-zA-Z0-9._:-]{1,160}$/;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;
const CONTROL_CHAR_STRIP_RE = /[\u0000-\u001f\u007f]/g;
const MAX_DRAFT_SUBJECT_CHARS = 998;
const MAX_DRAFT_REFERENCES = 20;

export interface DraftAttachmentProjection {
  storageId: Id<"_storage">;
  filename: string;
  contentType: string;
  size: number;
  missing?: boolean;
}

export interface DraftSummaryProjection {
  _id: Id<"drafts">;
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: Id<"messages">;
  to: string;
  cc: string;
  subject: string;
  snippet: string;
  attachmentCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface DraftDetailProjection {
  _id: Id<"drafts">;
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: Id<"messages">;
  inReplyTo?: string;
  references?: string[];
  to: string;
  cc: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  snippet: string;
  attachments: DraftAttachmentProjection[];
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export function toDraftSummary(doc: Doc<"drafts">): DraftSummaryProjection {
  return {
    _id: doc._id,
    domainId: doc.domainId,
    mailboxId: doc.mailboxId,
    composeKey: doc.composeKey,
    mode: doc.mode,
    ...(doc.sourceMessageId ? { sourceMessageId: doc.sourceMessageId } : {}),
    to: doc.to,
    cc: doc.cc,
    subject: doc.subject,
    snippet: doc.snippet,
    attachmentCount: doc.attachments.length,
    revision: doc.revision,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function sanitizeDraftField(raw: string | undefined, maxChars: number): string {
  if (typeof raw !== "string") return "";
  return raw.replace(CONTROL_CHAR_STRIP_RE, " ").slice(0, maxChars);
}

function sanitizeDraftComposeKey(raw: string): string {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (
    !trimmed ||
    trimmed.length > MAX_DRAFT_COMPOSE_KEY_CHARS ||
    !COMPOSE_KEY_RE.test(trimmed)
  ) {
    throw new Error("Invalid draft compose key");
  }
  return trimmed;
}

function sanitizeOptionalHeader(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !HEADER_MESSAGE_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeReferences(raw: string[] | undefined): string[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = sanitizeOptionalHeader(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_DRAFT_REFERENCES) break;
    }
  }
  return out.length > 0 ? out : undefined;
}

export interface SaveDraftArgs {
  draftId?: Id<"drafts">;
  mailboxId: Id<"mailboxes">;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: Id<"messages">;
  inReplyTo?: string;
  references?: string[];
  to: string;
  cc: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  attachmentStorageIds: Id<"_storage">[];
  expectedRevision?: number;
  forceOverwrite?: boolean;
}

export type SaveDraftResult =
  | {
      status: "saved";
      draftId: Id<"drafts">;
      revision: number;
      updatedAt: number;
      droppedStorageIds: Id<"_storage">[];
    }
  | {
      status: "conflict";
      draftId: Id<"drafts">;
      revision: number;
      updatedAt: number;
      serverDraft: DraftDetailProjection;
    }
  | {
      status: "deleted";
    };

async function hydrateDraftDetail(
  ctx: QueryCtx | MutationCtx,
  draft: Doc<"drafts">
): Promise<DraftDetailProjection> {
  const hydratedAttachments: DraftAttachmentProjection[] = [];
  for (const att of draft.attachments.slice(0, MAX_OUTBOUND_ATTACHMENTS)) {
    const storedRow = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", att.storageId))
      .first();
    const blobExists = storedRow ? await ctx.db.system.get(att.storageId) : null;
    const isValidForDraft = Boolean(
      storedRow &&
        blobExists &&
        storedRow.status === "draft" &&
        storedRow.draftId === draft._id &&
        storedRow.mailboxId === draft.mailboxId &&
        storedRow.domainId === draft.domainId &&
        storedRow.uploadedByClerkId === draft.ownerClerkId &&
        !storedRow.outboundId
    );
    hydratedAttachments.push({
      storageId: att.storageId,
      filename: storedRow?.filename ?? att.filename,
      contentType: storedRow?.contentType ?? att.contentType,
      size: storedRow?.size ?? att.size,
      ...(isValidForDraft ? {} : { missing: true }),
    });
  }

  return {
    _id: draft._id,
    domainId: draft.domainId,
    mailboxId: draft.mailboxId,
    composeKey: draft.composeKey,
    mode: draft.mode,
    ...(draft.sourceMessageId ? { sourceMessageId: draft.sourceMessageId } : {}),
    ...(draft.inReplyTo ? { inReplyTo: draft.inReplyTo } : {}),
    ...(draft.references ? { references: draft.references } : {}),
    to: draft.to,
    cc: draft.cc,
    subject: draft.subject,
    bodyHtml: draft.bodyHtml,
    bodyText: draft.bodyText,
    snippet: draft.snippet,
    attachments: hydratedAttachments,
    revision: draft.revision,
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
  };
}

/**
 * Pure testable handler for `drafts:save`.
 */
export async function saveDraftHandler(
  ctx: MutationCtx,
  args: SaveDraftArgs,
  nowMs: number = Date.now()
): Promise<SaveDraftResult> {
  const { identity, mailbox, domain } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot save drafts");
  }

  const composeKey = sanitizeDraftComposeKey(args.composeKey);
  const to = sanitizeDraftField(args.to, MAX_DRAFT_FIELD_CHARS);
  const cc = sanitizeDraftField(args.cc, MAX_DRAFT_FIELD_CHARS);
  const subject = sanitizeDraftField(args.subject, MAX_DRAFT_SUBJECT_CHARS);
  const bodyHtml = typeof args.bodyHtml === "string" ? args.bodyHtml : "";
  const bodyText = typeof args.bodyText === "string" ? args.bodyText : "";

  const totalBodyBytes = utf8ByteLength(bodyText) + utf8ByteLength(bodyHtml);
  if (totalBodyBytes > MAX_MESSAGE_BODY_BYTES) {
    throw new Error("Draft body exceeds 256 KB limit");
  }

  const cleanInReplyTo = sanitizeOptionalHeader(args.inReplyTo);
  const cleanReferences = sanitizeReferences(args.references);

  // Deduplicate requested attachment storageIds preserving order
  const requestedStorageIds: Id<"_storage">[] = [];
  const seenStorageIds = new Set<string>();
  for (const sid of args.attachmentStorageIds ?? []) {
    const key = String(sid).trim();
    if (!key || seenStorageIds.has(key)) continue;
    seenStorageIds.add(key);
    requestedStorageIds.push(sid);
  }
  if (requestedStorageIds.length > MAX_OUTBOUND_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_OUTBOUND_ATTACHMENTS} attachments allowed`);
  }

  // Locate existing draft: if args.draftId was explicitly provided and no longer exists,
  // NEVER resurrect it (guards cross-connection race with Send/Discard).
  let existing: Doc<"drafts"> | null = null;
  if (args.draftId) {
    const found = await ctx.db.get(args.draftId);
    if (!found) {
      return { status: "deleted" };
    }
    if (
      found.ownerClerkId !== identity.subject ||
      found.mailboxId !== args.mailboxId
    ) {
      throw new Error("Unauthorized: Draft not found or access denied");
    }
    existing = found;
  } else {
    // Check if THIS user's compose session was already enqueued/sent on another connection
    // (scoped by createdByClerkId so shared-mailbox peers cannot interfere via shared composeKey)
    const alreadyQueuedRows = await ctx.db
      .query("outboundQueue")
      .withIndex("by_mailbox_compose_key", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("composeKey", composeKey)
      )
      .take(5);
    if (
      alreadyQueuedRows.some((row) => row.createdByClerkId === identity.subject)
    ) {
      return { status: "deleted" };
    }

    existing = await ctx.db
      .query("drafts")
      .withIndex("by_owner_mailbox_key", (q) =>
        q
          .eq("ownerClerkId", identity.subject)
          .eq("mailboxId", args.mailboxId)
          .eq("composeKey", composeKey)
      )
      .first();
  }

  // Optimistic concurrency check on updates
  if (
    existing &&
    !args.forceOverwrite &&
    typeof args.expectedRevision === "number" &&
    existing.revision !== args.expectedRevision
  ) {
    const serverDraft = await hydrateDraftDetail(ctx, existing);
    return {
      status: "conflict",
      draftId: existing._id,
      revision: existing.revision,
      updatedAt: existing.updatedAt,
      serverDraft,
    };
  }

  // Validate sourceMessageId belongs to the same mailbox if provided on insert
  let validSourceMessageId: Id<"messages"> | undefined = existing?.sourceMessageId;
  if (!existing && args.sourceMessageId) {
    const src = await ctx.db.get(args.sourceMessageId);
    if (src && src.mailboxId === args.mailboxId) {
      validSourceMessageId = src._id;
    }
  }

  // Enforce non-empty content and per-user-mailbox draft cap ONLY on new insert (zero autosave read-amp!)
  if (!existing) {
    const strippedHtml = bodyHtml
      .replace(/<p>\s*(?:<br\s*\/?>)?\s*<\/p>/gi, "")
      .replace(/<br\s*\/?>/gi, "")
      .trim();
    if (
      !to.trim() &&
      !cc.trim() &&
      !subject.trim() &&
      !bodyText.trim() &&
      !strippedHtml &&
      requestedStorageIds.length === 0
    ) {
      throw new Error("Draft cannot be empty");
    }
    const currentDrafts = await ctx.db
      .query("drafts")
      .withIndex("by_owner_mailbox_updated", (q) =>
        q.eq("ownerClerkId", identity.subject).eq("mailboxId", args.mailboxId)
      )
      .take(MAX_DRAFTS_PER_USER_MAILBOX);
    if (currentDrafts.length >= MAX_DRAFTS_PER_USER_MAILBOX) {
      throw new Error(
        `Draft limit reached (maximum ${MAX_DRAFTS_PER_USER_MAILBOX} drafts per mailbox). Discard or send an existing draft first.`
      );
    }
  }

  // Validate requested attachment references against storedAttachments.
  // Missing/expired refs are gracefully dropped and reported in `droppedStorageIds`
  // so text autosaves never get wedged.
  const effectiveMaxSingle = clampEffectiveSingleAttachmentMax(
    domain.config?.maxAttachmentSize
  );
  const validAttachments: Array<{
    storageId: Id<"_storage">;
    filename: string;
    contentType: string;
    size: number;
  }> = [];
  const pendingRowsToPromote: Array<Doc<"storedAttachments">> = [];
  const droppedStorageIds: Id<"_storage">[] = [];
  let totalAttBytes = 0;

  for (const sid of requestedStorageIds) {
    const storedRow = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", sid))
      .first();

    if (!storedRow) {
      droppedStorageIds.push(sid);
      continue;
    }

    const ownedByCaller =
      storedRow.direction === "outbound" &&
      storedRow.mailboxId === args.mailboxId &&
      storedRow.domainId === mailbox.domainId &&
      storedRow.uploadedByClerkId === identity.subject &&
      !storedRow.outboundId;

    if (!ownedByCaller) {
      throw new Error("Unauthorized: Invalid attachment reference for draft");
    }

    if (storedRow.status === "attached" || storedRow.status === "queued") {
      throw new Error("Unauthorized: Attachment is already attached or queued");
    }

    if (storedRow.status === "draft") {
      // Prevent cross-draft attachment stealing
      if (!existing || storedRow.draftId !== existing._id) {
        throw new Error("Unauthorized: Attachment belongs to another draft");
      }
    } else if (storedRow.status === "pending") {
      if (storedRow.draftId) {
        throw new Error("Unauthorized: Attachment belongs to another draft");
      }
      if (
        typeof storedRow.expiresAt === "number" &&
        storedRow.expiresAt <= nowMs
      ) {
        droppedStorageIds.push(sid);
        continue;
      }
    }

    const blobMeta = await ctx.db.system.get(sid);
    if (!blobMeta) {
      droppedStorageIds.push(sid);
      continue;
    }

    if (storedRow.size > effectiveMaxSingle) {
      throw new Error("Attachment exceeds per-file size limit");
    }
    totalAttBytes += storedRow.size;
    if (totalAttBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      throw new Error("Total attachment size exceeds 10 MB limit");
    }

    validAttachments.push({
      storageId: storedRow.storageId,
      filename: storedRow.filename,
      contentType: storedRow.contentType,
      size: storedRow.size,
    });
    if (storedRow.status === "pending") {
      pendingRowsToPromote.push(storedRow);
    }
  }

  // Enforce per-mailbox cap on "draft" storedAttachments ONLY when promoting new pending blobs
  if (pendingRowsToPromote.length > 0) {
    const existingDraftAtts = await ctx.db
      .query("storedAttachments")
      .withIndex("by_mailbox_status", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("status", "draft")
      )
      .take(MAX_DRAFT_ATTACHMENTS_PER_MAILBOX);
    if (
      existingDraftAtts.length + pendingRowsToPromote.length >
      MAX_DRAFT_ATTACHMENTS_PER_MAILBOX
    ) {
      throw new Error(
        `Too many draft attachments in this mailbox (maximum ${MAX_DRAFT_ATTACHMENTS_PER_MAILBOX}). Remove unused draft attachments first.`
      );
    }
  }

  const snippet = buildMessageSnippet(bodyText, bodyHtml);
  let targetDraftId: Id<"drafts">;
  let nextRevision: number;

  if (existing) {
    nextRevision = existing.revision + 1;
    await ctx.db.patch(existing._id, {
      to,
      cc,
      subject,
      bodyHtml,
      bodyText,
      snippet,
      attachments: validAttachments,
      ...(cleanInReplyTo !== undefined ? { inReplyTo: cleanInReplyTo } : {}),
      ...(cleanReferences !== undefined ? { references: cleanReferences } : {}),
      revision: nextRevision,
      updatedAt: nowMs,
    });
    targetDraftId = existing._id;
  } else {
    nextRevision = 1;
    targetDraftId = await ctx.db.insert("drafts", {
      domainId: mailbox.domainId,
      mailboxId: args.mailboxId,
      ownerClerkId: identity.subject,
      composeKey,
      mode: args.mode,
      ...(validSourceMessageId ? { sourceMessageId: validSourceMessageId } : {}),
      ...(cleanInReplyTo ? { inReplyTo: cleanInReplyTo } : {}),
      ...(cleanReferences ? { references: cleanReferences } : {}),
      to,
      cc,
      subject,
      bodyHtml,
      bodyText,
      snippet,
      attachments: validAttachments,
      revision: nextRevision,
      createdAt: nowMs,
      updatedAt: nowMs,
    });
    await applyUserDraftCounterDelta(
      ctx,
      identity.subject,
      args.mailboxId,
      mailbox.domainId,
      1,
      nowMs
    );
  }

  // Promote newly linked pending storedAttachments -> "draft" (clearing 2h pending expiresAt)
  for (const row of pendingRowsToPromote) {
    await ctx.db.patch(row._id, {
      status: "draft",
      draftId: targetDraftId,
      expiresAt: undefined,
    });
  }

  // Detach & delete any previously bound draft attachments that were removed from the draft
  if (existing) {
    const keepStorageIds = new Set(
      validAttachments.map((a) => String(a.storageId))
    );
    const boundRows = await ctx.db
      .query("storedAttachments")
      .withIndex("by_draft", (q) => q.eq("draftId", targetDraftId))
      .take(MAX_OUTBOUND_ATTACHMENTS + 5);
    for (const bound of boundRows) {
      if (
        bound.status === "draft" &&
        !keepStorageIds.has(String(bound.storageId))
      ) {
        await ctx.db.delete(bound._id);
        await deleteStorageBlobIfUnreferenced(ctx, bound.storageId);
      }
    }
  }

  return {
    status: "saved",
    draftId: targetDraftId,
    revision: nextRevision,
    updatedAt: nowMs,
    droppedStorageIds,
  };
}

/**
 * Pure testable handler for `drafts:listByMailbox`.
 * Bounded zero-filter query returning lightweight summaries (zero bodies/storageIds).
 */
export async function listDraftsByMailboxHandler(
  ctx: QueryCtx,
  args: { mailboxId: Id<"mailboxes">; limit?: number }
): Promise<DraftSummaryProjection[]> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    args.mailboxId,
    "member"
  );
  if (!access.allowed || !access.mailbox || access.mailbox.type === "alias") {
    return [];
  }

  const limit = clampLimit(
    args.limit,
    MAX_DRAFTS_PER_USER_MAILBOX,
    MAX_DRAFTS_PER_USER_MAILBOX
  );
  const rows = await ctx.db
    .query("drafts")
    .withIndex("by_owner_mailbox_updated", (q) =>
      q.eq("ownerClerkId", identity.subject).eq("mailboxId", args.mailboxId)
    )
    .order("desc")
    .take(limit);

  return rows.map(toDraftSummary);
}

/**
 * Pure testable handler for `drafts:get`.
 * Strictly enforces owner + live member RBAC, returning `null` uniformly on denial/missing.
 */
export async function getDraftHandler(
  ctx: QueryCtx,
  args: { draftId: string }
): Promise<DraftDetailProjection | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const trimmed =
    typeof args.draftId === "string" ? args.draftId.trim() : "";
  if (!trimmed) return null;

  const normalizedId = ctx.db.normalizeId("drafts", trimmed);
  if (!normalizedId) return null;

  const draft = await ctx.db.get(normalizedId);
  if (!draft || draft.ownerClerkId !== identity.subject) return null;

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    draft.mailboxId,
    "member"
  );
  if (!access.allowed || !access.mailbox || access.mailbox.type === "alias") {
    return null;
  }

  return await hydrateDraftDetail(ctx, draft);
}

/**
 * Pure testable handler for `drafts:discard`.
 * Supports discarding by `draftId` OR by `(mailboxId, composeKey)` to close pre-first-save races.
 * Deletes the draft, its `"draft"` `storedAttachments` rows, unreferenced `_storage` blobs,
 * and decrements O(1) `userDraftCounters`.
 */
export async function discardDraftHandler(
  ctx: MutationCtx,
  args: {
    draftId?: Id<"drafts">;
    mailboxId?: Id<"mailboxes">;
    composeKey?: string;
  },
  nowMs: number = Date.now()
): Promise<{ success: true; deleted: boolean }> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthorized: Must be logged in");
  }

  let draft: Doc<"drafts"> | null = null;
  if (args.draftId) {
    draft = await ctx.db.get(args.draftId);
    if (!draft) {
      return { success: true, deleted: false };
    }
    if (draft.ownerClerkId !== identity.subject) {
      throw new Error("Unauthorized: Draft not found or access denied");
    }
  } else if (args.mailboxId && args.composeKey) {
    const cleanKey = sanitizeDraftComposeKey(args.composeKey);
    draft = await ctx.db
      .query("drafts")
      .withIndex("by_owner_mailbox_key", (q) =>
        q
          .eq("ownerClerkId", identity.subject)
          .eq("mailboxId", args.mailboxId!)
          .eq("composeKey", cleanKey)
      )
      .first();
    if (!draft) {
      return { success: true, deleted: false };
    }
  } else {
    throw new Error("Draft identifier is required");
  }

  const access = await resolveMailboxAccess(
    ctx,
    identity.subject,
    draft.mailboxId,
    "member"
  );
  if (!access.allowed || !access.mailbox || access.mailbox.type === "alias") {
    throw new Error("Unauthorized: Draft not found or access denied");
  }

  // Delete all "draft" storedAttachments bound to this draft + unreferenced blobs
  const boundAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_draft", (q) => q.eq("draftId", draft._id))
    .take(MAX_OUTBOUND_ATTACHMENTS + 5);

  const sids = new Set<Id<"_storage">>();
  for (const row of boundAtts) {
    if (row.status === "draft") {
      sids.add(row.storageId);
      await ctx.db.delete(row._id);
    }
  }
  await ctx.db.delete(draft._id);
  for (const sid of sids) {
    await deleteStorageBlobIfUnreferenced(ctx, sid);
  }

  await applyUserDraftCounterDelta(
    ctx,
    draft.ownerClerkId,
    draft.mailboxId,
    draft.domainId,
    -1,
    nowMs
  );

  return { success: true, deleted: true };
}
