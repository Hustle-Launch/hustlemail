/**
 * Accessible hooks for keyboard shortcut handling in the mail interface.
 * Ignores text inputs, selects, contenteditable descendants, open modal dialogs/menus,
 * and never hijacks Enter/Space on focused interactive controls.
 */

"use client";

import { useEffect, useCallback } from "react";

type ShortcutHandler = () => void;

interface Shortcut {
  /** The key to listen for (case-insensitive). */
  key: string;
  /** Handler function to call when shortcut is triggered. */
  handler: ShortcutHandler;
  /** Whether Ctrl key must be pressed. */
  ctrl?: boolean;
  /** Whether Meta/Cmd key must be pressed. */
  meta?: boolean;
  /** Whether Shift key must be pressed (omit for punctuation keys like '#' or '/'). */
  shift?: boolean;
  /** Whether Alt key must be pressed. */
  alt?: boolean;
  /** Whether to prevent default browser behavior (default: true). */
  preventDefault?: boolean;
}

const INTERACTIVE_TARGET_SELECTOR =
  'a, button, summary, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"]';

function isEditableElement(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(target.closest?.('[contenteditable="true"], [contenteditable=""]'));
}

function hasOpenModalOrMenu(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(
      '[role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]'
    )
  );
}

export function useKeyboardShortcuts(shortcuts: Shortcut[]) {
  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (shortcuts.length === 0) return;

      const target =
        event.target instanceof HTMLElement ? event.target : null;

      if (isEditableElement(target)) {
        if (event.key !== "Escape") return;
      }

      if (event.key !== "Escape" && hasOpenModalOrMenu()) {
        return;
      }

      // Never hijack Enter or Space when focus is on an interactive control
      if (
        (event.key === "Enter" || event.key === " ") &&
        target?.closest?.(INTERACTIVE_TARGET_SELECTOR)
      ) {
        return;
      }

      for (const shortcut of shortcuts) {
        const keyMatch = event.key.toLowerCase() === shortcut.key.toLowerCase();
        const ctrlMatch = shortcut.ctrl ? event.ctrlKey : !event.ctrlKey;
        const metaMatch = shortcut.meta ? event.metaKey : !event.metaKey;
        const altMatch = shortcut.alt ? event.altKey : !event.altKey;
        // For shifted punctuation (e.g. '#' produced via Shift+3), allow shiftKey naturally
        // unless shortcut.shift is explicitly specified as a boolean.
        const isShiftedSymbol =
          shortcut.key.length === 1 && !/[a-zA-Z0-9]/.test(shortcut.key);
        const shiftMatch =
          typeof shortcut.shift === "boolean"
            ? shortcut.shift
              ? event.shiftKey
              : !event.shiftKey
            : isShiftedSymbol
              ? true
              : !event.shiftKey;

        if (keyMatch && ctrlMatch && metaMatch && shiftMatch && altMatch) {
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

interface MailShortcutHandlers {
  onNavigateUp?: () => void;
  onNavigateDown?: () => void;
  onArchive?: () => void;
  onReply?: () => void;
  onCompose?: () => void;
  onSearch?: () => void;
  onStar?: () => void;
  onDelete?: () => void;
  onMarkRead?: () => void;
  onOpen?: () => void;
}

export function useMailShortcuts({
  onNavigateUp,
  onNavigateDown,
  onArchive,
  onReply,
  onCompose,
  onSearch,
  onStar,
  onDelete,
  onMarkRead,
  onOpen,
}: MailShortcutHandlers) {
  const shortcuts: Shortcut[] = [];
  if (onNavigateDown) shortcuts.push({ key: "j", handler: onNavigateDown });
  if (onNavigateUp) shortcuts.push({ key: "k", handler: onNavigateUp });
  if (onArchive) shortcuts.push({ key: "e", handler: onArchive });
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

  useKeyboardShortcuts(shortcuts);
}
