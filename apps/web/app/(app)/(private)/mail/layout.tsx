/**
 * Mail section layout with live MailWorkspaceProvider, desktop sidebar,
 * accessible mobile navigation drawer (< md WCAG 1.4.10 reflow),
 * print-safe overflow styles, and command menu.
 * @module app/(private)/mail/layout
 */

"use client";

import { useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { Menu, PenSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/mail/sidebar";
import { CommandMenu } from "@/components/mail/command-menu";
import {
  MailWorkspaceProvider,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";

function MailLayoutShell({ children }: { children: React.ReactNode }) {
  const {
    selectedMailbox,
    selectedMailboxId,
    canCompose,
    mobileNavOpen,
    setMobileNavOpen,
  } = useMailWorkspace();

  const openNavButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeNavButtonRef = useRef<HTMLButtonElement | null>(null);

  const closeMobileNav = useCallback(
    (restoreFocus = false) => {
      setMobileNavOpen(false);
      if (restoreFocus) {
        requestAnimationFrame(() => openNavButtonRef.current?.focus());
      }
    },
    [setMobileNavOpen]
  );

  useEffect(() => {
    if (!mobileNavOpen) return;
    closeNavButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeMobileNav(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen, closeMobileNav]);

  return (
    <div className="flex h-screen flex-col md:flex-row overflow-hidden print:block print:h-auto print:overflow-visible">
      {/* Mobile top bar (< md) */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-3 md:hidden print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            ref={openNavButtonRef}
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

      {/* Mobile slide-over drawer */}
      {mobileNavOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mail navigation"
          className="fixed inset-0 z-50 flex md:hidden print:hidden"
        >
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => closeMobileNav(true)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-sidebar shadow-xl">
            <Sidebar
              idPrefix="mobile"
              className="w-full border-r-0"
              onNavigate={() => closeMobileNav(false)}
              onClose={() => closeMobileNav(true)}
              closeButtonRef={closeNavButtonRef}
            />
          </div>
        </div>
      )}

      {/* Main route content */}
      <main className="flex-1 min-w-0 overflow-hidden print:overflow-visible print:h-auto">
        {children}
      </main>
      <CommandMenu />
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
