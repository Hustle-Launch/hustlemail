/**
 * Accessible, testable Suppressed Recipients section for `/dashboard/security`.
 * Displays workspace-scoped recipients automatically suppressed on hard bounce or
 * spam complaint, with inline loading skeleton, honest empty state, unique button
 * labels, confirmation dialog (highlighting spam-complaint reputation risk),
 * and polite screen-reader status announcements.
 * @module components/dashboard/suppressed-recipients-section
 */

"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Loader2,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import type { SuppressionItem, SuppressionReason } from "@/lib/convex-api";

export interface SuppressedRecipientsSectionProps {
  domainName: string;
  suppressions: readonly SuppressionItem[] | undefined;
  errorMessage?: string | null;
  removingId?: string | null;
  onDismissError?: () => void;
  onRemoveSuppression: (entry: SuppressionItem) => Promise<void>;
}

function getSuppressionReasonMeta(reason: SuppressionReason): {
  label: string;
  badgeClassName: string;
} {
  switch (reason) {
    case "complaint":
      return {
        label: "Complaint",
        badgeClassName: "bg-red-500/15 text-red-200 border-red-500/40",
      };
    case "hard_bounce":
      return {
        label: "Hard bounce",
        badgeClassName: "bg-amber-500/15 text-amber-200 border-amber-500/40",
      };
    case "manual":
    default:
      return {
        label: "Manual",
        badgeClassName: "bg-muted text-muted-foreground border-border",
      };
  }
}

export function SuppressedRecipientsSection({
  domainName,
  suppressions,
  errorMessage = null,
  removingId = null,
  onDismissError,
  onRemoveSuppression,
}: SuppressedRecipientsSectionProps) {
  const [confirmTarget, setConfirmTarget] = useState<SuppressionItem | null>(
    null
  );
  const isRemoving = Boolean(removingId);

  const handleConfirmUnsuppress = async () => {
    if (!confirmTarget || isRemoving) return;
    const target = confirmTarget;
    await onRemoveSuppression(target);
    setConfirmTarget(null);
  };

  return (
    <section
      aria-labelledby="suppressed-recipients-heading"
      data-testid="security-suppressions-section"
      className="rounded-xl border border-border bg-card p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Ban className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <h2
              id="suppressed-recipients-heading"
              className="text-lg font-semibold"
            >
              Suppressed Recipients
            </h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Addresses automatically blocked from outbound sends on{" "}
            <span className="font-medium text-foreground">{domainName}</span>{" "}
            after a permanent hard bounce or spam complaint.
          </p>
        </div>
        {Array.isArray(suppressions) && (
          <Badge variant="outline" className="text-xs font-mono">
            {suppressions.length} suppressed
          </Badge>
        )}
      </div>

      {errorMessage && (
        <div
          role="alert"
          data-testid="security-suppressions-error"
          className="flex items-start justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span className="break-words">{errorMessage}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              aria-label="Dismiss suppression error"
              onClick={onDismissError}
              className="rounded p-0.5 hover:bg-destructive/15"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {suppressions === undefined ? (
        <div
          data-testid="security-suppressions-loading"
          className="space-y-2.5"
          aria-busy="true"
          aria-label="Loading suppressed recipients"
        >
          <div className="h-14 rounded-lg bg-muted/40 animate-pulse" />
          <div className="h-14 rounded-lg bg-muted/40 animate-pulse" />
        </div>
      ) : suppressions.length === 0 ? (
        <div
          data-testid="security-suppressions-empty"
          className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
        >
          No suppressed recipients for {domainName}. Hard-bounced and complained
          addresses are added here automatically to protect sender reputation.
        </div>
      ) : (
        <ul
          data-testid="security-suppressions-list"
          className="divide-y divide-border rounded-lg border border-border"
        >
          {suppressions.map((entry) => {
            const reasonMeta = getSuppressionReasonMeta(entry.reason);
            const isEntryBusy = removingId === entry._id;
            return (
              <li
                key={entry._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-medium break-all text-foreground">
                      {entry.email}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "inline-flex items-center gap-1 text-xs font-medium",
                        reasonMeta.badgeClassName
                      )}
                    >
                      {entry.reason === "complaint" ? (
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{reasonMeta.label}</span>
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">
                      {formatDate(entry.updatedAt)}
                    </span>
                  </div>
                  {entry.diagnostic && (
                    <p className="text-xs text-muted-foreground break-words">
                      {entry.diagnostic}
                    </p>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isRemoving}
                  aria-label={`Unsuppress ${entry.email}`}
                  onClick={() => setConfirmTarget(entry)}
                  className="shrink-0 self-start sm:self-center"
                >
                  {isEntryBusy ? (
                    <>
                      <Loader2
                        className="mr-1.5 h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      Removing…
                    </>
                  ) : (
                    <>
                      <Trash2
                        className="mr-1.5 h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Unsuppress
                    </>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Confirmation dialog to prevent accidental unsuppression of spam complaints */}
      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isRemoving) {
            setConfirmTarget(null);
          }
        }}
      >
        <DialogContent disableClose={isRemoving}>
          <DialogHeader>
            <DialogTitle>Remove recipient from suppression list?</DialogTitle>
            <DialogDescription>
              {confirmTarget?.reason === "complaint" ? (
                <>
                  <strong className="text-foreground break-all">
                    {confirmTarget.email}
                  </strong>{" "}
                  previously reported a message from {domainName} as spam.
                  Sending again without recipient consent can harm your domain
                  deliverability and reputation.
                </>
              ) : (
                <>
                  Allow outbound messages from {domainName} to{" "}
                  <strong className="text-foreground break-all">
                    {confirmTarget?.email}
                  </strong>{" "}
                  again. Only unsuppress if you verified the recipient address is
                  now valid.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isRemoving}
              onClick={() => setConfirmTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isRemoving}
              onClick={() => void handleConfirmUnsuppress()}
            >
              {isRemoving ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Removing…
                </>
              ) : (
                "Unsuppress Recipient"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
