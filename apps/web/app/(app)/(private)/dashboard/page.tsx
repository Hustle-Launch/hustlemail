/**
 * Dashboard page displaying live auth-scoped domain management backed by Convex `domains:list`.
 * Handles unavailable backend, auth session sync, loading skeletons, query error boundary,
 * empty state, live domain cards, and accessible confirmed deletion (`domains:remove`).
 * @module app/(app)/(private)/dashboard/page
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Globe,
  CheckCircle,
  AlertCircle,
  Clock,
  Loader2,
  MoreVertical,
  ExternalLink,
  Settings,
  Trash,
  Mail,
  Send,
  Shield,
  Plus,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConvexEnabled } from "@/components/convex-provider";
import { ProEntitlementBridge } from "@/components/billing/pro-entitlement";
import { ActivationTrackerBridge } from "@/components/dashboard/activation-tracker-bridge";
import { DashboardOnboardingChecklist } from "@/components/dashboard/dashboard-onboarding-checklist";
import { DashboardFallbackReadinessNudges } from "@/components/dashboard/dashboard-readiness-nudges";
import {
  DashboardDomainItem,
  domainsListRef,
  domainsRemoveRef,
} from "@/lib/convex-api";
import {
  buildActivationEventAttributes,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import { recordFallbackDomainsSeen } from "@/lib/resend-transition";
import {
  DEFAULT_FALLBACK_SENDER_EMAIL,
  buildDnsSettingsHref,
  buildDomainMailboxesHref,
  buildDomainSetupHref,
  buildSendTestEmailHref,
  deriveDashboardFallbackReadinessNudges,
  deriveDashboardOnboardingChecklist,
  formatConvexError,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  getFallbackSendingReason,
  getResendStatusMeta,
  getWeeklySinceDayUtc,
  isDomainOnFallbackSending,
  isDomainResendVerified,
  isDomainSendReady,
} from "@/lib/domains";

function StatusBadge({ status }: { status: string }) {
  const meta = getDomainStatusMeta(status);
  if (meta.tone === "emerald") {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-emerald-400">
        <CheckCircle className="h-4 w-4" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "indigo") {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-indigo-300">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  if (meta.tone === "amber") {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-amber-300">
        <Clock className="h-4 w-4" aria-hidden="true" />
        {meta.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm text-red-400">
      <AlertCircle className="h-4 w-4" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function formatDate(tsMs: number | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return "—";
  try {
    return new Date(tsMs).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function DomainsLoadingSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div role="status" className="sr-only">
        Loading your domains…
      </div>
      {[0, 1].map((idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-6"
        >
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-lg bg-zinc-800 animate-pulse" />
            <div className="space-y-2 flex-1">
              <div className="h-5 w-48 rounded bg-zinc-800 animate-pulse" />
              <div className="h-4 w-32 rounded bg-zinc-800/70 animate-pulse" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="h-20 rounded-lg bg-zinc-800/60 animate-pulse" />
            <div className="h-20 rounded-lg bg-zinc-800/60 animate-pulse" />
            <div className="sm:col-span-2 h-20 rounded-lg bg-zinc-800/60 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}

class DomainsErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          data-testid="domains-error-state"
          className="rounded-xl border border-red-900/60 bg-red-950/30 p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 text-red-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                Unable to load domains
              </h2>
              <p className="text-sm text-zinc-300">
                {formatConvexError(
                  this.state.error,
                  "We could not load your domains right now. Please try again."
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
              onClick={() => this.setState({ error: null })}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-zinc-300 hover:text-white"
              onClick={() => window.location.reload()}
            >
              Reload page
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function DashboardDomainsLive({
  isPro,
  hasManagedOutbound,
  isProLoading,
  ownerUserId,
  onTrackEvent,
}: {
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  ownerUserId: string | null;
  onTrackEvent: ActivationEventRecorder;
}) {
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const sinceDay = useMemo(() => getWeeklySinceDayUtc(), []);
  const domains = useQuery(
    domainsListRef,
    isAuthenticated ? { sinceDay } : "skip"
  );
  const removeDomain = useMutation(domainsRemoveRef);

  const [domainToDelete, setDomainToDelete] =
    useState<DashboardDomainItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const deletingRef = useRef(false);

  const domainList = useMemo(() => domains ?? [], [domains]);
  const fallbackReadinessModel = useMemo(
    () =>
      deriveDashboardFallbackReadinessNudges({
        domains: domainList,
        isPro,
        hasManagedOutbound,
        isProLoading,
      }),
    [domainList, isPro, hasManagedOutbound, isProLoading]
  );
  const onboardingChecklistModel = useMemo(
    () =>
      deriveDashboardOnboardingChecklist({
        domains: domainList,
        isPro,
        hasManagedOutbound,
        isProLoading,
      }),
    [domainList, isPro, hasManagedOutbound, isProLoading]
  );

  // Record fallback-sending observation (diff-gated, zero-PII) so domains that verify
  // in Resend via background cron trigger the one-time banner on `/dashboard/settings`.
  useEffect(() => {
    if (!isAuthenticated || domains === undefined || isProLoading || !hasManagedOutbound) {
      return;
    }
    recordFallbackDomainsSeen(domainList, { ownerUserId });
  }, [isAuthenticated, domains, domainList, isProLoading, hasManagedOutbound, ownerUserId]);

  const handleConfirmDelete = async () => {
    if (!domainToDelete || deletingRef.current) return;
    deletingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);
    const targetName = domainToDelete.name;
    try {
      await removeDomain({ id: domainToDelete._id });
      setDomainToDelete(null);
      setStatusAnnouncement(`Removed ${targetName}.`);
    } catch (err: unknown) {
      setDeleteError(
        formatConvexError(
          err,
          `Could not remove ${targetName}. Please try again.`
        )
      );
    } finally {
      deletingRef.current = false;
      setIsDeleting(false);
    }
  };

  if (isAuthLoading || (isAuthenticated && domains === undefined)) {
    return <DomainsLoadingSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <div
        role="alert"
        data-testid="domains-unauthenticated-state"
        className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-4"
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              Backend session unavailable
            </h2>
            <p className="text-sm text-zinc-200">
              Your sign-in session could not authenticate with the live domain
              service. Retry to refresh your session token, or sign in again.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
            onClick={() => window.location.reload()}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
          <Button asChild size="sm" variant="ghost" className="text-zinc-200">
            <Link href="/sign-in?redirect_url=/dashboard">Sign in again</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {domainList.length === 0 ? (
        <div
          data-testid="domains-empty-state"
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-16 text-center"
        >
          <Globe className="h-12 w-12 text-zinc-400" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-medium text-white">No domains yet</h2>
          <p className="mt-1 max-w-md text-sm text-zinc-400">
            Add your first custom domain to configure DNS records, create
            mailboxes, and start sending and receiving email.
          </p>
          <Link
            href="/dashboard/domains/new"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Domain
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <DashboardFallbackReadinessNudges
            model={fallbackReadinessModel}
            onTrackEvent={onTrackEvent}
          />
          <DashboardOnboardingChecklist
            model={onboardingChecklistModel}
            onTrackEvent={onTrackEvent}
          />
          <div className="grid gap-4" data-testid="domains-list">
          {domainList.map((domain) => {
            const encodedId = encodeURIComponent(domain._id);
            const setupHref = buildDomainSetupHref(domain._id);
            const mailboxesHref = buildDomainMailboxesHref(domain._id);
            const usersHref = `/dashboard/users?domainId=${encodedId}`;
            const settingsHref = `/dashboard/settings?domainId=${encodedId}`;
            const dnsSettingsHref = buildDnsSettingsHref(domain._id);
            const sendTestEmailHref = buildSendTestEmailHref(domain._id);
            const sendReady = isDomainSendReady(domain);
            const displayStatus = getEffectiveDomainStatus(domain);
            const hasResendSync = Boolean(
              domain.resendDomainId || domain.resendStatus
            );
            const resendVerified = isDomainResendVerified(domain);
            const isProFallback =
              !isProLoading && isPro && isDomainOnFallbackSending(domain);
            const showFallbackCardBanner = isProFallback;
            const fallbackReason = getFallbackSendingReason(domain);
            const showCardSendTestMenuItem =
              !isProLoading &&
              hasManagedOutbound &&
              sendReady &&
              domain.status !== "suspended";
            const resendMeta =
              hasResendSync && domain.status !== "suspended"
                ? getResendStatusMeta(domain.resendStatus, domain.resendRawStatus)
                : null;
            return (
              <div
                key={domain._id}
                className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 transition-colors hover:border-zinc-700"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
                      <Globe
                        className="h-6 w-6 text-indigo-400"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="truncate text-lg font-medium text-white">
                          {domain.name}
                        </h2>
                        <StatusBadge status={displayStatus} />
                        {resendMeta && (
                          <span
                            className={
                              resendMeta.tone === "emerald"
                                ? "inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-300"
                                : resendMeta.tone === "amber"
                                  ? "inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-200"
                                  : resendMeta.tone === "red"
                                    ? "inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-medium text-red-300"
                                    : "inline-flex items-center gap-1 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-200"
                            }
                          >
                            {resendMeta.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-zinc-400">
                        Added {formatDate(domain.createdAt)}
                        {domain.verifiedAt
                          ? ` · Verified ${formatDate(domain.verifiedAt)}`
                          : ""}
                      </p>
                    </div>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Actions for ${domain.name}`}
                        className="text-zinc-300 hover:text-white shrink-0"
                      >
                        <MoreVertical className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      <DropdownMenuItem asChild>
                        <Link href={setupHref}>
                          <Shield className="mr-2 h-4 w-4" aria-hidden="true" />
                          DNS Setup &amp; Verify
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={mailboxesHref}>
                          <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                          Manage Mailboxes
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href={usersHref}>
                          <Users className="mr-2 h-4 w-4" aria-hidden="true" />
                          Manage Users
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/mail/inbox">
                          <ExternalLink
                            className="mr-2 h-4 w-4"
                            aria-hidden="true"
                          />
                          Open Web Mail
                        </Link>
                      </DropdownMenuItem>
                      {showCardSendTestMenuItem && (
                        <DropdownMenuItem asChild>
                          <Link
                            href={sendTestEmailHref}
                            {...buildActivationEventAttributes({
                              event: "cta_send_test_email",
                              surface: "dashboard_domain_card",
                            })}
                            onClick={() =>
                              onTrackEvent({
                                domainId: domain._id,
                                event: "cta_send_test_email",
                                surface: "dashboard_domain_card",
                              })
                            }
                          >
                            <Send
                              className="mr-2 h-4 w-4"
                              aria-hidden="true"
                            />
                            Send Test Email
                          </Link>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem asChild>
                        <Link href={settingsHref}>
                          <Settings
                            className="mr-2 h-4 w-4"
                            aria-hidden="true"
                          />
                          Domain Settings
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-red-400 focus:text-red-300"
                        onSelect={() => {
                          setDeleteError(null);
                          setDomainToDelete(domain);
                        }}
                      >
                        <Trash className="mr-2 h-4 w-4" aria-hidden="true" />
                        Delete Domain
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {/* Stats */}
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-lg bg-zinc-800/50 p-3">
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs uppercase tracking-wide">
                        Mailboxes
                      </span>
                    </div>
                    <p className="mt-1 text-2xl font-semibold text-white">
                      {domain.mailboxCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-zinc-800/50 p-3">
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs uppercase tracking-wide">
                        This Week
                      </span>
                    </div>
                    <p className="mt-1 text-2xl font-semibold text-white">
                      {domain.messagesThisWeek}
                    </p>
                  </div>
                  <div className="sm:col-span-2 rounded-lg bg-zinc-800/50 p-3 flex flex-col justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-400">
                      <Shield className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs uppercase tracking-wide">
                        DNS Configuration
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {displayStatus === "suspended" ? (
                        <span className="text-sm text-red-300">
                          Domain suspended — contact support
                        </span>
                      ) : displayStatus === "verifying" ? (
                        <span className="text-sm text-indigo-300">
                          {sendReady
                            ? "Re-checking MX, SPF & DKIM records…"
                            : "Checking MX, SPF & DKIM records…"}
                        </span>
                      ) : sendReady ? (
                        showFallbackCardBanner ? (
                          <span className="text-sm text-amber-200 break-words">
                            Core DNS verified · Sending via{" "}
                            {DEFAULT_FALLBACK_SENDER_EMAIL} until Resend verifies
                          </span>
                        ) : (
                          <span className="text-sm text-emerald-300">
                            {resendVerified
                              ? "MX, SPF, DKIM & Resend verified"
                              : "MX, SPF & DKIM verified"}
                          </span>
                        )
                      ) : displayStatus === "failed" ? (
                        <span className="text-sm text-red-300">
                          {domain.status === "active"
                            ? "DNS verification failed — sending paused until fixed"
                            : "DNS verification failed — review records & re-check"}
                        </span>
                      ) : displayStatus === "dkim_unverified" ? (
                        <span className="text-sm text-amber-200">
                          DKIM verification required to send
                        </span>
                      ) : (
                        <span className="text-sm text-zinc-300">
                          MX, SPF &amp; DKIM verification required before sending
                        </span>
                      )}
                      {displayStatus !== "suspended" && (
                        <Link
                          href={
                            sendReady ||
                            displayStatus === "failed" ||
                            displayStatus === "dkim_unverified" ||
                            domain.status === "active"
                              ? dnsSettingsHref
                              : setupHref
                          }
                          {...(sendReady && showFallbackCardBanner
                            ? buildActivationEventAttributes({
                                event:
                                  fallbackReason === "unsynced"
                                    ? "cta_resend_sync"
                                    : "cta_resend_verify",
                                surface: "dashboard_domain_card",
                              })
                            : {})}
                          onClick={() => {
                            if (sendReady && showFallbackCardBanner) {
                              onTrackEvent({
                                domainId: domain._id,
                                event:
                                  fallbackReason === "unsynced"
                                    ? "cta_resend_sync"
                                    : "cta_resend_verify",
                                surface: "dashboard_domain_card",
                              });
                            }
                          }}
                          className="text-sm font-medium text-indigo-300 hover:text-indigo-200 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950 rounded"
                        >
                          {sendReady
                            ? showFallbackCardBanner
                              ? fallbackReason === "failed"
                                ? "Fix Resend DNS →"
                                : fallbackReason === "unsynced"
                                  ? "Sync with Resend →"
                                  : "Manage DNS & Resend →"
                              : "Manage DNS & DKIM →"
                            : displayStatus === "failed" ||
                                displayStatus === "dkim_unverified" ||
                                domain.status === "active"
                              ? "Fix DNS & DKIM →"
                              : "Configure DNS →"}
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* Accessible Delete Confirmation Dialog */}
      <Dialog
        open={domainToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDomainToDelete(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent
          disableClose={isDeleting}
          className="border-zinc-800 bg-zinc-900 text-zinc-100"
        >
          <DialogHeader>
            <DialogTitle className="text-white">
              Delete {domainToDelete?.name}?
            </DialogTitle>
            <DialogDescription className="text-zinc-300">
              This permanently deletes{" "}
              <strong className="text-white">{domainToDelete?.name}</strong> and
              schedules permanent removal of all mailboxes, messages, and
              statistics under this domain. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          {deleteError && (
            <div
              role="alert"
              className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
            >
              {deleteError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeleting}
              className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
              onClick={() => {
                setDomainToDelete(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isDeleting}
              className="bg-red-600 text-white hover:bg-red-500"
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting…
                </>
              ) : (
                "Delete Domain"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DomainsUnavailableState() {
  return (
    <div
      role="alert"
      data-testid="domains-backend-unavailable"
      className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-3"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-white">
            Live domain management is unavailable
          </h2>
          <p className="text-sm text-zinc-200">
            The backend connection is not configured for this environment.
            Verify authentication and Convex deployment settings, then reload.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function DomainsPage() {
  const convexEnabled = useConvexEnabled();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Domains</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage your email domains, mailboxes, and DNS verification
          </p>
        </div>
        {convexEnabled && (
          <Link
            href="/dashboard/domains/new"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Domain
          </Link>
        )}
      </div>

      {convexEnabled ? (
        <DomainsErrorBoundary>
          <ProEntitlementBridge>
            {({ isPro, hasManagedOutbound, isProLoading, userId }) => (
              <ActivationTrackerBridge>
                {(trackEvent) => (
                  <DashboardDomainsLive
                    isPro={isPro}
                    hasManagedOutbound={hasManagedOutbound}
                    isProLoading={isProLoading}
                    ownerUserId={userId}
                    onTrackEvent={trackEvent}
                  />
                )}
              </ActivationTrackerBridge>
            )}
          </ProEntitlementBridge>
        </DomainsErrorBoundary>
      ) : (
        <DomainsUnavailableState />
      )}
    </div>
  );
}
