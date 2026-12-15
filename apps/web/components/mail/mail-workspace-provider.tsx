/**
 * Shared live Web Mail workspace provider and accessible fallback state components.
 * Reuses the dashboard patterns (`useConvexEnabled`, `useConvexAuth`, `DashboardErrorBoundary`,
 * `DashboardUnauthenticatedState`, URL `?mailboxId=` sync) across all `/mail/*` routes.
 */

"use client";

import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuth, useUser } from "@clerk/nextjs";
import {
  AlertCircle,
  Inbox,
  Mail,
  Plus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClerkEnabled } from "@/components/clerk-provider";
import { useConvexEnabled } from "@/components/convex-provider";
import {
  DashboardErrorBoundary,
  DashboardUnavailableState,
} from "@/components/dashboard/dashboard-convex-states";
import { PRO_PLAN_SLUG } from "@/lib/billing";
import {
  labelsListByMailboxRef,
  queriesGetUnreadCountsRef,
  queriesListAccessibleMailboxesRef,
  type AccessibleMailboxItem,
  type LabelItem,
  type UnreadCountsResult,
} from "@/lib/convex-api";
import { scrubLocalDraftBackups } from "@/lib/draft-autosave";
import {
  buildMailRouteHref,
  resolveSelectedMailboxId,
} from "@/lib/mail";

const KNOWN_MAIL_ROUTES = new Set([
  "/mail",
  "/mail/inbox",
  "/mail/drafts",
  "/mail/sent",
  "/mail/starred",
  "/mail/archive",
  "/mail/spam",
  "/mail/trash",
  "/mail/search",
  "/mail/compose",
  "/mail/rules",
]);

/**
 * Pure helper computing the target URL when switching mailboxes in Web Mail.
 * Strips compose-specific draft/reply/forward params so switching mailboxes on `/mail/compose`
 * never leaves a mismatched `?mailboxId=mb2&draftId=d1`.
 */
export function buildSwitchMailboxHref(
  pathname: string,
  currentSearchParams: string,
  nextMailboxId: string
): { method: "push" | "replace"; href: string } {
  if (!KNOWN_MAIL_ROUTES.has(pathname)) {
    return {
      method: "push",
      href: buildMailRouteHref("/mail/inbox", nextMailboxId),
    };
  }

  const nextParams = new URLSearchParams(currentSearchParams);
  nextParams.set("mailboxId", nextMailboxId);
  if (pathname === "/mail/compose") {
    nextParams.delete("draftId");
    nextParams.delete("replyTo");
    nextParams.delete("replyAll");
    nextParams.delete("forward");
  }
  return {
    method: "replace",
    href: `${pathname}?${nextParams.toString()}`,
  };
}

export type LabelDialogRequest =
  | { kind: "create" }
  | { kind: "rename"; label: LabelItem }
  | { kind: "delete"; label: LabelItem }
  | null;

export interface MailWorkspaceContextValue {
  convexEnabled: boolean;
  isAuthLoading: boolean;
  isAuthenticated: boolean;
  currentUserId: string | null;
  isPro: boolean;
  hasManagedOutbound?: boolean;
  isProLoading: boolean;
  mailboxesLoading: boolean;
  allMailboxes: AccessibleMailboxItem[];
  webmailMailboxes: AccessibleMailboxItem[];
  writableMailboxes: AccessibleMailboxItem[];
  selectedMailbox: AccessibleMailboxItem | null;
  selectedMailboxId: string | null;
  onlyAliases: boolean;
  canCompose: boolean;
  isSelectedReadonly: boolean;
  unreadCounts: UnreadCountsResult;
  labels: LabelItem[];
  labelsLoading: boolean;
  labelsById: ReadonlyMap<string, LabelItem>;
  fallbackNotice: string | null;
  dismissFallbackNotice: () => void;
  selectMailbox: (nextMailboxId: string) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  shortcutHelpOpen: boolean;
  setShortcutHelpOpen: (open: boolean) => void;
  labelDialog: LabelDialogRequest;
  deletingLabelId: string | null;
  setDeletingLabelId: (id: string | null) => void;
  openCreateLabelDialog: () => void;
  openRenameLabelDialog: (label: LabelItem) => void;
  openDeleteLabelDialog: (label: LabelItem) => void;
  closeLabelDialog: () => void;
}

const DEFAULT_UNREAD: UnreadCountsResult = {
  inbox: 0,
  spam: 0,
  capped: false,
  inboxCapped: false,
  spamCapped: false,
  draftCount: 0,
  outboundPending: 0,
  outboundFailed: 0,
};

const EMPTY_LABELS_MAP: ReadonlyMap<string, LabelItem> = new Map();

const defaultMailWorkspaceValue: MailWorkspaceContextValue = {
  convexEnabled: false,
  isAuthLoading: false,
  isAuthenticated: false,
  currentUserId: null,
  isPro: false,
  hasManagedOutbound: false,
  isProLoading: false,
  mailboxesLoading: false,
  allMailboxes: [],
  webmailMailboxes: [],
  writableMailboxes: [],
  selectedMailbox: null,
  selectedMailboxId: null,
  onlyAliases: false,
  canCompose: false,
  isSelectedReadonly: false,
  unreadCounts: DEFAULT_UNREAD,
  labels: [],
  labelsLoading: false,
  labelsById: EMPTY_LABELS_MAP,
  fallbackNotice: null,
  dismissFallbackNotice: () => {},
  selectMailbox: () => {},
  mobileNavOpen: false,
  setMobileNavOpen: () => {},
  shortcutHelpOpen: false,
  setShortcutHelpOpen: () => {},
  labelDialog: null,
  deletingLabelId: null,
  setDeletingLabelId: () => {},
  openCreateLabelDialog: () => {},
  openRenameLabelDialog: () => {},
  openDeleteLabelDialog: () => {},
  closeLabelDialog: () => {},
};

export const MailWorkspaceContext = createContext<MailWorkspaceContextValue>(
  defaultMailWorkspaceValue
);

export function createMailWorkspaceLoadingFallbackValue(
  mobileNavOpen = false,
  setMobileNavOpen: (open: boolean) => void = () => {}
): MailWorkspaceContextValue {
  return {
    ...defaultMailWorkspaceValue,
    convexEnabled: true,
    isAuthLoading: true,
    mailboxesLoading: true,
    mobileNavOpen,
    setMobileNavOpen,
  };
}

export function useMailWorkspace(): MailWorkspaceContextValue {
  return useContext(MailWorkspaceContext);
}

export function MailUnavailableState({
  title = "Live webmail is unavailable",
  testId = "mail-backend-unavailable",
}: {
  title?: string;
  testId?: string;
}) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <DashboardUnavailableState title={title} testId={testId} />
      </div>
    </div>
  );
}

export function MailFolderLoadingSkeleton({
  label = "Loading messages…",
}: {
  label?: string;
}) {
  return (
    <div aria-busy="true" className="p-4 space-y-3">
      <div role="status" className="sr-only">
        {label}
      </div>
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="h-16 rounded-lg border border-border bg-muted/40 animate-pulse"
        />
      ))}
    </div>
  );
}

export function MailNoMailboxesState({
  onlyAliases = false,
}: {
  onlyAliases?: boolean;
}) {
  return (
    <div
      data-testid="mail-no-mailboxes-state"
      className="flex h-full flex-col items-center justify-center p-8 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted mb-4">
        <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold">
        {onlyAliases
          ? "Only forwarding aliases configured"
          : "No webmail mailboxes yet"}
      </h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        {onlyAliases
          ? "Forwarding aliases redirect mail automatically and do not have a webmail inbox. Create a personal or shared mailbox to read and send email here."
          : "Create a personal or shared mailbox on one of your domains, or accept a pending team invitation to start using Web Mail."}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <Link href="/dashboard/mailboxes">
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Manage Mailboxes
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/dashboard/users">
            <Users className="mr-2 h-4 w-4" aria-hidden="true" />
            Check Invitations
          </Link>
        </Button>
      </div>
    </div>
  );
}

export function MailFallbackNoticeBanner() {
  const { fallbackNotice, dismissFallbackNotice } = useMailWorkspace();
  if (!fallbackNotice) return null;

  return (
    <div
      role="status"
      className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-200"
    >
      <div className="flex items-start gap-2">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0"
          aria-hidden="true"
        />
        <span>{fallbackNotice}</span>
      </div>
      <button
        type="button"
        aria-label="Dismiss notice"
        onClick={dismissFallbackNotice}
        className="rounded p-0.5 hover:bg-amber-500/20"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function ClerkMailBridge({
  children,
}: {
  children: (authState: {
    userId: string | null;
    isPro: boolean;
    hasManagedOutbound: boolean;
    isProLoading: boolean;
  }) => React.ReactNode;
}) {
  const { user, isLoaded: userLoaded } = useUser();
  const { isLoaded: authLoaded, has } = useAuth();
  const userId = userLoaded ? (user?.id ?? null) : null;
  const isProLoading = !authLoaded;
  const isPro = authLoaded ? Boolean(has?.({ plan: PRO_PLAN_SLUG })) : false;
  const hasManagedOutbound = authLoaded
    ? Boolean(has?.({ feature: "managed_outbound" }))
    : false;
  return <>{children({ userId, isPro, hasManagedOutbound, isProLoading })}</>;
}

function MailWorkspaceLiveInner({
  currentUserId,
  isPro,
  hasManagedOutbound,
  isProLoading,
  children,
}: {
  currentUserId: string | null;
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();

  // Scrub local offline draft backups globally on sign-out or account switch
  useEffect(() => {
    if (isAuthLoading) return;
    if (!isAuthenticated) {
      scrubLocalDraftBackups();
    } else if (currentUserId) {
      scrubLocalDraftBackups({ keepUserId: currentUserId });
    }
  }, [isAuthLoading, isAuthenticated, currentUserId]);

  const rawMailboxes = useQuery(
    queriesListAccessibleMailboxesRef,
    isAuthenticated ? {} : "skip"
  );

  const [rememberedMailboxId, setRememberedMailboxId] = useState<string | null>(
    null
  );
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [labelDialog, setLabelDialog] = useState<LabelDialogRequest>(null);
  const [deletingLabelId, setDeletingLabelId] = useState<string | null>(null);

  const urlMailboxId = searchParams.get("mailboxId")?.trim() || null;

  const {
    webmailMailboxes,
    selectedMailbox,
    selectedId: selectedMailboxId,
    wasInvalidRequest,
    onlyAliases,
  } = useMemo(
    () =>
      resolveSelectedMailboxId(
        rawMailboxes ?? [],
        urlMailboxId ?? rememberedMailboxId
      ),
    [rawMailboxes, urlMailboxId, rememberedMailboxId]
  );

  // Sync valid URL mailbox selection into remembered state across bare client navigations,
  // and recover gracefully if a remembered mailbox was deleted/revoked when URL lacks ?mailboxId=
  useEffect(() => {
    if (rawMailboxes === undefined) return;
    if (!wasInvalidRequest) {
      if (selectedMailboxId) {
        setRememberedMailboxId(selectedMailboxId);
      }
      return;
    }
    if (!urlMailboxId) {
      setRememberedMailboxId(selectedMailboxId);
      if (selectedMailboxId) {
        setFallbackNotice(
          "Your previously selected mailbox is no longer available. Showing your available mailbox instead."
        );
      }
    }
  }, [rawMailboxes, selectedMailboxId, wasInvalidRequest, urlMailboxId]);

  // Normalize invalid `?mailboxId=` while preserving all sibling query params (?q=, ?replyTo=, etc.)
  useEffect(() => {
    if (rawMailboxes === undefined || !urlMailboxId || !wasInvalidRequest) {
      return;
    }

    const nextParams = new URLSearchParams(searchParams.toString());
    if (selectedMailboxId) {
      setFallbackNotice(
        "The requested mailbox is not available in Web Mail. Showing your available mailbox instead."
      );
      nextParams.set("mailboxId", selectedMailboxId);
    } else {
      nextParams.delete("mailboxId");
    }

    const qs = nextParams.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [
    rawMailboxes,
    urlMailboxId,
    wasInvalidRequest,
    selectedMailboxId,
    searchParams,
    pathname,
    router,
  ]);

  // Close mobile drawer & clear stale deletingLabelId transition guard when navigating between mail routes
  useEffect(() => {
    setMobileNavOpen(false);
    setDeletingLabelId(null);
  }, [pathname]);

  // Clear open label dialog if active mailbox changes (prevents stale mailbox submissions)
  useEffect(() => {
    setLabelDialog(null);
  }, [selectedMailboxId]);

  const unreadQuery = useQuery(
    queriesGetUnreadCountsRef,
    isAuthenticated && selectedMailboxId
      ? { mailboxId: selectedMailboxId }
      : "skip"
  );

  const rawLabels = useQuery(
    labelsListByMailboxRef,
    isAuthenticated && selectedMailboxId
      ? { mailboxId: selectedMailboxId }
      : "skip"
  );

  const labels = useMemo(() => rawLabels ?? [], [rawLabels]);
  const labelsById = useMemo(() => {
    const map = new Map<string, LabelItem>();
    for (const label of labels) {
      map.set(label._id, label);
    }
    return map;
  }, [labels]);

  const openLabelDialogSafely = useCallback(
    (next: LabelDialogRequest) => {
      if (mobileNavOpen) {
        setMobileNavOpen(false);
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => setLabelDialog(next));
        } else {
          setLabelDialog(next);
        }
        return;
      }
      setLabelDialog(next);
    },
    [mobileNavOpen]
  );

  const openCreateLabelDialog = useCallback(() => {
    openLabelDialogSafely({ kind: "create" });
  }, [openLabelDialogSafely]);

  const openRenameLabelDialog = useCallback(
    (label: LabelItem) => {
      openLabelDialogSafely({ kind: "rename", label });
    },
    [openLabelDialogSafely]
  );

  const openDeleteLabelDialog = useCallback(
    (label: LabelItem) => {
      openLabelDialogSafely({ kind: "delete", label });
    },
    [openLabelDialogSafely]
  );

  const closeLabelDialog = useCallback(() => {
    setLabelDialog(null);
  }, []);

  const selectMailbox = useCallback(
    (nextMailboxId: string) => {
      setFallbackNotice(null);
      setRememberedMailboxId(nextMailboxId);
      setMobileNavOpen(false);

      const target = buildSwitchMailboxHref(
        pathname,
        searchParams.toString(),
        nextMailboxId
      );
      if (target.method === "push") {
        router.push(target.href);
      } else {
        router.replace(target.href, { scroll: false });
      }
    },
    [pathname, router, searchParams]
  );

  const writableMailboxes = useMemo(
    () => webmailMailboxes.filter((mb) => mb.role !== "readonly"),
    [webmailMailboxes]
  );

  const value = useMemo<MailWorkspaceContextValue>(
    () => ({
      convexEnabled: true,
      isAuthLoading,
      isAuthenticated,
      currentUserId,
      isPro,
      hasManagedOutbound,
      isProLoading,
      mailboxesLoading:
        isAuthLoading || (isAuthenticated && rawMailboxes === undefined),
      allMailboxes: rawMailboxes ?? [],
      webmailMailboxes,
      writableMailboxes,
      selectedMailbox,
      selectedMailboxId,
      onlyAliases,
      canCompose: writableMailboxes.length > 0,
      isSelectedReadonly: selectedMailbox?.role === "readonly",
      unreadCounts: unreadQuery ?? DEFAULT_UNREAD,
      labels,
      labelsLoading:
        isAuthLoading ||
        (isAuthenticated && Boolean(selectedMailboxId) && rawLabels === undefined),
      labelsById,
      fallbackNotice,
      dismissFallbackNotice: () => setFallbackNotice(null),
      selectMailbox,
      mobileNavOpen,
      setMobileNavOpen,
      shortcutHelpOpen,
      setShortcutHelpOpen,
      labelDialog,
      deletingLabelId,
      setDeletingLabelId,
      openCreateLabelDialog,
      openRenameLabelDialog,
      openDeleteLabelDialog,
      closeLabelDialog,
    }),
    [
      isAuthLoading,
      isAuthenticated,
      currentUserId,
      isPro,
      hasManagedOutbound,
      isProLoading,
      rawMailboxes,
      webmailMailboxes,
      writableMailboxes,
      selectedMailbox,
      selectedMailboxId,
      onlyAliases,
      unreadQuery,
      labels,
      rawLabels,
      labelsById,
      fallbackNotice,
      selectMailbox,
      mobileNavOpen,
      shortcutHelpOpen,
      labelDialog,
      deletingLabelId,
      openCreateLabelDialog,
      openRenameLabelDialog,
      openDeleteLabelDialog,
      closeLabelDialog,
    ]
  );

  return (
    <MailWorkspaceContext.Provider value={value}>
      {children}
    </MailWorkspaceContext.Provider>
  );
}

export function MailWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const convexEnabled = useConvexEnabled();
  const clerkEnabled = useClerkEnabled();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const fallbackValue = useMemo<MailWorkspaceContextValue>(
    () => ({
      ...defaultMailWorkspaceValue,
      mobileNavOpen,
      setMobileNavOpen,
    }),
    [mobileNavOpen]
  );

  // Separate Suspense fallback preserves `convexEnabled: true` + loading state so
  // SSR/hydration renders a loading skeleton instead of flashing an "unavailable" alert.
  const loadingFallbackValue = useMemo<MailWorkspaceContextValue>(
    () => createMailWorkspaceLoadingFallbackValue(mobileNavOpen, setMobileNavOpen),
    [mobileNavOpen]
  );

  if (!convexEnabled) {
    return (
      <MailWorkspaceContext.Provider value={fallbackValue}>
        {children}
      </MailWorkspaceContext.Provider>
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey="mail-workspace"
      title="Unable to load webmail"
      fallbackMessage="We could not connect to your live webmail workspace right now. Please try again."
      testId="mail-workspace-error"
    >
      <Suspense
        fallback={
          <MailWorkspaceContext.Provider value={loadingFallbackValue}>
            {children}
          </MailWorkspaceContext.Provider>
        }
      >
        {clerkEnabled ? (
          <ClerkMailBridge>
            {({ userId, isPro, hasManagedOutbound, isProLoading }) => (
              <MailWorkspaceLiveInner
                currentUserId={userId}
                isPro={isPro}
                hasManagedOutbound={hasManagedOutbound}
                isProLoading={isProLoading}
              >
                {children}
              </MailWorkspaceLiveInner>
            )}
          </ClerkMailBridge>
        ) : (
          <MailWorkspaceLiveInner
            currentUserId={null}
            isPro={false}
            hasManagedOutbound={false}
            isProLoading={false}
          >
            {children}
          </MailWorkspaceLiveInner>
        )}
      </Suspense>
    </DashboardErrorBoundary>
  );
}

export function MailEmptyIcon({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
      {children}
    </div>
  );
}

export function MailBrandBadge() {
  return (
    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground font-mono font-bold text-xs">
      <Mail className="h-3.5 w-3.5" aria-hidden="true" />
    </div>
  );
}
