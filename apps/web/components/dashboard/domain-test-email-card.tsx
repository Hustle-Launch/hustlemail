/**
 * In-app "Send test email" card for `/dashboard/settings`.
 *
 * Exports:
 * - `DomainTestEmailCardContent`: Pure presentational component (zero Convex/Clerk hooks)
 *   for deterministic SSR unit testing across every state.
 * - `DomainTestEmailCard`: Live container reading `isDomainSendReady` & `isEffectiveResendVerified`
 *   (zero duplicated verification predicates), guarding Clerk hooks behind `useClerkEnabled()`,
 *   invoking `POST /api/domains/test-email` (self-only, Pro-gated, rate-limited), and tracking
 *   delivery deterministically via unmodified `outbound:listByMailbox` + `outbound:getRetryState`.
 * @module components/dashboard/domain-test-email-card
 */

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useClerk, useUser } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  Send,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { clerkDarkAppearance, useClerkEnabled } from "@/components/clerk-provider";
import {
  outboundGetRetryStateRef,
  outboundListByMailboxRef,
  type MailboxSummary,
  type SafeDomainRecord,
} from "@/lib/convex-api";
import {
  DEFAULT_FALLBACK_SENDER_EMAIL,
  getEffectiveDomainStatus,
  isDomainSendReady,
  isEffectiveResendVerified,
  resolveTestEmailDeliveryState,
  type ActiveTestEmailRef,
  type TestEmailDeliveryState,
} from "@/lib/domains";
import { buildMailRouteHref } from "@/lib/mail";

export interface DomainTestEmailCardProps {
  domain: SafeDomainRecord;
  mailboxes: readonly MailboxSummary[] | undefined;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  onStatusAnnounce?: (message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

export interface DomainTestEmailCardContentProps {
  domain: SafeDomainRecord;
  mailboxes: readonly MailboxSummary[] | undefined;
  selectedMailboxId: string;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  accountEmail: string | null;
  accountEmailVerified: boolean;
  isAccountLoading: boolean;
  canOpenProfile: boolean;
  isSending: boolean;
  cooldownSecondsLeft: number;
  sendError: string | null;
  sendErrorUpgradeUrl: string | null;
  activeTestSend: ActiveTestEmailRef | null;
  deliveryState: TestEmailDeliveryState | null;
  dailyUsage: { used: number; limit: number } | null;
  onSelectMailbox: (mailboxId: string) => void;
  onSendTestEmail: () => void;
  onOpenProfile?: () => void;
}

interface AccountEmailSnapshot {
  accountEmail: string | null;
  accountEmailVerified: boolean;
  isAccountLoading: boolean;
  canOpenProfile: boolean;
  onOpenProfile?: () => void;
}

function ClerkAccountEmailBridge({
  children,
}: {
  children: (account: AccountEmailSnapshot) => React.ReactNode;
}) {
  const { isLoaded, user } = useUser();
  const { openUserProfile } = useClerk();

  const primary = user?.primaryEmailAddress ?? null;
  const accountEmail = primary?.emailAddress?.trim().toLowerCase() || null;
  const accountEmailVerified = Boolean(
    accountEmail && primary?.verification?.status === "verified"
  );

  return (
    <>
      {children({
        accountEmail,
        accountEmailVerified,
        isAccountLoading: !isLoaded,
        canOpenProfile: Boolean(isLoaded && user),
        onOpenProfile: () =>
          openUserProfile({ appearance: clerkDarkAppearance }),
      })}
    </>
  );
}

/**
 * Pure presentational "Send test email" card for SSR testing and live rendering.
 */
export function DomainTestEmailCardContent({
  domain,
  mailboxes,
  selectedMailboxId,
  hasManagedOutbound,
  isProLoading,
  accountEmail,
  accountEmailVerified,
  isAccountLoading,
  canOpenProfile,
  isSending,
  cooldownSecondsLeft,
  sendError,
  sendErrorUpgradeUrl,
  activeTestSend,
  deliveryState,
  dailyUsage,
  onSelectMailbox,
  onSendTestEmail,
  onOpenProfile,
}: DomainTestEmailCardContentProps) {
  const isSuspended = domain.status === "suspended";
  const sendReady = isDomainSendReady(domain);
  const effectiveStatus = getEffectiveDomainStatus(domain);
  const resendVerified = isEffectiveResendVerified(domain);
  const mailboxesLoading = mailboxes === undefined;
  const allMailboxes = mailboxes ?? [];
  const writableMailboxes = allMailboxes.filter((mb) => mb.type !== "alias");
  const onlyAliases = allMailboxes.length > 0 && writableMailboxes.length === 0;
  const selectedMailbox =
    writableMailboxes.find((mb) => mb._id === selectedMailboxId) ??
    writableMailboxes[0] ??
    null;
  const selectedMailboxAddress = selectedMailbox
    ? `${selectedMailbox.name}@${domain.name}`
    : null;

  // Suspended domains take precedence so we never pitch Pro on a suspended domain
  const showProCallout = !isSuspended && !isProLoading && !hasManagedOutbound;
  const showAccountUnverifiedNotice =
    !isSuspended &&
    !isProLoading &&
    hasManagedOutbound &&
    !isAccountLoading &&
    !accountEmailVerified;

  const canSend =
    !isSuspended &&
    !isProLoading &&
    hasManagedOutbound &&
    sendReady &&
    !mailboxesLoading &&
    Boolean(selectedMailbox) &&
    !isAccountLoading &&
    accountEmailVerified &&
    !isSending &&
    cooldownSecondsLeft <= 0;

  const mailboxesHref = `/dashboard/mailboxes?domainId=${encodeURIComponent(domain._id)}`;
  const sentHref = activeTestSend
    ? buildMailRouteHref("/mail/sent", activeTestSend.mailboxId)
    : null;

  return (
    <section
      id="send-test-email"
      tabIndex={-1}
      aria-labelledby="domain-test-email-heading"
      data-testid="domain-test-email-card"
      className="scroll-mt-20 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Send className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="domain-test-email-heading"
              className="text-lg font-medium text-white"
            >
              Send Test Email
            </h2>
            <p className="text-sm text-zinc-400">
              Verify live outbound delivery for{" "}
              <span className="font-mono text-zinc-200 break-all">
                {domain.name}
              </span>{" "}
              by sending one test message to your signed-in account email
            </p>
          </div>
        </div>

        {/* Sender mode preview badge (only when domain is send-ready and not suspended) */}
        {!isSuspended && sendReady && (
          <div className="shrink-0">
            {resendVerified ? (
              <span
                data-testid="test-email-sender-badge"
                data-sender-mode="custom"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Custom domain
              </span>
            ) : (
              <span
                data-testid="test-email-sender-badge"
                data-sender-mode="fallback"
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Fallback sender
              </span>
            )}
          </div>
        )}
      </div>

      {/* Suspended domain block (takes precedence over Pro callout) */}
      {isSuspended && (
        <div
          role="alert"
          data-testid="test-email-suspended-notice"
          className="flex items-start gap-2.5 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
            aria-hidden="true"
          />
          <span>
            {domain.name} is suspended. Outbound test emails are disabled until
            this domain is restored.
          </span>
        </div>
      )}

      {/* Calm Free-tier callout (suppressed while Pro entitlement hydrates or when suspended) */}
      {showProCallout && (
        <div
          data-testid="test-email-pro-callout"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-500/30 bg-indigo-950/25 px-4 py-3 text-sm text-zinc-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Shield
              className="h-4 w-4 shrink-0 text-indigo-300"
              aria-hidden="true"
            />
            <span>
              Sending live test emails requires HustleMail Pro managed outbound.
            </span>
          </div>
          <Link
            href="/dashboard/billing"
            className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded shrink-0"
          >
            Upgrade to Pro
          </Link>
        </div>
      )}

      {/* Core DNS not ready notice */}
      {!isSuspended && !sendReady && (
        <div
          data-testid="test-email-dns-not-ready"
          className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <span>
            {effectiveStatus === "verifying"
              ? `Live DNS verification is running for ${domain.name}. Test email sending unlocks once MX, SPF, and 2048-bit DKIM pass.`
              : `Verify your MX, SPF, and 2048-bit DKIM DNS records above before sending a test email from ${domain.name}.`}
          </span>
        </div>
      )}

      {/* Controls: Sender Mailbox + Locked Signed-In Recipient */}
      {!isSuspended && (
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Sender mailbox selector */}
          <div className="space-y-1.5">
            <label
              htmlFor={`test-email-mailbox-${domain._id}`}
              className="block text-sm font-medium text-zinc-200"
            >
              Send from mailbox
            </label>
            {mailboxesLoading ? (
              <div
                aria-busy="true"
                data-testid="test-email-mailboxes-loading"
                className="flex min-h-10 items-center rounded-md border border-zinc-800 bg-zinc-950/70 px-3 text-sm text-zinc-400"
              >
                Loading mailboxes…
              </div>
            ) : writableMailboxes.length === 0 ? (
              <div
                data-testid="test-email-no-mailboxes"
                className="rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2.5 text-xs text-zinc-300 space-y-1.5"
              >
                <p>
                  {onlyAliases
                    ? "Only forwarding aliases exist on this domain. Aliases forward incoming mail and cannot send."
                    : `No personal or shared mailboxes exist on ${domain.name} yet.`}
                </p>
                <Link
                  href={mailboxesHref}
                  className="inline-block font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
                >
                  Create a mailbox
                </Link>
              </div>
            ) : (
              <select
                id={`test-email-mailbox-${domain._id}`}
                value={selectedMailbox?._id ?? ""}
                disabled={isSending || !hasManagedOutbound || !sendReady}
                aria-describedby={`test-email-from-preview-${domain._id}`}
                onChange={(e) => onSelectMailbox(e.target.value)}
                className="flex min-h-10 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60"
              >
                {writableMailboxes.map((mb) => (
                  <option key={mb._id} value={mb._id}>
                    {mb.name}@{domain.name} ({mb.type})
                  </option>
                ))}
              </select>
            )}

            {selectedMailboxAddress && (
              <p
                id={`test-email-from-preview-${domain._id}`}
                className="text-xs text-zinc-400 break-words"
              >
                {sendReady ? (
                  resendVerified ? (
                    <>
                      Sends directly from{" "}
                      <span className="font-mono text-zinc-200 break-all">
                        {selectedMailboxAddress}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Sends via fallback{" "}
                      <span className="font-mono text-zinc-200 break-all">
                        {DEFAULT_FALLBACK_SENDER_EMAIL}
                      </span>{" "}
                      (Reply-To:{" "}
                      <span className="font-mono text-zinc-200 break-all">
                        {selectedMailboxAddress}
                      </span>
                      ).{" "}
                      <a
                        href="#dns-dkim"
                        className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
                      >
                        Complete Resend verification above
                      </a>{" "}
                      to test direct{" "}
                      <span className="font-mono text-zinc-200">
                        @{domain.name}
                      </span>{" "}
                      sending.
                    </>
                  )
                ) : (
                  <>
                    Mailbox selected:{" "}
                    <span className="font-mono text-zinc-200 break-all">
                      {selectedMailboxAddress}
                    </span>
                    .
                  </>
                )}
              </p>
            )}
          </div>

          {/* Locked read-only signed-in recipient display */}
          <div className="space-y-1.5">
            <span
              id={`test-email-recipient-label-${domain._id}`}
              className="block text-sm font-medium text-zinc-200"
            >
              Recipient (locked to your account)
            </span>
            <div
              role="group"
              aria-labelledby={`test-email-recipient-label-${domain._id}`}
              data-testid="test-email-recipient-display"
              className="flex min-h-10 items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-sm text-zinc-100"
            >
              <Lock
                className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                aria-hidden="true"
              />
              {isAccountLoading ? (
                <span className="text-zinc-400">Loading account email…</span>
              ) : accountEmail ? (
                <span className="font-mono text-zinc-100 break-all">
                  {accountEmail}
                </span>
              ) : (
                <span className="text-amber-200">
                  No verified primary email on file
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              For security, test emails can only be delivered to your signed-in
              verified account email address.
            </p>
          </div>
        </div>
      )}

      {/* Unverified/missing Clerk primary email recovery guidance */}
      {showAccountUnverifiedNotice && (
        <div
          role="alert"
          data-testid="test-email-unverified-account"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <span>
            Verify your primary account email address before sending a test
            email.
          </span>
          {canOpenProfile && onOpenProfile ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenProfile}
              className="min-h-9 border-amber-400/50 bg-amber-950/40 text-amber-100 hover:bg-amber-900/50"
            >
              Manage Profile
            </Button>
          ) : (
            <a
              href="#account-security-heading"
              className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
            >
              Review Account &amp; Security
            </a>
          )}
        </div>
      )}

      {/* One-shot error / 429 alert banner */}
      {sendError && (
        <div
          role="alert"
          data-testid="test-email-error-banner"
          className="flex items-start gap-2.5 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
            aria-hidden="true"
          />
          <span className="min-w-0 break-words">
            {sendError}
            {sendErrorUpgradeUrl &&
              sendErrorUpgradeUrl.startsWith("/") &&
              !sendErrorUpgradeUrl.startsWith("//") && (
                <>
                  {" "}
                  <Link
                    href={sendErrorUpgradeUrl}
                    className="font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded"
                  >
                    Upgrade to Pro
                  </Link>
                </>
              )}
          </span>
        </div>
      )}

      {/* Live delivery status banner */}
      {activeTestSend && deliveryState && (
        <div
          role={deliveryState.kind === "failed" ? "alert" : "status"}
          data-testid="test-email-status-banner"
          data-delivery-state={deliveryState.kind}
          className={
            deliveryState.kind === "failed"
              ? "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200"
              : deliveryState.kind === "retrying"
                ? "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
                : deliveryState.kind === "sent"
                  ? "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200"
                  : "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-indigo-500/40 bg-indigo-950/30 px-4 py-3 text-sm text-indigo-100"
          }
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {deliveryState.kind === "failed" ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                aria-hidden="true"
              />
            ) : deliveryState.kind === "retrying" ? (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                aria-hidden="true"
              />
            ) : deliveryState.kind === "sent" ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300"
                aria-hidden="true"
              />
            ) : deliveryState.kind === "submitted" ? (
              <Send
                className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
                aria-hidden="true"
              />
            ) : (
              <Loader2
                className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-300"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 space-y-1">
              <p className="break-words">{deliveryState.message}</p>
              <p className="text-xs opacity-90 break-words">
                From:{" "}
                <span className="font-mono break-all">
                  {activeTestSend.from}
                </span>
                {!activeTestSend.usingCustomDomain && (
                  <>
                    {" "}
                    · Reply-To:{" "}
                    <span className="font-mono break-all">
                      {activeTestSend.replyTo}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {sentHref && (
            <Link
              href={sentHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-300 underline hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded shrink-0"
            >
              View in Sent
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}

      {/* Action Footer */}
      {!isSuspended && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-zinc-400 space-y-0.5">
            <p>
              Rate-limited to 1 test per minute and 5 per UTC day.
              {dailyUsage
                ? ` (${dailyUsage.used} of ${dailyUsage.limit} used today)`
                : ""}
            </p>
            {cooldownSecondsLeft > 0 && (
              <p aria-live="off" className="text-amber-200">
                Next test available in {cooldownSecondsLeft}s.
              </p>
            )}
          </div>
          <Button
            type="button"
            disabled={!canSend}
            onClick={onSendTestEmail}
            className="min-h-10 bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSending ? (
              <>
                <Loader2
                  className="mr-2 h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
                Sending test…
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                Send test email
              </>
            )}
          </Button>
        </div>
      )}
    </section>
  );
}

function DomainTestEmailCardInner({
  domain,
  mailboxes,
  hasManagedOutbound,
  isProLoading,
  account,
  onStatusAnnounce,
  onBusyChange,
}: DomainTestEmailCardProps & { account: AccountEmailSnapshot }) {
  const { isAuthenticated } = useConvexAuth();

  const writableMailboxes = useMemo(
    () => (mailboxes ?? []).filter((mb) => mb.type !== "alias"),
    [mailboxes]
  );

  const [selectedMailboxId, setSelectedMailboxId] = useState<string>(
    () => writableMailboxes[0]?._id ?? ""
  );
  const [isSending, setIsSending] = useState(false);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState(0);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendErrorUpgradeUrl, setSendErrorUpgradeUrl] = useState<string | null>(
    null
  );
  const [activeTestSend, setActiveTestSend] =
    useState<ActiveTestEmailRef | null>(null);
  const [dailyUsage, setDailyUsage] = useState<{
    used: number;
    limit: number;
  } | null>(null);

  const sendingRef = useRef(false);
  const unmountedRef = useRef(false);
  const requestEpochRef = useRef(0);
  const activeDomainIdRef = useRef(domain._id);
  activeDomainIdRef.current = domain._id;
  const fetchAbortRef = useRef<AbortController | null>(null);
  const onBusyChangeRef = useRef(onBusyChange);
  onBusyChangeRef.current = onBusyChange;
  const onStatusAnnounceRef = useRef(onStatusAnnounce);
  onStatusAnnounceRef.current = onStatusAnnounce;
  const announcedDeliveryKindRef = useRef<string | null>(null);

  // Reconcile selected mailbox when reactive mailbox list loads or selected mailbox is removed
  useEffect(() => {
    if (writableMailboxes.length === 0) {
      if (selectedMailboxId) setSelectedMailboxId("");
      return;
    }
    if (!writableMailboxes.some((mb) => mb._id === selectedMailboxId)) {
      setSelectedMailboxId(writableMailboxes[0]._id);
    }
  }, [writableMailboxes, selectedMailboxId]);

  useEffect(() => {
    onBusyChangeRef.current?.(isSending);
  }, [isSending]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
      onBusyChangeRef.current?.(false);
    };
  }, []);

  // Reset transient state cleanly if domain changes without remounting
  useEffect(() => {
    requestEpochRef.current += 1;
    fetchAbortRef.current?.abort();
    fetchAbortRef.current = null;
    sendingRef.current = false;
    announcedDeliveryKindRef.current = null;
    setIsSending(false);
    setSendError(null);
    setSendErrorUpgradeUrl(null);
    setActiveTestSend(null);
    setCooldownSecondsLeft(0);
  }, [domain._id]);

  // Visual-only cooldown countdown timer (kept outside aria-live regions)
  useEffect(() => {
    if (cooldownSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setCooldownSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSecondsLeft > 0]);

  // Conditionally subscribe ONLY while an active test email is being tracked
  const outboundItems = useQuery(
    outboundListByMailboxRef,
    isAuthenticated && activeTestSend
      ? { mailboxId: activeTestSend.mailboxId }
      : "skip"
  );
  const retryState = useQuery(
    outboundGetRetryStateRef,
    isAuthenticated && activeTestSend
      ? { queueId: activeTestSend.queueId }
      : "skip"
  );

  const deliveryState = useMemo(
    () =>
      activeTestSend
        ? resolveTestEmailDeliveryState(activeTestSend, outboundItems, retryState)
        : null,
    [activeTestSend, outboundItems, retryState]
  );

  useEffect(() => {
    if (!deliveryState) return;
    if (
      (deliveryState.kind === "sent" || deliveryState.kind === "failed") &&
      announcedDeliveryKindRef.current !== deliveryState.kind
    ) {
      announcedDeliveryKindRef.current = deliveryState.kind;
      onStatusAnnounceRef.current?.(deliveryState.message);
    }
  }, [deliveryState]);

  const handleSendTestEmail = async () => {
    if (
      sendingRef.current ||
      isSending ||
      !hasManagedOutbound ||
      !isDomainSendReady(domain) ||
      domain.status === "suspended" ||
      !selectedMailboxId ||
      !account.accountEmailVerified ||
      cooldownSecondsLeft > 0
    ) {
      return;
    }

    const reqEpoch = requestEpochRef.current;
    const targetDomainId = domain._id;
    const targetMailboxId = selectedMailboxId;

    sendingRef.current = true;
    announcedDeliveryKindRef.current = null;
    setIsSending(true);
    setSendError(null);
    setSendErrorUpgradeUrl(null);
    setActiveTestSend(null);

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    try {
      const res = await fetch("/api/domains/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domainId: targetDomainId,
          mailboxId: targetMailboxId,
        }),
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        queued?: boolean;
        queueId?: string;
        to?: string;
        from?: string;
        replyTo?: string;
        usingCustomDomain?: boolean;
        dailyUsed?: number;
        dailyLimit?: number;
        retryAfterSeconds?: number;
        error?: string;
        upgradeUrl?: string;
      };

      if (
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetDomainId
      ) {
        return;
      }

      if (!res.ok) {
        const msg =
          typeof payload.error === "string" && payload.error.trim()
            ? payload.error.trim()
            : "Could not send test email right now. Please try again.";
        setSendError(msg);
        if (typeof payload.upgradeUrl === "string" && payload.upgradeUrl) {
          setSendErrorUpgradeUrl(payload.upgradeUrl);
        }
        if (res.status === 429) {
          const headerSecs = Number.parseInt(
            res.headers.get("retry-after") ?? "",
            10
          );
          const bodySecs =
            typeof payload.retryAfterSeconds === "number"
              ? payload.retryAfterSeconds
              : NaN;
          const retrySecs =
            Number.isFinite(bodySecs) && bodySecs > 0
              ? bodySecs
              : Number.isFinite(headerSecs) && headerSecs > 0
                ? headerSecs
                : 0;
          if (retrySecs > 0 && retrySecs <= 60) {
            setCooldownSecondsLeft(Math.ceil(retrySecs));
          }
        }
        return;
      }

      if (
        payload.queued &&
        typeof payload.queueId === "string" &&
        typeof payload.to === "string" &&
        typeof payload.from === "string" &&
        typeof payload.replyTo === "string"
      ) {
        setActiveTestSend({
          queueId: payload.queueId,
          mailboxId: targetMailboxId,
          to: payload.to,
          from: payload.from,
          replyTo: payload.replyTo,
          usingCustomDomain: Boolean(payload.usingCustomDomain),
        });
        if (
          typeof payload.dailyUsed === "number" &&
          typeof payload.dailyLimit === "number"
        ) {
          setDailyUsage({
            used: payload.dailyUsed,
            limit: payload.dailyLimit,
          });
        }
        setCooldownSecondsLeft(60);
        onStatusAnnounceRef.current?.(
          `Test email queued for ${payload.to} from ${payload.from}.`
        );
      } else {
        setSendError("Unexpected response while queuing test email.");
      }
    } catch {
      if (
        controller.signal.aborted ||
        unmountedRef.current ||
        requestEpochRef.current !== reqEpoch ||
        activeDomainIdRef.current !== targetDomainId
      ) {
        return;
      }
      setSendError(
        "Network error while sending test email. Please try again."
      );
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
      }
      if (
        requestEpochRef.current === reqEpoch &&
        activeDomainIdRef.current === targetDomainId
      ) {
        sendingRef.current = false;
        if (!unmountedRef.current) {
          setIsSending(false);
        }
      }
    }
  };

  return (
    <DomainTestEmailCardContent
      domain={domain}
      mailboxes={mailboxes}
      selectedMailboxId={selectedMailboxId}
      hasManagedOutbound={hasManagedOutbound}
      isProLoading={isProLoading}
      accountEmail={account.accountEmail}
      accountEmailVerified={account.accountEmailVerified}
      isAccountLoading={account.isAccountLoading}
      canOpenProfile={account.canOpenProfile}
      isSending={isSending}
      cooldownSecondsLeft={cooldownSecondsLeft}
      sendError={sendError}
      sendErrorUpgradeUrl={sendErrorUpgradeUrl}
      activeTestSend={activeTestSend}
      deliveryState={deliveryState}
      dailyUsage={dailyUsage}
      onSelectMailbox={(nextId) => {
        setSelectedMailboxId(nextId);
        setSendError(null);
      }}
      onSendTestEmail={() => void handleSendTestEmail()}
      onOpenProfile={account.onOpenProfile}
    />
  );
}

export function DomainTestEmailCard(props: DomainTestEmailCardProps) {
  const clerkEnabled = useClerkEnabled();
  if (!clerkEnabled) {
    return (
      <DomainTestEmailCardInner
        {...props}
        account={{
          accountEmail: null,
          accountEmailVerified: false,
          isAccountLoading: false,
          canOpenProfile: false,
        }}
      />
    );
  }
  return (
    <ClerkAccountEmailBridge>
      {(account) => <DomainTestEmailCardInner {...props} account={account} />}
    </ClerkAccountEmailBridge>
  );
}
