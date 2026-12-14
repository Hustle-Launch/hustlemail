/**
 * Live Convex hooks for managing email messages and accessible mailboxes.
 * Zero mock data; all queries are auth-scoped and bounded.
 */

"use client";

import { useCallback } from "react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  mutationsArchiveMessageRef,
  mutationsDeleteMessageRef,
  mutationsMarkAsReadRef,
  mutationsMarkAsSpamRef,
  mutationsRestoreMessageRef,
  mutationsToggleStarRef,
  mutationsTrashMessageRef,
  mutationsUnarchiveMessageRef,
  queriesGetMessageRef,
  queriesGetUnreadCountsRef,
  queriesListAccessibleMailboxesRef,
  queriesListMessagesRef,
  type MailFolder,
  type MessageDetailItem,
  type MessageSummaryItem,
} from "@/lib/convex-api";

export type Message = MessageSummaryItem & {
  bodyText?: string;
  bodyHtml?: string;
};

export function useAccessibleMailboxes() {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const mailboxes = useQuery(
    queriesListAccessibleMailboxesRef,
    isAuthenticated ? {} : "skip"
  );

  return {
    mailboxes: mailboxes ?? [],
    loading: isAuthLoading || (isAuthenticated && mailboxes === undefined),
    isAuthenticated,
  };
}

export function useMessages(
  mailboxId: string | null | undefined,
  folder: MailFolder = "inbox",
  limit = 50
) {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const messages = useQuery(
    queriesListMessagesRef,
    isAuthenticated && mailboxId ? { mailboxId, folder, limit } : "skip"
  );

  const markAsReadMutation = useMutation(mutationsMarkAsReadRef);
  const toggleStarMutation = useMutation(mutationsToggleStarRef);
  const archiveMutation = useMutation(mutationsArchiveMessageRef);
  const unarchiveMutation = useMutation(mutationsUnarchiveMessageRef);
  const trashMutation = useMutation(mutationsTrashMessageRef);
  const restoreMutation = useMutation(mutationsRestoreMessageRef);
  const deleteMutation = useMutation(mutationsDeleteMessageRef);
  const markAsSpamMutation = useMutation(mutationsMarkAsSpamRef);

  const markAsRead = useCallback(
    async (id: string, isRead: boolean) => {
      await markAsReadMutation({ messageId: id, isRead });
    },
    [markAsReadMutation]
  );

  const toggleStar = useCallback(
    async (id: string) => {
      await toggleStarMutation({ messageId: id });
    },
    [toggleStarMutation]
  );

  const archive = useCallback(
    async (id: string) => {
      await archiveMutation({ messageId: id });
    },
    [archiveMutation]
  );

  const unarchive = useCallback(
    async (id: string) => {
      await unarchiveMutation({ messageId: id });
    },
    [unarchiveMutation]
  );

  const trash = useCallback(
    async (id: string) => {
      await trashMutation({ messageId: id });
    },
    [trashMutation]
  );

  const restore = useCallback(
    async (id: string) => {
      await restoreMutation({ messageId: id });
    },
    [restoreMutation]
  );

  const deletePermanently = useCallback(
    async (id: string) => {
      await deleteMutation({ messageId: id });
    },
    [deleteMutation]
  );

  const markAsSpam = useCallback(
    async (id: string, isSpam: boolean) => {
      await markAsSpamMutation({ messageId: id, isSpam });
    },
    [markAsSpamMutation]
  );

  return {
    messages: messages ?? [],
    loading:
      isAuthLoading ||
      (isAuthenticated && Boolean(mailboxId) && messages === undefined),
    markAsRead,
    toggleStar,
    archive,
    unarchive,
    trash,
    restore,
    deletePermanently,
    markAsSpam,
  };
}

export function useMessage(id: string | null | undefined): {
  message: MessageDetailItem | null | undefined;
  loading: boolean;
} {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const message = useQuery(
    queriesGetMessageRef,
    isAuthenticated && id ? { messageId: id } : "skip"
  );

  return {
    message,
    loading:
      isAuthLoading || (isAuthenticated && Boolean(id) && message === undefined),
  };
}

export function useUnreadCount(mailboxId: string | null | undefined): {
  inbox: number;
  spam: number;
  capped: boolean;
} {
  const { isAuthenticated } = useConvexAuth();
  const counts = useQuery(
    queriesGetUnreadCountsRef,
    isAuthenticated && mailboxId ? { mailboxId } : "skip"
  );
  return counts ?? { inbox: 0, spam: 0, capped: false };
}
