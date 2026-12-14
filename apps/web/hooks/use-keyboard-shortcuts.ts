/**
 * Accessible hooks for keyboard-first triage shortcut handling in Web Mail.
 * Delegates guard/matching logic to pure `apps/web/lib/shortcuts.ts` so every
 * input/ARIA/IME/overlay/repeat edge case is unit-tested cleanly.
 */

"use client";

import { useEffect, useCallback } from "react";
import {
  matchesShortcut,
  type ShortcutDefinition,
} from "@/lib/shortcuts";

export type Shortcut = ShortcutDefinition;

export function useKeyboardShortcuts(shortcuts: Shortcut[]) {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (shortcuts.length === 0) return;

      const target =
        event.target instanceof HTMLElement ? event.target : null;

      const eventLike = {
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
      };

      const doc = typeof document !== "undefined" ? document : null;

      for (const shortcut of shortcuts) {
        if (matchesShortcut(eventLike, shortcut, doc)) {
          if (shortcut.preventDefault !== false) {
            event.preventDefault();
          }
          shortcut.handler();
          return;
        }
      }
    },
    [shortcuts]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}

export interface MailShortcutHandlers {
  onNavigateUp?: () => void;
  onNavigateDown?: () => void;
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
  if (onNavigateDown) {
    shortcuts.push({ key: "j", handler: onNavigateDown, allowRepeat: true });
  }
  if (onNavigateUp) {
    shortcuts.push({ key: "k", handler: onNavigateUp, allowRepeat: true });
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
