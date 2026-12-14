/**
 * Mail section layout with live MailWorkspaceProvider, desktop sidebar,
 * accessible Radix Dialog mobile navigation drawer (< md WCAG 1.4.10 reflow,
 * focus trap, background inert/aria-hidden, desktop-resize auto-close),
 * print-safe overflow styles, and command menu.
 * @module app/(private)/mail/layout
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, PenSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/mail/sidebar";
import { CommandMenu } from "@/components/mail/command-menu";
import { ShortcutHelpDialog } from "@/components/mail/shortcut-help-dialog";
import { GoToLabelDialog } from "@/components/mail/go-to-label-dialog";
import { LabelManagementDialogs } from "@/components/mail/label-management-dialogs";
import {
  MailWorkspaceProvider,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import {
  useMailShortcuts,
  usePendingShortcutChord,
} from "@/hooks/use-keyboard-shortcuts";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";

function MailLayoutShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const {
    convexEnabled,
    isAuthenticated,
    selectedMailbox,
    selectedMailboxId,
    canCompose,
    mobileNavOpen,
    setMobileNavOpen,
    shortcutHelpOpen,
    setShortcutHelpOpen,
  } = useMailWorkspace();

  const [goToLabelOpen, setGoToLabelOpen] = useState(false);
  const pendingChord = usePendingShortcutChord();

  const toggleShortcutHelp = useCallback(() => {
    setShortcutHelpOpen(!shortcutHelpOpen);
  }, [shortcutHelpOpen, setShortcutHelpOpen]);

  const handleGoToInbox = useCallback(() => {
    router.push(buildMailRouteHref("/mail/inbox", selectedMailboxId));
  }, [router, selectedMailboxId]);

  const handleGoToSent = useCallback(() => {
    router.push(buildMailRouteHref("/mail/sent", selectedMailboxId));
  }, [router, selectedMailboxId]);

  const canOpenGoToLabels =
    convexEnabled && isAuthenticated && Boolean(selectedMailboxId);

  const handleGoToLabels = useCallback(() => {
    if (!canOpenGoToLabels) return;
    setGoToLabelOpen(true);
  }, [canOpenGoToLabels]);

  useMailShortcuts({
    onHelp: toggleShortcutHelp,
    onGoToInbox: handleGoToInbox,
    onGoToSent: handleGoToSent,
    onGoToLabels: canOpenGoToLabels ? handleGoToLabels : undefined,
  });

  const closeNavButtonRef = useRef<HTMLButtonElement | null>(null);

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false);
  }, [setMobileNavOpen]);

  // Automatically close the mobile drawer when crossing into desktop (>= md) so
  // `[role="dialog"]` never stays mounted while hidden and suppresses desktop shortcuts.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const handleChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileNavOpen(false);
      }
    };
    if (mq.matches && mobileNavOpen) {
      setMobileNavOpen(false);
    }
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <div className="flex h-screen flex-col md:flex-row overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Mobile top bar (< md) */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-3 md:hidden print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Open mail navigation"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
            className="h-9 w-9 shrink-0"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </Button>
          <span className="truncate text-sm font-semibold">
            {selectedMailbox
              ? getMailboxEmailAddress(selectedMailbox)
              : "HustleMail"}
          </span>
        </div>
        {canCompose && (
          <Button asChild size="sm" variant="default" className="shrink-0">
            <Link href={buildMailRouteHref("/mail/compose", selectedMailboxId)}>
              <PenSquare className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Compose
            </Link>
          </Button>
        )}
      </header>

      {/* Desktop persistent sidebar */}
      <div className="hidden md:flex md:shrink-0 print:hidden">
        <Sidebar idPrefix="desktop" />
      </div>

      {/* Mobile slide-over drawer powered by Radix Dialog (focus trap, inert bg, nested Escape) */}
      <DialogPrimitive.Root
        open={mobileNavOpen}
        onOpenChange={setMobileNavOpen}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 md:hidden print:hidden" />
          <DialogPrimitive.Content
            onOpenAutoFocus={(e) => {
              if (closeNavButtonRef.current) {
                e.preventDefault();
                closeNavButtonRef.current.focus();
              }
            }}
            className="fixed inset-y-0 left-0 z-50 flex h-full w-72 max-w-[85vw] flex-col bg-sidebar shadow-xl outline-none md:hidden print:hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              Mail navigation
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Switch mailboxes, compose email, and navigate mail folders.
            </DialogPrimitive.Description>
            <Sidebar
              idPrefix="mobile"
              className="w-full border-r-0"
              onNavigate={closeMobileNav}
              onClose={closeMobileNav}
              closeButtonRef={closeNavButtonRef}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Main route content */}
      <main className="flex-1 min-w-0 overflow-hidden print:overflow-visible print:h-auto">
        {children}
      </main>
      <CommandMenu />
      <ShortcutHelpDialog
        open={shortcutHelpOpen}
        onOpenChange={setShortcutHelpOpen}
      />
      {convexEnabled && (
        <>
          <GoToLabelDialog
            open={goToLabelOpen}
            onOpenChange={setGoToLabelOpen}
          />
          <LabelManagementDialogs />
        </>
      )}
      {/* Persistently mounted polite live status for two-key go-to chord feedback (never a blocking overlay) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="shortcut-chord-status"
        className={
          pendingChord === "g"
            ? "fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-lg border border-border bg-popover/95 px-3 py-2 text-xs text-popover-foreground shadow-lg backdrop-blur print:hidden"
            : "sr-only"
        }
      >
        {pendingChord === "g" && (
          <>
            <span className="font-medium text-muted-foreground">Go to:</span>
            <span>
              <kbd className="kbd">I</kbd> Inbox
            </span>
            <span>
              <kbd className="kbd">S</kbd> Sent
            </span>
            {canOpenGoToLabels && (
              <span>
                <kbd className="kbd">L</kbd> Labels
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function MailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MailWorkspaceProvider>
      <MailLayoutShell>{children}</MailLayoutShell>
    </MailWorkspaceProvider>
  );
}
