/**
 * Accessible hooks for keyboard-first triage & two-key go-to chord handling in Web Mail.
 * Uses a single shared module-level `ShortcutDispatcher` with stable mount-once slot
 * registration so:
 * - Chords (`g i`, `g s`, `g l`) deterministically take precedence over single-key
 *   shortcuts (`s` star, `l` label) regardless of React mount/re-render order.
 * - Live Convex re-renders never tear down slots or cancel an armed `g` prefix.
 * - Window `blur` and document `visibilitychange` always clear stale pending chords.
 */

"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  createShortcutDispatcher,
  type ShortcutDefinition,
} from "@/lib/shortcuts";

export type Shortcut = ShortcutDefinition;

const sharedDispatcher = createShortcutDispatcher();
let attachedListeners = 0;

function onGlobalKeyDown(event: KeyboardEvent) {
  const target = event.target instanceof HTMLElement ? event.target : null;
  const doc = typeof document !== "undefined" ? document : null;

  const result = sharedDispatcher.handleKeyDown(
    {
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      repeat: event.repeat,
      isComposing: event.isComposing,
      keyCode: event.keyCode,
      defaultPrevented: event.defaultPrevented,
      target,
    },
    doc
  );

  if (result.handled && result.preventDefault) {
    event.preventDefault();
  }
}

function onGlobalBlurOrHide() {
  sharedDispatcher.clearPending();
}

function onVisibilityChange() {
  if (typeof document !== "undefined" && document.hidden) {
    sharedDispatcher.clearPending();
  }
}

function attachGlobalShortcutListeners() {
  if (typeof window === "undefined") return;
  if (attachedListeners === 0) {
    window.addEventListener("keydown", onGlobalKeyDown);
    window.addEventListener("blur", onGlobalBlurOrHide);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
  }
  attachedListeners++;
}

function detachGlobalShortcutListeners() {
  if (typeof window === "undefined") return;
  attachedListeners = Math.max(0, attachedListeners - 1);
  if (attachedListeners === 0) {
    window.removeEventListener("keydown", onGlobalKeyDown);
    window.removeEventListener("blur", onGlobalBlurOrHide);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    sharedDispatcher.clearPending();
  }
}

/**
 * Registers a stable shortcut slot once on mount and reads the latest `shortcuts`
 * array via ref so live updates never disrupt an armed two-key chord.
 */
export function useKeyboardShortcuts(shortcuts: Shortcut[]) {
  const shortcutsRef = useRef<Shortcut[]>(shortcuts);
  shortcutsRef.current = shortcuts;

  useEffect(() => {
    attachGlobalShortcutListeners();
    const unregister = sharedDispatcher.register({
      getShortcuts: () => shortcutsRef.current,
    });
    return () => {
      unregister();
      detachGlobalShortcutListeners();
    };
  }, []);
}

/**
 * Subscribes to the active two-key chord prefix (e.g. `"g"` while awaiting `i`/`s`/`l`),
 * returning `null` on SSR and when idle.
 */
export function usePendingShortcutChord(): string | null {
  return useSyncExternalStore(
    sharedDispatcher.subscribePending,
    sharedDispatcher.getPendingPrefix,
    () => null
  );
}

export interface MailShortcutHandlers {
  onNavigateUp?: () => void;
  onNavigateDown?: () => void;
  onToggleSelect?: () => void;
  onClearSelection?: () => void;
  onGoToInbox?: () => void;
  onGoToSent?: () => void;
  onGoToLabels?: () => void;
  onArchive?: () => void;
  onLabel?: () => void;
  onReply?: () => void;
  onCompose?: () => void;
  onSearch?: () => void;
  onStar?: () => void;
  onDelete?: () => void;
  onMarkRead?: () => void;
  onOpen?: () => void;
  onHelp?: () => void;
}

export function useMailShortcuts({
  onNavigateUp,
  onNavigateDown,
  onToggleSelect,
  onClearSelection,
  onGoToInbox,
  onGoToSent,
  onGoToLabels,
  onArchive,
  onLabel,
  onReply,
  onCompose,
  onSearch,
  onStar,
  onDelete,
  onMarkRead,
  onOpen,
  onHelp,
}: MailShortcutHandlers) {
  const shortcuts: Shortcut[] = [];
  if (onGoToInbox) {
    shortcuts.push({ sequence: ["g", "i"], handler: onGoToInbox });
  }
  if (onGoToSent) {
    shortcuts.push({ sequence: ["g", "s"], handler: onGoToSent });
  }
  if (onGoToLabels) {
    shortcuts.push({ sequence: ["g", "l"], handler: onGoToLabels });
  }
  if (onNavigateDown) {
    shortcuts.push({ key: "j", handler: onNavigateDown, allowRepeat: true });
  }
  if (onNavigateUp) {
    shortcuts.push({ key: "k", handler: onNavigateUp, allowRepeat: true });
  }
  if (onToggleSelect) {
    shortcuts.push({ key: "x", handler: onToggleSelect });
  }
  if (onClearSelection) {
    shortcuts.push({ key: "Escape", handler: onClearSelection });
  }
  if (onArchive) shortcuts.push({ key: "e", handler: onArchive });
  if (onLabel) shortcuts.push({ key: "l", handler: onLabel });
  if (onReply) shortcuts.push({ key: "r", handler: onReply });
  if (onCompose) shortcuts.push({ key: "c", handler: onCompose });
  if (onSearch) shortcuts.push({ key: "/", handler: onSearch });
  if (onStar) shortcuts.push({ key: "s", handler: onStar });
  if (onDelete) shortcuts.push({ key: "#", handler: onDelete });
  if (onMarkRead) shortcuts.push({ key: "u", handler: onMarkRead });
  if (onOpen) {
    shortcuts.push({ key: "Enter", handler: onOpen });
    shortcuts.push({ key: "o", handler: onOpen });
  }
  if (onHelp) {
    shortcuts.push({
      key: "?",
      handler: onHelp,
      allowWhenOnlySelectorOpen: '[data-shortcut-help="true"]',
    });
  }

  useKeyboardShortcuts(shortcuts);
}
