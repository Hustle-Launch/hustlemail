/**
 * Accessible keyboard-first "Go to Label" quick-switcher dialog triggered via `g l`.
 * - Composed directly from `<Dialog>` + `<DialogContent>` + `<Command>` (`cmdk`) WITHOUT
 *   `data-command-menu="true"` so `⌘K` never stacks `CommandMenu` on top of this dialog.
 * - Native WAI-ARIA combobox/listbox/option/aria-activedescendant/scrollIntoView via `cmdk`.
 * - Guards Enter during IME composition (`isComposing` / `keyCode === 229`), shows loading
 *   skeletons while labels hydrate, respects readonly mailboxes, defers Create Label dialog
 *   via `requestAnimationFrame`, and auto-closes if the active mailbox changes.
 */

"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, Lock, Plus, Tag } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useMailWorkspace } from "@/components/mail/mail-workspace-provider";
import { getLabelColorMeta } from "@/lib/labels";
import { buildMailRouteHref } from "@/lib/mail";
import { cn } from "@/lib/utils";

export function GoToLabelDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const {
    selectedMailboxId,
    isPro,
    isProLoading,
    isSelectedReadonly,
    labels,
    labelsLoading,
    openCreateLabelDialog,
  } = useMailWorkspace();

  // Close cleanly if active mailbox changes while open
  useEffect(() => {
    if (open) {
      onOpenChange(false);
    }
    // Only react to mailbox changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMailboxId]);

  const showProUpgrade = !isSelectedReadonly && !isProLoading && !isPro;
  const canCreateLabel = !isSelectedReadonly && (isPro || isProLoading);

  const handleSelectLabel = (labelId: string) => {
    onOpenChange(false);
    router.push(
      buildMailRouteHref(
        `/mail/label/${encodeURIComponent(labelId)}`,
        selectedMailboxId
      )
    );
  };

  const handleCreateLabel = () => {
    onOpenChange(false);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => openCreateLabelDialog());
    } else {
      openCreateLabelDialog();
    }
  };

  const handleUpgrade = () => {
    onOpenChange(false);
    router.push("/dashboard/billing");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="go-to-label-dialog"
        className="overflow-hidden p-0 shadow-lg max-w-md"
      >
        <DialogTitle className="sr-only">Go to label</DialogTitle>
        <DialogDescription className="sr-only">
          Search and jump to a custom label folder in the active mailbox.
        </DialogDescription>
        <Command
          label="Go to label"
          onKeyDown={(e) => {
            // Stop propagation without preventDefault() so Safari/Firefox can commit CJK IME candidates on Enter
            if (
              e.key === "Enter" &&
              (e.nativeEvent.isComposing || e.keyCode === 229)
            ) {
              e.stopPropagation();
            }
          }}
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-group]]:px-2 [&_[cmdk-input-wrapper]_svg]:h-4 [&_[cmdk-input-wrapper]_svg]:w-4 [&_[cmdk-input]]:h-11 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5"
        >
          <CommandInput placeholder="Go to label…" />
          <CommandList>
            {labelsLoading ? (
              <div
                aria-busy="true"
                className="p-4 space-y-2"
                data-testid="go-to-label-loading"
              >
                <div role="status" className="sr-only">
                  Loading labels…
                </div>
                <div className="h-7 rounded bg-muted/50 animate-pulse" />
                <div className="h-7 rounded bg-muted/50 animate-pulse" />
              </div>
            ) : labels.length === 0 ? (
              <div
                className="p-5 text-center space-y-2"
                data-testid="go-to-label-empty"
              >
                <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-muted">
                  <Tag
                    className="h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-sm font-medium text-foreground">
                  No custom labels yet
                </p>
                <p className="text-xs text-muted-foreground">
                  {isSelectedReadonly
                    ? "This mailbox is read-only and has no custom labels."
                    : showProUpgrade
                      ? "Upgrade to HustleMail Pro to create custom labels and organize your inbox."
                      : "Create a custom label to jump directly to labeled folders with G then L."}
                </p>
                {canCreateLabel && (
                  <CommandGroup>
                    <CommandItem
                      value="create custom label"
                      onSelect={handleCreateLabel}
                      className="justify-center mt-2"
                    >
                      <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Create custom label
                    </CommandItem>
                  </CommandGroup>
                )}
                {showProUpgrade && (
                  <CommandGroup>
                    <CommandItem
                      value="upgrade to hustlemail pro"
                      onSelect={handleUpgrade}
                      className="justify-center mt-2 text-indigo-300"
                    >
                      <Lock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Upgrade to HustleMail Pro
                    </CommandItem>
                  </CommandGroup>
                )}
              </div>
            ) : (
              <>
                <CommandEmpty>No matching labels found.</CommandEmpty>
                <CommandGroup heading="Custom Labels">
                  {labels.map((label) => {
                    const colorMeta = getLabelColorMeta(label.color);
                    const encodedPath = `/mail/label/${encodeURIComponent(label._id)}`;
                    const isCurrent =
                      pathname === encodedPath ||
                      pathname === `/mail/label/${label._id}`;
                    return (
                      <CommandItem
                        key={label._id}
                        value={`${label.name} ${label._id}`}
                        onSelect={() => handleSelectLabel(label._id)}
                      >
                        <span
                          className={cn(
                            "h-2.5 w-2.5 rounded-full shrink-0",
                            colorMeta.dotClass
                          )}
                          aria-hidden="true"
                        />
                        <span className="flex-1 truncate">{label.name}</span>
                        {isCurrent && (
                          <Check
                            className="h-4 w-4 text-primary shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
                {canCreateLabel && (
                  <CommandGroup heading="Actions">
                    <CommandItem
                      value="new create custom label"
                      onSelect={handleCreateLabel}
                    >
                      <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      Create new label…
                    </CommandItem>
                  </CommandGroup>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
