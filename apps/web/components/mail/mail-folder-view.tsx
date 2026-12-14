/**
 * Shared live Convex folder view powering `/mail/inbox`, `/mail/sent`,
 * `/mail/starred`, `/mail/archive`, and `/mail/trash`.
 * Enforces auth-scoped queries, bounded reads, loading/empty/error/readonly states,
 * synchronous mutation locks, polite live announcements, and outside-menu permanent delete dialogs.
 */

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  Check,
  Eye,
  Filter,
  Loader2,
  PenSquare,
  Settings,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { MessageList, type MessageListItem } from "@/components/mail/message-list";
import { BulkActionBar } from "@/components/mail/bulk-action-bar";
import { OutboundQueuePanel } from "@/components/mail/outbound-queue-panel";
import {
  LabelPickerDialog,
  type LabelPickerTarget,
} from "@/components/mail/label-picker-dialog";
import { useBulkTriage } from "@/hooks/use-bulk-triage";
import {
  mutationsArchiveMessageRef,
  mutationsDeleteMessageRef,
  mutationsMarkAsReadRef,
  mutationsMarkAsSpamRef,
  mutationsRestoreMessageRef,
  mutationsToggleStarRef,
  mutationsTrashMessageRef,
  mutationsUnarchiveMessageRef,
  outboundCancelFailedRef,
  outboundListByMailboxRef,
  queriesListMessagesRef,
  type MailFolder,
  type MessageSummaryItem,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  buildMailRouteHref,
  formatMailSendApiError,
  getMailboxEmailAddress,
  type FormattedSendApiError,
} from "@/lib/mail";

type InboxClientFilter = "all" | "unread" | "starred" | "attachments";

type SupportedFolderView = Exclude<MailFolder, "unread">;

const FOLDER_META: Record<
  SupportedFolderView,
  {
    title: string;
    path: string;
    emptyTitle: string;
    emptyDescription: string;
  }
> = {
  inbox: {
    title: "Inbox",
    path: "/mail/inbox",
    emptyTitle: "Inbox is empty",
    emptyDescription:
      "New messages sent to this mailbox will appear here automatically.",
  },
  sent: {
    title: "Sent",
    path: "/mail/sent",
    emptyTitle: "No sent messages yet",
    emptyDescription:
      "Emails you send from this mailbox will be saved here.",
  },
  starred: {
    title: "Starred",
    path: "/mail/starred",
    emptyTitle: "No starred messages",
    emptyDescription:
      "Star important conversations to keep them easy to find.",
  },
  archive: {
    title: "Archive",
    path: "/mail/archive",
    emptyTitle: "No archived messages",
    emptyDescription:
      "Messages you archive from your inbox will be stored here.",
  },
  spam: {
    title: "Spam",
    path: "/mail/spam",
    emptyTitle: "Spam folder is empty",
    emptyDescription:
      "Messages flagged as spam appear here. You can rescue false positives with Not spam or move them to Trash.",
  },
  trash: {
    title: "Trash",
    path: "/mail/trash",
    emptyTitle: "Trash is empty",
    emptyDescription:
      "Deleted messages appear here so you can restore them or remove them permanently.",
  },
};

function MailFolderLiveInner({
  folder,
}: {
  folder: SupportedFolderView;
}) {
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
    unreadCounts,
    labels,
    labelsById,
    setShortcutHelpOpen,
    openCreateLabelDialog,
  } = useMailWorkspace();

  const meta = FOLDER_META[folder];
  const [inboxFilter, setInboxFilter] = useState<InboxClientFilter>("all");
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable"
  );
  const [limit, setLimit] = useState(50);
  const [actionError, setActionError] = useState<string | null>(null);
  const [queueActionError, setQueueActionError] =
    useState<FormattedSendApiError | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const busyIdsRef = useRef<Set<string>>(new Set());
  const prevQueueMapRef = useRef<
    Map<string, { status: string; subject: string }>
  >(new Map());
  const dismissedQueueIdsRef = useRef<Set<string>>(new Set());

  // Permanent delete dialog state (Trash folder, mounted outside DropdownMenu)
  const [deletingMessage, setDeletingMessage] =
    useState<MessageSummaryItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deletingRef = useRef(false);

  // Label picker dialog state (`l` shortcut or row action menu)
  const [labelPickerTarget, setLabelPickerTarget] =
    useState<LabelPickerTarget | null>(null);
  const labelRestoreFocusRef = useRef<HTMLElement | null>(null);
  const focusCurrentRowRef = useRef<(() => void) | null>(null);

  // Reset transient folder state cleanly when switching mailboxes
  useEffect(() => {
    setActionError(null);
    setQueueActionError(null);
    setDeletingMessage(null);
    setDeleteError(null);
    setLabelPickerTarget(null);
    setLimit(50);
    prevQueueMapRef.current.clear();
    dismissedQueueIdsRef.current.clear();
  }, [selectedMailboxId]);

  const queryFolder: MailFolder =
    folder === "inbox" && inboxFilter === "unread" ? "unread" : folder;

  const messages = useQuery(
    queriesListMessagesRef,
    isAuthenticated && selectedMailboxId
      ? { mailboxId: selectedMailboxId, folder: queryFolder, limit }
      : "skip"
  );

  // Subscribe to outbound retry queue STRICTLY on `/mail/sent` (zero fan-out on other routes!)
  const outboundQueueItems = useQuery(
    outboundListByMailboxRef,
    folder === "sent" && isAuthenticated && selectedMailboxId
      ? { mailboxId: selectedMailboxId }
      : "skip"
  );

  // Announce discrete outbound queue transitions (Retrying, Failed, Sent) via polite live region
  useEffect(() => {
    if (folder !== "sent" || outboundQueueItems === undefined) return;
    const prev = prevQueueMapRef.current;
    const next = new Map<string, { status: string; subject: string }>();
    for (const item of outboundQueueItems) {
      next.set(item._id, {
        status: item.status,
        subject: item.subject || "(no subject)",
      });
      const before = prev.get(item._id);
      if (before && before.status !== item.status) {
        if (item.status === "retrying") {
          setStatusAnnouncement(
            `Temporary delivery error for "${item.subject || "(no subject)"}". Retrying automatically.`
          );
        } else if (item.status === "failed") {
          setStatusAnnouncement(
            `Delivery failed for "${item.subject || "(no subject)"}".`
          );
        }
      }
    }
    // Any previously active item that vanished without explicit Dismiss completed into Sent
    for (const [id, old] of prev.entries()) {
      if (!next.has(id) && !dismissedQueueIdsRef.current.has(id)) {
        if (
          old.status === "queued" ||
          old.status === "sending" ||
          old.status === "retrying"
        ) {
          setStatusAnnouncement(`Sent "${old.subject}".`);
        }
      }
      if (!next.has(id)) {
        dismissedQueueIdsRef.current.delete(id);
      }
    }
    prevQueueMapRef.current = next;
  }, [folder, outboundQueueItems]);

  const markAsReadMutation = useMutation(mutationsMarkAsReadRef);
  const toggleStarMutation = useMutation(mutationsToggleStarRef);
  const archiveMutation = useMutation(mutationsArchiveMessageRef);
  const unarchiveMutation = useMutation(mutationsUnarchiveMessageRef);
  const trashMutation = useMutation(mutationsTrashMessageRef);
  const restoreMutation = useMutation(mutationsRestoreMessageRef);
  const deleteMutation = useMutation(mutationsDeleteMessageRef);
  const markAsSpamMutation = useMutation(mutationsMarkAsSpamRef);
  const cancelFailedOutboundMutation = useMutation(outboundCancelFailedRef);

  const handleRetryOutbound = useCallback(
    async (queueId: string) => {
      setQueueActionError(null);
      let res: Response;
      try {
        res = await fetch("/api/send/retry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ queueId }),
        });
      } catch {
        setQueueActionError({
          message:
            "Network error while scheduling retry. Check your connection and try again.",
        });
        return;
      }

      let parsedBody: {
        error?: unknown;
        upgradeUrl?: unknown;
        suppressedRecipients?: unknown;
      } | null = null;
      try {
        const raw = await res.text();
        if (raw) parsedBody = JSON.parse(raw);
      } catch {
        parsedBody = null;
      }

      if (!res.ok) {
        setQueueActionError(
          formatMailSendApiError(res.status, parsedBody, {
            isDomainOwner: selectedMailbox?.role === "owner",
            domainId: selectedMailbox?.domain._id ?? null,
          })
        );
        return;
      }

      setStatusAnnouncement("Message re-queued for delivery.");
    },
    [selectedMailbox]
  );

  const handleDismissOutbound = useCallback(
    async (queueId: string) => {
      setQueueActionError(null);
      dismissedQueueIdsRef.current.add(queueId);
      try {
        await cancelFailedOutboundMutation({ queueId });
        setStatusAnnouncement("Dismissed failed outbound message.");
      } catch (err: unknown) {
        dismissedQueueIdsRef.current.delete(queueId);
        throw new Error(
          formatConvexError(
            err,
            "Could not dismiss this failed message. Please try again."
          )
        );
      }
    },
    [cancelFailedOutboundMutation]
  );

  const visibleMessages = useMemo(() => {
    const list = messages ?? [];
    if (folder !== "inbox") return list;
    if (inboxFilter === "starred") {
      return list.filter((m) => m.isStarred);
    }
    if (inboxFilter === "attachments") {
      return list.filter((m) => m.attachments.length > 0);
    }
    return list;
  }, [folder, inboxFilter, messages]);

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

  const handleRestore = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "restore",
        () => restoreMutation({ messageId: id }),
        "Restored message from Trash.",
        "Could not restore message. Please try again."
      );
    },
    [runRowMutation, restoreMutation]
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

  const handleNotSpam = useCallback(
    (id: string) => {
      void runRowMutation(
        id,
        "not-spam",
        () => markAsSpamMutation({ messageId: id, isSpam: false }),
        "Marked message as not spam and moved to Inbox.",
        "Could not mark message as not spam. Please try again."
      );
    },
    [runRowMutation, markAsSpamMutation]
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

  const bulkTriage = useBulkTriage({
    mailboxId: selectedMailboxId,
    folder,
    resetKey: `${folder}:${selectedMailboxId ?? ""}:${inboxFilter}`,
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

  const handleRequestPermanentDelete = useCallback(
    (id: string) => {
      const target = (messages ?? []).find((m) => m._id === id) ?? null;
      if (target) {
        setDeleteError(null);
        setDeletingMessage(target);
      }
    },
    [messages]
  );

  const handleConfirmPermanentDelete = async () => {
    if (!deletingMessage || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const subject = deletingMessage.subject || "(no subject)";
    try {
      await deleteMutation({ messageId: deletingMessage._id });
      setDeletingMessage(null);
      setStatusAnnouncement(`Permanently deleted "${subject}".`);
    } catch (err: unknown) {
      setDeleteError(
        formatConvexError(
          err,
          "Could not permanently delete this message. Please try again."
        )
      );
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  if (isAuthLoading || mailboxesLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <h1 className="text-lg font-semibold">{meta.title}</h1>
        </div>
        <MailFolderLoadingSkeleton label={`Loading ${meta.title.toLowerCase()}…`} />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref(meta.path, selectedMailboxId)}
            resourceLabel="webmail"
            testId={`mail-${folder}-unauthenticated`}
          />
        </div>
      </div>
    );
  }

  if (!selectedMailbox) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  const canMutate = !isSelectedReadonly;
  const mailboxAddr = getMailboxEmailAddress(selectedMailbox);

  const inboxCapped = unreadCounts.inboxCapped ?? unreadCounts.capped;
  const spamCapped = unreadCounts.spamCapped ?? false;

  const subtitle =
    folder === "inbox"
      ? unreadCounts.inbox > 0
        ? `${inboxCapped ? `${unreadCounts.inbox}+` : unreadCounts.inbox} unread · ${mailboxAddr}`
        : `All caught up · ${mailboxAddr}`
      : folder === "spam"
        ? unreadCounts.spam > 0
          ? `${spamCapped ? `${unreadCounts.spam}+` : unreadCounts.spam} unread spam · ${mailboxAddr}`
          : mailboxAddr
        : mailboxAddr;

  const emptyAction =
    folder === "sent" && canCompose ? (
      <Button asChild size="sm">
        <Link href={buildMailRouteHref("/mail/compose", selectedMailboxId)}>
          <PenSquare className="mr-2 h-4 w-4" aria-hidden="true" />
          Compose Message
        </Link>
      </Button>
    ) : folder === "inbox" && inboxFilter !== "all" ? (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setInboxFilter("all")}
      >
        Show all inbox messages
      </Button>
    ) : undefined;

  return (
    <div className="flex flex-col h-full">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold truncate">{meta.title}</h1>
            {isSelectedReadonly && (
              <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                <Eye className="h-3 w-3" aria-hidden="true" />
                Read-only
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate">{subtitle}</p>
        </div>

        <div className="flex-1" />

        <span
          className="hidden sm:inline-flex items-center gap-1.5 text-xs text-muted-foreground"
          title="Messages sync automatically via Convex"
        >
          <span
            className="h-2 w-2 rounded-full bg-emerald-500"
            aria-hidden="true"
          />
          Live
        </span>

        {folder === "inbox" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant={inboxFilter !== "all" ? "secondary" : "ghost"}
                size="icon"
                aria-label="Filter inbox messages"
              >
                <Filter className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Filter Inbox</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {(
                [
                  ["all", "All messages"],
                  ["unread", "Unread only"],
                  ["starred", "Starred"],
                  ["attachments", "Has attachments"],
                ] as const
              ).map(([key, label]) => (
                <DropdownMenuItem
                  key={key}
                  onSelect={() => setInboxFilter(key)}
                >
                  <Check
                    className={`mr-2 h-4 w-4 ${inboxFilter === key ? "opacity-100" : "opacity-0"}`}
                    aria-hidden="true"
                  />
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Display density"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Display</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setDensity("comfortable")}>
              <Check
                className={`mr-2 h-4 w-4 ${density === "comfortable" ? "opacity-100" : "opacity-0"}`}
                aria-hidden="true"
              />
              Comfortable
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDensity("compact")}>
              <Check
                className={`mr-2 h-4 w-4 ${density === "compact" ? "opacity-100" : "opacity-0"}`}
                aria-hidden="true"
              />
              Compact
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Keyboard shortcuts hint */}
      <div className="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-2 bg-muted/30 border-b text-xs text-muted-foreground shrink-0">
        <span>
          <kbd className="kbd">J</kbd>/<kbd className="kbd">K</kbd> navigate
        </span>
        {canMutate && (
          <span>
            <kbd className="kbd">X</kbd> select
          </span>
        )}
        {canMutate &&
          folder !== "trash" &&
          folder !== "sent" &&
          folder !== "spam" && (
            <span>
              <kbd className="kbd">E</kbd>{" "}
              {folder === "archive" ? "move to inbox" : "archive"}
            </span>
          )}
        {canMutate && (
          <span>
            <kbd className="kbd">L</kbd> label
          </span>
        )}
        {canMutate && (
          <span>
            <kbd className="kbd">S</kbd> star
          </span>
        )}
        {(canMutate || canCompose) && folder !== "trash" && folder !== "spam" && (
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
        {canCompose && (
          <span>
            <kbd className="kbd">C</kbd> compose
          </span>
        )}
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
          folder={folder}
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
          deleteButtonRef={bulkTriage.bulkDeleteBtnRef}
          onToggleSelectAll={bulkTriage.handleToggleSelectAll}
          onClearSelection={bulkTriage.handleClearSelection}
          onArchive={
            folder !== "archive" &&
            folder !== "trash" &&
            folder !== "sent" &&
            folder !== "spam"
              ? bulkTriage.handleBulkArchive
              : undefined
          }
          onUnarchive={
            folder !== "trash" && folder !== "sent" && folder !== "spam"
              ? bulkTriage.handleBulkUnarchive
              : undefined
          }
          onMarkRead={(isRead) => bulkTriage.handleBulkMarkRead(isRead)}
          onLabel={() => bulkTriage.handleOpenBulkLabelPicker()}
          onTrash={folder !== "trash" ? bulkTriage.handleBulkTrash : undefined}
          onRestore={
            folder === "trash" ? bulkTriage.handleBulkRestore : undefined
          }
          onDeletePermanent={
            folder === "trash"
              ? () => bulkTriage.handleRequestBulkDelete()
              : undefined
          }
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

      {/* Message list (+ Outbound Delivery Queue on /mail/sent) */}
      <ScrollArea className="flex-1">
        {folder === "sent" && (outboundQueueItems?.length ?? 0) > 0 && (
          <OutboundQueuePanel
            items={outboundQueueItems ?? []}
            canMutate={canMutate}
            onRetry={handleRetryOutbound}
            onDismiss={handleDismissOutbound}
            actionError={queueActionError}
            onClearError={() => setQueueActionError(null)}
          />
        )}

        {messages === undefined ? (
          <MailFolderLoadingSkeleton label={`Loading ${meta.title.toLowerCase()}…`} />
        ) : folder === "sent" &&
          visibleMessages.length === 0 &&
          (outboundQueueItems?.length ?? 0) > 0 ? null : (
          <>
            <MessageList
              messages={visibleMessages}
              mailboxId={selectedMailboxId}
              folder={folder}
              labelsById={labelsById}
              showRecipients={folder === "sent"}
              density={density}
              canMutate={canMutate}
              canReply={canMutate || canCompose}
              focusResetKey={`${folder}:${selectedMailboxId}:${inboxFilter}`}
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
                folder !== "trash" &&
                folder !== "sent" &&
                folder !== "spam" &&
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
              emptyTitle={
                folder === "inbox" && inboxFilter !== "all"
                  ? "No matching messages"
                  : meta.emptyTitle
              }
              emptyDescription={
                folder === "inbox" && inboxFilter !== "all"
                  ? "No inbox messages match the selected filter."
                  : meta.emptyDescription
              }
              emptyAction={emptyAction}
              onSelect={handleSelect}
              onStar={canMutate ? handleStar : undefined}
              onLabel={canMutate ? handleOpenLabelPicker : undefined}
              onReply={
                (canMutate || canCompose) &&
                folder !== "trash" &&
                folder !== "spam"
                  ? handleReply
                  : undefined
              }
              onArchive={
                canMutate &&
                folder !== "archive" &&
                folder !== "trash" &&
                folder !== "sent" &&
                folder !== "spam"
                  ? handleArchive
                  : undefined
              }
              onUnarchive={
                canMutate &&
                folder !== "trash" &&
                folder !== "sent" &&
                folder !== "spam"
                  ? handleUnarchive
                  : undefined
              }
              onNotSpam={
                canMutate && folder === "spam" ? handleNotSpam : undefined
              }
              onTrash={
                canMutate && folder !== "trash" ? handleTrash : undefined
              }
              onRestore={
                canMutate && folder === "trash" ? handleRestore : undefined
              }
              onDeletePermanent={
                canMutate && folder === "trash"
                  ? handleRequestPermanentDelete
                  : undefined
              }
              onMarkRead={canMutate ? handleMarkRead : undefined}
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
                <span>Showing the 100 most recent messages.</span>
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

      {/* Permanent Delete Confirmation Dialog (outside DropdownMenu) */}
      <Dialog
        open={deletingMessage !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeletingMessage(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent
          disableClose={isDeleting}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focusCurrentRowRef.current?.();
          }}
        >
          <DialogHeader>
            <DialogTitle>Delete message permanently?</DialogTitle>
            <DialogDescription>
              This permanently deletes{" "}
              <strong>{deletingMessage?.subject || "(no subject)"}</strong> from
              Trash. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              onClick={() => {
                setDeletingMessage(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmPermanentDelete()}
            >
              {isDeleting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting…
                </>
              ) : (
                "Delete Permanently"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Permanent Delete Confirmation Dialog (Trash folder, outside DropdownMenu) */}
      <Dialog
        open={bulkTriage.bulkDeleteDialogIds !== null}
        onOpenChange={(open) => {
          if (!open) {
            bulkTriage.handleCloseBulkDeleteDialog();
          }
        }}
      >
        <DialogContent
          data-testid="bulk-delete-confirm-dialog"
          disableClose={bulkTriage.isBulkDeleting}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            bulkTriage.handleRestoreBulkDeleteFocus();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              Delete {bulkTriage.bulkDeleteDialogIds?.length ?? 0}{" "}
              {(bulkTriage.bulkDeleteDialogIds?.length ?? 0) === 1
                ? "message"
                : "messages"}{" "}
              permanently?
            </DialogTitle>
            <DialogDescription>
              This permanently deletes{" "}
              <strong>
                {bulkTriage.bulkDeleteDialogIds?.length ?? 0}{" "}
                {(bulkTriage.bulkDeleteDialogIds?.length ?? 0) === 1
                  ? "selected message"
                  : "selected messages"}
              </strong>{" "}
              from Trash. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {bulkTriage.bulkDeleteError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {bulkTriage.bulkDeleteError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={bulkTriage.isBulkDeleting}
              onClick={bulkTriage.handleCloseBulkDeleteDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={bulkTriage.isBulkDeleting}
              onClick={() => void bulkTriage.handleConfirmBulkDelete()}
            >
              {bulkTriage.isBulkDeleting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting…
                </>
              ) : (
                "Delete Permanently"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Accessible Label Picker Dialog (`l` shortcut, row action, or bulk Labels action) */}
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

export function MailFolderView({
  folder,
}: {
  folder: SupportedFolderView;
}) {
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title={`Live ${FOLDER_META[folder].title.toLowerCase()} is unavailable`}
        testId={`mail-${folder}-backend-unavailable`}
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`folder:${folder}:${selectedMailboxId ?? ""}`}
      title={`Unable to load ${FOLDER_META[folder].title}`}
      fallbackMessage="We could not load your messages right now. Please try again."
      testId={`mail-${folder}-error-state`}
    >
      <MailFolderLiveInner folder={folder} />
    </DashboardErrorBoundary>
  );
}
