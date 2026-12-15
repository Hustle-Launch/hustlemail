/**
 * Mail sidebar component with live mailbox switcher, O(1) inbox & spam unread badges,
 * `?mailboxId=`-preserving folder/label/compose navigation, accessible disabled compose
 * explanation, and ClerkEnabledContext-guarded user profile & sign-out controls.
 * @module components/mail/sidebar
 */

"use client";

import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import {
  Inbox,
  FileText,
  Send,
  Star,
  Archive,
  ShieldAlert,
  Trash,
  Settings,
  PenSquare,
  Search,
  LogOut,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  Mail,
  X,
  AlertTriangle,
  Clock,
  Plus,
  MoreHorizontal,
  Pencil,
  SlidersHorizontal,
  Keyboard,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useClerkEnabled } from "@/components/clerk-provider";
import { useMailWorkspace } from "@/components/mail/mail-workspace-provider";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { scrubLocalDraftBackups } from "@/lib/draft-autosave";
import { clearResendTransitionState } from "@/lib/resend-transition";
import { getLabelColorMeta, MAX_LABELS_PER_MAILBOX } from "@/lib/labels";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";

const navigation: {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: "inbox" | "drafts" | "sent" | "spam";
}[] = [
  { name: "Inbox", href: "/mail/inbox", icon: Inbox, badgeKey: "inbox" },
  { name: "Drafts", href: "/mail/drafts", icon: FileText, badgeKey: "drafts" },
  { name: "Sent", href: "/mail/sent", icon: Send, badgeKey: "sent" },
  { name: "Starred", href: "/mail/starred", icon: Star },
  { name: "Archive", href: "/mail/archive", icon: Archive },
  { name: "Spam", href: "/mail/spam", icon: ShieldAlert, badgeKey: "spam" },
  { name: "Trash", href: "/mail/trash", icon: Trash },
];

function SidebarUserMenu({
  fullName,
  initials,
  email,
  imageUrl,
  onSignOut,
}: {
  fullName: string;
  initials: string;
  email: string;
  imageUrl?: string;
  onSignOut: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Account menu for ${fullName}`}
          className="w-full justify-start gap-2 px-2 h-auto py-2"
        >
          <Avatar className="h-7 w-7">
            <AvatarImage src={imageUrl} alt="" />
            <AvatarFallback className="text-xs">{initials}</AvatarFallback>
          </Avatar>
          <div className="flex-1 text-left min-w-0">
            <div className="text-sm font-medium truncate">{fullName}</div>
            {email && (
              <div className="text-xs text-muted-foreground truncate">
                {email}
              </div>
            )}
          </div>
          <ChevronDown
            className="h-4 w-4 text-muted-foreground shrink-0"
            aria-hidden="true"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem asChild>
          <Link href="/dashboard">
            <LayoutDashboard className="mr-2 h-4 w-4" aria-hidden="true" />
            Dashboard
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/billing">
            <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />
            Billing &amp; Plan
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/dashboard/settings">
            <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onSignOut}
          className="text-destructive focus:text-destructive"
        >
          <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ClerkSidebarUserMenu() {
  const { user } = useUser();
  const { signOut } = useClerk();

  const fullName = user?.fullName || user?.firstName || "Account";
  const initials =
    `${user?.firstName?.[0] ?? ""}${user?.lastName?.[0] ?? ""}`.trim() ||
    fullName.slice(0, 2).toUpperCase();
  const email = user?.primaryEmailAddress?.emailAddress ?? "";

  return (
    <SidebarUserMenu
      fullName={fullName}
      initials={initials}
      email={email}
      imageUrl={user?.imageUrl}
      onSignOut={() => {
        scrubLocalDraftBackups();
        clearResendTransitionState();
        void signOut({ redirectUrl: "/" });
      }}
    />
  );
}

export function Sidebar({
  className,
  onNavigate,
  onClose,
  closeButtonRef,
  idPrefix = "sidebar",
}: {
  className?: string;
  onNavigate?: () => void;
  onClose?: () => void;
  closeButtonRef?: React.RefObject<HTMLButtonElement | null>;
  idPrefix?: string;
}) {
  const pathname = usePathname();
  const clerkEnabled = useClerkEnabled();
  const {
    convexEnabled,
    isAuthenticated,
    isPro,
    isProLoading,
    mailboxesLoading,
    webmailMailboxes,
    selectedMailboxId,
    canCompose,
    isSelectedReadonly,
    unreadCounts,
    labels,
    labelsLoading,
    selectMailbox,
    setShortcutHelpOpen,
    openCreateLabelDialog,
    openRenameLabelDialog,
    openDeleteLabelDialog,
  } = useMailWorkspace();

  const canManageLabels =
    convexEnabled &&
    isAuthenticated &&
    Boolean(selectedMailboxId) &&
    !isSelectedReadonly;
  const labelCapReached = labels.length >= MAX_LABELS_PER_MAILBOX;
  const showProBadge = !isProLoading && !isPro;

  const composeDisabled =
    convexEnabled && isAuthenticated && !mailboxesLoading && !canCompose;

  const inboxCapped = unreadCounts.inboxCapped ?? unreadCounts.capped;
  const spamCapped = unreadCounts.spamCapped ?? false;

  const inboxUnreadLabel =
    unreadCounts.inbox > 0
      ? inboxCapped
        ? `${unreadCounts.inbox}+`
        : String(unreadCounts.inbox)
      : null;

  const spamUnreadLabel =
    unreadCounts.spam > 0
      ? spamCapped
        ? `${unreadCounts.spam}+`
        : String(unreadCounts.spam)
      : null;

  const draftCount = Math.max(0, unreadCounts.draftCount ?? 0);
  const outboundFailed = Math.max(0, unreadCounts.outboundFailed ?? 0);
  const outboundPending = Math.max(0, unreadCounts.outboundPending ?? 0);

  const switcherId = `${idPrefix}-mailbox-selector`;
  const composeHintId = `${idPrefix}-compose-disabled-hint`;

  return (
    <aside
      aria-label="Mail sidebar"
      className={cn(
        "flex h-full w-64 flex-col bg-sidebar border-r border-sidebar-border print:hidden",
        className
      )}
    >
      {/* Header */}
      <div className="flex h-14 items-center justify-between gap-1 px-4 border-b border-sidebar-border">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-2 min-w-0"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground font-mono font-bold text-sm">
            HM
          </div>
          <span className="font-semibold tracking-tight text-sidebar-foreground truncate">
            HustleMail
          </span>
        </Link>
        {onClose && (
          <Button
            ref={closeButtonRef}
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close mail navigation"
            onClick={onClose}
            className="h-8 w-8 shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      {/* Live Mailbox Switcher */}
      {convexEnabled && isAuthenticated && webmailMailboxes.length > 0 && (
        <div className="px-3 pt-3 pb-1 space-y-1">
          <label
            htmlFor={switcherId}
            className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground"
          >
            <Mail className="h-3 w-3" aria-hidden="true" />
            Mailbox
          </label>
          <select
            id={switcherId}
            value={selectedMailboxId ?? ""}
            disabled={webmailMailboxes.length <= 1}
            onChange={(e) => selectMailbox(e.target.value)}
            className="flex h-8 w-full rounded-md border border-sidebar-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-80"
          >
            {webmailMailboxes.map((mb) => {
              const addr = getMailboxEmailAddress(mb);
              const suffix = mb.role === "readonly" ? " (read-only)" : "";
              return (
                <option key={mb._id} value={mb._id}>
                  {addr}
                  {suffix}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {/* Actions */}
      <div className="p-3 space-y-2">
        {composeDisabled ? (
          <div className="space-y-1">
            <Button
              type="button"
              disabled
              aria-describedby={composeHintId}
              className="w-full justify-start gap-2"
              size="sm"
            >
              <PenSquare className="h-4 w-4" aria-hidden="true" />
              Compose
            </Button>
            <p
              id={composeHintId}
              className="px-1 text-[11px] text-muted-foreground leading-snug"
            >
              Member or owner access on a non-alias mailbox is required to send.
            </p>
          </div>
        ) : (
          <Button asChild className="w-full justify-start gap-2" size="sm">
            <Link
              href={buildMailRouteHref("/mail/compose", selectedMailboxId)}
              onClick={onNavigate}
            >
              <PenSquare className="h-4 w-4" aria-hidden="true" />
              Compose
              <kbd className="ml-auto kbd">C</kbd>
            </Link>
          </Button>
        )}
        <Button
          asChild
          variant="outline"
          className="w-full justify-start gap-2"
          size="sm"
        >
          <Link
            href={buildMailRouteHref("/mail/search", selectedMailboxId)}
            onClick={onNavigate}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Search
            <kbd className="ml-auto kbd">/</kbd>
          </Link>
        </Button>
      </div>

      <Separator />

      {/* Navigation */}
      <ScrollArea className="flex-1">
        <nav aria-label="Mail folders" className="p-2 space-y-1">
          {navigation.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={buildMailRouteHref(item.href, selectedMailboxId)}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{item.name}</span>
                {item.badgeKey === "inbox" && inboxUnreadLabel && (
                  <span
                    aria-label={`${inboxUnreadLabel} unread`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground"
                  >
                    {inboxUnreadLabel}
                  </span>
                )}
                {item.badgeKey === "spam" && spamUnreadLabel && (
                  <span
                    aria-label={`${spamUnreadLabel} unread`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground"
                  >
                    {spamUnreadLabel}
                  </span>
                )}
                {item.badgeKey === "drafts" && draftCount > 0 && (
                  <span
                    data-testid="sidebar-drafts-badge"
                    aria-label={`${draftCount} ${draftCount === 1 ? "draft" : "drafts"}`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold text-muted-foreground"
                  >
                    {draftCount}
                  </span>
                )}
                {item.badgeKey === "sent" && outboundFailed > 0 && (
                  <span
                    data-testid="sidebar-sent-failed-badge"
                    aria-label={`${outboundFailed} failed outbound ${outboundFailed === 1 ? "message" : "messages"}`}
                    className="inline-flex h-5 items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-1.5 text-[11px] font-semibold text-red-200"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{outboundFailed}</span>
                  </span>
                )}
                {item.badgeKey === "sent" &&
                  outboundFailed === 0 &&
                  outboundPending > 0 && (
                    <span
                      data-testid="sidebar-sent-queued-badge"
                      aria-label={`${outboundPending} queued outbound ${outboundPending === 1 ? "message" : "messages"}`}
                      className="inline-flex h-5 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 text-[11px] font-semibold text-amber-200"
                    >
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{outboundPending}</span>
                    </span>
                  )}
              </Link>
            );
          })}
        </nav>

        <Separator className="my-2" />

        {/* Live Custom Labels */}
        <div className="p-2" data-testid="sidebar-labels-section">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Labels
            </span>
            {canManageLabels && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                disabled={labelCapReached}
                aria-label={
                  labelCapReached
                    ? `Label limit reached (${MAX_LABELS_PER_MAILBOX})`
                    : "Create custom label"
                }
                title={
                  labelCapReached
                    ? `Maximum ${MAX_LABELS_PER_MAILBOX} labels reached`
                    : "Create custom label"
                }
                onClick={openCreateLabelDialog}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          {labelsLoading ? (
            <div className="px-3 py-1.5 space-y-1.5" aria-busy="true">
              <div className="h-6 rounded bg-muted/40 animate-pulse" />
              <div className="h-6 rounded bg-muted/40 animate-pulse" />
            </div>
          ) : labels.length === 0 ? (
            <div className="px-3 py-1.5 text-xs text-muted-foreground space-y-1">
              <p>No custom labels yet.</p>
              {canManageLabels && showProBadge && (
                <Link
                  href="/dashboard/billing"
                  onClick={onNavigate}
                  className="inline-flex items-center gap-1 text-indigo-300 hover:text-indigo-200 underline"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Unlock with Pro
                </Link>
              )}
            </div>
          ) : (
            <div className="space-y-0.5" role="list" aria-label="Custom labels">
              {labels.map((label) => {
                const labelPath = `/mail/label/${encodeURIComponent(label._id)}`;
                const isActive =
                  pathname === labelPath || pathname === `/mail/label/${label._id}`;
                const colorMeta = getLabelColorMeta(label.color);
                return (
                  <div
                    key={label._id}
                    role="listitem"
                    className="group flex items-center gap-1 rounded-md"
                  >
                    <Link
                      href={buildMailRouteHref(labelPath, selectedMailboxId)}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex flex-1 min-w-0 items-center gap-2.5 rounded-md px-3 py-1.5 text-sm transition-colors",
                        isActive
                          ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                          : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                      )}
                    >
                      <span
                        className={cn(
                          "h-2 w-2 rounded-full shrink-0",
                          colorMeta.dotClass
                        )}
                        aria-hidden="true"
                      />
                      <span className="truncate">{label.name}</span>
                    </Link>

                    {canManageLabels && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Actions for label ${label.name}`}
                            className="h-7 w-7 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 data-[state=open]:opacity-100 text-muted-foreground hover:text-foreground"
                          >
                            <MoreHorizontal
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem
                            onSelect={() => openRenameLabelDialog(label)}
                          >
                            <Pencil
                              className="mr-2 h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Rename / Color
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => openDeleteLabelDialog(label)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash
                              className="mr-2 h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Delete label
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <Separator className="my-2" />

        {/* Mail Automation & Shortcuts */}
        <div className="p-2 space-y-1">
          <Link
            href={buildMailRouteHref("/mail/rules", selectedMailboxId)}
            onClick={onNavigate}
            aria-current={pathname === "/mail/rules" ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              pathname === "/mail/rules"
                ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
            )}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">Inbox Rules</span>
            {showProBadge && (
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-medium text-indigo-200">
                Pro
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => {
              if (onNavigate) {
                onNavigate();
                if (typeof requestAnimationFrame === "function") {
                  requestAnimationFrame(() => setShortcutHelpOpen(true));
                } else {
                  setShortcutHelpOpen(true);
                }
              } else {
                setShortcutHelpOpen(true);
              }
            }}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors text-left"
          >
            <Keyboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">Shortcuts</span>
            <kbd className="kbd">?</kbd>
          </button>
        </div>

        <Separator className="my-2" />

        {/* Account quick links */}
        <div className="p-2 space-y-1">
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Dashboard
          </Link>
          <Link
            href="/dashboard/billing"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Billing &amp; Plan
          </Link>
        </div>
      </ScrollArea>

      {/* Footer / User */}
      <Separator />
      <div className="p-2">
        {clerkEnabled ? (
          <ClerkSidebarUserMenu />
        ) : (
          <SidebarUserMenu
            fullName="Account"
            initials="HM"
            email=""
            onSignOut={() => {
              window.location.href = "/";
            }}
          />
        )}
      </div>
    </aside>
  );
}
