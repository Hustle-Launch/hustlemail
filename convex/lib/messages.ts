/**
 * Shared bounded message query & mutation helpers used by `convex/queries.ts`,
 * `convex/mutations.ts`, and `convex/messages.ts`.
 * Zero `.collect()` calls; all folder/search reads use zero-filter indexes,
 * enforce folder state mutual-exclusivity, strip `authHeaders` on public reads,
 * enforce HMAC delivery receipts on Sent recording, and guarantee idempotent
 * provider-scoped inbound ingestion.
 */

import { PaginationOptions } from "convex/server";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { requireMailboxAccess, requireMessageAccess } from "./auth";
import {
  DEFAULT_MESSAGES_PAGE,
  DEFAULT_SEARCH_PAGE,
  MAX_AUTH_HEADERS_BYTES,
  MAX_BUFFERED_DELIVERY_EVENTS,
  MAX_BULK_DELETE_BATCH,
  MAX_BULK_MESSAGE_BATCH,
  MAX_INBOUND_ATTACHMENTS,
  MAX_MESSAGE_BODY_BYTES,
  MAX_MESSAGES_PAGE,
  MAX_SEARCH_PAGE,
  MAX_THREAD_BODY_BYTES,
  MAX_THREAD_MESSAGES,
  type PublicAttachmentProjection,
  clampLimit,
  stripAuthHeaders,
  toMessageSummary,
  truncateUtf8Safe,
  utf8ByteLength,
} from "./limits";
import {
  applyDeliveryEventToMessage,
  type MessageDeliveryPatch,
} from "./delivery";
import {
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  deleteStorageBlobIfUnreferenced,
  validateAttachmentPolicy,
} from "./attachments";
import { isDomainDkimVerified } from "./dkim_shared";
import { isValidEmailAddress } from "./mailboxes";
import {
  resolveSentReceiptSecret,
  verifySentDeliveryReceipt,
} from "./sent_receipt";
import {
  applyBulkMessageCounterDelta,
  applyDailySpamDelta,
  applyMessageCounterDelta,
  readSingleMailboxUnreadCounts,
  recordDailyMessageStat,
} from "./stats";
import {
  deleteMessageLabelsForMessage,
  syncMessageLabelsTrashState,
} from "./labels";
import { applyInboundRulesForMessage } from "./rules";

export type MessageFolder =
  | "inbox"
  | "all"
  | "unread"
  | "sent"
  | "starred"
  | "archive"
  | "archived"
  | "trash"
  | "spam";

export type SearchFolderFilter = "exclude" | "only" | "all";

function buildFolderQuery(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">,
  folder: MessageFolder,
  cursor?: number
) {
  const validCursor =
    typeof cursor === "number" && Number.isFinite(cursor) ? cursor : undefined;

  switch (folder) {
    case "inbox":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_inbox", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isArchived", false)
            .eq("isTrashed", false)
            .eq("isSpam", false)
            .eq("isSent", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "all":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_active", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isArchived", false)
            .eq("isTrashed", false)
            .eq("isSpam", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "unread":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_unread_inbox", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isRead", false)
            .eq("isArchived", false)
            .eq("isTrashed", false)
            .eq("isSpam", false)
            .eq("isSent", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "sent":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_sent", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isSent", true)
            .eq("isTrashed", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "starred":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_starred", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isStarred", true)
            .eq("isTrashed", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "archive":
    case "archived":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_archived", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isArchived", true)
            .eq("isTrashed", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "spam":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_spam", (q) => {
          const base = q
            .eq("mailboxId", mailboxId)
            .eq("isSpam", true)
            .eq("isTrashed", false);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");

    case "trash":
      return ctx.db
        .query("messages")
        .withIndex("by_mailbox_trashed", (q) => {
          const base = q.eq("mailboxId", mailboxId).eq("isTrashed", true);
          return validCursor !== undefined ? base.lt("receivedAt", validCursor) : base;
        })
        .order("desc");
  }
}

/**
 * Lists bounded message summaries for a mailbox folder using zero-filter composite indexes.
 */
export async function listMailboxMessages(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    folder: MessageFolder;
    limit?: number;
    cursor?: number;
  }
) {
  const limit = clampLimit(args.limit, DEFAULT_MESSAGES_PAGE, MAX_MESSAGES_PAGE);
  const rows = await buildFolderQuery(
    ctx,
    args.mailboxId,
    args.folder,
    args.cursor
  ).take(limit);

  return rows.map(toMessageSummary);
}

/**
 * Lossless paginated message listing using Convex native .paginate().
 * Automatically tie-breaks identical millisecond receivedAt values.
 */
export async function listMailboxMessagesPaginated(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    folder: MessageFolder;
    paginationOpts: PaginationOptions;
  }
) {
  const cappedNumItems = clampLimit(
    args.paginationOpts.numItems,
    DEFAULT_MESSAGES_PAGE,
    MAX_MESSAGES_PAGE
  );
  const result = await buildFolderQuery(
    ctx,
    args.mailboxId,
    args.folder
  ).paginate({
    ...args.paginationOpts,
    numItems: cappedNumItems,
  });

  return {
    ...result,
    page: result.page.map(toMessageSummary),
  };
}

/**
 * Fetches newest <= MAX_THREAD_MESSAGES messages in a mailbox-scoped thread,
 * returned in ascending chronological order.
 */
export async function getThreadMessages(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">,
  threadId: string
) {
  const newest = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_thread", (q) =>
      q.eq("mailboxId", mailboxId).eq("threadId", threadId)
    )
    .order("desc")
    .take(MAX_THREAD_MESSAGES);

  return newest.reverse();
}

export type ThreadMessageWithBudget<T extends Doc<"messages">> = Omit<
  T,
  | "authHeaders"
  | "hiddenDeliveryStatus"
  | "hiddenDeliveryBounceType"
  | "hiddenDeliveryUpdatedAt"
  | "attachments"
> & {
  attachments: PublicAttachmentProjection[];
  bodyTruncated?: boolean;
};

/**
 * Strips `authHeaders`, internal hidden-BCC fields, and raw attachment storageId/externalUrl,
 * emits auth-scoped `downloadPath` when requested, and enforces a cumulative UTF-8 body byte
 * budget across thread messages, allocating budget newest-to-oldest (reserving `primaryMessageId`
 * first when provided) so newest messages are never starved by older large HTML emails.
 * When `deduplicatePrimaryId` is set, omits duplicate `bodyHtml`/`bodyText` on that
 * entry because the caller already includes them on the top-level primary message.
 */
export function applyThreadBodyBudget<T extends Doc<"messages">>(
  thread: T[],
  options: {
    primaryMessage?: T | null;
    deduplicatePrimaryId?: Id<"messages">;
    maxBodyBytes?: number;
    includeDownloadPath?: boolean;
  } = {}
): ThreadMessageWithBudget<T>[] {
  const budget = options.maxBodyBytes ?? MAX_THREAD_BODY_BYTES;
  let usedBytes = 0;

  if (options.primaryMessage) {
    usedBytes +=
      utf8ByteLength(options.primaryMessage.bodyHtml ?? "") +
      utf8ByteLength(options.primaryMessage.bodyText ?? "");
  }

  const out: Array<ThreadMessageWithBudget<T> | undefined> = new Array(
    thread.length
  );

  // Traverse newest-to-oldest so recent messages always retain full bodies
  for (let i = thread.length - 1; i >= 0; i--) {
    const raw = stripAuthHeaders(thread[i], {
      includeDownloadPath: Boolean(options.includeDownloadPath),
    });
    if (
      options.deduplicatePrimaryId &&
      thread[i]._id === options.deduplicatePrimaryId
    ) {
      const { bodyHtml: _h, bodyText: _t, ...withoutBodies } = raw;
      out[i] = withoutBodies as ThreadMessageWithBudget<T>;
      continue;
    }

    const msgBytes =
      utf8ByteLength(thread[i].bodyHtml ?? "") +
      utf8ByteLength(thread[i].bodyText ?? "");

    if (msgBytes === 0 || usedBytes + msgBytes <= budget) {
      usedBytes += msgBytes;
      out[i] = raw as ThreadMessageWithBudget<T>;
    } else {
      const { bodyHtml: _h, bodyText: _t, ...withoutBodies } = raw;
      out[i] = {
        ...(withoutBodies as ThreadMessageWithBudget<T>),
        bodyTruncated: true,
      };
    }
  }

  return out.filter((item): item is ThreadMessageWithBudget<T> => Boolean(item));
}

/**
 * Searches messages by subject within a mailbox, returning lightweight summaries.
 * Filters Trash/Spam server-side via search index filterFields before `.take(limit)`
 * (defaulting to excluding both Trash and Spam).
 */
export async function searchMailboxMessages(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    query: string;
    limit?: number;
    trashFilter?: SearchFolderFilter;
    spamFilter?: SearchFolderFilter;
  }
) {
  const trimmed = args.query.trim();
  if (!trimmed) return [];

  const trashFilter: SearchFolderFilter = args.trashFilter ?? "exclude";
  const spamFilter: SearchFolderFilter = args.spamFilter ?? "exclude";
  const limit = clampLimit(args.limit, DEFAULT_SEARCH_PAGE, MAX_SEARCH_PAGE);

  const results = await ctx.db
    .query("messages")
    .withSearchIndex("search_messages", (q) => {
      let builder = q.search("subject", trimmed).eq("mailboxId", args.mailboxId);
      if (trashFilter === "exclude") {
        builder = builder.eq("isTrashed", false);
      } else if (trashFilter === "only") {
        builder = builder.eq("isTrashed", true);
      }
      if (spamFilter === "exclude") {
        builder = builder.eq("isSpam", false);
      } else if (spamFilter === "only") {
        builder = builder.eq("isSpam", true);
      }
      return builder;
    })
    .take(limit);

  return results.map(toMessageSummary);
}

/**
 * Lists recent messages for a mailbox (bounded summary view, no bodyHtml/bodyText).
 */
export async function listRecentMailboxMessages(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">,
  limit?: number
) {
  const capped = clampLimit(limit, DEFAULT_MESSAGES_PAGE, MAX_MESSAGES_PAGE);
  const rows = await ctx.db
    .query("messages")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailboxId))
    .order("desc")
    .take(capped);

  return rows.map(toMessageSummary);
}

/**
 * Returns unread counts for a single mailbox via O(1) counters with bounded fallback.
 */
export async function countMailboxUnread(
  ctx: QueryCtx,
  mailboxId: Id<"mailboxes">
) {
  return await readSingleMailboxUnreadCounts(ctx, mailboxId);
}

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;
const PROVIDER_MSG_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;

const MAX_SENT_RECIPIENTS = 50;
const MAX_SENT_SUBJECT_CHARS = 998;
const MAX_SENT_ATTACHMENTS = 10;
const MAX_SENT_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_SENT_FILENAME_CHARS = 255;
const MAX_INBOUND_RECIPIENTS = 50;
const MAX_INBOUND_REFERENCES = 5;
const ALLOWED_AUTH_RESULTS = new Set([
  "pass",
  "fail",
  "softfail",
  "neutral",
  "none",
  "temperror",
  "permerror",
]);

export function buildMessageSnippet(bodyText?: string, bodyHtml?: string): string {
  const source = (bodyText && bodyText.trim()) || bodyHtml || "";
  const collapsed = source
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return truncateUtf8Safe(collapsed, 300).value;
}

/**
 * Archives an active non-sent, non-trashed, non-spam message and updates O(1) counters.
 */
export async function archiveMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  if (message.isSent) {
    throw new Error("Sent messages cannot be archived");
  }
  if (message.isTrashed) {
    throw new Error("Restore message from Trash before archiving");
  }
  if (message.isSpam) {
    throw new Error("Mark message as not spam before archiving");
  }
  if (message.isArchived) {
    return { success: true };
  }
  const before = { ...message };
  const updated = { ...before, isArchived: true };
  await ctx.db.patch(args.messageId, { isArchived: true });
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Moves an archived non-trashed message back to the active folder and updates O(1) counters.
 */
export async function unarchiveMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  if (message.isTrashed) {
    throw new Error("Restore message from Trash first");
  }
  if (!message.isArchived) {
    return { success: true };
  }
  const before = { ...message };
  const updated = { ...before, isArchived: false };
  await ctx.db.patch(args.messageId, { isArchived: false });
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Reclassifies an inbound non-trashed message between ham and spam.
 * Clears `isArchived` when marking as spam so Archive and Spam stay mutually exclusive.
 */
export async function markAsSpamHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages">; isSpam: boolean }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  if (message.isSent) {
    throw new Error("Sent messages cannot be marked as spam");
  }
  if (message.isTrashed) {
    throw new Error("Restore message from Trash before changing spam status");
  }

  const nextIsArchived = args.isSpam ? false : message.isArchived;
  if (message.isSpam === args.isSpam && message.isArchived === nextIsArchived) {
    return { success: true };
  }

  const before = { ...message };
  const patch: { isSpam: boolean; isArchived?: boolean } = {
    isSpam: args.isSpam,
  };
  if (args.isSpam && message.isArchived) {
    patch.isArchived = false;
  }
  const updated = {
    ...before,
    isSpam: args.isSpam,
    isArchived: nextIsArchived,
  };

  await ctx.db.patch(args.messageId, patch);
  await applyMessageCounterDelta(ctx, before, updated);
  await applyDailySpamDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Moves a message to Trash, syncs `messageLabels.isTrashed`, and updates O(1) unread counters.
 * Shared by both `mutations:trashMessage` and `messages:trash`.
 */
export async function trashMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  if (message.isTrashed) {
    return { success: true };
  }
  const before = { ...message };
  const updated = { ...before, isTrashed: true };
  await ctx.db.patch(args.messageId, { isTrashed: true });
  await syncMessageLabelsTrashState(ctx, args.messageId, true);
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Restores a trashed message out of Trash, syncs `messageLabels.isTrashed`, and updates O(1) unread counters.
 */
export async function restoreMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  if (!message.isTrashed) {
    return { success: true };
  }
  const before = { ...message };
  const updated = { ...before, isTrashed: false };
  await ctx.db.patch(args.messageId, { isTrashed: false });
  await syncMessageLabelsTrashState(ctx, args.messageId, false);
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Shared atomic authorization & bounded batch validation for all bulk message mutations.
 * - Enforces `requireMailboxAccess(ctx, mailboxId, "member")`.
 * - Checks raw `messageIds.length` bounds BEFORE deduplication (blocks duplicate-ID padding).
 * - Loads and verifies EVERY message's `(mailboxId, domainId)` BEFORE any writes with uniform errors.
 */
async function loadAuthorizedBulkMessages(
  ctx: MutationCtx,
  mailboxId: Id<"mailboxes">,
  rawMessageIds: readonly Id<"messages">[],
  maxBatch: number,
  limitErrorMessage: string
): Promise<{ mailbox: Doc<"mailboxes">; messages: Doc<"messages">[] }> {
  const { mailbox } = await requireMailboxAccess(ctx, mailboxId, "member");

  if (rawMessageIds.length === 0) {
    throw new Error("At least one message is required");
  }
  if (rawMessageIds.length > maxBatch) {
    throw new Error(limitErrorMessage);
  }

  const seen = new Set<string>();
  const uniqueIds: Id<"messages">[] = [];
  for (const id of rawMessageIds) {
    const key = String(id);
    if (!seen.has(key)) {
      seen.add(key);
      uniqueIds.push(id);
    }
  }

  const loaded = await Promise.all(uniqueIds.map((id) => ctx.db.get(id)));
  const messages: Doc<"messages">[] = [];
  for (const msg of loaded) {
    if (!msg || msg.mailboxId !== mailboxId || msg.domainId !== mailbox.domainId) {
      throw new Error("Unauthorized: Message not found or access denied");
    }
    messages.push(msg);
  }

  return { mailbox, messages };
}

/**
 * Marks up to MAX_BULK_MESSAGE_BATCH (15) mailbox-owned messages read or unread in one atomic transaction.
 */
export async function bulkMarkAsReadHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
    isRead: boolean;
  }
): Promise<{ success: true; updatedCount: number; skippedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_MESSAGE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
  );

  const transitions: Array<{ before: Doc<"messages">; after: Doc<"messages"> }> = [];
  let updatedCount = 0;

  for (const msg of messages) {
    if (msg.isRead === args.isRead) continue;
    const before: Doc<"messages"> = { ...msg };
    const after: Doc<"messages"> = { ...before, isRead: args.isRead };
    await ctx.db.patch(msg._id, { isRead: args.isRead });
    transitions.push({ before, after });
    updatedCount++;
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    transitions
  );

  return {
    success: true,
    updatedCount,
    skippedCount: messages.length - updatedCount,
  };
}

/**
 * Archives up to MAX_BULK_MESSAGE_BATCH (15) eligible non-sent, non-trashed, non-spam messages.
 * Already-archived messages count as eligible idempotent no-ops; throws with single-message
 * guard precedence when zero messages in the batch are eligible.
 */
export async function bulkArchiveMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
  }
): Promise<{ success: true; updatedCount: number; skippedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_MESSAGE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
  );

  const eligible = messages.filter(
    (msg) => !msg.isSent && !msg.isTrashed && !msg.isSpam
  );

  if (eligible.length === 0) {
    if (messages.some((msg) => msg.isSent)) {
      throw new Error("Sent messages cannot be archived");
    }
    if (messages.some((msg) => msg.isTrashed)) {
      throw new Error("Restore message from Trash before archiving");
    }
    throw new Error("Mark message as not spam before archiving");
  }

  const transitions: Array<{ before: Doc<"messages">; after: Doc<"messages"> }> = [];
  let updatedCount = 0;

  for (const msg of eligible) {
    if (msg.isArchived) continue;
    const before: Doc<"messages"> = { ...msg };
    const after: Doc<"messages"> = { ...before, isArchived: true };
    await ctx.db.patch(msg._id, { isArchived: true });
    transitions.push({ before, after });
    updatedCount++;
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    transitions
  );

  return {
    success: true,
    updatedCount,
    skippedCount: messages.length - updatedCount,
  };
}

/**
 * Unarchives up to MAX_BULK_MESSAGE_BATCH (15) non-trashed messages back to active/Inbox.
 * Already-unarchived messages count as eligible idempotent no-ops.
 */
export async function bulkUnarchiveMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
  }
): Promise<{ success: true; updatedCount: number; skippedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_MESSAGE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
  );

  const eligible = messages.filter((msg) => !msg.isTrashed);
  if (eligible.length === 0) {
    throw new Error("Restore message from Trash first");
  }

  const transitions: Array<{ before: Doc<"messages">; after: Doc<"messages"> }> = [];
  let updatedCount = 0;

  for (const msg of eligible) {
    if (!msg.isArchived) continue;
    const before: Doc<"messages"> = { ...msg };
    const after: Doc<"messages"> = { ...before, isArchived: false };
    await ctx.db.patch(msg._id, { isArchived: false });
    transitions.push({ before, after });
    updatedCount++;
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    transitions
  );

  return {
    success: true,
    updatedCount,
    skippedCount: messages.length - updatedCount,
  };
}

/**
 * Moves up to MAX_BULK_MESSAGE_BATCH (15) messages to Trash, syncing `messageLabels.isTrashed`
 * and updating `mailboxCounters` once.
 */
export async function bulkTrashMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
  }
): Promise<{ success: true; updatedCount: number; skippedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_MESSAGE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
  );

  const transitions: Array<{ before: Doc<"messages">; after: Doc<"messages"> }> = [];
  let updatedCount = 0;

  for (const msg of messages) {
    if (msg.isTrashed) continue;
    const before: Doc<"messages"> = { ...msg };
    const after: Doc<"messages"> = { ...before, isTrashed: true };
    await ctx.db.patch(msg._id, { isTrashed: true });
    await syncMessageLabelsTrashState(ctx, msg._id, true);
    transitions.push({ before, after });
    updatedCount++;
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    transitions
  );

  return {
    success: true,
    updatedCount,
    skippedCount: messages.length - updatedCount,
  };
}

/**
 * Restores up to MAX_BULK_MESSAGE_BATCH (15) messages from Trash, syncing `messageLabels.isTrashed`
 * and updating `mailboxCounters` once.
 */
export async function bulkRestoreMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
  }
): Promise<{ success: true; updatedCount: number; skippedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_MESSAGE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_MESSAGE_BATCH} messages`
  );

  const transitions: Array<{ before: Doc<"messages">; after: Doc<"messages"> }> = [];
  let updatedCount = 0;

  for (const msg of messages) {
    if (!msg.isTrashed) continue;
    const before: Doc<"messages"> = { ...msg };
    const after: Doc<"messages"> = { ...before, isTrashed: false };
    await ctx.db.patch(msg._id, { isTrashed: false });
    await syncMessageLabelsTrashState(ctx, msg._id, false);
    transitions.push({ before, after });
    updatedCount++;
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    transitions
  );

  return {
    success: true,
    updatedCount,
    skippedCount: messages.length - updatedCount,
  };
}

/**
 * Permanently deletes up to MAX_BULK_DELETE_BATCH (10) trashed messages atomically.
 * - Pre-verifies EVERY message is in Trash before deleting anything.
 * - Deletes all `storedAttachments` rows, `messageLabels` rows, and `messages` docs across
 *   the entire batch FIRST, then runs refcounted `deleteStorageBlobIfUnreferenced` once per
 *   unique `storageId` so blobs shared within the same batch are never leaked.
 */
export async function bulkDeleteMessagesHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    messageIds: Id<"messages">[];
  }
): Promise<{ success: true; deletedCount: number }> {
  const { mailbox, messages } = await loadAuthorizedBulkMessages(
    ctx,
    args.mailboxId,
    args.messageIds,
    MAX_BULK_DELETE_BATCH,
    `Batch size exceeds maximum of ${MAX_BULK_DELETE_BATCH} messages for permanent deletion`
  );

  for (const msg of messages) {
    if (!msg.isTrashed) {
      throw new Error("Message must be in trash to delete permanently");
    }
  }

  const storageIdsToCheck = new Set<Id<"_storage">>();

  for (const msg of messages) {
    for (const att of msg.attachments ?? []) {
      if (att.storageId) storageIdsToCheck.add(att.storageId);
    }

    const storedRows = await ctx.db
      .query("storedAttachments")
      .withIndex("by_message", (q) => q.eq("messageId", msg._id))
      .take(50);

    for (const row of storedRows) {
      storageIdsToCheck.add(row.storageId);
      await ctx.db.delete(row._id);
    }

    await deleteMessageLabelsForMessage(ctx, msg._id);
    await ctx.db.delete(msg._id);
  }

  for (const sid of storageIdsToCheck) {
    await deleteStorageBlobIfUnreferenced(ctx, sid);
  }

  await applyBulkMessageCounterDelta(
    ctx,
    args.mailboxId,
    mailbox.domainId,
    messages.map((msg) => ({ before: msg, after: null }))
  );

  return { success: true, deletedCount: messages.length };
}

export interface SentAttachmentMetaInput {
  filename: string;
  contentType: string;
  size: number;
  storageId?: Id<"_storage">;
}

export interface RecordSentDeps {
  receiptSecret?: string | null;
  nowMs?: number;
}

/**
 * Persists an outbound message in the caller's authorized mailbox Sent folder.
 * - Requires "member" or "owner" role on a non-alias mailbox on an active verified domain.
 * - Verifies a server-minted HMAC-SHA256 `deliveryReceipt` BEFORE idempotency or insert
 *   (binding `storageId` when stored attachments were sent).
 * - Derives `from` and `replyTo` strictly server-side from the mailbox + domain.
 * - Omits BCC (never stored on shared mailbox messages).
 * - Binds verified pending `storedAttachments` rows to the new Sent message (degrading
 *   gracefully to metadata `skippedReason: "expired"` on late retry if a verified blob expired).
 * - Folds up to 64 early-arriving buffered `deliveryEvents` atomically on insert.
 * - Idempotent via O(1) `by_mailbox_provider_message_id` (`sent:<providerMessageId>`)
 *   plus bounded legacy fallback on `by_mailbox_message_id`.
 */
export async function recordSentMessageHandler(
  ctx: MutationCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    to: string[];
    cc?: string[];
    subject: string;
    bodyText?: string;
    bodyHtml?: string;
    inReplyTo?: string;
    providerMessageId: string;
    deliveryReceipt: string;
    attachments?: SentAttachmentMetaInput[];
  },
  deps: RecordSentDeps = {}
) {
  const { identity, mailbox, domain } = await requireMailboxAccess(
    ctx,
    args.mailboxId,
    "member"
  );

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot send email");
  }

  if (domain.status !== "active") {
    throw new Error("Domain must be active and verified before sending email");
  }
  if (!isDomainDkimVerified(domain)) {
    throw new Error(
      "Domain DKIM DNS record must be verified before sending email"
    );
  }

  const normalizeRecipients = (rawList: string[] | undefined): string[] => {
    if (!rawList || rawList.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of rawList) {
      const clean = typeof raw === "string" ? raw.trim().toLowerCase() : "";
      if (!isValidEmailAddress(clean)) {
        throw new Error("Invalid recipient email address");
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  };

  const toAddresses = normalizeRecipients(args.to);
  const ccAddresses = normalizeRecipients(args.cc);

  if (toAddresses.length === 0) {
    throw new Error("At least one valid recipient is required");
  }
  if (toAddresses.length + ccAddresses.length > MAX_SENT_RECIPIENTS) {
    throw new Error(`Maximum ${MAX_SENT_RECIPIENTS} recipients allowed`);
  }

  const rawSubject = typeof args.subject === "string" ? args.subject : "";
  const subject = rawSubject.trim();
  if (
    !subject ||
    subject.length > MAX_SENT_SUBJECT_CHARS ||
    CONTROL_CHAR_RE.test(rawSubject)
  ) {
    throw new Error("Missing or invalid subject");
  }

  const bodyText =
    typeof args.bodyText === "string" ? args.bodyText : undefined;
  const bodyHtml =
    typeof args.bodyHtml === "string" ? args.bodyHtml : undefined;
  if (!bodyText?.trim() && !bodyHtml?.trim()) {
    throw new Error("Message body is required");
  }

  const totalBodyBytes =
    utf8ByteLength(bodyText ?? "") + utf8ByteLength(bodyHtml ?? "");
  if (totalBodyBytes > MAX_MESSAGE_BODY_BYTES) {
    throw new Error("Message body exceeds 256 KB limit");
  }

  let cleanInReplyTo: string | undefined;
  if (args.inReplyTo !== undefined && args.inReplyTo !== "") {
    const trimmedReply = args.inReplyTo.trim();
    if (!HEADER_MESSAGE_ID_RE.test(trimmedReply)) {
      throw new Error("Invalid inReplyTo header");
    }
    cleanInReplyTo = trimmedReply;
  }

  const cleanProviderId =
    typeof args.providerMessageId === "string"
      ? args.providerMessageId.trim()
      : "";
  if (!PROVIDER_MSG_ID_RE.test(cleanProviderId)) {
    throw new Error("Invalid sent message identifier");
  }

  const normalizedAttachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: Id<"_storage">;
  }> = [];
  const seenStorageIds = new Set<string>();
  const effectiveMaxSingle = clampEffectiveSingleAttachmentMax(
    domain.config?.maxAttachmentSize
  );

  if (args.attachments !== undefined) {
    if (args.attachments.length > MAX_OUTBOUND_ATTACHMENTS) {
      throw new Error(`Maximum ${MAX_OUTBOUND_ATTACHMENTS} attachments allowed`);
    }
    let totalAttBytes = 0;
    for (const att of args.attachments) {
      if (att.storageId) {
        const sidStr = String(att.storageId).trim();
        if (!sidStr || seenStorageIds.has(sidStr)) {
          throw new Error("Duplicate or invalid attachment storage identifier");
        }
        seenStorageIds.add(sidStr);

        const policy = validateAttachmentPolicy({
          filename: att.filename,
          contentType: att.contentType,
          size: att.size,
          maxSingleBytes: effectiveMaxSingle,
          allowZeroBytes: false,
        });
        if (!policy.ok) {
          throw new Error(policy.error);
        }
        totalAttBytes += policy.size;
        if (totalAttBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
          throw new Error("Total attachment size exceeds 10 MB limit");
        }
        normalizedAttachments.push({
          filename: policy.filename,
          contentType: policy.contentType,
          size: policy.size,
          storageId: att.storageId,
        });
        continue;
      }

      const cleanName = typeof att.filename === "string" ? att.filename.trim() : "";
      if (
        !cleanName ||
        cleanName.length > MAX_SENT_FILENAME_CHARS ||
        UNSAFE_FILENAME_RE.test(cleanName)
      ) {
        throw new Error("Invalid attachment filename");
      }

      const rawMime =
        typeof att.contentType === "string" && !CONTROL_CHAR_RE.test(att.contentType)
          ? att.contentType.split(";")[0].trim().toLowerCase()
          : "";
      const contentType = rawMime || "application/octet-stream";
      if (!MIME_TYPE_RE.test(contentType)) {
        throw new Error("Invalid attachment contentType");
      }

      if (
        typeof att.size !== "number" ||
        !Number.isFinite(att.size) ||
        !Number.isInteger(att.size) ||
        att.size < 0 ||
        att.size > MAX_SENT_ATTACHMENT_BYTES
      ) {
        throw new Error("Invalid attachment size");
      }
      totalAttBytes += att.size;
      if (totalAttBytes > MAX_SENT_ATTACHMENT_BYTES) {
        throw new Error("Total attachment size exceeds 10 MB limit");
      }

      normalizedAttachments.push({
        filename: cleanName,
        contentType,
        size: att.size,
      });
    }
  }

  // Verify cryptographic delivery receipt BEFORE idempotency check or insert
  const receiptSecret =
    deps.receiptSecret !== undefined
      ? deps.receiptSecret
      : resolveSentReceiptSecret(process.env);
  const receiptCheck = await verifySentDeliveryReceipt({
    secret: receiptSecret,
    receipt: args.deliveryReceipt,
    payload: {
      userId: identity.subject,
      mailboxId: String(args.mailboxId),
      providerMessageId: cleanProviderId,
      to: toAddresses,
      cc: ccAddresses,
      subject,
      bodyText,
      bodyHtml,
      inReplyTo: cleanInReplyTo ?? null,
      attachments: normalizedAttachments.map((att) => ({
        filename: att.filename,
        contentType: att.contentType,
        size: att.size,
        ...(att.storageId ? { storageId: String(att.storageId) } : {}),
      })),
    },
    nowMs: deps.nowMs,
  });

  if (!receiptCheck.ok) {
    throw new Error(`Unauthorized: ${receiptCheck.reason}`);
  }

  const scopedProviderId = `sent:${cleanProviderId}`;
  const rfcMessageId = `<sent-${cleanProviderId}@${domain.name}>`;

  // Primary O(1) idempotency check by providerMessageId (BEFORE asserting storedAttachments are still "pending")
  const existingByProvider = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_provider_message_id", (q) =>
      q
        .eq("mailboxId", args.mailboxId)
        .eq("providerMessageId", scopedProviderId)
    )
    .first();

  if (existingByProvider) {
    return {
      success: true,
      messageId: existingByProvider._id,
      deduplicated: true,
    };
  }

  // Legacy bounded fallback for pre-providerMessageId sent records
  const legacyMatches = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_message_id", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("messageId", rfcMessageId)
    )
    .take(10);
  const existingLegacy = legacyMatches.find((m) => m.isSent);

  if (existingLegacy) {
    return {
      success: true,
      messageId: existingLegacy._id,
      deduplicated: true,
    };
  }

  // Verify pending storedAttachments ownership/metadata AFTER idempotency check
  const finalAttachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: Id<"_storage">;
    skippedReason?: string;
  }> = [];
  const rowsToAttach: Array<Id<"storedAttachments">> = [];

  for (const att of normalizedAttachments) {
    if (!att.storageId) {
      finalAttachments.push({
        filename: att.filename,
        contentType: att.contentType,
        size: att.size,
      });
      continue;
    }

    const storedRow = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", att.storageId!))
      .first();

    if (!storedRow) {
      // Receipt was cryptographically verified: late retry after expiry degrades cleanly to metadata
      finalAttachments.push({
        filename: att.filename,
        contentType: att.contentType,
        size: att.size,
        skippedReason: "expired",
      });
      continue;
    }

    if (
      (storedRow.status !== "pending" && storedRow.status !== "draft") ||
      storedRow.direction !== "outbound" ||
      storedRow.mailboxId !== args.mailboxId ||
      storedRow.domainId !== mailbox.domainId ||
      storedRow.uploadedByClerkId !== identity.subject ||
      storedRow.filename !== att.filename ||
      storedRow.contentType !== att.contentType ||
      storedRow.size !== att.size
    ) {
      throw new Error("Unauthorized: Invalid or already-attached file reference");
    }

    rowsToAttach.push(storedRow._id);
    finalAttachments.push({
      filename: storedRow.filename,
      contentType: storedRow.contentType,
      size: storedRow.size,
      storageId: storedRow.storageId,
    });
  }

  let threadId = rfcMessageId;
  if (cleanInReplyTo) {
    const original = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_message_id", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("messageId", cleanInReplyTo)
      )
      .first();
    if (original?.threadId) {
      threadId = original.threadId;
    }
  }

  const now = deps.nowMs ?? Date.now();
  const senderAddress = `${mailbox.name}@${domain.name}`;
  const from = mailbox.displayName
    ? { name: mailbox.displayName, address: senderAddress }
    : { address: senderAddress };

  const toDoc = toAddresses.map((address) => ({ address }));
  const ccDoc =
    ccAddresses.length > 0
      ? ccAddresses.map((address) => ({ address }))
      : undefined;

  // Fold any early-arriving buffered deliveryEvents (matching domainId) in ascending occurredAt order
  const bufferedEvents = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_provider_message_id", (q) =>
      q.eq("providerMessageId", scopedProviderId)
    )
    .order("asc")
    .take(MAX_BUFFERED_DELIVERY_EVENTS);

  const matchingBuffered = bufferedEvents.filter(
    (ev) => !ev.applied && ev.domainId === mailbox.domainId
  );

  let deliveryState: MessageDeliveryPatch = {
    deliveryStatus: "sent",
    deliveryUpdatedAt: now,
  };
  for (const ev of matchingBuffered) {
    deliveryState = applyDeliveryEventToMessage(
      {
        to: toDoc,
        cc: ccDoc,
        ...deliveryState,
      },
      {
        eventType: ev.eventType,
        recipient: ev.recipient,
        bounceType: ev.bounceType,
        reason: ev.reason,
        occurredAt: ev.occurredAt,
      }
    );
  }

  const newDoc = {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    messageId: rfcMessageId,
    providerMessageId: scopedProviderId,
    inReplyTo: cleanInReplyTo,
    threadId,
    from,
    to: toDoc,
    cc: ccDoc,
    replyTo: from,
    subject,
    bodyText,
    bodyHtml,
    snippet: buildMessageSnippet(bodyText, bodyHtml),
    attachments: finalAttachments,
    labels: [],
    isRead: true,
    isStarred: false,
    isArchived: false,
    isDraft: false,
    isSent: true,
    isSpam: false,
    isTrashed: false,
    deliveryStatus: deliveryState.deliveryStatus,
    deliveryUpdatedAt: deliveryState.deliveryUpdatedAt,
    ...(deliveryState.deliveryBounceType
      ? { deliveryBounceType: deliveryState.deliveryBounceType }
      : {}),
    ...(deliveryState.deliveryDetails
      ? { deliveryDetails: deliveryState.deliveryDetails }
      : {}),
    ...(deliveryState.recipientDeliveries
      ? { recipientDeliveries: deliveryState.recipientDeliveries }
      : {}),
    ...(deliveryState.hiddenDeliveryStatus
      ? { hiddenDeliveryStatus: deliveryState.hiddenDeliveryStatus }
      : {}),
    ...(deliveryState.hiddenDeliveryBounceType
      ? { hiddenDeliveryBounceType: deliveryState.hiddenDeliveryBounceType }
      : {}),
    ...(deliveryState.hiddenDeliveryUpdatedAt !== undefined
      ? { hiddenDeliveryUpdatedAt: deliveryState.hiddenDeliveryUpdatedAt }
      : {}),
    date: now,
    receivedAt: now,
    statsRecorded: true,
  };

  const insertedId = await ctx.db.insert("messages", newDoc);

  // Atomically mark verified pending/draft storedAttachments as attached to this message
  for (const storedRowId of rowsToAttach) {
    await ctx.db.patch(storedRowId, {
      status: "attached",
      messageId: insertedId,
      draftId: undefined,
      outboundId: undefined,
      expiresAt: undefined,
    });
  }

  // Atomically mark folded early deliveryEvents as applied
  for (const ev of matchingBuffered) {
    await ctx.db.patch(ev._id, { applied: true });
  }

  await recordDailyMessageStat(ctx, newDoc);

  return { success: true, messageId: insertedId, deduplicated: false };
}

/**
 * Shared server-side helper used by the durable outbound worker (`completeOutboundSendHandler`)
 * to idempotently insert a Sent message into `messages`, fold early buffered `deliveryEvents`,
 * attach queued `storedAttachments`, and record daily stats (omitting BCC).
 */
export async function insertSentMessageFromQueue(
  ctx: MutationCtx,
  params: {
    domainId: Id<"domains">;
    mailboxId: Id<"mailboxes">;
    domainName: string;
    mailboxName: string;
    mailboxDisplayName?: string;
    to: string[];
    cc?: string[];
    subject: string;
    bodyText?: string;
    bodyHtml?: string;
    inReplyTo?: string;
    providerMessageId: string;
    attachments: Array<{
      filename: string;
      contentType: string;
      size: number;
      storageId?: Id<"_storage">;
      skippedReason?: string;
    }>;
    storedAttachmentRowIds: Array<Id<"storedAttachments">>;
    nowMs: number;
  }
): Promise<{ messageId: Id<"messages">; deduplicated: boolean }> {
  const cleanProviderId = params.providerMessageId.trim();
  const scopedProviderId = `sent:${cleanProviderId}`;
  const rfcMessageId = `<sent-${cleanProviderId}@${params.domainName}>`;

  // Primary O(1) idempotency check
  const existing = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_provider_message_id", (q) =>
      q
        .eq("mailboxId", params.mailboxId)
        .eq("providerMessageId", scopedProviderId)
    )
    .first();

  if (existing) {
    return { messageId: existing._id, deduplicated: true };
  }

  let threadId = rfcMessageId;
  const cleanInReplyTo =
    params.inReplyTo && HEADER_MESSAGE_ID_RE.test(params.inReplyTo.trim())
      ? params.inReplyTo.trim()
      : undefined;
  if (cleanInReplyTo) {
    const original = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_message_id", (q) =>
        q.eq("mailboxId", params.mailboxId).eq("messageId", cleanInReplyTo)
      )
      .first();
    if (original?.threadId) {
      threadId = original.threadId;
    }
  }

  const senderAddress = `${params.mailboxName}@${params.domainName}`;
  const from = params.mailboxDisplayName
    ? { name: params.mailboxDisplayName, address: senderAddress }
    : { address: senderAddress };

  const toDoc = params.to.map((address) => ({ address }));
  const ccDoc =
    params.cc && params.cc.length > 0
      ? params.cc.map((address) => ({ address }))
      : undefined;

  const bufferedEvents = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_provider_message_id", (q) =>
      q.eq("providerMessageId", scopedProviderId)
    )
    .order("asc")
    .take(MAX_BUFFERED_DELIVERY_EVENTS);

  const matchingBuffered = bufferedEvents.filter(
    (ev) => !ev.applied && ev.domainId === params.domainId
  );

  let deliveryState: MessageDeliveryPatch = {
    deliveryStatus: "sent",
    deliveryUpdatedAt: params.nowMs,
  };
  for (const ev of matchingBuffered) {
    deliveryState = applyDeliveryEventToMessage(
      {
        to: toDoc,
        cc: ccDoc,
        ...deliveryState,
      },
      {
        eventType: ev.eventType,
        recipient: ev.recipient,
        bounceType: ev.bounceType,
        reason: ev.reason,
        occurredAt: ev.occurredAt,
      }
    );
  }

  const newDoc = {
    domainId: params.domainId,
    mailboxId: params.mailboxId,
    messageId: rfcMessageId,
    providerMessageId: scopedProviderId,
    inReplyTo: cleanInReplyTo,
    threadId,
    from,
    to: toDoc,
    cc: ccDoc,
    replyTo: from,
    subject: params.subject,
    bodyText: params.bodyText,
    bodyHtml: params.bodyHtml,
    snippet: buildMessageSnippet(params.bodyText, params.bodyHtml),
    attachments: params.attachments,
    labels: [],
    isRead: true,
    isStarred: false,
    isArchived: false,
    isDraft: false,
    isSent: true,
    isSpam: false,
    isTrashed: false,
    deliveryStatus: deliveryState.deliveryStatus,
    deliveryUpdatedAt: deliveryState.deliveryUpdatedAt,
    ...(deliveryState.deliveryBounceType
      ? { deliveryBounceType: deliveryState.deliveryBounceType }
      : {}),
    ...(deliveryState.deliveryDetails
      ? { deliveryDetails: deliveryState.deliveryDetails }
      : {}),
    ...(deliveryState.recipientDeliveries
      ? { recipientDeliveries: deliveryState.recipientDeliveries }
      : {}),
    ...(deliveryState.hiddenDeliveryStatus
      ? { hiddenDeliveryStatus: deliveryState.hiddenDeliveryStatus }
      : {}),
    ...(deliveryState.hiddenDeliveryBounceType
      ? { hiddenDeliveryBounceType: deliveryState.hiddenDeliveryBounceType }
      : {}),
    ...(deliveryState.hiddenDeliveryUpdatedAt !== undefined
      ? { hiddenDeliveryUpdatedAt: deliveryState.hiddenDeliveryUpdatedAt }
      : {}),
    date: params.nowMs,
    receivedAt: params.nowMs,
    statsRecorded: true,
  };

  const insertedId = await ctx.db.insert("messages", newDoc);

  for (const storedRowId of params.storedAttachmentRowIds) {
    await ctx.db.patch(storedRowId, {
      status: "attached",
      messageId: insertedId,
      draftId: undefined,
      outboundId: undefined,
      expiresAt: undefined,
    });
  }

  for (const ev of matchingBuffered) {
    await ctx.db.patch(ev._id, { applied: true });
  }

  await recordDailyMessageStat(ctx, newDoc);

  return { messageId: insertedId, deduplicated: false };
}

export interface CreateInboundMessageArgs {
  domainId: Id<"domains">;
  mailboxId: Id<"mailboxes">;
  messageId: string;
  providerMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  from: { name?: string; address: string };
  to: Array<{ name?: string; address: string }>;
  cc?: Array<{ name?: string; address: string }>;
  replyTo?: { name?: string; address: string };
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  attachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: Id<"_storage">;
    externalUrl?: string;
    skippedReason?: string;
  }>;
  date: number;
  isSpam: boolean;
  spamScore?: number;
  spamReason?: string;
  spfResult?: string;
  dkimResult?: string;
  authHeaders?: string;
}

function sanitizeOptionalHeaderId(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !HEADER_MESSAGE_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeInboundAddress(addr: {
  name?: string;
  address: string;
}): { name?: string; address: string } | null {
  const cleanAddr =
    typeof addr.address === "string" ? addr.address.trim().toLowerCase() : "";
  if (!isValidEmailAddress(cleanAddr)) return null;
  const cleanName =
    typeof addr.name === "string"
      ? addr.name.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200)
      : "";
  return cleanName ? { name: cleanName, address: cleanAddr } : { address: cleanAddr };
}

function sanitizeAuthResult(raw: string | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const normalized = raw.trim().toLowerCase();
  return ALLOWED_AUTH_RESULTS.has(normalized) ? normalized : undefined;
}

/**
 * Pure testable handler for `internal.messages.create`.
 * - Re-verifies mailbox existence, domain match, non-alias type, and active domain status (TOCTOU safe).
 * - Strictly idempotent on `(mailboxId, providerMessageId)` with bounded `!isSent` fallback on
 *   `(mailboxId, messageId)` so retries never duplicate rows or double-count counters/stats.
 * - Surrogate-safe UTF-8 truncation on bodies and headers, mailbox-scoped `inReplyTo`/`references`
 *   threading, allowlisted SPF/DKIM results, and domain spamThreshold evaluation.
 */
export async function createInboundMessageHandler(
  ctx: MutationCtx,
  args: CreateInboundMessageArgs,
  nowMs: number = Date.now()
): Promise<{
  messageId: Id<"messages"> | null;
  deduplicated: boolean;
  skipped: boolean;
}> {
  // TOCTOU re-verification inside mutation
  const [mailbox, domain] = await Promise.all([
    ctx.db.get(args.mailboxId),
    ctx.db.get(args.domainId),
  ]);
  if (
    !mailbox ||
    mailbox.domainId !== args.domainId ||
    mailbox.type === "alias" ||
    !domain ||
    domain.status !== "active"
  ) {
    return { messageId: null, deduplicated: false, skipped: true };
  }

  const cleanProviderId =
    typeof args.providerMessageId === "string" &&
    args.providerMessageId.trim().length > 0
      ? args.providerMessageId.trim().slice(0, 160)
      : undefined;

  const cleanRfcMessageId =
    typeof args.messageId === "string" &&
    args.messageId.trim().length > 0 &&
    !CONTROL_CHAR_RE.test(args.messageId)
      ? args.messageId.trim().slice(0, 998)
      : cleanProviderId
        ? `<${cleanProviderId.replace(/[^a-zA-Z0-9._:-]/g, "_")}@${domain.name}>`
        : `<inbound-${nowMs}@${domain.name}>`;

  // Idempotency check BEFORE insert or counter/stat updates
  if (cleanProviderId) {
    const existingByProvider = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_provider_message_id", (q) =>
        q
          .eq("mailboxId", args.mailboxId)
          .eq("providerMessageId", cleanProviderId)
      )
      .first();

    if (existingByProvider) {
      return {
        messageId: existingByProvider._id,
        deduplicated: true,
        skipped: false,
      };
    }
  } else {
    const existingByRfc = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_message_id", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("messageId", cleanRfcMessageId)
      )
      .take(10);
    const existingInbound = existingByRfc.find((m) => !m.isSent);
    if (existingInbound) {
      return {
        messageId: existingInbound._id,
        deduplicated: true,
        skipped: false,
      };
    }
  }

  const from =
    sanitizeInboundAddress(args.from) ?? {
      address: `unknown@${domain.name}`,
    };
  const to = (args.to ?? [])
    .slice(0, MAX_INBOUND_RECIPIENTS)
    .map(sanitizeInboundAddress)
    .filter((a): a is NonNullable<typeof a> => a !== null);
  const safeTo =
    to.length > 0 ? to : [{ address: `${mailbox.name}@${domain.name}` }];

  const ccList = (args.cc ?? [])
    .slice(0, MAX_INBOUND_RECIPIENTS)
    .map(sanitizeInboundAddress)
    .filter((a): a is NonNullable<typeof a> => a !== null);
  const replyTo = args.replyTo
    ? (sanitizeInboundAddress(args.replyTo) ?? undefined)
    : undefined;

  const subjectRaw =
    typeof args.subject === "string"
      ? args.subject.replace(/[\u0000-\u001f\u007f]/g, " ").trim()
      : "";
  const subject =
    truncateUtf8Safe(subjectRaw, MAX_SENT_SUBJECT_CHARS).value ||
    "(No subject)";

  const bodyText =
    typeof args.bodyText === "string"
      ? truncateUtf8Safe(args.bodyText, MAX_MESSAGE_BODY_BYTES).value
      : undefined;
  const bodyHtml =
    typeof args.bodyHtml === "string"
      ? truncateUtf8Safe(args.bodyHtml, MAX_MESSAGE_BODY_BYTES).value
      : undefined;
  const authHeaders =
    typeof args.authHeaders === "string" && args.authHeaders.trim().length > 0
      ? truncateUtf8Safe(args.authHeaders, MAX_AUTH_HEADERS_BYTES).value
      : undefined;

  // Sanitize attachment metadata (never accept untrusted externalUrl from webhooks)
  const ALLOWED_SKIPPED_REASONS = new Set([
    "exceeds_size_limit",
    "disallowed_type",
    "attachment_limit",
    "empty_file",
    "download_failed",
    "expired",
  ]);
  const sanitizedAttachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: Id<"_storage">;
    skippedReason?: string;
  }> = [];
  for (const att of (args.attachments ?? []).slice(0, MAX_INBOUND_ATTACHMENTS)) {
    const rawName =
      typeof att.filename === "string"
        ? att.filename
            .replace(/[\u0000-\u001f\u007f"\\/;]/g, "_")
            .trim()
            .slice(0, MAX_SENT_FILENAME_CHARS)
        : "";
    const filename = rawName || "attachment";
    const rawMime =
      typeof att.contentType === "string"
        ? att.contentType.split(";")[0].trim().toLowerCase()
        : "";
    const contentType = MIME_TYPE_RE.test(rawMime)
      ? rawMime
      : "application/octet-stream";
    const size =
      typeof att.size === "number" && Number.isFinite(att.size) && att.size >= 0
        ? Math.floor(att.size)
        : 0;
    const skippedReason =
      typeof att.skippedReason === "string" &&
      ALLOWED_SKIPPED_REASONS.has(att.skippedReason)
        ? att.skippedReason
        : undefined;
    sanitizedAttachments.push({
      filename,
      contentType,
      size,
      ...(att.storageId ? { storageId: att.storageId } : {}),
      ...(skippedReason ? { skippedReason } : {}),
    });
  }

  const cleanInReplyTo = sanitizeOptionalHeaderId(args.inReplyTo);
  const cleanReferences = (args.references ?? [])
    .map(sanitizeOptionalHeaderId)
    .filter((id): id is string => Boolean(id))
    .slice(-20);

  // Mailbox-scoped indexed threading lookup: inReplyTo first, then newest-first up to 5 references
  let threadId = cleanRfcMessageId;
  const threadCandidates: string[] = [];
  if (cleanInReplyTo) threadCandidates.push(cleanInReplyTo);
  for (
    let i = cleanReferences.length - 1;
    i >= 0 && threadCandidates.length < 1 + MAX_INBOUND_REFERENCES;
    i--
  ) {
    const ref = cleanReferences[i];
    if (!threadCandidates.includes(ref)) {
      threadCandidates.push(ref);
    }
  }

  for (const candidateId of threadCandidates) {
    const original = await ctx.db
      .query("messages")
      .withIndex("by_mailbox_message_id", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("messageId", candidateId)
      )
      .first();
    if (original?.threadId) {
      threadId = original.threadId;
      break;
    }
  }

  // Clamp untrusted Date header to [now - 10 years, now + 1 day]
  const minDate = nowMs - 10 * 365 * 86_400_000;
  const maxDate = nowMs + 86_400_000;
  const safeDate =
    typeof args.date === "number" &&
    Number.isFinite(args.date) &&
    args.date >= minDate &&
    args.date <= maxDate
      ? args.date
      : nowMs;

  const spamScore =
    typeof args.spamScore === "number" && Number.isFinite(args.spamScore)
      ? Math.max(0, Math.min(1, args.spamScore))
      : undefined;
  const threshold = domain.config?.spamThreshold ?? 0.7;
  const isSpam =
    Boolean(args.isSpam) ||
    (spamScore !== undefined && spamScore >= threshold);
  const spamReason =
    typeof args.spamReason === "string" && args.spamReason.trim().length > 0
      ? args.spamReason.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 200)
      : undefined;

  // Apply bounded mailbox inbound rules strictly AFTER idempotency checks and ONLY for non-spam mail
  const ruleOutcome = !isSpam
    ? await applyInboundRulesForMessage(ctx, {
        domainId: args.domainId,
        mailboxId: args.mailboxId,
        message: {
          from,
          to: safeTo,
          cc: ccList.length > 0 ? ccList : undefined,
          subject,
          hasAttachment: sanitizedAttachments.length > 0,
        },
      })
    : {
        labelIds: [] as Id<"labels">[],
        isArchived: false,
        isRead: false,
        isStarred: false,
        matchedRuleIds: [] as string[],
      };

  const newDoc = {
    domainId: args.domainId,
    mailboxId: args.mailboxId,
    messageId: cleanRfcMessageId,
    providerMessageId: cleanProviderId,
    inReplyTo: cleanInReplyTo,
    references: cleanReferences.length > 0 ? cleanReferences : undefined,
    threadId,
    from,
    to: safeTo,
    cc: ccList.length > 0 ? ccList : undefined,
    replyTo,
    subject,
    bodyText,
    bodyHtml,
    snippet: buildMessageSnippet(bodyText, bodyHtml),
    attachments: sanitizedAttachments,
    labels: [],
    ...(ruleOutcome.labelIds.length > 0
      ? { labelIds: ruleOutcome.labelIds }
      : {}),
    isRead: ruleOutcome.isRead,
    isStarred: ruleOutcome.isStarred,
    isArchived: ruleOutcome.isArchived,
    isDraft: false,
    isSent: false,
    isSpam,
    isTrashed: false,
    spamScore,
    spamReason,
    spfResult: sanitizeAuthResult(args.spfResult),
    dkimResult: sanitizeAuthResult(args.dkimResult),
    authHeaders,
    date: safeDate,
    receivedAt: nowMs,
    statsRecorded: true,
  };

  const insertedId = await ctx.db.insert("messages", newDoc);

  // Insert zero-filter join rows for rule-applied labels (bounded <= 10)
  for (const labelId of ruleOutcome.labelIds) {
    await ctx.db.insert("messageLabels", {
      domainId: args.domainId,
      mailboxId: args.mailboxId,
      labelId,
      messageId: insertedId,
      isTrashed: false,
      receivedAt: nowMs,
    });
  }

  // Promote pending inbound storedAttachments rows (or insert attached tracking rows)
  for (const att of sanitizedAttachments) {
    if (!att.storageId) continue;
    const existingStored = await ctx.db
      .query("storedAttachments")
      .withIndex("by_storage_id", (q) => q.eq("storageId", att.storageId!))
      .first();
    if (
      existingStored &&
      existingStored.status === "pending" &&
      existingStored.direction === "inbound" &&
      existingStored.domainId === args.domainId &&
      existingStored.mailboxId === args.mailboxId
    ) {
      await ctx.db.patch(existingStored._id, {
        status: "attached",
        messageId: insertedId,
        expiresAt: undefined,
      });
    } else if (!existingStored) {
      await ctx.db.insert("storedAttachments", {
        domainId: args.domainId,
        mailboxId: args.mailboxId,
        messageId: insertedId,
        storageId: att.storageId,
        direction: "inbound",
        filename: att.filename,
        contentType: att.contentType,
        size: att.size,
        status: "attached",
        createdAt: nowMs,
      });
    }
  }

  await applyMessageCounterDelta(ctx, null, newDoc);
  await recordDailyMessageStat(ctx, newDoc);

  return { messageId: insertedId, deduplicated: false, skipped: false };
}
