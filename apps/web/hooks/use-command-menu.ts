/**
 * Hook for managing the command menu (⌘+K / Ctrl+K palette) state.
 * Case-insensitive, respects Shift/Alt modifiers, and refuses to open on top
 * of other open modals/dialogs (such as permanent-delete confirmations or the
 * mobile drawer) while still allowing ⌘+K to close itself.
 */

"use client";

import { useState, useEffect } from "react";

function hasOtherBlockingDialogOpen(): boolean {
  if (typeof document === "undefined") return false;
  const dialogs = document.querySelectorAll(
    '[role="dialog"], [role="alertdialog"]'
  );
  for (const el of Array.from(dialogs)) {
    if (el.getAttribute("data-command-menu") === "true") continue;
    return true;
  }
  return false;
}

export function useCommandMenu() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === "k" &&
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey
      ) {
        if (!open && hasOtherBlockingDialogOpen()) {
          return;
        }
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open]);

  return { open, setOpen };
}
