/**
 * Persistent bulk multi-select triage toolbar mounted outside `<ScrollArea>` above `MessageList`.
 * - Provides an accessible tri-state Select All checkbox for the visible page (`indeterminate`
 *   set imperatively via ref + `aria-checked="mixed"`).
 * - Renders folder-appropriate batch controls (Archive / Move to Inbox, Mark read / Mark unread,
 *   Labels, Restore in Trash, Move to Trash / Delete permanently) with synchronous busy states
 *   and clean WCAG 1.4.10 mobile wrapping at 320px.
 */

"use client";

import React, { useEffect, useRef } from "react";
import {
  Archive,
  ArchiveRestore,
  Loader2,
  Mail,
  MailOpen,
  RotateCcw,
  Tag,
  Trash,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { MailFolder } from "@/lib/convex-api";
import { cn } from "@/lib/utils";

export interface BulkActionBarProps {
  folder: MailFolder | "label";
  visibleCount: number;
  selectedCount: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  archivableCount: number;
  archivedCount: number;
  unreadSelectedCount: number;
  readSelectedCount: number;
  isBusy: boolean;
  busyAction?: string | null;
  selectAllRef?: React.RefObject<HTMLInputElement | null>;
  labelsButtonRef?: React.RefObject<HTMLButtonElement | null>;
  deleteButtonRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  onArchive?: () => void;
  onUnarchive?: () => void;
  onMarkRead?: (isRead: boolean) => void;
  onLabel?: () => void;
  onTrash?: () => void;
  onRestore?: () => void;
  onDeletePermanent?: () => void;
}

export function BulkActionBar({
  folder,
  visibleCount,
  selectedCount,
  allVisibleSelected,
  someVisibleSelected,
  archivableCount,
  archivedCount,
  unreadSelectedCount,
  readSelectedCount,
  isBusy,
  busyAction,
  selectAllRef,
  labelsButtonRef,
  deleteButtonRef,
  onToggleSelectAll,
  onClearSelection,
  onArchive,
  onUnarchive,
  onMarkRead,
  onLabel,
  onTrash,
  onRestore,
  onDeletePermanent,
}: BulkActionBarProps) {
  const internalSelectAllRef = useRef<HTMLInputElement | null>(null);
  const checkboxRef = selectAllRef ?? internalSelectAllRef;

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [checkboxRef, someVisibleSelected]);

  if (visibleCount === 0) return null;

  const isTrashFolder = folder === "trash";
  const isSentOrSpamFolder = folder === "sent" || folder === "spam";
  const showArchive =
    !isTrashFolder &&
    !isSentOrSpamFolder &&
    folder !== "archive" &&
    archivableCount > 0 &&
    Boolean(onArchive);
  const showUnarchive =
    !isTrashFolder &&
    !isSentOrSpamFolder &&
    archivedCount > 0 &&
    Boolean(onUnarchive);

  return (
    <div
      role="toolbar"
      aria-label="Bulk message actions"
      data-testid="bulk-action-bar"
      className={cn(
        "flex flex-wrap items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 border-b shrink-0 transition-colors",
        selectedCount > 0 ? "bg-primary/5 border-primary/20" : "bg-muted/20"
      )}
    >
      <label className="inline-flex items-center gap-2 min-h-7 cursor-pointer select-none text-xs font-medium text-foreground">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted/60">
          <input
            ref={checkboxRef}
            type="checkbox"
            data-testid="bulk-select-all-checkbox"
            checked={allVisibleSelected}
            aria-checked={someVisibleSelected ? "mixed" : undefined}
            aria-label={`Select all ${visibleCount} messages on this page`}
            disabled={isBusy}
            onChange={onToggleSelectAll}
            className="h-4 w-4 rounded border-border accent-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </span>
        {selectedCount > 0 ? (
          <span data-testid="bulk-selected-count" className="font-semibold">
            {selectedCount} selected
          </span>
        ) : (
          <span className="text-muted-foreground">
            Select all ({visibleCount})
          </span>
        )}
      </label>

      {selectedCount === 0 ? (
        <span className="hidden sm:inline text-xs text-muted-foreground ml-auto">
          Shift-click for range · <kbd className="kbd">X</kbd> toggle select
        </span>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 ml-1">
            {showArchive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onArchive}
                data-testid="bulk-action-archive"
                className="h-7 px-2 text-xs gap-1.5"
              >
                {busyAction === "archive" ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Archive</span>
              </Button>
            )}

            {showUnarchive && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onUnarchive}
                data-testid="bulk-action-unarchive"
                className="h-7 px-2 text-xs gap-1.5"
              >
                {busyAction === "unarchive" ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Move to Inbox</span>
              </Button>
            )}

            {onMarkRead && unreadSelectedCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => onMarkRead(true)}
                data-testid="bulk-action-mark-read"
                className="h-7 px-2 text-xs gap-1.5"
              >
                {busyAction === "mark-read" ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <MailOpen className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Mark read</span>
              </Button>
            )}

            {onMarkRead && readSelectedCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => onMarkRead(false)}
                data-testid="bulk-action-mark-unread"
                className="h-7 px-2 text-xs gap-1.5"
              >
                {busyAction === "mark-unread" ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Mark unread</span>
              </Button>
            )}

            {onLabel && (
              <Button
                ref={labelsButtonRef}
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onLabel}
                data-testid="bulk-action-label"
                className="h-7 px-2 text-xs gap-1.5"
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Labels</span>
              </Button>
            )}

            {isTrashFolder && onRestore && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={onRestore}
                data-testid="bulk-action-restore"
                className="h-7 px-2 text-xs gap-1.5"
              >
                {busyAction === "restore" ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Restore</span>
              </Button>
            )}

            {isTrashFolder
              ? onDeletePermanent && (
                  <Button
                    ref={deleteButtonRef}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={onDeletePermanent}
                    data-testid="bulk-action-delete-permanent"
                    className="h-7 px-2 text-xs gap-1.5 text-destructive hover:text-destructive border-destructive/40 hover:bg-destructive/10"
                  >
                    {busyAction === "delete" ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Delete permanently</span>
                  </Button>
                )
              : onTrash && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isBusy}
                    onClick={onTrash}
                    data-testid="bulk-action-trash"
                    className="h-7 px-2 text-xs gap-1.5 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                  >
                    {busyAction === "trash" ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Delete</span>
                  </Button>
                )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onClick={onClearSelection}
            data-testid="bulk-action-clear"
            aria-label="Clear selection"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground ml-auto gap-1"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear</span>
            <kbd className="hidden sm:inline kbd ml-0.5">Esc</kbd>
          </Button>
        </>
      )}
    </div>
  );
}
