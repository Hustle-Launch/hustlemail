/**
 * Shared bounded message query helpers used by both convex/queries.ts and convex/messages.ts.
 * Zero .collect() calls; all folder reads use zero-filter composite indexes and return
 * lightweight summaries without bodyHtml/bodyText.
 */

import { PaginationOptions } from "convex/server";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import { requireMailboxAccess, requireMessageAccess } from "./auth";
import {
  DEFAULT_MESSAGES_PAGE,
  DEFAULT_SEARCH_PAGE,
  MAX_MESSAGES_PAGE,
  MAX_SEARCH_PAGE,
  MAX_THREAD_MESSAGES,
  clampLimit,
  toMessageSummary,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";
import {
  applyMessageCounterDelta,
  readSingleMailboxUnreadCounts,
  recordDailyMessageStat,
} from "./stats";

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

/**
 * Searches messages by subject within a mailbox, returning lightweight summaries.
 * Short-circuits empty/whitespace queries without hitting the search index.
 */
export async function searchMailboxMessages(
  ctx: QueryCtx,
  args: {
    mailboxId: Id<"mailboxes">;
    query: string;
    limit?: number;
  }
) {
  const trimmed = args.query.trim();
  if (!trimmed) return [];

  const limit = clampLimit(args.limit, DEFAULT_SEARCH_PAGE, MAX_SEARCH_PAGE);
  const results = await ctx.db
    .query("messages")
    .withSearchIndex("search_messages", (q) =>
      q.search("subject", trimmed).eq("mailboxId", args.mailboxId)
    )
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

const MAX_SENT_RECIPIENTS = 50;
const MAX_SENT_SUBJECT_CHARS = 998;
const MAX_SENT_BODY_BYTES = 256 * 1024;
const MAX_SENT_IN_REPLY_TO_CHARS = 998;
const MAX_SENT_ATTACHMENTS = 10;
const MAX_SENT_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_SENT_FILENAME_CHARS = 255;

function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function buildMessageSnippet(bodyText?: string, bodyHtml?: string): string {
  const source = (bodyText && bodyText.trim()) || bodyHtml || "";
  return source
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
}

/**
 * Moves an archived message back to the active inbox/folder and updates O(1) unread counters.
 */
export async function unarchiveMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  const before = { ...message };
  const updated = { ...before, isArchived: false };
  await ctx.db.patch(args.messageId, { isArchived: false });
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

/**
 * Restores a trashed message out of Trash and updates O(1) unread counters.
 */
export async function restoreMessageHandler(
  ctx: MutationCtx,
  args: { messageId: Id<"messages"> }
) {
  const { message } = await requireMessageAccess(ctx, args.messageId, "member");
  const before = { ...message };
  const updated = { ...before, isTrashed: false };
  await ctx.db.patch(args.messageId, { isTrashed: false });
  await applyMessageCounterDelta(ctx, before, updated);
  return { success: true };
}

export interface SentAttachmentMetaInput {
  filename: string;
  contentType: string;
  size: number;
}

/**
 * Persists an outbound message in the caller's authorized mailbox Sent folder.
 * - Requires "member" or "owner" role on a non-alias mailbox.
 * - Derives `from` and `replyTo` strictly server-side from the mailbox + domain.
 * - Omits BCC (never stored on shared mailbox messages).
 * - Accepts metadata-only attachments (never `storageId` or `externalUrl`).
 * - Idempotent via mailbox-scoped `by_mailbox_message_id` using a namespaced
 *   `<sent-${providerMessageId}@${domain.name}>` RFC Message-ID.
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
    attachments?: SentAttachmentMetaInput[];
  }
) {
  const { mailbox } = await requireMailboxAccess(ctx, args.mailboxId, "member");

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot send email");
  }

  const domain = await ctx.db.get(mailbox.domainId);
  if (!domain) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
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
  if (totalBodyBytes > MAX_SENT_BODY_BYTES) {
    throw new Error("Message body exceeds 256 KB limit");
  }

  let cleanInReplyTo: string | undefined;
  if (args.inReplyTo !== undefined && args.inReplyTo !== "") {
    const trimmedReply = args.inReplyTo.trim();
    if (
      trimmedReply.length > MAX_SENT_IN_REPLY_TO_CHARS ||
      CONTROL_CHAR_RE.test(trimmedReply)
    ) {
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
  }> = [];
  if (args.attachments !== undefined) {
    if (args.attachments.length > MAX_SENT_ATTACHMENTS) {
      throw new Error(`Maximum ${MAX_SENT_ATTACHMENTS} attachments allowed`);
    }
    let totalAttBytes = 0;
    for (const att of args.attachments) {
      const cleanName = typeof att.filename === "string" ? att.filename.trim() : "";
      if (
        !cleanName ||
        cleanName.length > MAX_SENT_FILENAME_CHARS ||
        UNSAFE_FILENAME_RE.test(cleanName)
      ) {
        throw new Error("Invalid attachment filename");
      }

      const rawMime =
        typeof att.contentType === "string"
          ? att.contentType.split(";")[0].trim()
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

  const rfcMessageId = `<sent-${cleanProviderId}@${domain.name}>`;

  // Idempotency: exact mailbox-scoped lookup prevents duplicate rows or double-counted stats on retry
  const existing = await ctx.db
    .query("messages")
    .withIndex("by_mailbox_message_id", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("messageId", rfcMessageId)
    )
    .first();

  if (existing && existing.isSent) {
    return { success: true, messageId: existing._id, deduplicated: true };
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

  const now = Date.now();
  const senderAddress = `${mailbox.name}@${domain.name}`;
  const from = mailbox.displayName
    ? { name: mailbox.displayName, address: senderAddress }
    : { address: senderAddress };

  const newDoc = {
    domainId: mailbox.domainId,
    mailboxId: args.mailboxId,
    messageId: rfcMessageId,
    inReplyTo: cleanInReplyTo,
    threadId,
    from,
    to: toAddresses.map((address) => ({ address })),
    cc:
      ccAddresses.length > 0
        ? ccAddresses.map((address) => ({ address }))
        : undefined,
    replyTo: from,
    subject,
    bodyText,
    bodyHtml,
    snippet: buildMessageSnippet(bodyText, bodyHtml),
    attachments: normalizedAttachments,
    labels: [],
    isRead: true,
    isStarred: false,
    isArchived: false,
    isDraft: false,
    isSent: true,
    isSpam: false,
    isTrashed: false,
    date: now,
    receivedAt: now,
    statsRecorded: true,
  };

  const insertedId = await ctx.db.insert("messages", newDoc);
  await recordDailyMessageStat(ctx, newDoc);

  return { success: true, messageId: insertedId, deduplicated: false };
}
