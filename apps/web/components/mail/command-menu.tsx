/**
 * Command menu (⌘+K palette) for quick navigation and actions.
 * Uses real Clerk signOut when ClerkProvider is mounted and routes cleanly
 * to /dashboard, /dashboard/billing, and /dashboard/settings.
 * @module components/mail/command-menu
 */

"use client";

import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import {
  Inbox,
  Send,
  Star,
  Archive,
  Trash,
  PenSquare,
  Search,
  Settings,
  Moon,
  Sun,
  LogOut,
  CreditCard,
  LayoutDashboard,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useClerkEnabled } from "@/components/clerk-provider";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useCommandMenu } from "@/hooks/use-command-menu";

function CommandMenuDialog({ onSignOut }: { onSignOut: () => void }) {
  const router = useRouter();
  const { open, setOpen } = useCommandMenu();
  const { theme, setTheme } = useTheme();

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Type a command or search..." />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        <CommandGroup heading="Actions">
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/compose"))}
          >
            <PenSquare className="mr-2 h-4 w-4" aria-hidden="true" />
            Compose new email
            <CommandShortcut>C</CommandShortcut>
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/search"))}
          >
            <Search className="mr-2 h-4 w-4" aria-hidden="true" />
            Search emails
            <CommandShortcut>/</CommandShortcut>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/inbox"))}
          >
            <Inbox className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Inbox
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/sent"))}
          >
            <Send className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Sent
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/starred"))}
          >
            <Star className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Starred
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/archive"))}
          >
            <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Archive
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/mail/trash"))}
          >
            <Trash className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Trash
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Account & Settings">
          <CommandItem
            onSelect={() => runCommand(() => router.push("/dashboard"))}
          >
            <LayoutDashboard className="mr-2 h-4 w-4" aria-hidden="true" />
            Dashboard
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(() => router.push("/dashboard/billing"))}
          >
            <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />
            Billing &amp; Plan
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() => router.push("/dashboard/settings"))
            }
          >
            <Settings className="mr-2 h-4 w-4" aria-hidden="true" />
            Settings
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() => setTheme(theme === "dark" ? "light" : "dark"))
            }
          >
            <Sun
              className="mr-2 h-4 w-4 dark:hidden"
              aria-hidden="true"
            />
            <Moon
              className="mr-2 h-4 w-4 hidden dark:block"
              aria-hidden="true"
            />
            Toggle theme
          </CommandItem>
          <CommandItem
            onSelect={() => runCommand(onSignOut)}
            className="text-destructive"
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
            Sign out
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

function ClerkCommandMenu() {
  const { signOut } = useClerk();
  return (
    <CommandMenuDialog
      onSignOut={() => {
        void signOut({ redirectUrl: "/" });
      }}
    />
  );
}

export function CommandMenu() {
  const clerkEnabled = useClerkEnabled();

  if (clerkEnabled) {
    return <ClerkCommandMenu />;
  }

  return (
    <CommandMenuDialog
      onSignOut={() => {
        window.location.href = "/";
      }}
    />
  );
}
