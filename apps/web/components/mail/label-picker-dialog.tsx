/**
 * Accessible Label Picker dialog triggered via `l`, `MessageView` toolbar button,
 * `MessageList` row actions menu, or `BulkActionBar` Labels button.
 * - Supports both single-message and bulk multi-message targets cleanly.
 * - Snapshots per-message `labelIds` on open so unchecking the active folder's label on
 *   `/mail/label/[labelId]` never abruptly unmounts the dialog or collapses tri-state counts.
 * - Bulk mode uses imperative `.indeterminate` + `aria-checked="mixed"`, a dialog-wide busy
 *   lock, monotonic `opEpochRef` abort on close/target switch, and sequential bounded chunks (<= 15).
 * - Respects Pro gating: Free users can remove applied or partially-applied labels (downgrade-safe)
 *   while unapplied labels stay disabled with a direct `/dashboard/billing` upgrade CTA.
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
  labelsBulkRemoveFromMessagesRef,
  labelsRemoveFromMessageRef,
  type LabelItem,
} from "@/lib/convex-api";
import {
  MAX_BULK_TRIAGE_CHUNK,
  computeBulkLabelStates,
  runSequentialBulkChunks,
} from "@/lib/bulk-selection";
import { formatConvexError } from "@/lib/domains";
import { getLabelColorMeta } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface SingleLabelPickerTarget {
  kind?: "single";
  messageId: string;
  mailboxId: string;
  subject: string;
  labelIds: string[];
}

export interface BulkLabelPickerTarget {
  kind: "bulk";
  mailboxId: string;
  messages: Array<{
    _id: string;
    labelIds: string[];
  }>;
}

export type LabelPickerTarget = SingleLabelPickerTarget | BulkLabelPickerTarget;

export interface LabelPickerDialogProps {
  target: LabelPickerTarget | null;
  /** Single-message live label IDs from parent reactive query (optional). */
  liveLabelIds?: readonly string[];
  /** Bulk live label IDs keyed by messageId from parent reactive query (optional). */
  liveMessagesLabelsById?: ReadonlyMap<string, readonly string[]>;
  labels: readonly LabelItem[];
  isPro: boolean;
  isProLoading?: boolean;
  onClose: () => void;
  onCreateNewLabel?: () => void;
  onRestoreFocus?: () => void;
}

function isBulkTarget(
  target: LabelPickerTarget | null
): target is BulkLabelPickerTarget {
  return target !== null && target.kind === "bulk";
}

function buildTargetKey(target: LabelPickerTarget | null): string {
  if (!target) return "";
  if (isBulkTarget(target)) {
    const sortedIds = target.messages.map((m) => m._id).sort();
    return `bulk:${target.mailboxId}:${sortedIds.join(",")}`;
  }
  return `single:${target.mailboxId}:${target.messageId}`;
}

function buildInitialPerMessageMap(
  target: LabelPickerTarget | null,
  liveLabelIds?: readonly string[],
  liveMessagesLabelsById?: ReadonlyMap<string, readonly string[]>
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (!target) return map;
  if (isBulkTarget(target)) {
    for (const msg of target.messages) {
      const live = liveMessagesLabelsById?.get(msg._id);
      map.set(msg._id, [...(live ?? msg.labelIds)]);
    }
  } else {
    map.set(target.messageId, [...(liveLabelIds ?? target.labelIds)]);
  }
  return map;
}

export function LabelPickerDialog({
  target,
  liveLabelIds,
  liveMessagesLabelsById,
  labels,
  isPro,
  isProLoading = false,
  onClose,
  onCreateNewLabel,
  onRestoreFocus,
}: LabelPickerDialogProps) {
  const removeFromMessage = useMutation(labelsRemoveFromMessageRef);
  const bulkRemoveFromMessages = useMutation(labelsBulkRemoveFromMessagesRef);

  const targetKey = buildTargetKey(target);

  const [snapshot, setSnapshot] = useState<LabelPickerTarget | null>(target);
  const [perMessageLabels, setPerMessageLabels] = useState<
    Map<string, string[]>
  >(() =>
    buildInitialPerMessageMap(target, liveLabelIds, liveMessagesLabelsById)
  );
  const [filterText, setFilterText] = useState("");
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [isBulkActionBusy, setIsBulkActionBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upgradeUrl, setUpgradeUrl] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const busySetRef = useRef<Set<string>>(new Set());
  const bulkBusyRef = useRef(false);
  const opEpochRef = useRef(0);
  const filterInputRef = useRef<HTMLInputElement | null>(null);
  const checkboxRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Increment opEpoch on unmount to abort any in-flight chunk loop cleanly
  useEffect(() => {
    return () => {
      opEpochRef.current += 1;
    };
  }, []);

  // Sync snapshot on open/close/target switch using deterministic targetKey
  useEffect(() => {
    opEpochRef.current += 1;
    bulkBusyRef.current = false;
    setIsBulkActionBusy(false);
    busySetRef.current.clear();
    setPendingIds(new Set());
    setFilterText("");
    setErrorMsg(null);
    setUpgradeUrl(null);

    if (target) {
      setSnapshot(target);
      setPerMessageLabels(
        buildInitialPerMessageMap(target, liveLabelIds, liveMessagesLabelsById)
      );
    } else {
      setSnapshot(null);
      setPerMessageLabels(new Map());
    }
    // Intentionally keyed on deterministic targetKey so live label mutations don't wipe snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  // Merge live single-message updates while keeping snapshot alive if row leaves current label folder
  useEffect(() => {
    if (!snapshot || isBulkTarget(snapshot) || liveLabelIds === undefined) return;
    setPerMessageLabels((prev) => {
      const next = new Map(prev);
      next.set(snapshot.messageId, [...liveLabelIds]);
      return next;
    });
  }, [snapshot, liveLabelIds]);

  // Merge live bulk updates ONLY for messages still present in the reactive query
  useEffect(() => {
    if (
      !snapshot ||
      !isBulkTarget(snapshot) ||
      !liveMessagesLabelsById ||
      bulkBusyRef.current
    ) {
      return;
    }
    setPerMessageLabels((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const msg of snapshot.messages) {
        const live = liveMessagesLabelsById.get(msg._id);
        if (!live) continue;
        const current = prev.get(msg._id) ?? [];
        if (
          current.length !== live.length ||
          current.some((id, idx) => id !== live[idx])
        ) {
          next.set(msg._id, [...live]);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [snapshot, liveMessagesLabelsById]);

  const filteredLabels = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return labels;
    return labels.filter((l) => l.normalizedName.includes(q));
  }, [labels, filterText]);

  const snapshotMessageList = useMemo(() => {
    const list: Array<{ _id: string; labelIds: string[] }> = [];
    for (const [id, lblIds] of perMessageLabels.entries()) {
      list.push({ _id: id, labelIds: lblIds });
    }
    return list;
  }, [perMessageLabels]);

  const labelStates = useMemo(
    () =>
      computeBulkLabelStates(
        snapshotMessageList,
        labels.map((l) => l._id)
      ),
    [snapshotMessageList, labels]
  );

  // Set DOM .indeterminate imperatively whenever tri-state changes
  useEffect(() => {
    for (const label of filteredLabels) {
      const el = checkboxRefs.current.get(label._id);
      if (!el) continue;
      const entry = labelStates.get(label._id);
      el.indeterminate = entry?.state === "some";
    }
  }, [filteredLabels, labelStates]);

  const showProGateNotice = !isProLoading && !isPro;
  const bulkMode = isBulkTarget(snapshot);
  const selectedMessageCount = bulkMode ? snapshot.messages.length : 1;

  const handleToggleSingleLabel = async (
    single: SingleLabelPickerTarget,
    label: LabelItem
  ) => {
    if (busySetRef.current.has(label._id)) return;

    const currentIds = perMessageLabels.get(single.messageId) ?? [];
    const currentlyApplied = currentIds.includes(label._id);
    if (!currentlyApplied && showProGateNotice) {
      setErrorMsg("HustleMail Pro is required to apply custom labels.");
      setUpgradeUrl("/dashboard/billing");
      return;
    }

    const epoch = opEpochRef.current;
    busySetRef.current.add(label._id);
    setPendingIds(new Set(busySetRef.current));
    setErrorMsg(null);
    setUpgradeUrl(null);

    try {
      if (currentlyApplied) {
        await removeFromMessage({
          mailboxId: single.mailboxId,
          messageId: single.messageId,
          labelId: label._id,
        });
        if (opEpochRef.current !== epoch) return;
        setPerMessageLabels((prev) => {
          const next = new Map(prev);
          const prevIds = next.get(single.messageId) ?? [];
          next.set(
            single.messageId,
            prevIds.filter((id) => id !== label._id)
          );
          return next;
        });
        setAnnouncement(`Removed label "${label.name}".`);
      } else {
        const res = await fetch("/api/mail/labels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "apply",
            mailboxId: single.mailboxId,
            messageId: single.messageId,
            labelId: label._id,
          }),
        });
        let data: { error?: string; upgradeUrl?: string } | null = null;
        try {
          data = await res.json();
        } catch {
          data = null;
        }
        if (opEpochRef.current !== epoch) return;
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
        setPerMessageLabels((prev) => {
          const next = new Map(prev);
          const prevIds = next.get(single.messageId) ?? [];
          if (!prevIds.includes(label._id)) {
            next.set(single.messageId, [...prevIds, label._id]);
          }
          return next;
        });
        setAnnouncement(`Applied label "${label.name}".`);
      }
    } catch (err: unknown) {
      if (opEpochRef.current !== epoch) return;
      setErrorMsg(
        formatConvexError(
          err,
          "Could not update labels right now. Please try again."
        )
      );
    } finally {
      if (opEpochRef.current === epoch) {
        busySetRef.current.delete(label._id);
        setPendingIds(new Set(busySetRef.current));
      }
    }
  };

  const handleToggleBulkLabel = async (
    bulk: BulkLabelPickerTarget,
    label: LabelItem
  ) => {
    if (bulkBusyRef.current) return;

    const entry = labelStates.get(label._id) ?? {
      state: "none" as const,
      appliedCount: 0,
      totalCount: bulk.messages.length,
    };

    // Free users: "all" and "some" both invoke downgrade-safe bulk removal; "none" is Pro-gated
    const shouldRemove =
      entry.state === "all" || (entry.state === "some" && showProGateNotice);

    if (!shouldRemove && showProGateNotice) {
      setErrorMsg("HustleMail Pro is required to apply custom labels.");
      setUpgradeUrl("/dashboard/billing");
      return;
    }

    const targetMessageIds: string[] = [];
    for (const msg of bulk.messages) {
      const current = perMessageLabels.get(msg._id) ?? [];
      const hasLabel = current.includes(label._id);
      if (shouldRemove ? hasLabel : !hasLabel) {
        targetMessageIds.push(msg._id);
      }
    }

    if (targetMessageIds.length === 0) {
      return;
    }

    const epoch = opEpochRef.current;
    bulkBusyRef.current = true;
    setIsBulkActionBusy(true);
    busySetRef.current.add(label._id);
    setPendingIds(new Set(busySetRef.current));
    setErrorMsg(null);
    setUpgradeUrl(null);

    let capturedUpgradeUrl: string | null = null;
    let capturedApiError: string | null = null;

    try {
      const result = await runSequentialBulkChunks({
        ids: targetMessageIds,
        maxChunkSize: MAX_BULK_TRIAGE_CHUNK,
        isCancelled: () => opEpochRef.current !== epoch,
        runChunk: async (chunkIds) => {
          if (shouldRemove) {
            await bulkRemoveFromMessages({
              mailboxId: bulk.mailboxId,
              messageIds: chunkIds,
              labelId: label._id,
            });
            return;
          }

          const res = await fetch("/api/mail/labels", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "bulkApply",
              mailboxId: bulk.mailboxId,
              messageIds: chunkIds,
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
            capturedApiError =
              data?.error ||
              "Could not apply label right now. Please try again.";
            if (
              res.status === 403 &&
              typeof data?.upgradeUrl === "string" &&
              data.upgradeUrl.startsWith("/")
            ) {
              capturedUpgradeUrl = data.upgradeUrl;
            }
            throw new Error(capturedApiError);
          }
        },
        onChunkSucceeded: (chunkIds) => {
          if (opEpochRef.current !== epoch) return;
          setPerMessageLabels((prev) => {
            const next = new Map(prev);
            for (const id of chunkIds) {
              const prevIds = next.get(id) ?? [];
              if (shouldRemove) {
                next.set(
                  id,
                  prevIds.filter((lid) => lid !== label._id)
                );
              } else if (!prevIds.includes(label._id)) {
                next.set(id, [...prevIds, label._id]);
              }
            }
            return next;
          });
        },
      });

      if (opEpochRef.current !== epoch || result.cancelled) return;

      if (result.error) {
        const baseErr =
          capturedApiError ??
          formatConvexError(
            result.error,
            "Could not update labels right now. Please try again."
          );
        const partialPrefix =
          result.succeededIds.length > 0
            ? `Updated ${result.succeededIds.length} of ${targetMessageIds.length} messages before an error: `
            : "";
        setErrorMsg(`${partialPrefix}${baseErr}`);
        if (capturedUpgradeUrl) {
          setUpgradeUrl(capturedUpgradeUrl);
        }
        return;
      }

      const count = result.succeededIds.length;
      const noun = count === 1 ? "message" : "messages";
      setAnnouncement(
        shouldRemove
          ? `Removed label "${label.name}" from ${count} ${noun}.`
          : `Applied label "${label.name}" to ${count} ${noun}.`
      );
    } finally {
      if (opEpochRef.current === epoch) {
        bulkBusyRef.current = false;
        setIsBulkActionBusy(false);
        busySetRef.current.delete(label._id);
        setPendingIds(new Set(busySetRef.current));
      }
    }
  };

  const handleToggleLabel = (label: LabelItem) => {
    if (!snapshot) return;
    if (isBulkTarget(snapshot)) {
      void handleToggleBulkLabel(snapshot, label);
    } else {
      void handleToggleSingleLabel(snapshot, label);
    }
  };

  const open = snapshot !== null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isBulkActionBusy) {
          onClose();
        }
      }}
    >
      <DialogContent
        data-testid="label-picker-dialog"
        disableClose={isBulkActionBusy}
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
            {bulkMode
              ? `Labels (${selectedMessageCount} selected)`
              : "Labels"}
          </DialogTitle>
          <DialogDescription className={cn(!bulkMode && "truncate")}>
            {bulkMode ? (
              <>
                Apply or remove custom labels across{" "}
                <strong className="text-foreground">
                  {selectedMessageCount}{" "}
                  {selectedMessageCount === 1 ? "message" : "messages"}
                </strong>
                .
              </>
            ) : (
              <>
                Apply or remove custom labels for{" "}
                <strong className="text-foreground">
                  {snapshot?.subject || "(no subject)"}
                </strong>
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {showProGateNotice && (
          <div
            data-testid="label-picker-pro-banner"
            className="flex items-start justify-between gap-3 rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-3 py-2.5 text-xs text-indigo-100"
          >
            <div className="flex items-start gap-2">
              <Lock
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300"
                aria-hidden="true"
              />
              <span>
                HustleMail Pro is required to apply or create custom labels. You
                can still remove existing or partially applied labels below.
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
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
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
              const entry = labelStates.get(label._id) ?? {
                state: "none" as const,
                appliedCount: 0,
                totalCount: selectedMessageCount,
              };
              const checked = entry.state === "all";
              const isMixed = entry.state === "some";
              const isBusy = pendingIds.has(label._id);
              const disabled =
                isBusy ||
                (bulkMode && isBulkActionBusy) ||
                (entry.state === "none" && showProGateNotice);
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
                    ref={(el) => {
                      if (el) {
                        checkboxRefs.current.set(label._id, el);
                        el.indeterminate = isMixed;
                      } else {
                        checkboxRefs.current.delete(label._id);
                      }
                    }}
                    id={checkboxId}
                    type="checkbox"
                    checked={checked}
                    aria-checked={isMixed ? "mixed" : undefined}
                    disabled={disabled}
                    onChange={() => handleToggleLabel(label)}
                    className="h-4 w-4 rounded border-border accent-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <span
                    className={cn(
                      "h-2.5 w-2.5 rounded-full shrink-0",
                      colorMeta.dotClass
                    )}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate text-foreground">
                    {label.name}
                  </span>
                  {bulkMode && isMixed && (
                    <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                      {entry.appliedCount}/{entry.totalCount}
                      {showProGateNotice ? " · remove" : ""}
                    </span>
                  )}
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
              disabled={isBulkActionBusy}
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
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isBulkActionBusy}
            onClick={onClose}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
