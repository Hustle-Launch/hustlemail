/**
 * Pure, testable keyboard-first triage shortcut matcher, two-key go-to chord engine
 * (`g i`, `g s`, `g l`), input/modal/IME/checkbox guards, and structured shortcut registry
 * shared by `useKeyboardShortcuts` and `ShortcutHelpDialog`.
 */

export const CHORD_TIMEOUT_MS = 1000;

interface BaseShortcutDefinition {
  /** Handler function to call when shortcut is triggered. */
  handler: () => void;
  /** Whether to prevent default browser behavior (default: true). */
  preventDefault?: boolean;
  /** Allow this shortcut even while a matching overlay selector is open (e.g. '?' toggle). */
  allowWhenOnlySelectorOpen?: string;
}

export interface SingleKeyShortcut extends BaseShortcutDefinition {
  /** The key to listen for (case-insensitive). */
  key: string;
  sequence?: never;
  /** Whether Ctrl key must be pressed. */
  ctrl?: boolean;
  /** Whether Meta/Cmd key must be pressed. */
  meta?: boolean;
  /** Whether Shift key must be pressed (omit for shifted punctuation like '#' or '?'). */
  shift?: boolean;
  /** Whether Alt/Option key must be pressed. */
  alt?: boolean;
  /** Whether key auto-repeat should continue triggering (default: false; enabled for j/k). */
  allowRepeat?: boolean;
}

export interface ChordShortcut extends BaseShortcutDefinition {
  /** Exact two-key chord sequence (case-insensitive, e.g. ["g", "i"]). */
  sequence: readonly [string, string];
  key?: never;
}

export type ShortcutDefinition = SingleKeyShortcut | ChordShortcut;

export interface ShortcutHelpItem {
  keys: string[];
  /** Controls how multiple keys are displayed: "or" renders `/`, "then" renders `then`. */
  separator?: "or" | "then";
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
      { keys: ["Enter", "O"], separator: "or", description: "Open focused message" },
      { keys: ["G", "I"], separator: "then", description: "Go to Inbox" },
      { keys: ["G", "S"], separator: "then", description: "Go to Sent" },
      { keys: ["G", "L"], separator: "then", description: "Go to Labels" },
      { keys: ["/"], description: "Search mail" },
      { keys: ["⌘K"], description: "Open command menu" },
    ],
  },
  {
    heading: "Triage & Actions",
    items: [
      { keys: ["X"], description: "Select or deselect message" },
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
      { keys: ["Esc"], description: "Close open dialog, menu, or clear selection" },
    ],
  },
];

export const INTERACTIVE_TARGET_SELECTOR =
  'a, button, summary, input[type="checkbox"], input[type="radio"], input[type="button"], input[type="submit"], input[type="reset"], input[type="image"], [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"]';

export const EDITABLE_ROLE_SELECTOR =
  '[contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]';

export const OPEN_OVERLAY_SELECTOR =
  '[role="dialog"]:not([data-state="closed"]):not([hidden]), [role="alertdialog"]:not([data-state="closed"]):not([hidden]), [aria-modal="true"]:not([data-state="closed"]):not([hidden]), [role="menu"]:not([data-state="closed"]):not([hidden]), [role="listbox"]:not([data-state="closed"]):not([hidden])';

export interface ElementLike {
  tagName?: string;
  type?: string;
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

const ALWAYS_EDITABLE_TAGS = new Set(["TEXTAREA", "SELECT"]);
const NON_TEXT_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "image",
]);
const EDITABLE_ROLES = new Set([
  "textbox",
  "searchbox",
  "combobox",
  "spinbutton",
]);
const MODIFIER_KEYS = new Set([
  "Shift",
  "Control",
  "Meta",
  "Alt",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "ScrollLock",
]);

function isChordShortcut<T extends { sequence?: readonly [string, string] }>(
  shortcut: T
): shortcut is Extract<T, { sequence: readonly [string, string] }> {
  return Array.isArray(shortcut.sequence);
}

/**
 * Returns `true` when focus is inside any text-editable native or ARIA control
 * so single-key shortcuts and go-to chords never fire while typing.
 * Non-text `<input>` controls (checkbox/radio/button/submit/reset/image) fall through
 * to `isContentEditable` / ARIA checks so clicking a row checkbox still permits `e`/`#`/`l`/`x`/`g i`.
 */
export function isEditableTarget(target: ElementLike | null | undefined): boolean {
  if (!target) return false;
  const tag = typeof target.tagName === "string" ? target.tagName.toUpperCase() : "";
  if (ALWAYS_EDITABLE_TAGS.has(tag)) return true;
  if (tag === "INPUT") {
    const rawType =
      typeof target.type === "string" && target.type.trim().length > 0
        ? target.type
        : target.getAttribute?.("type") ?? "";
    const normalizedType = rawType.trim().toLowerCase();
    if (!normalizedType || !NON_TEXT_INPUT_TYPES.has(normalizedType)) {
      return true;
    }
  }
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
 * Returns `true` when an event represents active IME or dead-key composition.
 */
export function isImeComposingEvent(event: KeyboardEventLike): boolean {
  return Boolean(
    event.isComposing ||
      event.key === "Process" ||
      event.key === "Dead" ||
      event.keyCode === 229
  );
}

/**
 * Pure event-level guard shared by `useKeyboardShortcuts`, `createShortcutDispatcher`, and unit tests.
 * Enforces editable-target and overlay checks uniformly (including for `Escape` so app-level
 * Escape handlers never wipe selection while closing a Radix Dialog, DropdownMenu, or input).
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
  if (isImeComposingEvent(event)) {
    return { ignoreAll: true, hasOverlay: false };
  }

  const target = event.target ?? null;
  if (isEditableTarget(target)) {
    return { ignoreAll: true, hasOverlay: false };
  }

  // Never hijack Enter or Space on focused interactive controls (links, buttons, checkboxes, radios, switches)
  if (
    (event.key === "Enter" || event.key === " ") &&
    target?.closest?.(INTERACTIVE_TARGET_SELECTOR)
  ) {
    return { ignoreAll: true, hasOverlay: false };
  }

  const hasOverlay = hasBlockingOverlay(doc);
  return { ignoreAll: false, hasOverlay };
}

/**
 * Pure single-key shortcut matcher:
 * - Blocks `event.repeat` unless `shortcut.allowRepeat === true` (prevents burst deletes/archives).
 * - Handles shifted punctuation (`#`, `?`, `/`) and macOS UK `Option+3` (`#`) naturally.
 * - Never intercepts Cmd/Ctrl chords unless explicitly requested on the shortcut.
 * - Never matches two-key `ChordShortcut` entries directly.
 */
export function matchesShortcut(
  event: KeyboardEventLike,
  shortcut: Omit<SingleKeyShortcut, "handler"> | Omit<ChordShortcut, "handler">,
  doc?: DocumentLike | null
): boolean {
  if (isChordShortcut(shortcut)) return false;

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

export interface ShortcutSlot {
  getShortcuts: () => readonly ShortcutDefinition[];
}

export interface DispatchEventResult {
  handled: boolean;
  preventDefault: boolean;
  pendingPrefix: string | null;
}

export interface ShortcutDispatcher {
  register: (slot: ShortcutSlot) => () => void;
  getPendingPrefix: () => string | null;
  subscribePending: (listener: () => void) => () => void;
  clearPending: () => void;
  handleKeyDown: (
    event: KeyboardEventLike,
    doc?: DocumentLike | null
  ) => DispatchEventResult;
  slotCount: () => number;
}

/**
 * Pure, deterministic shared shortcut & two-key chord dispatcher.
 * Guarantees chord completions (e.g. `g s`, `g l`) ALWAYS take precedence over single-key
 * shortcuts (`s` star, `l` label) across separate mounted components regardless of React render order.
 */
export function createShortcutDispatcher(options?: {
  nowMs?: () => number;
  timeoutMs?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): ShortcutDispatcher {
  const nowFn = options?.nowMs ?? (() => Date.now());
  const timeoutMs = options?.timeoutMs ?? CHORD_TIMEOUT_MS;
  const setTimerFn =
    options?.setTimer ?? ((fn, ms) => globalThis.setTimeout(fn, ms));
  const clearTimerFn =
    options?.clearTimer ?? ((id) => globalThis.clearTimeout(id));

  const slots = new Set<ShortcutSlot>();
  const pendingListeners = new Set<() => void>();

  let pending: { key: string; expiresAt: number } | null = null;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const notifyPending = () => {
    for (const listener of pendingListeners) {
      listener();
    }
  };

  const clearPending = () => {
    const hadPending = pending !== null;
    if (timerId !== null) {
      clearTimerFn(timerId);
      timerId = null;
    }
    pending = null;
    if (hadPending) {
      notifyPending();
    }
  };

  const armPending = (prefixKey: string, now: number) => {
    if (timerId !== null) {
      clearTimerFn(timerId);
      timerId = null;
    }
    const normalized = prefixKey.toLowerCase();
    const prevKey = pending?.key ?? null;
    pending = { key: normalized, expiresAt: now + timeoutMs };
    timerId = setTimerFn(() => {
      timerId = null;
      if (pending !== null) {
        pending = null;
        notifyPending();
      }
    }, timeoutMs);
    if (prevKey !== normalized) {
      notifyPending();
    }
  };

  const getAllActiveShortcuts = (): ShortcutDefinition[] => {
    const all: ShortcutDefinition[] = [];
    for (const slot of slots) {
      const list = slot.getShortcuts();
      for (let i = 0; i < list.length; i++) {
        all.push(list[i]);
      }
    }
    return all;
  };

  const isOverlayAllowed = (
    hasOverlay: boolean,
    allowSelector: string | undefined,
    doc: DocumentLike | null | undefined
  ): boolean => {
    if (!hasOverlay) return true;
    if (!allowSelector) return false;
    return !hasBlockingOverlay(doc, allowSelector);
  };

  const handleKeyDown = (
    event: KeyboardEventLike,
    doc?: DocumentLike | null
  ): DispatchEventResult => {
    const now = nowFn();

    // Synchronously expire stale pending chord before evaluating event
    if (pending && now > pending.expiresAt) {
      clearPending();
    }

    // Pure modifier keydowns do not cancel an armed chord prefix
    if (MODIFIER_KEYS.has(event.key)) {
      return {
        handled: false,
        preventDefault: false,
        pendingPrefix: pending?.key ?? null,
      };
    }

    const guard = shouldIgnoreShortcutEvent(event, doc);
    if (guard.ignoreAll) {
      clearPending();
      return { handled: false, preventDefault: false, pendingPrefix: null };
    }

    const allShortcuts = getAllActiveShortcuts();
    if (allShortcuts.length === 0) {
      clearPending();
      return { handled: false, preventDefault: false, pendingPrefix: null };
    }

    const lowerKey = event.key.toLowerCase();
    const hasModifier = Boolean(
      event.ctrlKey || event.metaKey || event.altKey
    );

    // If a blocking overlay opened while a chord prefix was armed, clear the stale prefix
    // BEFORE Phase 1 so Escape never gets preventDefault()-swallowed and allowWhenOnlySelectorOpen
    // shortcuts (like '?' closing ShortcutHelpDialog) still reach Phase 3 cleanly.
    if (guard.hasOverlay && pending) {
      clearPending();
    }

    // Phase 1: If a chord prefix is currently armed, evaluate chord completions FIRST across ALL slots
    if (pending) {
      if (event.key === "Escape") {
        clearPending();
        return { handled: true, preventDefault: true, pendingPrefix: null };
      }

      if (hasModifier) {
        clearPending();
        return { handled: false, preventDefault: false, pendingPrefix: null };
      }

      if (event.repeat) {
        return {
          handled: false,
          preventDefault: false,
          pendingPrefix: pending.key,
        };
      }

      if (!event.shiftKey) {
        for (const shortcut of allShortcuts) {
          if (!isChordShortcut(shortcut)) continue;
          if (
            shortcut.sequence[0].toLowerCase() === pending.key &&
            shortcut.sequence[1].toLowerCase() === lowerKey &&
            isOverlayAllowed(
              guard.hasOverlay,
              shortcut.allowWhenOnlySelectorOpen,
              doc
            )
          ) {
            clearPending();
            shortcut.handler();
            return {
              handled: true,
              preventDefault: shortcut.preventDefault !== false,
              pendingPrefix: null,
            };
          }
        }
      }

      // Unmatched second key: cancel the chord cleanly without preventDefault() (so Tab etc. still work)
      // and without falling through to potentially destructive single-key shortcuts.
      clearPending();
      return { handled: false, preventDefault: false, pendingPrefix: null };
    }

    // Phase 2: No armed prefix -> check if this plain non-repeat key starts any registered chord
    if (!hasModifier && !event.shiftKey && !event.repeat && !guard.hasOverlay) {
      const hasMatchingPrefix = allShortcuts.some(
        (shortcut) =>
          isChordShortcut(shortcut) &&
          shortcut.sequence[0].toLowerCase() === lowerKey &&
          isOverlayAllowed(
            guard.hasOverlay,
            shortcut.allowWhenOnlySelectorOpen,
            doc
          )
      );
      if (hasMatchingPrefix) {
        armPending(lowerKey, now);
        return {
          handled: true,
          preventDefault: true,
          pendingPrefix: lowerKey,
        };
      }
    }

    // Phase 3: Evaluate single-key shortcuts across registered slots
    for (const shortcut of allShortcuts) {
      if (isChordShortcut(shortcut)) continue;
      if (matchesShortcut(event, shortcut, doc)) {
        shortcut.handler();
        return {
          handled: true,
          preventDefault: shortcut.preventDefault !== false,
          pendingPrefix: null,
        };
      }
    }

    return { handled: false, preventDefault: false, pendingPrefix: null };
  };

  return {
    register: (slot: ShortcutSlot) => {
      slots.add(slot);
      return () => {
        slots.delete(slot);
        if (slots.size === 0) {
          clearPending();
        }
      };
    },
    getPendingPrefix: () => pending?.key ?? null,
    subscribePending: (listener: () => void) => {
      pendingListeners.add(listener);
      return () => {
        pendingListeners.delete(listener);
      };
    },
    clearPending,
    handleKeyDown,
    slotCount: () => slots.size,
  };
}
