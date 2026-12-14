/**
 * Shared live bulk multi-select triage hook powering `MailFolderView` (all 6 standard folders)
 * and `LabelFolderPage` (`/mail/label/[labelId]`).
 * Enforces sequential bounded Convex chunking (<= 15 triage, <= 10 permanent delete),
 * monotonic `opEpochRef` cancellation across mailbox/folder/filter switches and unmount,
 * live-list concurrent-deletion filtering, per-chunk selection pruning, mixed-folder
 * eligibility partitioning, polite announcements, and deterministic focus restoration.
 */

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import {
  mutationsBulkArchiveMessagesRef,
  mutationsBulkDeleteMessagesRef,
  mutationsBulkMarkAsReadRef,
  mutationsBulkRestoreMessagesRef,
  mutationsBulkTrashMessagesRef,
  mutationsBulkUnarchiveMessagesRef,
  type MailFolder,
  type MessageSummaryItem,
} from "@/lib/convex-api";
import {
  MAX_BULK_DELETE_CHUNK,
  MAX_BULK_TRIAGE_CHUNK,
  computeBulkSelectionActions,
  getVisibleSelectionSummary,
  reconcileSelection,
  runSequentialBulkChunks,
  selectMessageRange,
  toggleMessageSelection,
  toggleSelectAllVisible,
  type BulkSelectionState,
} from "@/lib/bulk-selection";
import { formatConvexError } from "@/lib/domains";

export interface UseBulkTriageParams {
  mailboxId: string | null;
  folder: MailFolder | "label";
  resetKey: string;
  messagesLoaded: boolean;
  visibleMessages: readonly MessageSummaryItem[];
  canMutate: boolean;
  focusCurrentRowRef: React.MutableRefObject<(() => void) | null>;
  onStatusAnnouncement: (message: string) => void;
  onActionError: (error: string | null) => void;
  onOpenBulkLabels: (
    messages: Array<{ _id: string; labelIds: string[] }>,
    restoreFocusEl?: HTMLElement | null
  ) => void;
}

const EMPTY_SELECTION: BulkSelectionState = {
  selectedIds: new Set<string>(),
  anchorId: null,
};

function pluralMessages(count: number): string {
  return count === 1 ? "1 message" : `${count} messages`;
}

export function useBulkTriage({
  mailboxId,
  folder,
  resetKey,
  messagesLoaded,
  visibleMessages,
  canMutate,
  focusCurrentRowRef,
  onStatusAnnouncement,
  onActionError,
  onOpenBulkLabels,
}: UseBulkTriageParams) {
  const [selection, setSelection] =
    useState<BulkSelectionState>(EMPTY_SELECTION);
  const selectionRef = useRef<BulkSelectionState>(selection);
  selectionRef.current = selection;

  const commitSelection = useCallback((next: BulkSelectionState) => {
    selectionRef.current = next;
    setSelection(next);
  }, []);
  const [bulkBusyAction, setBulkBusyAction] = useState<string | null>(null);
  const [bulkDeleteDialogIds, setBulkDeleteDialogIds] = useState<
    string[] | null
  >(null);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const bulkBusyRef = useRef(false);
  const bulkDeletingRef = useRef(false);
  const opEpochRef = useRef(0);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const bulkLabelsBtnRef = useRef<HTMLButtonElement | null>(null);
  const bulkDeleteBtnRef = useRef<HTMLButtonElement | null>(null);
  const bulkDeleteRestoreElRef = useRef<HTMLElement | null>(null);

  const orderedVisibleIds = useMemo(
    () => visibleMessages.map((m) => m._id),
    [visibleMessages]
  );

  const visibleIdSetRef = useRef<Set<string>>(new Set(orderedVisibleIds));
  visibleIdSetRef.current = new Set(orderedVisibleIds);

  const visibleById = useMemo(() => {
    const map = new Map<string, MessageSummaryItem>();
    for (const msg of visibleMessages) {
      map.set(msg._id, msg);
    }
    return map;
  }, [visibleMessages]);

  const bulkMarkAsReadMutation = useMutation(mutationsBulkMarkAsReadRef);
  const bulkArchiveMutation = useMutation(mutationsBulkArchiveMessagesRef);
  const bulkUnarchiveMutation = useMutation(mutationsBulkUnarchiveMessagesRef);
  const bulkTrashMutation = useMutation(mutationsBulkTrashMessagesRef);
  const bulkRestoreMutation = useMutation(mutationsBulkRestoreMessagesRef);
  const bulkDeleteMutation = useMutation(mutationsBulkDeleteMessagesRef);

  // Abort in-flight chunk loops on unmount
  useEffect(() => {
    return () => {
      opEpochRef.current += 1;
    };
  }, []);

  // Reset selection & cancel any in-flight chunks when mailbox/folder/filter changes
  useEffect(() => {
    opEpochRef.current += 1;
    bulkBusyRef.current = false;
    bulkDeletingRef.current = false;
    setBulkBusyAction(null);
    setBulkDeleteDialogIds(null);
    setBulkDeleteError(null);
    setIsBulkDeleting(false);
    commitSelection({ selectedIds: new Set<string>(), anchorId: null });
  }, [resetKey, commitSelection]);

  // Reconcile selection against visible rows ONLY when query data is loaded
  // (skip while `messages === undefined` during limit 50 -> 100 "Load more")
  useEffect(() => {
    if (!messagesLoaded) return;
    setSelection((prev) => {
      const next = reconcileSelection(prev, orderedVisibleIds);
      selectionRef.current = next;
      return next;
    });
  }, [messagesLoaded, orderedVisibleIds]);

  const selectedMessages = useMemo(() => {
    if (selection.selectedIds.size === 0) return [];
    const list: MessageSummaryItem[] = [];
    for (const msg of visibleMessages) {
      if (selection.selectedIds.has(msg._id)) {
        list.push(msg);
      }
    }
    return list;
  }, [selection.selectedIds, visibleMessages]);

  const selectionSummary = useMemo(
    () => getVisibleSelectionSummary(orderedVisibleIds, selection.selectedIds),
    [orderedVisibleIds, selection.selectedIds]
  );

  const selectionActions = useMemo(
    () => computeBulkSelectionActions(selectedMessages),
    [selectedMessages]
  );

  const restoreFocusAfterBulkAction = useCallback(() => {
    const schedule = (fn: () => void) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(fn);
      } else {
        fn();
      }
    };
    schedule(() => {
      if (focusCurrentRowRef.current) {
        focusCurrentRowRef.current();
        return;
      }
      if (selectAllRef.current?.isConnected) {
        selectAllRef.current.focus();
      }
    });
  }, [focusCurrentRowRef]);

  const pruneSelectedIds = useCallback((idsToRemove: readonly string[]) => {
    if (idsToRemove.length === 0) return;
    const removeSet = new Set(idsToRemove);
    setSelection((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev.selectedIds) {
        if (removeSet.has(id)) {
          changed = true;
        } else {
          next.add(id);
        }
      }
      if (!changed) return prev;
      const nextAnchor =
        next.size === 0
          ? null
          : prev.anchorId && next.has(prev.anchorId)
            ? prev.anchorId
            : null;
      const updated = { selectedIds: next, anchorId: nextAnchor };
      selectionRef.current = updated;
      return updated;
    });
  }, []);

  const handleToggleSelect = useCallback(
    (
      id: string,
      options?: { shiftKey?: boolean; fromKeyboard?: boolean }
    ) => {
      if (!canMutate || bulkBusyRef.current) return;
      const targetMsg = visibleById.get(id);
      const subject = targetMsg?.subject || "(no subject)";
      const prev = selectionRef.current;

      const next = options?.shiftKey
        ? selectMessageRange(
            orderedVisibleIds,
            prev.selectedIds,
            prev.anchorId,
            id
          )
        : toggleMessageSelection(prev.selectedIds, id);

      commitSelection(next);

      if (options?.shiftKey) {
        onStatusAnnouncement(
          `${next.selectedIds.size} ${next.selectedIds.size === 1 ? "message" : "messages"} selected.`
        );
      } else {
        const isNowSelected = next.selectedIds.has(id);
        onStatusAnnouncement(
          `${isNowSelected ? "Selected" : "Deselected"} "${subject}". ${next.selectedIds.size} selected.`
        );
      }
    },
    [
      canMutate,
      visibleById,
      orderedVisibleIds,
      commitSelection,
      onStatusAnnouncement,
    ]
  );

  const handleToggleSelectAll = useCallback(() => {
    if (!canMutate || bulkBusyRef.current) return;
    const prev = selectionRef.current;
    const next = toggleSelectAllVisible(orderedVisibleIds, prev.selectedIds);
    commitSelection(next);
    onStatusAnnouncement(
      next.selectedIds.size > 0
        ? `Selected all ${pluralMessages(next.selectedIds.size)} on this page.`
        : "Cleared selection."
    );
  }, [canMutate, orderedVisibleIds, commitSelection, onStatusAnnouncement]);

  const handleClearSelection = useCallback(() => {
    if (bulkBusyRef.current) return;
    commitSelection({ selectedIds: new Set<string>(), anchorId: null });
    onStatusAnnouncement("Cleared selection.");
    restoreFocusAfterBulkAction();
  }, [commitSelection, onStatusAnnouncement, restoreFocusAfterBulkAction]);

  const runChunkedTriage = useCallback(
    async (params: {
      actionKey: string;
      ids: readonly string[];
      maxChunkSize: number;
      runChunk: (chunkIds: string[]) => Promise<unknown>;
      verbPast: string;
      fallbackError: string;
      skippedNote?: string;
    }) => {
      if (!canMutate || !mailboxId || bulkBusyRef.current) return;
      if (params.ids.length === 0) return;

      const epoch = opEpochRef.current;
      bulkBusyRef.current = true;
      setBulkBusyAction(params.actionKey);
      onActionError(null);

      try {
        const result = await runSequentialBulkChunks({
          ids: params.ids,
          maxChunkSize: params.maxChunkSize,
          isCancelled: () => opEpochRef.current !== epoch,
          getLiveIds: () => visibleIdSetRef.current,
          runChunk: params.runChunk,
          onChunkSucceeded: (chunkIds) => {
            if (opEpochRef.current !== epoch) return;
            pruneSelectedIds(chunkIds);
          },
        });

        if (opEpochRef.current !== epoch || result.cancelled) return;

        if (result.skippedMissingIds.length > 0) {
          pruneSelectedIds(result.skippedMissingIds);
        }

        if (result.error) {
          const baseErr = formatConvexError(result.error, params.fallbackError);
          const partial =
            result.succeededIds.length > 0
              ? `${params.verbPast} ${result.succeededIds.length} of ${params.ids.length} messages before an error: `
              : "";
          onActionError(`${partial}${baseErr}`);
          return;
        }

        const totalDone = result.succeededIds.length;
        if (totalDone > 0) {
          const suffix = params.skippedNote ? ` ${params.skippedNote}` : "";
          onStatusAnnouncement(
            `${params.verbPast} ${pluralMessages(totalDone)}.${suffix}`
          );
        }
        // Clear any leftover ineligible rows (e.g. Sent rows skipped during Starred bulk archive)
        commitSelection({ selectedIds: new Set<string>(), anchorId: null });
        restoreFocusAfterBulkAction();
      } finally {
        if (opEpochRef.current === epoch) {
          bulkBusyRef.current = false;
          setBulkBusyAction(null);
        }
      }
    },
    [
      canMutate,
      mailboxId,
      onActionError,
      onStatusAnnouncement,
      pruneSelectedIds,
      restoreFocusAfterBulkAction,
    ]
  );

  const handleBulkArchive = useCallback(() => {
    if (!mailboxId || selectionActions.archivableIds.length === 0) return;
    const skippedCount =
      selectionActions.allIds.length - selectionActions.archivableIds.length;
    void runChunkedTriage({
      actionKey: "archive",
      ids: selectionActions.archivableIds,
      maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
      runChunk: (chunkIds) =>
        bulkArchiveMutation({ mailboxId, messageIds: chunkIds }),
      verbPast: "Archived",
      fallbackError: "Could not archive selected messages. Please try again.",
      skippedNote:
        skippedCount > 0
          ? `(${skippedCount} non-archivable ${skippedCount === 1 ? "message" : "messages"} skipped.)`
          : undefined,
    });
  }, [mailboxId, selectionActions, runChunkedTriage, bulkArchiveMutation]);

  const handleBulkUnarchive = useCallback(() => {
    if (!mailboxId || selectionActions.archivedIds.length === 0) return;
    void runChunkedTriage({
      actionKey: "unarchive",
      ids: selectionActions.archivedIds,
      maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
      runChunk: (chunkIds) =>
        bulkUnarchiveMutation({ mailboxId, messageIds: chunkIds }),
      verbPast: "Moved to Inbox",
      fallbackError:
        "Could not move selected messages back to Inbox. Please try again.",
    });
  }, [mailboxId, selectionActions, runChunkedTriage, bulkUnarchiveMutation]);

  const handleBulkArchiveOrUnarchive = useCallback(() => {
    if (folder === "sent" || folder === "spam" || folder === "trash") return;
    if (folder === "archive") {
      handleBulkUnarchive();
      return;
    }
    if (selectionActions.archivableIds.length > 0) {
      handleBulkArchive();
    } else if (selectionActions.archivedIds.length > 0) {
      handleBulkUnarchive();
    }
  }, [
    folder,
    selectionActions.archivableIds.length,
    selectionActions.archivedIds.length,
    handleBulkArchive,
    handleBulkUnarchive,
  ]);

  const handleBulkMarkRead = useCallback(
    (explicitIsRead?: boolean) => {
      if (!mailboxId || selectionActions.allIds.length === 0) return;
      const nextIsRead =
        typeof explicitIsRead === "boolean"
          ? explicitIsRead
          : selectionActions.unreadIds.length > 0;
      const targetIds = nextIsRead
        ? selectionActions.unreadIds
        : selectionActions.readIds;
      if (targetIds.length === 0) return;

      void runChunkedTriage({
        actionKey: nextIsRead ? "mark-read" : "mark-unread",
        ids: targetIds,
        maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
        runChunk: (chunkIds) =>
          bulkMarkAsReadMutation({
            mailboxId,
            messageIds: chunkIds,
            isRead: nextIsRead,
          }),
        verbPast: nextIsRead ? "Marked as read" : "Marked as unread",
        fallbackError:
          "Could not update read status for selected messages. Please try again.",
      });
    },
    [mailboxId, selectionActions, runChunkedTriage, bulkMarkAsReadMutation]
  );

  const handleBulkTrash = useCallback(() => {
    if (!mailboxId || selectionActions.nonTrashedIds.length === 0) return;
    void runChunkedTriage({
      actionKey: "trash",
      ids: selectionActions.nonTrashedIds,
      maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
      runChunk: (chunkIds) =>
        bulkTrashMutation({ mailboxId, messageIds: chunkIds }),
      verbPast: "Moved to Trash",
      fallbackError:
        "Could not move selected messages to Trash. Please try again.",
    });
  }, [mailboxId, selectionActions, runChunkedTriage, bulkTrashMutation]);

  const handleBulkRestore = useCallback(() => {
    if (!mailboxId || selectionActions.trashedIds.length === 0) return;
    void runChunkedTriage({
      actionKey: "restore",
      ids: selectionActions.trashedIds,
      maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
      runChunk: (chunkIds) =>
        bulkRestoreMutation({ mailboxId, messageIds: chunkIds }),
      verbPast: "Restored from Trash",
      fallbackError: "Could not restore selected messages. Please try again.",
    });
  }, [mailboxId, selectionActions, runChunkedTriage, bulkRestoreMutation]);

  const handleRequestBulkDelete = useCallback(
    (restoreEl?: HTMLElement | null) => {
      if (
        !canMutate ||
        bulkBusyRef.current ||
        selectionActions.trashedIds.length === 0
      ) {
        return;
      }
      bulkDeleteRestoreElRef.current = restoreEl ?? bulkDeleteBtnRef.current;
      setBulkDeleteError(null);
      setBulkDeleteDialogIds([...selectionActions.trashedIds]);
    },
    [canMutate, selectionActions.trashedIds]
  );

  const handleCloseBulkDeleteDialog = useCallback(() => {
    if (bulkDeletingRef.current) return;
    setBulkDeleteDialogIds(null);
    setBulkDeleteError(null);
  }, []);

  const handleRestoreBulkDeleteFocus = useCallback(() => {
    const el = bulkDeleteRestoreElRef.current;
    if (el && el.isConnected) {
      el.focus();
      return;
    }
    restoreFocusAfterBulkAction();
  }, [restoreFocusAfterBulkAction]);

  const handleConfirmBulkDelete = useCallback(async () => {
    if (
      !mailboxId ||
      !bulkDeleteDialogIds ||
      bulkDeleteDialogIds.length === 0 ||
      bulkDeletingRef.current ||
      bulkBusyRef.current
    ) {
      return;
    }

    const epoch = opEpochRef.current;
    bulkDeletingRef.current = true;
    bulkBusyRef.current = true;
    setIsBulkDeleting(true);
    setBulkBusyAction("delete");
    setBulkDeleteError(null);

    const initialIds = [...bulkDeleteDialogIds];

    try {
      const result = await runSequentialBulkChunks({
        ids: initialIds,
        maxChunkSize: MAX_BULK_DELETE_CHUNK,
        isCancelled: () => opEpochRef.current !== epoch,
        getLiveIds: () => visibleIdSetRef.current,
        runChunk: (chunkIds) =>
          bulkDeleteMutation({ mailboxId, messageIds: chunkIds }),
        onChunkSucceeded: (chunkIds) => {
          if (opEpochRef.current !== epoch) return;
          pruneSelectedIds(chunkIds);
        },
      });

      if (opEpochRef.current !== epoch || result.cancelled) return;

      if (result.skippedMissingIds.length > 0) {
        pruneSelectedIds(result.skippedMissingIds);
      }

      if (result.error) {
        const baseErr = formatConvexError(
          result.error,
          "Could not permanently delete selected messages. Please try again."
        );
        const partial =
          result.succeededIds.length > 0
            ? `Permanently deleted ${result.succeededIds.length} of ${initialIds.length} messages before an error: `
            : "";
        setBulkDeleteError(`${partial}${baseErr}`);
        setBulkDeleteDialogIds(result.remainingIds);
        return;
      }

      setBulkDeleteDialogIds(null);
      commitSelection({ selectedIds: new Set<string>(), anchorId: null });
      if (result.succeededIds.length > 0) {
        onStatusAnnouncement(
          `Permanently deleted ${pluralMessages(result.succeededIds.length)}.`
        );
      }
      restoreFocusAfterBulkAction();
    } finally {
      if (opEpochRef.current === epoch) {
        bulkDeletingRef.current = false;
        bulkBusyRef.current = false;
        setIsBulkDeleting(false);
        setBulkBusyAction(null);
      }
    }
  }, [
    mailboxId,
    bulkDeleteDialogIds,
    bulkDeleteMutation,
    pruneSelectedIds,
    onStatusAnnouncement,
    restoreFocusAfterBulkAction,
  ]);

  const handleOpenBulkLabelPicker = useCallback(
    (restoreEl?: HTMLElement | null) => {
      if (!canMutate || bulkBusyRef.current || selectedMessages.length === 0) {
        return;
      }
      onOpenBulkLabels(
        selectedMessages.map((m) => ({
          _id: m._id,
          labelIds: m.labelIds ?? [],
        })),
        restoreEl ?? bulkLabelsBtnRef.current
      );
    },
    [canMutate, selectedMessages, onOpenBulkLabels]
  );

  const handleBulkDeleteKey = useCallback(() => {
    if (folder === "trash") {
      handleRequestBulkDelete(null);
    } else {
      handleBulkTrash();
    }
  }, [folder, handleRequestBulkDelete, handleBulkTrash]);

  return {
    selectedIds: selection.selectedIds,
    selectedCount: selectionSummary.selectedVisibleCount,
    allVisibleSelected: selectionSummary.allVisibleSelected,
    someVisibleSelected: selectionSummary.someVisibleSelected,
    selectionActions,
    isBulkBusy: bulkBusyAction !== null || isBulkDeleting,
    bulkBusyAction,
    selectAllRef,
    bulkLabelsBtnRef,
    bulkDeleteBtnRef,
    bulkDeleteDialogIds,
    bulkDeleteError,
    isBulkDeleting,
    handleToggleSelect,
    handleToggleSelectAll,
    handleClearSelection,
    handleBulkArchive,
    handleBulkUnarchive,
    handleBulkArchiveOrUnarchive,
    handleBulkMarkRead,
    handleBulkTrash,
    handleBulkRestore,
    handleRequestBulkDelete,
    handleCloseBulkDeleteDialog,
    handleRestoreBulkDeleteFocus,
    handleConfirmBulkDelete,
    handleBulkDeleteKey,
    handleOpenBulkLabelPicker,
  };
}
