/**
 * Mail sidebar component with navigation, labels, billing/dashboard links,
 * and ClerkEnabledContext-guarded user profile & sign-out controls.
 * @module components/mail/sidebar
 */

"use client";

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
} from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { useClerkEnabled } from "@/components/clerk-provider";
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

const navigation: {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { name: "Inbox", href: "/mail/inbox", icon: Inbox },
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

export function Sidebar() {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const clerkEnabled = useClerkEnabled();

  return (
    <aside
      aria-label="Mail sidebar"
      className="flex h-full w-64 flex-col bg-sidebar border-r border-sidebar-border"
    >
      {/* Header */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-sidebar-border">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground font-mono font-bold text-sm">
            HM
          </div>
          <span className="font-semibold tracking-tight text-sidebar-foreground">
            HustleMail
          </span>
        </Link>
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
      </div>

      {/* Actions — valid <Button asChild><Link> without nested interactive elements */}
      <div className="p-3 space-y-2">
        <Button asChild className="w-full justify-start gap-2" size="sm">
          <Link href="/mail/compose">
            <PenSquare className="h-4 w-4" aria-hidden="true" />
            Compose
            <kbd className="ml-auto kbd">C</kbd>
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          className="w-full justify-start gap-2"
          size="sm"
        >
          <Link href="/mail/search">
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
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <Separator className="my-2" />

        {/* Labels — link into working /mail/search?q=label:... filter */}
        <div className="p-2">
          <div className="px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Labels
          </div>
          <div className="space-y-1">
            {labels.map((label) => (
              <Link
                key={label.name}
                href={`/mail/search?q=${encodeURIComponent(`label:${label.name.toLowerCase()}`)}`}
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
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground transition-colors"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Dashboard
          </Link>
          <Link
            href="/dashboard/billing"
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
