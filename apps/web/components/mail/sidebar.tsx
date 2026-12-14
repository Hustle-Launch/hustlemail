/**
 * Mail sidebar component with live mailbox switcher, O(1) unread count badge,
 * `?mailboxId=`-preserving folder/label/compose navigation, readonly awareness,
 * and ClerkEnabledContext-guarded user profile & sign-out controls.
 * @module components/mail/sidebar
 */

"use client";

import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import {
  Inbox,
  Send,
  Star,
  Archive,
  Trash,
  Settings,
  PenSquare,
  Search,
  Moon,
  Sun,
  LogOut,
  ChevronDown,
  CreditCard,
  LayoutDashboard,
  Mail,
  X,
} from "lucide-react";
import { useTheme } from "next-themes";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { buildMailRouteHref, getMailboxEmailAddress } from "@/lib/mail";

const navigation: {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  showUnread?: boolean;
}[] = [
  { name: "Inbox", href: "/mail/inbox", icon: Inbox, showUnread: true },
  { name: "Sent", href: "/mail/sent", icon: Send },
  { name: "Starred", href: "/mail/starred", icon: Star },
  { name: "Archive", href: "/mail/archive", icon: Archive },
  { name: "Trash", href: "/mail/trash", icon: Trash },
];

const labels = [
  { name: "Work", color: "bg-blue-500" },
  { name: "Personal", color: "bg-green-500" },
  { name: "Important", color: "bg-red-500" },
  { name: "Updates", color: "bg-yellow-500" },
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
  const { theme, setTheme } = useTheme();
  const clerkEnabled = useClerkEnabled();
  const {
    convexEnabled,
    isAuthenticated,
    mailboxesLoading,
    webmailMailboxes,
    selectedMailboxId,
    canCompose,
    unreadCounts,
    selectMailbox,
  } = useMailWorkspace();

  const composeDisabled =
    convexEnabled && isAuthenticated && !mailboxesLoading && !canCompose;

  const unreadLabel =
    unreadCounts.inbox > 0
      ? unreadCounts.capped
        ? `${unreadCounts.inbox}+`
        : String(unreadCounts.inbox)
      : null;

  const switcherId = `${idPrefix}-mailbox-selector`;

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
        <div className="flex items-center gap-1 shrink-0">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                <Sun
                  className="h-4 w-4 rotate-0 scale-100 transition-transform dark:-rotate-90 dark:scale-0"
                  aria-hidden="true"
                />
                <Moon
                  className="absolute h-4 w-4 rotate-90 scale-0 transition-transform dark:rotate-0 dark:scale-100"
                  aria-hidden="true"
                />
                <span className="sr-only">Toggle theme</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Toggle theme</TooltipContent>
          </Tooltip>
          {onClose && (
            <Button
              ref={closeButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close mail navigation"
              onClick={onClose}
              className="h-8 w-8"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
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
          <Button
            type="button"
            disabled
            className="w-full justify-start gap-2"
            size="sm"
            title="You need member or owner access on a non-alias mailbox to compose"
          >
            <PenSquare className="h-4 w-4" aria-hidden="true" />
            Compose
          </Button>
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
                {item.showUnread && unreadLabel && (
                  <span
                    aria-label={`${unreadLabel} unread`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground"
                  >
                    {unreadLabel}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <Separator className="my-2" />

        {/* Labels — link into live /mail/search preserving ?mailboxId= */}
        <div className="p-2">
          <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Labels
          </div>
          <div className="space-y-1">
            {labels.map((label) => (
              <Link
                key={label.name}
                href={buildMailRouteHref("/mail/search", selectedMailboxId, {
                  q: `label:${label.name.toLowerCase()}`,
                })}
                onClick={onNavigate}
                className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
              >
                <div
                  className={cn("h-2 w-2 rounded-full", label.color)}
                  aria-hidden="true"
                />
                {label.name}
              </Link>
            ))}
          </div>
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
