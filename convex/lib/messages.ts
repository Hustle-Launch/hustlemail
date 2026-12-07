/**
 * Shared bounded message query helpers used by both convex/queries.ts and convex/messages.ts.
 * Zero .collect() calls; all folder reads use zero-filter composite indexes and return
 * lightweight summaries without bodyHtml/bodyText.
 */

import { PaginationOptions } from "convex/server";
import { QueryCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import {
  DEFAULT_MESSAGES_PAGE,
  DEFAULT_SEARCH_PAGE,
  MAX_MESSAGES_PAGE,
  MAX_SEARCH_PAGE,
  MAX_THREAD_MESSAGES,
  clampLimit,
  toMessageSummary,
} from "./limits";
import { readSingleMailboxUnreadCounts } from "./stats";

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
