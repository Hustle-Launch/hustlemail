/**
 * Live individual message & thread detail page backed by `queries:getMessage`.
 * - Auto-marks unread messages read once (ONLY for writable `owner`/`member` roles).
 * - Syncs Back/Reply/Forward actions to `message.mailboxId`.
 * - Handles invalid IDs, not-found/unauthorized messages, deletion redirect transition
 *   (no flash of "Message not found"), and outside-menu permanent delete confirmation.
 * @module app/(private)/mail/[id]/page
 */

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, ArrowLeft, Loader2, MailX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  MailFolderLoadingSkeleton,
  MailUnavailableState,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import { MessageView } from "@/components/mail/message-view";
import {
  LabelPickerDialog,
  type LabelPickerTarget,
} from "@/components/mail/label-picker-dialog";
import {
  labelsListByMailboxRef,
  mutationsArchiveMessageRef,
  mutationsDeleteMessageRef,
  mutationsMarkAsReadRef,
  mutationsMarkAsSpamRef,
  mutationsRestoreMessageRef,
  mutationsToggleStarRef,
  mutationsTrashMessageRef,
  mutationsUnarchiveMessageRef,
  queriesGetMessageRef,
  type LabelItem,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import { buildMailRouteHref } from "@/lib/mail";

function MessageDetailLiveInner({ messageId }: { messageId: string }) {
  const router = useRouter();
  const {
    isAuthLoading,
    isAuthenticated,
    isPro,
    isProLoading,
    selectedMailboxId,
    canCompose,
    labels,
    labelsById,
    openCreateLabelDialog,
  } = useMailWorkspace();

  const message = useQuery(
    queriesGetMessageRef,
    isAuthenticated && messageId ? { messageId } : "skip"
  );

  // If deep-linked to a message in another accessible mailbox, fetch that mailbox's labels too
  const crossMailboxLabels = useQuery(
    labelsListByMailboxRef,
    isAuthenticated &&
      message &&
      message.mailboxId !== selectedMailboxId
      ? { mailboxId: message.mailboxId }
      : "skip"
  );

  const effectiveLabels =
    message && message.mailboxId !== selectedMailboxId
      ? (crossMailboxLabels ?? [])
      : labels;

  const effectiveLabelsById = useMemo(() => {
    if (!message || message.mailboxId === selectedMailboxId) {
      return labelsById;
    }
    const map = new Map<string, LabelItem>();
    for (const lbl of effectiveLabels) {
      map.set(lbl._id, lbl);
    }
    return map;
  }, [message, selectedMailboxId, labelsById, effectiveLabels]);

  const markAsReadMutation = useMutation(mutationsMarkAsReadRef);
  const toggleStarMutation = useMutation(mutationsToggleStarRef);
  const archiveMutation = useMutation(mutationsArchiveMessageRef);
  const unarchiveMutation = useMutation(mutationsUnarchiveMessageRef);
  const trashMutation = useMutation(mutationsTrashMessageRef);
  const restoreMutation = useMutation(mutationsRestoreMessageRef);
  const deleteMutation = useMutation(mutationsDeleteMessageRef);
  const markAsSpamMutation = useMutation(mutationsMarkAsSpamRef);

  const autoMarkedReadIdsRef = useRef<Set<string>>(new Set());
  const actionBusyRef = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  // Permanent delete dialog + transition guard (avoids flashing "Message not found" while redirecting)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRedirectingAfterDelete, setIsRedirectingAfterDelete] =
    useState(false);
  const deletingRef = useRef(false);

  const [labelPickerTarget, setLabelPickerTarget] =
    useState<LabelPickerTarget | null>(null);
  const labelButtonRef = useRef<HTMLButtonElement | null>(null);

  // Auto-mark unread message read ONCE on first visit (ONLY for writable roles).
  // Always record message._id on initial visit (even when already read) so clicking
  // "Mark as unread" is never reverted by a reactive re-render before navigation completes.
  useEffect(() => {
    if (!message) return;
    if (autoMarkedReadIdsRef.current.has(message._id)) return;
    autoMarkedReadIdsRef.current.add(message._id);
    if (message.isRead || message.mailboxRole === "readonly") return;

    void markAsReadMutation({ messageId: message._id, isRead: true }).catch(
      () => {
        // Non-blocking: ignore transient auto-read error without looping
      }
    );
  }, [message, markAsReadMutation]);

  const effectiveMailboxId = message?.mailboxId ?? selectedMailboxId;
  const backFolderPath = message?.isTrashed
    ? "/mail/trash"
    : message?.isSpam
      ? "/mail/spam"
      : message?.isArchived
        ? "/mail/archive"
        : message?.isSent
          ? "/mail/sent"
          : "/mail/inbox";
  const backHref = buildMailRouteHref(backFolderPath, effectiveMailboxId);

  const runAction = useCallback(
    async (
      fn: () => Promise<unknown>,
      successMsg: string,
      fallbackErr: string,
      redirectPath?: string
    ) => {
      if (actionBusyRef.current) return;
      actionBusyRef.current = true;
      setIsBusy(true);
      setActionError(null);
      try {
        await fn();
        setStatusAnnouncement(successMsg);
        if (redirectPath) {
          router.push(redirectPath);
        }
      } catch (err: unknown) {
        setActionError(formatConvexError(err, fallbackErr));
      } finally {
        actionBusyRef.current = false;
        setIsBusy(false);
      }
    },
    [router]
  );

  const handleConfirmDelete = async () => {
    if (!message || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const targetMailboxId = message.mailboxId;
    try {
      setIsRedirectingAfterDelete(true);
      await deleteMutation({ messageId: message._id });
      setDeleteDialogOpen(false);
      router.push(buildMailRouteHref("/mail/trash", targetMailboxId));
    } catch (err: unknown) {
      setIsRedirectingAfterDelete(false);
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

  const showDeleteRedirectSkeleton =
    isRedirectingAfterDelete && (!message || !deleteDialogOpen);

  if (
    isAuthLoading ||
    (isAuthenticated && Boolean(messageId) && message === undefined) ||
    showDeleteRedirectSkeleton ||
    (isDeleting && !message)
  ) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <div className="h-6 w-48 rounded bg-muted animate-pulse" />
        </div>
        <MailFolderLoadingSkeleton label="Loading message…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref(
              `/mail/${encodeURIComponent(messageId)}`,
              selectedMailboxId
            )}
            resourceLabel="webmail"
            testId="mail-message-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (!message) {
    return (
      <div
        data-testid="mail-message-not-found"
        className="flex h-full flex-col items-center justify-center p-8 text-center"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <MailX
            className="h-6 w-6 text-muted-foreground"
            aria-hidden="true"
          />
        </div>
        <h1 className="text-lg font-semibold">Message not found</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          This message may have been permanently deleted, or you do not have
          permission to view it.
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

  const canMutate = message.mailboxRole !== "readonly";
  const canReply = canMutate || canCompose;

  return (
    <div className="flex flex-col h-full print:block print:h-auto">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {actionError && (
        <div
          role="alert"
          className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive print:hidden"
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

      <div className="flex-1 min-h-0 print:h-auto">
        <MessageView
          message={message}
          threadMessages={message.thread}
          labelsById={effectiveLabelsById}
          backHref={backHref}
          canMutate={canMutate}
          canReply={canReply}
          isDomainOwner={message.mailboxRole === "owner"}
          isBusy={isBusy || isDeleting || isRedirectingAfterDelete}
          labelButtonRef={labelButtonRef}
          onLabel={
            canMutate
              ? () =>
                  setLabelPickerTarget({
                    messageId: message._id,
                    mailboxId: message.mailboxId,
                    subject: message.subject,
                    labelIds: message.labelIds ?? [],
                  })
              : undefined
          }
          onStar={() =>
            void runAction(
              () => toggleStarMutation({ messageId: message._id }),
              message.isStarred ? "Removed star." : "Starred message.",
              "Could not update star status."
            )
          }
          onArchive={() =>
            void runAction(
              () => archiveMutation({ messageId: message._id }),
              "Archived message.",
              "Could not archive message.",
              buildMailRouteHref("/mail/inbox", message.mailboxId)
            )
          }
          onUnarchive={() =>
            void runAction(
              () => unarchiveMutation({ messageId: message._id }),
              message.isSent
                ? "Moved message back to Sent."
                : "Moved message back to Inbox.",
              "Could not unarchive message.",
              buildMailRouteHref(
                message.isSent ? "/mail/sent" : "/mail/inbox",
                message.mailboxId
              )
            )
          }
          onTrash={() =>
            void runAction(
              () => trashMutation({ messageId: message._id }),
              "Moved message to Trash.",
              "Could not move message to Trash.",
              backHref
            )
          }
          onRestore={() =>
            void runAction(
              () => restoreMutation({ messageId: message._id }),
              "Restored message from Trash.",
              "Could not restore message.",
              buildMailRouteHref(
                message.isSpam
                  ? "/mail/spam"
                  : message.isArchived
                    ? "/mail/archive"
                    : message.isSent
                      ? "/mail/sent"
                      : "/mail/inbox",
                message.mailboxId
              )
            )
          }
          onDeletePermanent={() => {
            setDeleteError(null);
            setDeleteDialogOpen(true);
          }}
          onMarkUnread={() => {
            autoMarkedReadIdsRef.current.add(message._id);
            void runAction(
              () => markAsReadMutation({ messageId: message._id, isRead: false }),
              "Marked message as unread.",
              "Could not mark message as unread.",
              backHref
            );
          }}
          onToggleSpam={() =>
            void runAction(
              () =>
                markAsSpamMutation({
                  messageId: message._id,
                  isSpam: !message.isSpam,
                }),
              message.isSpam ? "Marked as not spam." : "Marked as spam.",
              "Could not update spam status.",
              buildMailRouteHref(
                message.isSpam ? "/mail/inbox" : "/mail/spam",
                message.mailboxId
              )
            )
          }
          onReply={() =>
            router.push(
              buildMailRouteHref("/mail/compose", message.mailboxId, {
                replyTo: message._id,
              })
            )
          }
          onReplyAll={() =>
            router.push(
              buildMailRouteHref("/mail/compose", message.mailboxId, {
                replyAll: message._id,
              })
            )
          }
          onForward={() =>
            router.push(
              buildMailRouteHref("/mail/compose", message.mailboxId, {
                forward: message._id,
              })
            )
          }
        />
      </div>

      {/* Permanent Delete Confirmation Dialog */}
      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeleteDialogOpen(false);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent disableClose={isDeleting}>
          <DialogHeader>
            <DialogTitle>Delete message permanently?</DialogTitle>
            <DialogDescription>
              This permanently removes{" "}
              <strong>{message.subject || "(no subject)"}</strong> from Trash.
              This action cannot be undone.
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
                setDeleteDialogOpen(false);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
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

      <LabelPickerDialog
        target={labelPickerTarget}
        liveLabelIds={message.labelIds ?? []}
        labels={effectiveLabels}
        isPro={isPro}
        isProLoading={isProLoading}
        onClose={() => setLabelPickerTarget(null)}
        onCreateNewLabel={
          message.mailboxId === selectedMailboxId
            ? openCreateLabelDialog
            : undefined
        }
        onRestoreFocus={() => {
          if (labelButtonRef.current?.isConnected) {
            labelButtonRef.current.focus();
          }
        }}
      />
    </div>
  );
}

export default function MessagePage() {
  const params = useParams();
  const { convexEnabled } = useMailWorkspace();
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const messageId = typeof rawId === "string" ? rawId.trim() : "";

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live message view is unavailable"
        testId="mail-message-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`message:${messageId}`}
      title="Unable to load message"
      fallbackMessage="This message could not be loaded. It may have been deleted or the link may be invalid."
      testId="mail-message-error-state"
    >
      <MessageDetailLiveInner key={messageId} messageId={messageId} />
    </DashboardErrorBoundary>
  );
}
