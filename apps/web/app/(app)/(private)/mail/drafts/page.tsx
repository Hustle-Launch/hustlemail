/**
 * Live Drafts folder page (`/mail/drafts`) backed by private per-user Convex drafts
 * (`drafts:listByMailbox`, bounded <= 20) merged with any unsynced local offline draft backups.
 * @module app/(private)/mail/drafts/page
 */

"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import {
  AlertCircle,
  CloudOff,
  Eye,
  FileText,
  Loader2,
  Paperclip,
  PenSquare,
  Trash,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import {
  draftsDiscardRef,
  draftsListByMailboxRef,
  type DraftComposeMode,
  type DraftSummaryItem,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  clearLocalDraftBackup,
  listLocalDraftBackupsForMailbox,
  type LocalDraftBackup,
} from "@/lib/draft-autosave";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";
import { useMailShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { cn, formatDate, truncate } from "@/lib/utils";

interface DisplayDraftRow {
  key: string;
  draftId?: string;
  localSlotKey?: string;
  mode: DraftComposeMode;
  sourceMessageId?: string;
  to: string;
  subject: string;
  snippet: string;
  attachmentCount: number;
  updatedAt: number;
  isOfflineOnly: boolean;
}

function buildResumeHref(
  mailboxId: string,
  row: DisplayDraftRow
): string {
  if (row.draftId) {
    return buildMailRouteHref("/mail/compose", mailboxId, {
      draftId: row.draftId,
    });
  }
  if (row.mode === "reply" && row.sourceMessageId) {
    return buildMailRouteHref("/mail/compose", mailboxId, {
      replyTo: row.sourceMessageId,
    });
  }
  if (row.mode === "replyAll" && row.sourceMessageId) {
    return buildMailRouteHref("/mail/compose", mailboxId, {
      replyAll: row.sourceMessageId,
    });
  }
  if (row.mode === "forward" && row.sourceMessageId) {
    return buildMailRouteHref("/mail/compose", mailboxId, {
      forward: row.sourceMessageId,
    });
  }
  return buildMailRouteHref("/mail/compose", mailboxId);
}

function DraftsLiveInner() {
  const router = useRouter();
  const {
    isAuthLoading,
    isAuthenticated,
    currentUserId,
    mailboxesLoading,
    selectedMailbox,
    selectedMailboxId,
    onlyAliases,
    canCompose,
    isSelectedReadonly,
  } = useMailWorkspace();

  const drafts = useQuery(
    draftsListByMailboxRef,
    isAuthenticated && selectedMailboxId && !isSelectedReadonly
      ? { mailboxId: selectedMailboxId }
      : "skip"
  );
  const discardDraftMutation = useMutation(draftsDiscardRef);

  const [localBackups, setLocalBackups] = useState<LocalDraftBackup[]>([]);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [discardTarget, setDiscardTarget] = useState<DisplayDraftRow | null>(
    null
  );
  const [discardError, setDiscardError] = useState<string | null>(null);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const discardingRef = useRef(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

  const refreshLocalBackups = useCallback(() => {
    if (!currentUserId || !selectedMailboxId || isSelectedReadonly) {
      setLocalBackups([]);
      return;
    }
    setLocalBackups(
      listLocalDraftBackupsForMailbox(currentUserId, selectedMailboxId)
    );
  }, [currentUserId, selectedMailboxId, isSelectedReadonly]);

  useEffect(() => {
    refreshLocalBackups();
    setFocusedIndex(0);
    setDiscardTarget(null);
    setDiscardError(null);
    setActionError(null);
  }, [refreshLocalBackups]);

  const rows = useMemo<DisplayDraftRow[]>(() => {
    const serverList: DraftSummaryItem[] = drafts ?? [];
    const seenDraftIds = new Set(serverList.map((d) => d._id));
    const seenComposeKeys = new Set(serverList.map((d) => d.composeKey));

    const combined: DisplayDraftRow[] = serverList.map((d) => ({
      key: `srv:${d._id}`,
      draftId: d._id,
      mode: d.mode,
      sourceMessageId: d.sourceMessageId,
      to: d.to,
      subject: d.subject,
      snippet: d.snippet,
      attachmentCount: d.attachmentCount,
      updatedAt: d.updatedAt,
      isOfflineOnly: false,
    }));

    for (const backup of localBackups) {
      if (
        (backup.draftId && seenDraftIds.has(backup.draftId)) ||
        seenComposeKeys.has(backup.composeKey)
      ) {
        continue;
      }
      if (!backup.dirty) continue;
      combined.push({
        key: `loc:${backup.slotKey}`,
        localSlotKey: backup.slotKey,
        mode: backup.mode,
        sourceMessageId: backup.sourceMessageId,
        to: backup.to,
        subject: backup.subject,
        snippet: backup.bodyText.slice(0, 140),
        attachmentCount: backup.attachments.length,
        updatedAt: backup.updatedAt,
        isOfflineOnly: true,
      });
    }

    return combined.sort((a, b) => b.updatedAt - a.updatedAt);
  }, [drafts, localBackups]);

  const safeFocusedIndex =
    rows.length === 0 ? -1 : Math.min(Math.max(0, focusedIndex), rows.length - 1);

  const focusRowAtIndex = useCallback(
    (nextIndex: number) => {
      setFocusedIndex(nextIndex);
      const target = rows[nextIndex];
      if (!target) return;
      const el = linkRefs.current.get(target.key);
      if (el) {
        el.focus();
        el.scrollIntoView({ block: "nearest" });
      }
    },
    [rows]
  );

  useMailShortcuts({
    onNavigateUp:
      rows.length > 0
        ? () => focusRowAtIndex(Math.max(0, Math.max(0, safeFocusedIndex) - 1))
        : undefined,
    onNavigateDown:
      rows.length > 0
        ? () =>
            focusRowAtIndex(
              Math.min(rows.length - 1, Math.max(0, safeFocusedIndex) + 1)
            )
        : undefined,
    onOpen:
      rows.length > 0 && selectedMailboxId && safeFocusedIndex >= 0
        ? () => {
            const target = rows[safeFocusedIndex];
            if (target) {
              router.push(buildResumeHref(selectedMailboxId, target));
            }
          }
        : undefined,
    onCompose: canCompose
      ? () => router.push(buildMailRouteHref("/mail/compose", selectedMailboxId))
      : undefined,
    onSearch: () =>
      router.push(buildMailRouteHref("/mail/search", selectedMailboxId)),
  });

  const handleConfirmDiscard = async () => {
    if (!discardTarget || discardingRef.current || !selectedMailboxId) return;
    discardingRef.current = true;
    setIsDiscarding(true);
    setDiscardError(null);
    const subjectLabel = discardTarget.subject || "(no subject)";
    try {
      if (discardTarget.draftId) {
        await discardDraftMutation({ draftId: discardTarget.draftId });
        if (currentUserId) {
          clearLocalDraftBackup(
            currentUserId,
            selectedMailboxId,
            `id:${discardTarget.draftId}`
          );
        }
      }
      if (discardTarget.localSlotKey && currentUserId) {
        clearLocalDraftBackup(
          currentUserId,
          selectedMailboxId,
          discardTarget.localSlotKey
        );
      }
      refreshLocalBackups();
      setDiscardTarget(null);
      setStatusAnnouncement(`Discarded draft "${subjectLabel}".`);
    } catch (err: unknown) {
      setDiscardError(
        formatConvexError(
          err,
          "Could not discard this draft right now. Please try again."
        )
      );
    } finally {
      discardingRef.current = false;
      setIsDiscarding(false);
    }
  };

  if (isAuthLoading || mailboxesLoading) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <h1 className="text-lg font-semibold">Drafts</h1>
        </div>
        <MailFolderLoadingSkeleton label="Loading drafts…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref("/mail/drafts", selectedMailboxId)}
            resourceLabel="drafts"
            testId="mail-drafts-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (!selectedMailbox || !selectedMailboxId) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  const mailboxAddr = getMailboxEmailAddress(selectedMailbox);

  if (isSelectedReadonly) {
    return (
      <div
        data-testid="mail-drafts-readonly-state"
        className="flex h-full flex-col items-center justify-center p-8 text-center"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Eye className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold">Read-only mailbox</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Drafts require member or owner write access. Switch to a writable
          mailbox to compose and save drafts.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b shrink-0">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold truncate">Drafts</h1>
          <p className="text-xs text-muted-foreground truncate">
            Private to your account · {mailboxAddr}
          </p>
        </div>
        <div className="flex-1" />
        {canCompose && (
          <Button asChild size="sm">
            <Link href={buildMailRouteHref("/mail/compose", selectedMailboxId)}>
              <PenSquare className="mr-2 h-4 w-4" aria-hidden="true" />
              New Message
            </Link>
          </Button>
        )}
      </div>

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
        {drafts === undefined ? (
          <MailFolderLoadingSkeleton label="Loading drafts…" />
        ) : rows.length === 0 ? (
          <div
            data-testid="mail-empty-drafts"
            className="flex flex-col items-center justify-center min-h-[320px] h-full text-center p-8"
          >
            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-4">
              <FileText
                className="h-6 w-6 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            <h2 className="text-lg font-medium">No saved drafts</h2>
            <p className="text-muted-foreground text-sm mt-1 max-w-sm">
              Drafts auto-save as you compose and sync across devices.
            </p>
            {canCompose && (
              <div className="mt-4">
                <Button asChild size="sm">
                  <Link
                    href={buildMailRouteHref("/mail/compose", selectedMailboxId)}
                  >
                    <PenSquare className="mr-2 h-4 w-4" aria-hidden="true" />
                    Compose Message
                  </Link>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div role="list" className="divide-y divide-border">
            {rows.map((row, index) => {
              const isFocused = index === safeFocusedIndex;
              const subjectLabel = row.subject.trim() || "(no subject)";
              const recipientLabel = row.to.trim()
                ? `To: ${row.to.trim()}`
                : "No recipient yet";
              const resumeHref = buildResumeHref(selectedMailboxId, row);

              return (
                <div
                  key={row.key}
                  role="listitem"
                  className={cn(
                    "group flex items-start gap-2 px-4 py-3.5 transition-colors hover:bg-muted/40",
                    isFocused && "ring-2 ring-inset ring-primary/40"
                  )}
                >
                  <Link
                    ref={(el) => {
                      if (el) linkRefs.current.set(row.key, el);
                      else linkRefs.current.delete(row.key);
                    }}
                    href={resumeHref}
                    onFocus={() => setFocusedIndex(index)}
                    className="flex-1 min-w-0 focus-visible:outline-none focus-visible:underline"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-amber-300 shrink-0">
                        Draft
                      </span>
                      <span className="text-sm font-medium truncate">
                        {recipientLabel}
                      </span>
                      {row.isOfflineOnly && (
                        <Badge
                          variant="outline"
                          className="inline-flex items-center gap-1 h-5 px-1.5 text-[11px] bg-amber-500/15 text-amber-200 border-amber-500/40 shrink-0"
                        >
                          <CloudOff className="h-3 w-3" aria-hidden="true" />
                          <span>Offline draft</span>
                        </Badge>
                      )}
                      <div className="flex-1" />
                      {row.attachmentCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{row.attachmentCount}</span>
                          <span className="sr-only">attachments</span>
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground font-mono shrink-0">
                        {formatDate(row.updatedAt)}
                      </span>
                    </div>
                    <div className="text-sm text-foreground truncate mt-0.5">
                      {subjectLabel}
                    </div>
                    {row.snippet && (
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        {truncate(row.snippet, 100)}
                      </div>
                    )}
                  </Link>

                  <div className="flex items-center shrink-0 pt-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Discard draft ${subjectLabel}`}
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        setDiscardError(null);
                        setDiscardTarget(row);
                      }}
                    >
                      <Trash className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>

      <Dialog
        open={discardTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDiscarding) {
            setDiscardTarget(null);
            setDiscardError(null);
          }
        }}
      >
        <DialogContent disableClose={isDiscarding}>
          <DialogHeader>
            <DialogTitle>Discard this draft?</DialogTitle>
            <DialogDescription>
              This permanently removes{" "}
              <strong>{discardTarget?.subject || "(no subject)"}</strong> and
              any uploaded draft attachments.
            </DialogDescription>
          </DialogHeader>

          {discardError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {discardError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDiscarding}
              onClick={() => {
                setDiscardTarget(null);
                setDiscardError(null);
              }}
            >
              Keep Draft
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDiscarding}
              onClick={() => void handleConfirmDiscard()}
            >
              {isDiscarding ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Discarding…
                </>
              ) : (
                "Discard Draft"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function DraftsPage() {
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live drafts are unavailable"
        testId="mail-drafts-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`drafts:${selectedMailboxId ?? ""}`}
      title="Unable to load Drafts"
      fallbackMessage="We could not load your drafts right now. Please try again."
      testId="mail-drafts-error-state"
    >
      <DraftsLiveInner />
    </DashboardErrorBoundary>
  );
}
