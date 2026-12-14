/**
 * Accessible `?` keyboard shortcut help dialog mounted once in `MailLayoutShell`.
 * Tagged with `data-shortcut-help="true"` so pressing `?` again cleanly toggles it closed.
 */

"use client";

import React from "react";
import { Keyboard } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MAIL_SHORTCUT_GROUPS } from "@/lib/shortcuts";

export function ShortcutHelpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-shortcut-help="true"
        data-testid="shortcut-help-dialog"
        className="max-w-lg max-h-[85vh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-indigo-400" aria-hidden="true" />
            Keyboard shortcuts
          </DialogTitle>
          <DialogDescription>
            Fast keyboard-first triage across folders, labels, and messages.
            Shortcuts pause automatically while typing in inputs or when a menu
            or dialog is open.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 pt-2">
          {MAIL_SHORTCUT_GROUPS.map((group) => (
            <section key={group.heading} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group.heading}
              </h3>
              <dl className="divide-y divide-border rounded-lg border border-border bg-muted/20">
                {group.items.map((item) => (
                  <div
                    key={item.description}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <dt className="text-foreground">{item.description}</dt>
                    <dd className="flex items-center gap-1 shrink-0">
                      {item.keys.map((key, idx) => (
                        <React.Fragment key={`${key}-${idx}`}>
                          {idx > 0 && (
                            <span className="text-xs text-muted-foreground px-0.5">
                              {item.separator === "then" ? "then" : "/"}
                            </span>
                          )}
                          <kbd className="kbd">{key}</kbd>
                        </React.Fragment>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
