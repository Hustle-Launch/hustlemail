/**
 * Live custom label folder view (`/mail/label/[labelId]`) backed by bounded zero-filter
 * Convex `labels:listMessages` (50 -> 100 cap). Supports full keyboard-first triage
 * (`j`/`k`, `e`, `l`, `s`, `r`, `#`, `?`), label rename/delete, and graceful not-found state.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  Pencil,
  Tag,
  Trash,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DashboardErrorBoundary,
  DashboardUnauthenticatedState,
} from "@/components/dashboard/dashboard-convex-states";
import {
  MailFallbackNoticeBanner,
  MailFolderLoadingSkeleton,
  MailNoMailboxesState,
  MailUnavailableState,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import {
  MessageList,
  type MessageListItem,
} from "@/components/mail/message-list";
import { BulkActionBar } from "@/components/mail/bulk-action-bar";
import {
  LabelPickerDialog,
  type LabelPickerTarget,
} from "@/components/mail/label-picker-dialog";
import { useBulkTriage } from "@/hooks/use-bulk-triage";
import {
  labelsGetRef,
  labelsListMessagesRef,
  mutationsArchiveMessageRef,
  mutationsMarkAsReadRef,
  mutationsToggleStarRef,
  mutationsTrashMessageRef,
  mutationsUnarchiveMessageRef,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import { getLabelColorMeta } from "@/lib/labels";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";
import { cn } from "@/lib/utils";

function LabelFolderLiveInner({ labelId }: { labelId: string }) {
  const router = useRouter();
  const {
    isAuthLoading,
    isAuthenticated,
    isPro,
    isProLoading,
    mailboxesLoading,
    selectedMailbox,
    selectedMailboxId,
    onlyAliases,
    canCompose,
    isSelectedReadonly,
    labels,
    labelsLoading,
    labelsById,
    deletingLabelId,
    setShortcutHelpOpen,
    openCreateLabelDialog,
    openRenameLabelDialog,
    openDeleteLabelDialog,
  } = useMailWorkspace();

  const [limit, setLimit] = useState(50);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const busyIdsRef = useRef<Set<string>>(new Set());

  const [labelPickerTarget, setLabelPickerTarget] =
    useState<LabelPickerTarget | null>(null);
  const labelRestoreFocusRef = useRef<HTMLElement | null>(null);
  const focusCurrentRowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setLimit(50);
    setActionError(null);
    setLabelPickerTarget(null);
  }, [selectedMailboxId, labelId]);

  const queriedLabel = useQuery(
    labelsGetRef,
    isAuthenticated && selectedMailboxId && labelId
      ? { mailboxId: selectedMailboxId, labelId }
      : "skip"
  );

  const label = labelsById.get(labelId) ?? queriedLabel ?? null;

  const messages = useQuery(
    labelsListMessagesRef,
    isAuthenticated && selectedMailboxId && label
      ? { mailboxId: selectedMailboxId, labelId: label._id, limit }
      : "skip"
  );

  const markAsReadMutation = useMutation(mutationsMarkAsReadRef);
  const toggleStarMutation = useMutation(mutationsToggleStarRef);
  const archiveMutation = useMutation(mutationsArchiveMessageRef);
  const unarchiveMutation = useMutation(mutationsUnarchiveMessageRef);
  const trashMutation = useMutation(mutationsTrashMessageRef);

  const runRowMutation = useCallback(
    async (
      id: string,
      actionKey: string,
      fn: () => Promise<unknown>,
      successMsg: string,
      fallbackErr: string
    ) => {
      const lockKey = `${actionKey}:${id}`;
      if (busyIdsRef.current.has(lockKey)) return;
      busyIdsRef.current.add(lockKey);
      setActionError(null);
      try {
        await fn();
        setStatusAnnouncement(successMsg);
      } catch (err: unknown) {
        setActionError(formatConvexError(err, fallbackErr));
      } finally {
        busyIdsRef.current.delete(lockKey);
      }
    },
    []
  );

  const handleSelect = useCallback(
    (id: string) => {
      router.push(
        buildMailRouteHref(`/mail/${encodeURIComponent(id)}`, selectedMailboxId)
      );
    },
    [router, selectedMailboxId]
  );

  const handleStar = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "star",
        () => toggleStarMutation({ messageId: id }),
        "Updated star status.",
        "Could not update star status. Please try again."
      );
    },
    [runRowMutation, toggleStarMutation]
  );

  const handleArchive = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "archive",
        () => archiveMutation({ messageId: id }),
        "Archived message.",
        "Could not archive message. Please try again."
      );
    },
    [runRowMutation, archiveMutation]
  );

  const handleUnarchive = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "unarchive",
        () => unarchiveMutation({ messageId: id }),
        "Moved message back to Inbox.",
        "Could not move message back to Inbox. Please try again."
      );
    },
    [runRowMutation, unarchiveMutation]
  );

  const handleTrash = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "trash",
        () => trashMutation({ messageId: id }),
        "Moved message to Trash.",
        "Could not move message to Trash. Please try again."
      );
    },
    [runRowMutation, trashMutation]
  );

  const handleMarkRead = useCallback(
    (id: string, isRead: boolean) => {
      void runRowMutation(
        id,
        "read",
        () => markAsReadMutation({ messageId: id, isRead }),
        isRead ? "Marked message as read." : "Marked message as unread.",
        "Could not update read status. Please try again."
      );
    },
    [runRowMutation, markAsReadMutation]
  );

  const handleOpenLabelPicker = useCallback(
    (msg: MessageListItem, restoreEl?: HTMLElement | null) => {
      if (!selectedMailboxId) return;
      labelRestoreFocusRef.current = restoreEl ?? null;
      setLabelPickerTarget({
        kind: "single",
        messageId: msg._id,
        mailboxId: selectedMailboxId,
        subject: msg.subject,
        labelIds: msg.labelIds ?? [],
      });
    },
    [selectedMailboxId]
  );

  const handleOpenBulkLabelPickerTarget = useCallback(
    (
      selectedMsgs: Array<{ _id: string; labelIds: string[] }>,
      restoreEl?: HTMLElement | null
    ) => {
      if (!selectedMailboxId || selectedMsgs.length === 0) return;
      labelRestoreFocusRef.current = restoreEl ?? null;
      setLabelPickerTarget({
        kind: "bulk",
        mailboxId: selectedMailboxId,
        messages: selectedMsgs,
      });
    },
    [selectedMailboxId]
  );

  const visibleMessages = useMemo(() => messages ?? [], [messages]);

  const bulkTriage = useBulkTriage({
    mailboxId: selectedMailboxId,
    folder: "label",
    resetKey: `label:${selectedMailboxId ?? ""}:${label?._id ?? labelId}`,
    messagesLoaded: messages !== undefined,
    visibleMessages,
    canMutate: !isSelectedReadonly,
    focusCurrentRowRef,
    onStatusAnnouncement: setStatusAnnouncement,
    onActionError: setActionError,
    onOpenBulkLabels: handleOpenBulkLabelPickerTarget,
  });

  const handleReply = useCallback(
    (id: string) => {
      router.push(
        buildMailRouteHref("/mail/compose", selectedMailboxId, {
          replyTo: id,
        })
      );
    },
    [router, selectedMailboxId]
  );

  const activeLabelPickerLiveIds = useMemo(() => {
    if (!labelPickerTarget || labelPickerTarget.kind === "bulk") {
      return undefined;
    }
    const found = (messages ?? []).find(
      (m) => m._id === labelPickerTarget.messageId
    );
    return found ? (found.labelIds ?? []) : undefined;
  }, [labelPickerTarget, messages]);

  const liveMessagesLabelsById = useMemo(() => {
    if (!labelPickerTarget || labelPickerTarget.kind !== "bulk") {
      return undefined;
    }
    const map = new Map<string, readonly string[]>();
    for (const m of messages ?? []) {
      map.set(m._id, m.labelIds ?? []);
    }
    return map;
  }, [labelPickerTarget, messages]);

  if (
    isAuthLoading ||
    mailboxesLoading ||
    labelsLoading ||
    deletingLabelId === labelId ||
    (isAuthenticated && selectedMailboxId && !label && queriedLabel === undefined)
  ) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <div className="h-6 w-36 rounded bg-muted animate-pulse" />
        </div>
        <MailFolderLoadingSkeleton label="Loading label…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref(
              `/mail/label/${encodeURIComponent(labelId)}`,
              selectedMailboxId
            )}
            resourceLabel="webmail"
            testId="mail-label-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (!selectedMailbox) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  if (!label) {
    return (
      <div
        data-testid="mail-label-not-found"
        className="flex h-full flex-col items-center justify-center p-8 text-center"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Tag className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold">Label not found</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          This custom label may have been deleted or belongs to another mailbox.
        </p>
        <Button asChild variant="outline" className="mt-5">
          <Link href={buildMailRouteHref("/mail/inbox", selectedMailboxId)}>
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            Back to Inbox
          </Link>
        </Button>
      </div>
    );
  }

  const canMutate = !isSelectedReadonly;
  const colorMeta = getLabelColorMeta(label.color);
  const mailboxAddr = getMailboxEmailAddress(selectedMailbox);

  return (
    <div className="flex flex-col h-full">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b shrink-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn("h-3 w-3 rounded-full shrink-0", colorMeta.dotClass)}
              aria-hidden="true"
            />
            <h1 className="text-lg font-semibold truncate">{label.name}</h1>
            {isSelectedReadonly && (
              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                <Eye className="h-3 w-3" aria-hidden="true" />
                Read-only
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate">
            Custom label · {mailboxAddr}
          </p>
        </div>

        {canMutate && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => openRenameLabelDialog(label)}
            >
              <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Rename
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => openDeleteLabelDialog(label)}
            >
              <Trash className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          </div>
        )}
      </div>

      {/* Keyboard shortcuts hint */}
      <div className="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 bg-muted/30 border-b text-xs text-muted-foreground shrink-0">
        <span>
          <kbd className="kbd">J</kbd>/<kbd className="kbd">K</kbd> navigate
        </span>
        {canMutate && (
          <>
            <span>
              <kbd className="kbd">X</kbd> select
            </span>
            <span>
              <kbd className="kbd">E</kbd> archive
            </span>
            <span>
              <kbd className="kbd">L</kbd> label
            </span>
            <span>
              <kbd className="kbd">S</kbd> star
            </span>
          </>
        )}
        {(canMutate || canCompose) && (
          <span>
            <kbd className="kbd">R</kbd> reply
          </span>
        )}
        {canMutate && (
          <span>
            <kbd className="kbd">#</kbd> delete
          </span>
        )}
        <span>
          <kbd className="kbd">G</kbd>{" "}
          <kbd className="kbd">I</kbd>/<kbd className="kbd">S</kbd>/
          <kbd className="kbd">L</kbd> go to
        </span>
        <button
          type="button"
          onClick={() => setShortcutHelpOpen(true)}
          className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          aria-label="Show keyboard shortcuts"
        >
          <kbd className="kbd">?</kbd>
          <span>shortcuts</span>
        </button>
      </div>

      {/* Persistent Bulk Multi-Select Triage Toolbar (mounted outside ScrollArea) */}
      {canMutate && messages !== undefined && visibleMessages.length > 0 && (
        <BulkActionBar
          folder="label"
          visibleCount={visibleMessages.length}
          selectedCount={bulkTriage.selectedCount}
          allVisibleSelected={bulkTriage.allVisibleSelected}
          someVisibleSelected={bulkTriage.someVisibleSelected}
          archivableCount={bulkTriage.selectionActions.archivableIds.length}
          archivedCount={bulkTriage.selectionActions.archivedIds.length}
          unreadSelectedCount={bulkTriage.selectionActions.unreadIds.length}
          readSelectedCount={bulkTriage.selectionActions.readIds.length}
          isBusy={bulkTriage.isBulkBusy}
          busyAction={bulkTriage.bulkBusyAction}
          selectAllRef={bulkTriage.selectAllRef}
          labelsButtonRef={bulkTriage.bulkLabelsBtnRef}
          onToggleSelectAll={bulkTriage.handleToggleSelectAll}
          onClearSelection={bulkTriage.handleClearSelection}
          onArchive={bulkTriage.handleBulkArchive}
          onUnarchive={bulkTriage.handleBulkUnarchive}
          onMarkRead={(isRead) => bulkTriage.handleBulkMarkRead(isRead)}
          onLabel={() => bulkTriage.handleOpenBulkLabelPicker()}
          onTrash={bulkTriage.handleBulkTrash}
        />
      )}

      <MailFallbackNoticeBanner />

      {actionError && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setActionError(null)}
            className="rounded p-0.5 hover:bg-destructive/15"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <ScrollArea className="flex-1">
        {messages === undefined ? (
          <MailFolderLoadingSkeleton label={`Loading ${label.name} messages…`} />
        ) : (
          <>
            <MessageList
              messages={messages}
              mailboxId={selectedMailboxId}
              folder="label"
              labelsById={labelsById}
              canMutate={canMutate}
              canReply={canMutate || canCompose}
              focusResetKey={`label:${selectedMailboxId}:${label._id}`}
              focusCurrentRowRef={focusCurrentRowRef}
              selectedIds={canMutate ? bulkTriage.selectedIds : undefined}
              isBulkBusy={bulkTriage.isBulkBusy}
              onToggleSelect={
                canMutate ? bulkTriage.handleToggleSelect : undefined
              }
              onClearSelection={
                canMutate ? bulkTriage.handleClearSelection : undefined
              }
              onBulkArchiveOrUnarchive={
                canMutate &&
                (bulkTriage.selectionActions.archivableIds.length > 0 ||
                  bulkTriage.selectionActions.archivedIds.length > 0)
                  ? bulkTriage.handleBulkArchiveOrUnarchive
                  : undefined
              }
              onBulkDelete={
                canMutate ? bulkTriage.handleBulkDeleteKey : undefined
              }
              onBulkMarkRead={
                canMutate ? () => bulkTriage.handleBulkMarkRead() : undefined
              }
              onBulkLabel={
                canMutate ? bulkTriage.handleOpenBulkLabelPicker : undefined
              }
              emptyTitle={`No messages labeled "${label.name}"`}
              emptyDescription="Apply this label from any message or create an Inbox Rule to label incoming mail automatically."
              emptyAction={
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={buildMailRouteHref("/mail/rules", selectedMailboxId)}
                  >
                    Configure Inbox Rules
                  </Link>
                </Button>
              }
              onSelect={handleSelect}
              onStar={canMutate ? handleStar : undefined}
              onArchive={canMutate ? handleArchive : undefined}
              onUnarchive={canMutate ? handleUnarchive : undefined}
              onTrash={canMutate ? handleTrash : undefined}
              onMarkRead={canMutate ? handleMarkRead : undefined}
              onLabel={canMutate ? handleOpenLabelPicker : undefined}
              onReply={canMutate || canCompose ? handleReply : undefined}
              onCompose={
                canCompose
                  ? () =>
                      router.push(
                        buildMailRouteHref("/mail/compose", selectedMailboxId)
                      )
                  : undefined
              }
              onSearch={() =>
                router.push(
                  buildMailRouteHref("/mail/search", selectedMailboxId)
                )
              }
            />

            {messages.length >= limit && limit < 100 && (
              <div className="flex justify-center p-4 border-t">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLimit(100)}
                >
                  Load more messages (up to 100)
                </Button>
              </div>
            )}

            {messages.length >= 100 && limit >= 100 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 px-4 py-3 border-t text-xs text-muted-foreground">
                <span>Showing the 100 most recent messages in {label.name}.</span>
                <Link
                  href={buildMailRouteHref("/mail/search", selectedMailboxId)}
                  className="underline font-medium text-foreground hover:text-primary"
                >
                  Use Search to find older mail
                </Link>
              </div>
            )}
          </>
        )}
      </ScrollArea>

      <LabelPickerDialog
        target={labelPickerTarget}
        liveLabelIds={activeLabelPickerLiveIds}
        liveMessagesLabelsById={liveMessagesLabelsById}
        labels={labels}
        isPro={isPro}
        isProLoading={isProLoading}
        onClose={() => setLabelPickerTarget(null)}
        onCreateNewLabel={openCreateLabelDialog}
        onRestoreFocus={() => {
          const el = labelRestoreFocusRef.current;
          if (el && el.isConnected) {
            el.focus();
          } else {
            focusCurrentRowRef.current?.();
          }
        }}
      />
    </div>
  );
}

export function safeDecodeLabelIdParam(raw: unknown): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== "string") return "";
  try {
    return decodeURIComponent(first).trim();
  } catch {
    return "";
  }
}

export default function LabelFolderPage() {
  const params = useParams();
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();
  const labelId = safeDecodeLabelIdParam(params?.labelId);

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live label folders are unavailable"
        testId="mail-label-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`label:${labelId}:${selectedMailboxId ?? ""}`}
      title="Unable to load label folder"
      fallbackMessage="We could not load messages for this label right now. Please try again."
      testId="mail-label-error-state"
    >
      <LabelFolderLiveInner key={labelId} labelId={labelId} />
    </DashboardErrorBoundary>
  );
}
