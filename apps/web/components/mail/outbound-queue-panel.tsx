/**
 * Accessible outbound send retry queue panel rendered at the top of `/mail/sent`.
 * - Displays clear AA-contrast badges & icons for `queued`, `sending`, `retrying`, and `failed`.
 * - Isolates the 1-second retry countdown strictly outside `aria-live` (`tabular-nums`,
 *   clamped to `"Retrying shortly…"` when <= 0) so screen readers never experience chatter.
 * - Exposes unique per-row `aria-label`s, synchronous per-item busy locks, outside-menu
 *   Dismiss confirm dialog (`disableClose={isDismissing}`), Pro upgrade/suppression CTAs,
 *   24h uncertain-delivery explanation, and readonly/non-sender action clarity.
 * @module components/mail/outbound-queue-panel
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  Trash,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  OutboundQueueStatus,
  OutboundQueueSummaryItem,
} from "@/lib/convex-api";
import {
  getOutboundQueueStatusMeta,
  type FormattedSendApiError,
} from "@/lib/mail";
import { cn, formatDate } from "@/lib/utils";

export function formatRetryCountdown(
  nextAttemptAt: number | undefined,
  nowMs: number = Date.now()
): string {
  if (typeof nextAttemptAt !== "number" || !Number.isFinite(nextAttemptAt)) {
    return "Retrying shortly…";
  }
  const remainingSec = Math.ceil((nextAttemptAt - nowMs) / 1000);
  if (remainingSec <= 0) return "Retrying shortly…";
  if (remainingSec < 60) return `Next retry in ${remainingSec}s`;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return secs > 0
    ? `Next retry in ${mins}m ${secs}s`
    : `Next retry in ${mins}m`;
}

function OutboundStatusIcon({
  status,
  className,
}: {
  status: OutboundQueueStatus;
  className?: string;
}) {
  switch (status) {
    case "sending":
      return (
        <Loader2
          className={cn(className, "animate-spin")}
          aria-hidden="true"
        />
      );
    case "retrying":
      return <Clock className={className} aria-hidden="true" />;
    case "failed":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "queued":
    case "pending":
    default:
      return <Send className={className} aria-hidden="true" />;
  }
}

/**
 * Isolated client-side countdown component kept strictly outside `aria-live`
 * so ticking seconds never trigger screen-reader announcements or parent re-renders.
 */
function RetryCountdown({ nextAttemptAt }: { nextAttemptAt?: number }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (typeof nextAttemptAt !== "number") return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [nextAttemptAt]);

  return (
    <span className="font-mono tabular-nums text-xs text-muted-foreground">
      {formatRetryCountdown(nextAttemptAt, nowMs)}
    </span>
  );
}

export interface OutboundQueuePanelProps {
  items: readonly OutboundQueueSummaryItem[];
  canMutate: boolean;
  onRetry: (queueId: string) => Promise<void>;
  onDismiss: (queueId: string) => Promise<void>;
  actionError?: FormattedSendApiError | null;
  onClearError?: () => void;
}

export function OutboundQueuePanel({
  items,
  canMutate,
  onRetry,
  onDismiss,
  actionError = null,
  onClearError,
}: OutboundQueuePanelProps) {
  const [retryingIds, setRetryingIds] = useState<Set<string>>(new Set());
  const retryingRef = useRef<Set<string>>(new Set());
  const [dismissTarget, setDismissTarget] =
    useState<OutboundQueueSummaryItem | null>(null);
  const [dismissError, setDismissError] = useState<string | null>(null);
  const [isDismissing, setIsDismissing] = useState(false);
  const dismissingRef = useRef(false);

  if (items.length === 0) return null;

  const failedCount = items.filter((i) => i.status === "failed").length;
  const activeCount = items.length - failedCount;

  const handleManualRetry = async (item: OutboundQueueSummaryItem) => {
    if (!canMutate || !item.canRetry || retryingRef.current.has(item._id)) {
      return;
    }
    retryingRef.current.add(item._id);
    setRetryingIds(new Set(retryingRef.current));
    try {
      await onRetry(item._id);
    } finally {
      retryingRef.current.delete(item._id);
      setRetryingIds(new Set(retryingRef.current));
    }
  };

  const handleConfirmDismiss = async () => {
    if (!dismissTarget || dismissingRef.current) return;
    dismissingRef.current = true;
    setIsDismissing(true);
    setDismissError(null);
    try {
      await onDismiss(dismissTarget._id);
      setDismissTarget(null);
    } catch (err: unknown) {
      setDismissError(
        err instanceof Error && err.message
          ? err.message
          : "Could not dismiss this failed message. Please try again."
      );
    } finally {
      dismissingRef.current = false;
      setIsDismissing(false);
    }
  };

  const errorActionUrl = actionError?.actionUrl ?? actionError?.upgradeUrl;
  const errorActionLabel =
    actionError?.actionLabel ??
    (actionError?.upgradeUrl ? "Upgrade to Pro" : "Review");

  return (
    <section
      aria-label="Outbound delivery queue"
      data-testid="outbound-queue-panel"
      className="border-b border-border bg-muted/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border/60 bg-muted/30">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Outbound Delivery Queue</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {activeCount > 0 && (
            <span>
              {activeCount} {activeCount === 1 ? "in progress" : "in progress"}
            </span>
          )}
          {failedCount > 0 && (
            <span className="text-red-300 font-medium">
              {failedCount} {failedCount === 1 ? "failed" : "failed"}
            </span>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          data-testid="outbound-queue-error"
          className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span className="break-words">{actionError.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {errorActionUrl &&
              errorActionUrl.startsWith("/") &&
              !errorActionUrl.startsWith("//") && (
                <Button asChild size="sm" variant="default">
                  <Link href={errorActionUrl}>{errorActionLabel}</Link>
                </Button>
              )}
            {onClearError && (
              <button
                type="button"
                aria-label="Dismiss queue error"
                onClick={onClearError}
                className="rounded p-0.5 hover:bg-destructive/15"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div role="list" className="divide-y divide-border/70">
        {items.map((item) => {
          const meta = getOutboundQueueStatusMeta(item.status);
          const subjectText = item.subject || "(no subject)";
          const firstTo = item.to[0] ?? "recipient";
          const extraRecipients =
            Math.max(0, item.to.length - 1) + item.cc.length;
          const recipientSummary =
            extraRecipients > 0
              ? `To: ${firstTo} +${extraRecipients}`
              : `To: ${firstTo}`;
          const isRetryingNow = retryingIds.has(item._id);
          const showRetryButton = canMutate && item.canRetry;
          const showDismissButton = canMutate && item.canCancel;

          return (
            <div
              key={item._id}
              role="listitem"
              data-testid={`outbound-queue-item-${item.status}`}
              className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    data-testid={`outbound-status-badge-${meta.status}`}
                    className={cn(
                      "inline-flex items-center gap-1 text-[11px] px-1.5 py-0 h-5 shrink-0 font-medium",
                      meta.badgeClassName
                    )}
                  >
                    <OutboundStatusIcon
                      status={meta.status}
                      className="h-3 w-3 shrink-0"
                    />
                    <span>{meta.shortLabel}</span>
                  </Badge>

                  <span className="text-sm font-medium truncate">
                    {subjectText}
                  </span>

                  {item.attachmentCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      <span>{item.attachmentCount}</span>
                      <span className="sr-only">
                        {item.attachmentCount === 1
                          ? "attachment"
                          : "attachments"}
                      </span>
                    </span>
                  )}

                  <span className="text-xs text-muted-foreground font-mono sm:ml-auto shrink-0">
                    {formatDate(item.updatedAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="truncate">{recipientSummary}</span>
                  {item.bccCount > 0 && (
                    <span>
                      +{item.bccCount} BCC
                    </span>
                  )}
                  <span className="font-mono tabular-nums">
                    Attempt {Math.max(item.attemptCount, item.status === "queued" ? 0 : 1)} of{" "}
                    {item.maxAttempts}
                  </span>
                  {item.status === "retrying" && (
                    <RetryCountdown nextAttemptAt={item.nextAttemptAt} />
                  )}
                </div>

                {item.error && (
                  <p className="text-xs text-amber-200/90 break-words">
                    {item.error}
                  </p>
                )}

                {item.status === "failed" && item.isUncertainExpired && (
                  <p
                    data-testid="outbound-uncertain-expired-note"
                    className="text-xs text-amber-200"
                  >
                    Delivery status is uncertain after 24 hours. Automatic and
                    manual retries are disabled to prevent duplicate sending—check
                    Sent or confirm with the recipient before composing a new
                    message.
                  </p>
                )}

                {item.status === "failed" &&
                  canMutate &&
                  !item.isSender &&
                  !item.isUncertainExpired && (
                    <p
                      data-testid="outbound-non-sender-note"
                      className="text-xs text-muted-foreground"
                    >
                      Only the original sender can retry this message on a shared
                      mailbox.
                    </p>
                  )}
              </div>

              {(showRetryButton || showDismissButton) && (
                <div className="flex items-center gap-2 shrink-0">
                  {showRetryButton && (
                    <Button
                      type="button"
                      size="sm"
                      variant={item.status === "failed" ? "default" : "outline"}
                      disabled={isRetryingNow}
                      aria-label={`Retry sending ${subjectText}`}
                      onClick={() => void handleManualRetry(item)}
                      className="h-8 text-xs"
                    >
                      {isRetryingNow ? (
                        <>
                          <Loader2
                            className="mr-1.5 h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          Retrying…
                        </>
                      ) : (
                        <>
                          <RefreshCw
                            className="mr-1.5 h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {item.status === "retrying" ? "Retry now" : "Retry"}
                        </>
                      )}
                    </Button>
                  )}

                  {showDismissButton && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isRetryingNow || isDismissing}
                      aria-label={`Dismiss failed message ${subjectText}`}
                      onClick={() => {
                        setDismissError(null);
                        setDismissTarget(item);
                      }}
                      className="h-8 text-xs text-destructive hover:text-destructive"
                    >
                      <Trash className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Dismiss
                    </Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Dismiss Failed Message Confirmation Dialog (outside row controls) */}
      <Dialog
        open={dismissTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDismissing) {
            setDismissTarget(null);
            setDismissError(null);
          }
        }}
      >
        <DialogContent disableClose={isDismissing}>
          <DialogHeader>
            <DialogTitle>Dismiss failed message?</DialogTitle>
            <DialogDescription>
              This removes{" "}
              <strong>{dismissTarget?.subject || "(no subject)"}</strong> from
              the outbound queue and deletes any pending attachments attached to
              it. This cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {dismissError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {dismissError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDismissing}
              onClick={() => {
                setDismissTarget(null);
                setDismissError(null);
              }}
            >
              Keep
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDismissing}
              onClick={() => void handleConfirmDismiss()}
            >
              {isDismissing ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Dismissing…
                </>
              ) : (
                "Dismiss Message"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
