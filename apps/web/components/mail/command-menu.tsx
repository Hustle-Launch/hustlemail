/**
 * Command menu (⌘+K palette) for quick navigation and actions.
 * Preserves active `?mailboxId=` across mail routes, respects readonly compose gating,
 * includes Spam folder navigation, and uses real Clerk signOut when ClerkProvider is mounted.
 * @module components/mail/command-menu
 */

"use client";

import { useRouter } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import {
  Inbox,
  FileText,
  Send,
  Star,
  Archive,
  ShieldAlert,
  Trash,
  PenSquare,
  Search,
  Settings,
  LogOut,
  CreditCard,
  LayoutDashboard,
  SlidersHorizontal,
  Keyboard,
  Tag,
} from "lucide-react";
import { useClerkEnabled } from "@/components/clerk-provider";
import { useMailWorkspace } from "@/components/mail/mail-workspace-provider";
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
import { scrubLocalDraftBackups } from "@/lib/draft-autosave";
import { clearResendTransitionState } from "@/lib/resend-transition";
import { buildMailRouteHref } from "@/lib/mail";

function CommandMenuDialog({ onSignOut }: { onSignOut: () => void }) {
  const router = useRouter();
  const { open, setOpen } = useCommandMenu();
  const {
    convexEnabled,
    isAuthenticated,
    mailboxesLoading,
    selectedMailboxId,
    canCompose,
    labels,
    setShortcutHelpOpen,
  } = useMailWorkspace();

  const composeAllowed =
    !convexEnabled || !isAuthenticated || mailboxesLoading || canCompose;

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
          {composeAllowed && (
            <CommandItem
              onSelect={() =>
                runCommand(() =>
                  router.push(
                    buildMailRouteHref("/mail/compose", selectedMailboxId)
                  )
                )
              }
            >
              <PenSquare className="mr-2 h-4 w-4" aria-hidden="true" />
              Compose new email
              <CommandShortcut>C</CommandShortcut>
            </CommandItem>
          )}
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/search", selectedMailboxId)
                )
              )
            }
          >
            <Search className="mr-2 h-4 w-4" aria-hidden="true" />
            Search emails
            <CommandShortcut>/</CommandShortcut>
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/rules", selectedMailboxId)
                )
              )
            }
          >
            <SlidersHorizontal className="mr-2 h-4 w-4" aria-hidden="true" />
            Manage inbox rules
          </CommandItem>
          <CommandItem
            onSelect={() => {
              setOpen(false);
              if (typeof requestAnimationFrame === "function") {
                requestAnimationFrame(() => setShortcutHelpOpen(true));
              } else {
                setShortcutHelpOpen(true);
              }
            }}
          >
            <Keyboard className="mr-2 h-4 w-4" aria-hidden="true" />
            Keyboard shortcuts
            <CommandShortcut>?</CommandShortcut>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Navigation">
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/inbox", selectedMailboxId)
                )
              )
            }
          >
            <Inbox className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Inbox
            <CommandShortcut>G I</CommandShortcut>
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/drafts", selectedMailboxId)
                )
              )
            }
          >
            <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Drafts
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(buildMailRouteHref("/mail/sent", selectedMailboxId))
              )
            }
          >
            <Send className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Sent
            <CommandShortcut>G S</CommandShortcut>
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/starred", selectedMailboxId)
                )
              )
            }
          >
            <Star className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Starred
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/archive", selectedMailboxId)
                )
              )
            }
          >
            <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Archive
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(buildMailRouteHref("/mail/spam", selectedMailboxId))
              )
            }
          >
            <ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Spam
          </CommandItem>
          <CommandItem
            onSelect={() =>
              runCommand(() =>
                router.push(
                  buildMailRouteHref("/mail/trash", selectedMailboxId)
                )
              )
            }
          >
            <Trash className="mr-2 h-4 w-4" aria-hidden="true" />
            Go to Trash
          </CommandItem>
        </CommandGroup>

        {labels.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Labels">
              {labels.map((label) => (
                <CommandItem
                  key={label._id}
                  onSelect={() =>
                    runCommand(() =>
                      router.push(
                        buildMailRouteHref(
                          `/mail/label/${encodeURIComponent(label._id)}`,
                          selectedMailboxId
                        )
                      )
                    )
                  }
                >
                  <Tag className="mr-2 h-4 w-4" aria-hidden="true" />
                  Label: {label.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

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
        scrubLocalDraftBackups();
        clearResendTransitionState();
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
