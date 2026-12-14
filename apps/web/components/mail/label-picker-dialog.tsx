/**
 * Accessible Label Picker dialog triggered via `l`, `MessageView` toolbar button,
 * or `MessageList` row actions menu.
 * - Snapshots message state on open so unchecking the active folder's label on
 *   `/mail/label/[labelId]` never abruptly unmounts the dialog mid-edit.
 * - Restores focus explicitly via `onCloseAutoFocus` so closing after opening from
 *   a dropdown menu or focused row returns focus cleanly.
 * - Respects Pro gating: Free users can still uncheck/remove applied labels while
 *   unapplied labels stay disabled with a direct `/dashboard/billing` upgrade CTA.
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation } from "convex/react";
import { AlertCircle, Loader2, Lock, Plus, Search, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  labelsRemoveFromMessageRef,
  type LabelItem,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import { getLabelColorMeta } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface LabelPickerTarget {
  messageId: string;
  mailboxId: string;
  subject: string;
  labelIds: string[];
}

export interface LabelPickerDialogProps {
  target: LabelPickerTarget | null;
  liveLabelIds?: readonly string[];
  labels: readonly LabelItem[];
  isPro: boolean;
  isProLoading?: boolean;
  onClose: () => void;
  onCreateNewLabel?: () => void;
  onRestoreFocus?: () => void;
}

export function LabelPickerDialog({
  target,
  liveLabelIds,
  labels,
  isPro,
  isProLoading = false,
  onClose,
  onCreateNewLabel,
  onRestoreFocus,
}: LabelPickerDialogProps) {
  const removeFromMessage = useMutation(labelsRemoveFromMessageRef);

  const [snapshot, setSnapshot] = useState<LabelPickerTarget | null>(target);
  const [appliedIds, setAppliedIds] = useState<Set<string>>(
    () => new Set(target?.labelIds ?? [])
  );
  const [filterText, setFilterText] = useState("");
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upgradeUrl, setUpgradeUrl] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const busySetRef = useRef<Set<string>>(new Set());
  const filterInputRef = useRef<HTMLInputElement | null>(null);

  // Sync snapshot on open/target switch
  useEffect(() => {
    if (target) {
      setSnapshot(target);
      setAppliedIds(new Set(liveLabelIds ?? target.labelIds));
      setFilterText("");
      setErrorMsg(null);
      setUpgradeUrl(null);
      busySetRef.current.clear();
      setPendingIds(new Set());
    } else {
      setSnapshot(null);
    }
  }, [target?.messageId]);

  // Keep appliedIds synced with live Convex updates when row is still present
  useEffect(() => {
    if (!snapshot || liveLabelIds === undefined) return;
    setAppliedIds(new Set(liveLabelIds));
  }, [snapshot, liveLabelIds]);

  const filteredLabels = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return labels;
    return labels.filter((l) => l.normalizedName.includes(q));
  }, [labels, filterText]);

  const showProGateNotice = !isProLoading && !isPro;

  const handleToggleLabel = async (label: LabelItem) => {
    if (!snapshot) return;
    if (busySetRef.current.has(label._id)) return;

    const currentlyApplied = appliedIds.has(label._id);
    if (!currentlyApplied && showProGateNotice) {
      setErrorMsg("HustleMail Pro is required to apply custom labels.");
      setUpgradeUrl("/dashboard/billing");
      return;
    }

    busySetRef.current.add(label._id);
    setPendingIds(new Set(busySetRef.current));
    setErrorMsg(null);
    setUpgradeUrl(null);

    try {
      if (currentlyApplied) {
        await removeFromMessage({
          mailboxId: snapshot.mailboxId,
          messageId: snapshot.messageId,
          labelId: label._id,
        });
        setAppliedIds((prev) => {
          const next = new Set(prev);
          next.delete(label._id);
          return next;
        });
        setAnnouncement(`Removed label "${label.name}".`);
      } else {
        const res = await fetch("/api/mail/labels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "apply",
            mailboxId: snapshot.mailboxId,
            messageId: snapshot.messageId,
            labelId: label._id,
          }),
        });
        let data: { error?: string; upgradeUrl?: string } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (!res.ok) {
          setErrorMsg(
            data?.error || "Could not apply label right now. Please try again."
          );
          if (
            res.status === 403 &&
            typeof data?.upgradeUrl === "string" &&
            data.upgradeUrl.startsWith("/")
          ) {
            setUpgradeUrl(data.upgradeUrl);
          }
          return;
        }
        setAppliedIds((prev) => {
          const next = new Set(prev);
          next.add(label._id);
          return next;
        });
        setAnnouncement(`Applied label "${label.name}".`);
      }
    } catch (err: unknown) {
      setErrorMsg(
        formatConvexError(err, "Could not update labels right now. Please try again.")
      );
    } finally {
      busySetRef.current.delete(label._id);
      setPendingIds(new Set(busySetRef.current));
    }
  };

  const open = snapshot !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent
        data-testid="label-picker-dialog"
        className="max-w-md"
        onOpenAutoFocus={(e) => {
          if (filterInputRef.current) {
            e.preventDefault();
            filterInputRef.current.focus();
          }
        }}
        onCloseAutoFocus={(e) => {
          if (onRestoreFocus) {
            e.preventDefault();
            onRestoreFocus();
          }
        }}
      >
        <div role="status" aria-live="polite" className="sr-only">
          {announcement}
        </div>

        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-indigo-400" aria-hidden="true" />
            Labels
          </DialogTitle>
          <DialogDescription className="truncate">
            Apply or remove custom labels for{" "}
            <strong className="text-foreground">
              {snapshot?.subject || "(no subject)"}
            </strong>
          </DialogDescription>
        </DialogHeader>

        {showProGateNotice && (
          <div
            data-testid="label-picker-pro-banner"
            className="flex items-start justify-between gap-3 rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-3 py-2.5 text-xs text-indigo-100"
          >
            <div className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300" aria-hidden="true" />
              <span>
                HustleMail Pro is required to apply or create custom labels. You
                can still remove existing labels below.
              </span>
            </div>
            <Link
              href="/dashboard/billing"
              className="shrink-0 font-medium text-indigo-200 underline hover:text-white"
            >
              Upgrade
            </Link>
          </div>
        )}

        {labels.length > 0 && (
          <div className="relative">
            <label htmlFor="label-picker-filter" className="sr-only">
              Filter labels
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              ref={filterInputRef}
              id="label-picker-filter"
              type="search"
              placeholder="Filter labels…"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
            {upgradeUrl && (
              <Link
                href={upgradeUrl}
                className="shrink-0 font-medium underline hover:text-foreground"
              >
                Upgrade to Pro
              </Link>
            )}
          </div>
        )}

        {labels.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 px-4 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">
              No custom labels yet
            </p>
            <p className="text-xs text-muted-foreground">
              {showProGateNotice
                ? "Upgrade to HustleMail Pro to create custom labels and organize your inbox."
                : "Create your first label to organize messages into custom folders."}
            </p>
          </div>
        ) : filteredLabels.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No labels match &ldquo;{filterText}&rdquo;.
          </p>
        ) : (
          <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
            {filteredLabels.map((label) => {
              const checked = appliedIds.has(label._id);
              const isBusy = pendingIds.has(label._id);
              const disabled = isBusy || (!checked && showProGateNotice);
              const colorMeta = getLabelColorMeta(label.color);
              const checkboxId = `label-picker-opt-${label._id}`;

              return (
                <label
                  key={label._id}
                  htmlFor={checkboxId}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors",
                    disabled
                      ? "opacity-60 cursor-not-allowed"
                      : "cursor-pointer hover:bg-muted/60"
                  )}
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => void handleToggleLabel(label)}
                    className="h-4 w-4 rounded border-border accent-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <span
                    className={cn("h-2.5 w-2.5 rounded-full shrink-0", colorMeta.dotClass)}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate text-foreground">
                    {label.name}
                  </span>
                  {isBusy && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </label>
              );
            })}
          </div>
        )}

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {onCreateNewLabel && !showProGateNotice ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onClose();
                if (typeof requestAnimationFrame === "function") {
                  requestAnimationFrame(() => onCreateNewLabel());
                } else {
                  onCreateNewLabel();
                }
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              New label
            </Button>
          ) : (
            <div />
          )}
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
