/**
 * Pure, testable bulk multi-select state helpers, Shift+Click range selection,
 * visible-page select-all, reactive list reconciliation, bounded chunking,
 * mixed-folder action eligibility, and tri-state bulk label computation.
 */

export const MAX_BULK_TRIAGE_CHUNK = 15;
export const MAX_BULK_DELETE_CHUNK = 10;

export interface BulkSelectionState {
  selectedIds: Set<string>;
  anchorId: string | null;
}

export interface BulkSelectableMessage {
  _id: string;
  isRead: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  isSent?: boolean;
  isSpam?: boolean;
  labelIds?: string[];
}

export type BulkLabelTriState = "all" | "some" | "none";

export interface BulkLabelStateEntry {
  state: BulkLabelTriState;
  appliedCount: number;
  totalCount: number;
}

/**
 * Toggles a single message ID and updates the Shift+Click pivot anchor.
 * Clears `anchorId` whenever the selection becomes empty so subsequent Shift+Clicks
 * never execute a stale deselect range.
 */
export function toggleMessageSelection(
  selectedIds: ReadonlySet<string>,
  messageId: string
): BulkSelectionState {
  const next = new Set(selectedIds);
  if (next.has(messageId)) {
    next.delete(messageId);
  } else {
    next.add(messageId);
  }
  return {
    selectedIds: next,
    anchorId: next.size === 0 ? null : messageId,
  };
}

/**
 * Applies inclusive Shift+Click range selection between `anchorId` and `targetId`
 * in `orderedVisibleIds`.
 * - Guards against out-of-bounds `targetId` (returns unchanged).
 * - Falls back to single toggle when `anchorId` is missing or selection is empty.
 * - Sets every ID in `[min(anchorIdx, targetIdx)..max(anchorIdx, targetIdx)]` to
 *   the anchor's current selection state (supports forward/reverse select & deselect).
 */
export function selectMessageRange(
  orderedVisibleIds: readonly string[],
  selectedIds: ReadonlySet<string>,
  anchorId: string | null,
  targetId: string
): BulkSelectionState {
  const targetIdx = orderedVisibleIds.indexOf(targetId);
  if (targetIdx < 0) {
    return {
      selectedIds: new Set(selectedIds),
      anchorId,
    };
  }

  const anchorIdx = anchorId ? orderedVisibleIds.indexOf(anchorId) : -1;
  if (anchorIdx < 0 || selectedIds.size === 0) {
    return toggleMessageSelection(selectedIds, targetId);
  }

  const start = Math.min(anchorIdx, targetIdx);
  const end = Math.max(anchorIdx, targetIdx);
  const fillChecked = selectedIds.has(anchorId!);
  const next = new Set(selectedIds);

  for (let i = start; i <= end; i++) {
    const id = orderedVisibleIds[i];
    if (fillChecked) {
      next.add(id);
    } else {
      next.delete(id);
    }
  }

  return {
    selectedIds: next,
    anchorId: next.size === 0 ? null : anchorId,
  };
}

/**
 * Toggles selection of all messages currently visible on the active page.
 * Guards against vacuous `[].every(...) === true` when `orderedVisibleIds` is empty.
 */
export function toggleSelectAllVisible(
  orderedVisibleIds: readonly string[],
  selectedIds: ReadonlySet<string>
): BulkSelectionState {
  if (orderedVisibleIds.length === 0) {
    return { selectedIds: new Set<string>(), anchorId: null };
  }

  const allVisibleSelected = orderedVisibleIds.every((id) =>
    selectedIds.has(id)
  );
  if (allVisibleSelected) {
    return { selectedIds: new Set<string>(), anchorId: null };
  }

  const next = new Set(orderedVisibleIds);
  return {
    selectedIds: next,
    anchorId: orderedVisibleIds[0] ?? null,
  };
}

/**
 * Computes visible-page select-all tri-state flags cleanly (safe on empty lists).
 */
export function getVisibleSelectionSummary(
  orderedVisibleIds: readonly string[],
  selectedIds: ReadonlySet<string>
): {
  selectedVisibleCount: number;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
} {
  if (orderedVisibleIds.length === 0 || selectedIds.size === 0) {
    return {
      selectedVisibleCount: 0,
      allVisibleSelected: false,
      someVisibleSelected: false,
    };
  }

  let selectedVisibleCount = 0;
  for (const id of orderedVisibleIds) {
    if (selectedIds.has(id)) selectedVisibleCount++;
  }

  const allVisibleSelected =
    selectedVisibleCount === orderedVisibleIds.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && !allVisibleSelected;

  return {
    selectedVisibleCount,
    allVisibleSelected,
    someVisibleSelected,
  };
}

/**
 * Reconciles selection against the current visible message IDs, pruning removed or
 * filtered-out rows and clearing stale anchors.
 * Returns the exact same `state` object reference when unchanged to prevent React effect loops.
 */
export function reconcileSelection(
  state: BulkSelectionState,
  orderedVisibleIds: readonly string[]
): BulkSelectionState {
  if (state.selectedIds.size === 0 && state.anchorId === null) {
    return state;
  }

  const visibleSet = new Set(orderedVisibleIds);
  let changed = false;
  const nextSelected = new Set<string>();

  for (const id of state.selectedIds) {
    if (visibleSet.has(id)) {
      nextSelected.add(id);
    } else {
      changed = true;
    }
  }

  const nextAnchor =
    nextSelected.size === 0
      ? null
      : state.anchorId && visibleSet.has(state.anchorId)
        ? state.anchorId
        : null;

  if (!changed && nextAnchor === state.anchorId) {
    return state;
  }

  return {
    selectedIds: nextSelected,
    anchorId: nextAnchor,
  };
}

/**
 * Splits a list of message IDs into sequential bounded chunks of at most `maxChunkSize`.
 */
export function chunkMessageIds(
  ids: readonly string[],
  maxChunkSize: number
): string[][] {
  const safeSize = Math.max(1, Math.floor(maxChunkSize));
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += safeSize) {
    chunks.push(ids.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * Derives folder-safe eligible ID partitions for the currently selected visible messages.
 * Handles mixed folders (`starred`, custom `label`) without sending Sent/Spam/Trash rows
 * to archive or unarchive mutations.
 */
export function computeBulkSelectionActions<T extends BulkSelectableMessage>(
  selectedMessages: readonly T[]
): {
  allIds: string[];
  archivableIds: string[];
  archivedIds: string[];
  unreadIds: string[];
  readIds: string[];
  trashedIds: string[];
  nonTrashedIds: string[];
} {
  const allIds: string[] = [];
  const archivableIds: string[] = [];
  const archivedIds: string[] = [];
  const unreadIds: string[] = [];
  const readIds: string[] = [];
  const trashedIds: string[] = [];
  const nonTrashedIds: string[] = [];

  for (const msg of selectedMessages) {
    allIds.push(msg._id);
    if (msg.isRead) {
      readIds.push(msg._id);
    } else {
      unreadIds.push(msg._id);
    }
    if (msg.isTrashed) {
      trashedIds.push(msg._id);
    } else {
      nonTrashedIds.push(msg._id);
      if (msg.isArchived) {
        archivedIds.push(msg._id);
      } else if (!msg.isSent && !msg.isSpam) {
        archivableIds.push(msg._id);
      }
    }
  }

  return {
    allIds,
    archivableIds,
    archivedIds,
    unreadIds,
    readIds,
    trashedIds,
    nonTrashedIds,
  };
}

/**
 * Computes tri-state (`"all" | "some" | "none"`) coverage for each label across a set of messages.
 */
export function computeBulkLabelStates(
  messages: ReadonlyArray<{ labelIds?: readonly string[] }>,
  labelIds: readonly string[]
): Map<string, BulkLabelStateEntry> {
  const totalCount = messages.length;
  const counts = new Map<string, number>();

  for (const msg of messages) {
    if (!msg.labelIds || msg.labelIds.length === 0) continue;
    const uniqueOnMsg = new Set(msg.labelIds);
    for (const lblId of uniqueOnMsg) {
      counts.set(lblId, (counts.get(lblId) ?? 0) + 1);
    }
  }

  const result = new Map<string, BulkLabelStateEntry>();
  for (const labelId of labelIds) {
    const appliedCount = counts.get(labelId) ?? 0;
    const state: BulkLabelTriState =
      totalCount > 0 && appliedCount === totalCount
        ? "all"
        : appliedCount > 0
          ? "some"
          : "none";
    result.set(labelId, { state, appliedCount, totalCount });
  }
  return result;
}

export interface SequentialBulkChunkResult {
  succeededIds: string[];
  skippedMissingIds: string[];
  remainingIds: string[];
  cancelled: boolean;
  error: unknown | null;
}

/**
 * Executes a bulk mutation strictly sequentially in bounded chunks (`<= maxChunkSize`).
 * - Stops immediately if `isCancelled()` flips true (e.g. mailbox/folder switch or unmount).
 * - Optionally filters each pending chunk against `getLiveIds()` right before dispatch
 *   so concurrently deleted rows on shared mailboxes are skipped instead of crashing chunk N.
 * - Skips invoking `runChunk` if filtering leaves a chunk empty (`[]`).
 * - Invokes `onChunkSucceeded(chunkIds)` immediately after each chunk succeeds so callers
 *   can prune succeeded IDs and preserve only unprocessed/failed IDs on partial failure.
 */
export async function runSequentialBulkChunks(params: {
  ids: readonly string[];
  maxChunkSize: number;
  runChunk: (chunkIds: string[]) => Promise<unknown>;
  isCancelled?: () => boolean;
  getLiveIds?: () => ReadonlySet<string> | null;
  onChunkSucceeded?: (chunkIds: string[]) => void;
}): Promise<SequentialBulkChunkResult> {
  const uniqueIds = Array.from(new Set(params.ids));
  const chunks = chunkMessageIds(uniqueIds, params.maxChunkSize);
  const succeededIds: string[] = [];
  const skippedMissingIds: string[] = [];

  for (let i = 0; i < chunks.length; i++) {
    if (params.isCancelled?.()) {
      const remaining = chunks.slice(i).flat();
      return {
        succeededIds,
        skippedMissingIds,
        remainingIds: remaining,
        cancelled: true,
        error: null,
      };
    }

    let chunk = chunks[i];
    const liveSet = params.getLiveIds?.();
    if (liveSet) {
      const present: string[] = [];
      for (const id of chunk) {
        if (liveSet.has(id)) {
          present.push(id);
        } else {
          skippedMissingIds.push(id);
        }
      }
      chunk = present;
    }

    if (chunk.length === 0) {
      continue;
    }

    try {
      await params.runChunk(chunk);
    } catch (error: unknown) {
      const remaining = [...chunk, ...chunks.slice(i + 1).flat()];
      return {
        succeededIds,
        skippedMissingIds,
        remainingIds: remaining,
        cancelled: Boolean(params.isCancelled?.()),
        error,
      };
    }

    if (params.isCancelled?.()) {
      succeededIds.push(...chunk);
      return {
        succeededIds,
        skippedMissingIds,
        remainingIds: chunks.slice(i + 1).flat(),
        cancelled: true,
        error: null,
      };
    }

    succeededIds.push(...chunk);
    params.onChunkSucceeded?.(chunk);
  }

  return {
    succeededIds,
    skippedMissingIds,
    remainingIds: [],
    cancelled: false,
    error: null,
  };
}
