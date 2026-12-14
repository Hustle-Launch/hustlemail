/**
 * Pure, testable keyboard-first triage shortcut matcher, input/modal/IME guards,
 * and structured shortcut registry shared by `useKeyboardShortcuts` and `ShortcutHelpDialog`.
 */

export interface ShortcutDefinition {
  /** The key to listen for (case-insensitive). */
  key: string;
  /** Handler function to call when shortcut is triggered. */
  handler: () => void;
  /** Whether Ctrl key must be pressed. */
  ctrl?: boolean;
  /** Whether Meta/Cmd key must be pressed. */
  meta?: boolean;
  /** Whether Shift key must be pressed (omit for shifted punctuation like '#' or '?'). */
  shift?: boolean;
  /** Whether Alt/Option key must be pressed. */
  alt?: boolean;
  /** Whether to prevent default browser behavior (default: true). */
  preventDefault?: boolean;
  /** Whether key auto-repeat should continue triggering (default: false; enabled for j/k). */
  allowRepeat?: boolean;
  /** Allow this shortcut even while a matching overlay selector is open (e.g. '?' toggle). */
  allowWhenOnlySelectorOpen?: string;
}

export interface ShortcutHelpItem {
  keys: string[];
  description: string;
}

export interface ShortcutHelpGroup {
  heading: string;
  items: ShortcutHelpItem[];
}

export const MAIL_SHORTCUT_GROUPS: readonly ShortcutHelpGroup[] = [
  {
    heading: "Navigation",
    items: [
      { keys: ["J"], description: "Next message" },
      { keys: ["K"], description: "Previous message" },
      { keys: ["Enter", "O"], description: "Open focused message" },
      { keys: ["/"], description: "Search mail" },
      { keys: ["⌘K"], description: "Open command menu" },
    ],
  },
  {
    heading: "Triage & Actions",
    items: [
      { keys: ["E"], description: "Archive or move back to Inbox" },
      { keys: ["L"], description: "Apply or remove labels" },
      { keys: ["S"], description: "Star or unstar message" },
      { keys: ["R"], description: "Reply to message" },
      { keys: ["U"], description: "Toggle read / unread" },
      { keys: ["#"], description: "Move to Trash (or delete in Trash)" },
      { keys: ["C"], description: "Compose new message" },
    ],
  },
  {
    heading: "Help & Dialogs",
    items: [
      { keys: ["?"], description: "Show or hide keyboard shortcuts" },
      { keys: ["Esc"], description: "Close open dialog or menu" },
    ],
  },
];

export const INTERACTIVE_TARGET_SELECTOR =
  'a, button, summary, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"]';

export const EDITABLE_ROLE_SELECTOR =
  '[contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';

export const OPEN_OVERLAY_SELECTOR =
  '[role="dialog"]:not([data-state="closed"]):not([hidden]), [role="alertdialog"]:not([data-state="closed"]):not([hidden]), [aria-modal="true"]:not([data-state="closed"]):not([hidden]), [role="menu"]:not([data-state="closed"]):not([hidden]), [role="listbox"]:not([data-state="closed"]):not([hidden])';

export interface ElementLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface DocumentLike {
  querySelectorAll?: (selector: string) => ArrayLike<{
    matches?: (selector: string) => boolean;
  }>;
  querySelector?: (selector: string) => unknown;
}

export interface KeyboardEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  defaultPrevented?: boolean;
  target?: ElementLike | null;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const EDITABLE_ROLES = new Set([
  "textbox",
  "searchbox",
  "combobox",
  "spinbutton",
]);

/**
 * Returns `true` when focus is inside any native or ARIA editable control
 * so single-key shortcuts never fire while typing.
 */
export function isEditableTarget(target: ElementLike | null | undefined): boolean {
  if (!target) return false;
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  if (EDITABLE_TAGS.has(tag)) return true;
  if (target.isContentEditable) return true;
  const role = target.getAttribute?.("role")?.toLowerCase();
  if (role && EDITABLE_ROLES.has(role)) return true;
  if (target.closest?.(EDITABLE_ROLE_SELECTOR)) return true;
  return false;
}

/**
 * Returns `true` when any dialog, alertdialog, modal, menu, or listbox is currently open,
 * unless `allowOnlySelector` is supplied and every open overlay matches that selector.
 */
export function hasBlockingOverlay(
  doc: DocumentLike | null | undefined,
  allowOnlySelector?: string
): boolean {
  if (!doc) return false;
  if (typeof doc.querySelectorAll === "function") {
    const overlays = doc.querySelectorAll(OPEN_OVERLAY_SELECTOR);
    if (overlays.length === 0) return false;
    if (!allowOnlySelector) return true;
    for (let i = 0; i < overlays.length; i++) {
      const node = overlays[i];
      if (!node?.matches?.(allowOnlySelector)) {
        return true;
      }
    }
    return false;
  }
  if (typeof doc.querySelector === "function") {
    return Boolean(doc.querySelector(OPEN_OVERLAY_SELECTOR));
  }
  return false;
}

/**
 * Pure event-level guard shared by `useKeyboardShortcuts` and unit tests.
 */
export function shouldIgnoreShortcutEvent(
  event: KeyboardEventLike,
  doc?: DocumentLike | null
): {
  ignoreAll: boolean;
  hasOverlay: boolean;
} {
  if (event.defaultPrevented) {
    return { ignoreAll: true, hasOverlay: false };
  }
  if (event.isComposing || event.key === "Process" || event.keyCode === 229) {
    return { ignoreAll: true, hasOverlay: false };
  }

  const target = event.target ?? null;
  if (isEditableTarget(target)) {
    if (event.key !== "Escape") {
      return { ignoreAll: true, hasOverlay: false };
    }
  }

  // Never hijack Enter or Space on focused interactive controls
  if (
    (event.key === "Enter" || event.key === " ") &&
    target?.closest?.(INTERACTIVE_TARGET_SELECTOR)
  ) {
    return { ignoreAll: true, hasOverlay: false };
  }

  const hasOverlay =
    event.key !== "Escape" ? hasBlockingOverlay(doc) : false;

  return { ignoreAll: false, hasOverlay };
}

/**
 * Pure shortcut matcher:
 * - Blocks `event.repeat` unless `shortcut.allowRepeat === true` (prevents burst deletes/archives).
 * - Handles shifted punctuation (`#`, `?`, `/`) and macOS UK `Option+3` (`#`) naturally.
 * - Never intercepts Cmd/Ctrl chords unless explicitly requested on the shortcut.
 */
export function matchesShortcut(
  event: KeyboardEventLike,
  shortcut: Omit<ShortcutDefinition, "handler">,
  doc?: DocumentLike | null
): boolean {
  const guard = shouldIgnoreShortcutEvent(event, doc);
  if (guard.ignoreAll) return false;

  if (guard.hasOverlay) {
    if (
      !shortcut.allowWhenOnlySelectorOpen ||
      hasBlockingOverlay(doc, shortcut.allowWhenOnlySelectorOpen)
    ) {
      return false;
    }
  }

  if (event.repeat && !shortcut.allowRepeat) {
    return false;
  }

  const keyMatch = event.key.toLowerCase() === shortcut.key.toLowerCase();
  if (!keyMatch) return false;

  const ctrlKey = Boolean(event.ctrlKey);
  const metaKey = Boolean(event.metaKey);
  const shiftKey = Boolean(event.shiftKey);
  const altKey = Boolean(event.altKey);

  const ctrlMatch = shortcut.ctrl ? ctrlKey : !ctrlKey;
  const metaMatch = shortcut.meta ? metaKey : !metaKey;
  if (!ctrlMatch || !metaMatch) return false;

  const isSymbolKey =
    shortcut.key.length === 1 && !/[a-zA-Z0-9]/.test(shortcut.key);

  const shiftMatch =
    typeof shortcut.shift === "boolean"
      ? shortcut.shift
        ? shiftKey
        : !shiftKey
      : isSymbolKey
        ? true
        : !shiftKey;

  // Allow macOS UK Option+3 ('#') and similar alt-produced symbols when alt is not explicitly constrained
  const altMatch =
    typeof shortcut.alt === "boolean"
      ? shortcut.alt
        ? altKey
        : !altKey
      : isSymbolKey
        ? true
        : !altKey;

  return shiftMatch && altMatch;
}
