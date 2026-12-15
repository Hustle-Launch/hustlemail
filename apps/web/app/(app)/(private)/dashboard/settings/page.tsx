/**
 * Live Settings page combining:
 * 1. Domain Email Settings backed by Convex (`domains:listBasic`, `mailboxes:listByDomain`, `domains:updateConfig`)
 * 2. Account & Security backed by Clerk (`useUser`, `useClerk().openUserProfile`) — decoupled from domain state
 * 3. Billing & Programmatic Access summary (honest status, zero hardcoded placeholder keys)
 * @module app/(app)/(private)/dashboard/settings/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Settings,
  Shield,
  Key,
  CreditCard,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Terminal,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clerkDarkAppearance, useClerkEnabled } from "@/components/clerk-provider";
import { useConvexEnabled } from "@/components/convex-provider";
import { ProEntitlementBridge } from "@/components/billing/pro-entitlement";
import { ActivationTrackerBridge } from "@/components/dashboard/activation-tracker-bridge";
import {
  DashboardErrorBoundary,
  DashboardNoDomainsState,
  DashboardUnauthenticatedState,
  DashboardUnavailableState,
  DomainSelectorBar,
} from "@/components/dashboard/dashboard-convex-states";
import { DomainDnsPanel } from "@/components/dashboard/domain-dns-panel";
import { DomainTestEmailCard } from "@/components/dashboard/domain-test-email-card";
import { ResendVerifiedTransitionBanner } from "@/components/dashboard/resend-verified-transition-banner";
import {
  MailboxSummary,
  SafeDomainRecord,
  domainsGetDnsRecordsRef,
  domainsListBasicRef,
  domainsUpdateConfigRef,
  mailboxesListByDomainRef,
} from "@/lib/convex-api";
import type { ActivationEventRecorder } from "@/lib/analytics";
import {
  formatConvexError,
  hasVerifiedTestEmail,
  isDomainOnFallbackSending,
  isDomainSendReady,
  isEffectiveResendVerified,
  resolveSelectedDomainId,
  validateDomainSettingsConfig,
} from "@/lib/domains";
import {
  computeResendVerificationEpochHash,
  evaluateResendVerifiedTransition,
  markResendPromptCompleted,
  markResendPromptDismissed,
  markResendPromptToastShown,
  readResendTransitionStore,
  recordFallbackDomainsSeen,
} from "@/lib/resend-transition";

type LargeFileStrategy = "store" | "bounce" | "byo";

function SettingsDomainSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <div role="status" className="sr-only">
        Loading domain settings…
      </div>
      <div
        aria-hidden="true"
        className="h-12 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-64 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
    </div>
  );
}

function formatMbFromBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (!Number.isFinite(mb) || mb <= 0) return "10";
  return Number.isInteger(mb) ? String(mb) : String(Math.round(mb * 10) / 10);
}

function DomainSettingsForm({
  domain,
  mailboxes,
  onStatusAnnounce,
  onBusyChange,
}: {
  domain: SafeDomainRecord;
  mailboxes: readonly MailboxSummary[] | undefined;
  onStatusAnnounce: (msg: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const updateConfig = useMutation(domainsUpdateConfigRef);

  const [spamThresholdText, setSpamThresholdText] = useState(
    String(domain.config.spamThreshold)
  );
  const [largeFileStrategy, setLargeFileStrategy] =
    useState<LargeFileStrategy>(domain.config.largeFileStrategy);
  const [maxAttachmentSizeMbText, setMaxAttachmentSizeMbText] = useState(
    formatMbFromBytes(domain.config.maxAttachmentSize)
  );
  const [catchAllMailbox, setCatchAllMailbox] = useState(
    domain.config.catchAllMailbox ?? ""
  );

  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      onBusyChange(false);
    };
  }, [onBusyChange]);

  const persistedSnapshot = useMemo(
    () => ({
      spamThresholdText: String(domain.config.spamThreshold),
      largeFileStrategy: domain.config.largeFileStrategy,
      maxAttachmentSizeMbText: formatMbFromBytes(
        domain.config.maxAttachmentSize
      ),
      catchAllMailbox: domain.config.catchAllMailbox ?? "",
    }),
    [
      domain.config.spamThreshold,
      domain.config.largeFileStrategy,
      domain.config.maxAttachmentSize,
      domain.config.catchAllMailbox,
    ]
  );

  const isDirty =
    spamThresholdText !== persistedSnapshot.spamThresholdText ||
    largeFileStrategy !== persistedSnapshot.largeFileStrategy ||
    maxAttachmentSizeMbText !== persistedSnapshot.maxAttachmentSizeMbText ||
    catchAllMailbox !== persistedSnapshot.catchAllMailbox;

  // Sync external reactive Convex updates only when the user has no unsaved edits
  const prevSnapshotRef = useRef(persistedSnapshot);
  useEffect(() => {
    const prev = prevSnapshotRef.current;
    prevSnapshotRef.current = persistedSnapshot;
    const wasCleanBeforeUpdate =
      spamThresholdText === prev.spamThresholdText &&
      largeFileStrategy === prev.largeFileStrategy &&
      maxAttachmentSizeMbText === prev.maxAttachmentSizeMbText &&
      catchAllMailbox === prev.catchAllMailbox;

    if (wasCleanBeforeUpdate) {
      setSpamThresholdText(persistedSnapshot.spamThresholdText);
      setLargeFileStrategy(persistedSnapshot.largeFileStrategy);
      setMaxAttachmentSizeMbText(persistedSnapshot.maxAttachmentSizeMbText);
      setCatchAllMailbox(persistedSnapshot.catchAllMailbox);
    }
  }, [
    persistedSnapshot,
    spamThresholdText,
    largeFileStrategy,
    maxAttachmentSizeMbText,
    catchAllMailbox,
  ]);

  const mailboxesLoading = mailboxes === undefined;
  const mailboxList = mailboxes ?? [];
  const hasOrphanedCatchAll =
    Boolean(catchAllMailbox) &&
    !mailboxesLoading &&
    !mailboxList.some((mb) => mb.name === catchAllMailbox);

  const handleReset = () => {
    setSpamThresholdText(persistedSnapshot.spamThresholdText);
    setLargeFileStrategy(persistedSnapshot.largeFileStrategy);
    setMaxAttachmentSizeMbText(persistedSnapshot.maxAttachmentSizeMbText);
    setCatchAllMailbox(persistedSnapshot.catchAllMailbox);
    setFieldError(null);
    setSubmitError(null);
    setSavedNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || mailboxesLoading) return;

    const validation = validateDomainSettingsConfig({
      spamThresholdText,
      largeFileStrategy,
      maxAttachmentSizeMbText,
      catchAllMailbox,
    });
    if (!validation.valid || !validation.value) {
      setFieldError(validation.error);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    onBusyChange(true);
    setFieldError(null);
    setSubmitError(null);
    setSavedNotice(null);

    try {
      await updateConfig({
        id: domain._id,
        config: {
          spamThreshold: validation.value.spamThreshold,
          largeFileStrategy: validation.value.largeFileStrategy,
          maxAttachmentSize: validation.value.maxAttachmentSize,
          catchAllMailbox: validation.value.catchAllMailbox,
        },
      });
      if (!isMountedRef.current) return;
      // Canonicalize numeric formatting so equivalent inputs ("0.70", "10.0") clear isDirty
      setSpamThresholdText(String(validation.value.spamThreshold));
      setMaxAttachmentSizeMbText(
        formatMbFromBytes(validation.value.maxAttachmentSize)
      );
      setCatchAllMailbox(validation.value.catchAllMailbox);
      const msg = `Saved email settings for ${domain.name}.`;
      setSavedNotice(msg);
      onStatusAnnounce(msg);
    } catch (err: unknown) {
      if (!isMountedRef.current) return;
      setSubmitError(
        formatConvexError(
          err,
          `Could not save settings for ${domain.name}. Please try again.`
        )
      );
    } finally {
      savingRef.current = false;
      if (isMountedRef.current) {
        setIsSaving(false);
        onBusyChange(false);
      }
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        {/* Spam Threshold */}
        <div className="space-y-1.5">
          <label
            htmlFor="settings-spam-threshold"
            className="block text-sm font-medium text-zinc-200"
          >
            Spam score threshold
          </label>
          <Input
            id="settings-spam-threshold"
            type="number"
            inputMode="decimal"
            min="0"
            max="1"
            step="0.05"
            value={spamThresholdText}
            disabled={isSaving}
            aria-describedby="settings-spam-hint"
            onChange={(e) => {
              setSpamThresholdText(e.target.value);
              setFieldError(null);
              setSavedNotice(null);
            }}
            className="border-zinc-700 bg-zinc-950 text-white"
          />
          <p id="settings-spam-hint" className="text-xs text-zinc-400">
            Range 0.0–1.0. Lower values filter more aggressively; default is 0.7.
          </p>
        </div>

        {/* Max Attachment Size */}
        <div className="space-y-1.5">
          <label
            htmlFor="settings-max-attachment"
            className="block text-sm font-medium text-zinc-200"
          >
            Max attachment size (MB)
          </label>
          <Input
            id="settings-max-attachment"
            type="number"
            inputMode="decimal"
            min="1"
            max="50"
            step="1"
            value={maxAttachmentSizeMbText}
            disabled={isSaving}
            aria-describedby="settings-attachment-hint"
            onChange={(e) => {
              setMaxAttachmentSizeMbText(e.target.value);
              setFieldError(null);
              setSavedNotice(null);
            }}
            className="border-zinc-700 bg-zinc-950 text-white"
          />
          <p id="settings-attachment-hint" className="text-xs text-zinc-400">
            Between 1 MB and 50 MB per incoming email.
          </p>
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {/* Large File Strategy */}
        <div className="space-y-1.5">
          <label
            htmlFor="settings-large-file-strategy"
            className="block text-sm font-medium text-zinc-200"
          >
            Oversized attachment handling
          </label>
          <select
            id="settings-large-file-strategy"
            value={largeFileStrategy}
            disabled={isSaving}
            aria-describedby="settings-strategy-hint"
            onChange={(e) => {
              setLargeFileStrategy(e.target.value as LargeFileStrategy);
              setFieldError(null);
              setSavedNotice(null);
            }}
            className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <option value="bounce">Reject oversized emails (Bounce)</option>
            <option value="store">
              Store attachments in HustleMail cloud storage
            </option>
            <option value="byo">Use external storage link (Bring Your Own)</option>
          </select>
          <p id="settings-strategy-hint" className="text-xs text-zinc-400">
            Applies when an incoming message exceeds your attachment size limit.
          </p>
        </div>

        {/* Catch-All Mailbox */}
        <div className="space-y-1.5">
          <label
            htmlFor="settings-catch-all"
            className="block text-sm font-medium text-zinc-200"
          >
            Catch-all mailbox
          </label>
          <select
            id="settings-catch-all"
            value={catchAllMailbox}
            disabled={isSaving || mailboxesLoading}
            aria-describedby="settings-catchall-hint"
            onChange={(e) => {
              setCatchAllMailbox(e.target.value);
              setFieldError(null);
              setSavedNotice(null);
            }}
            className="flex h-9 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60"
          >
            <option value="">
              {mailboxesLoading
                ? "Loading mailboxes…"
                : "Disabled (reject unknown addresses)"}
            </option>
            {mailboxesLoading && catchAllMailbox && (
              <option value={catchAllMailbox}>
                {catchAllMailbox}@{domain.name}
              </option>
            )}
            {hasOrphanedCatchAll && (
              <option value={catchAllMailbox}>
                {catchAllMailbox}@{domain.name} (mailbox deleted — select another
                or disable)
              </option>
            )}
            {mailboxList.map((mb) => (
              <option key={mb._id} value={mb.name}>
                {mb.name}@{domain.name} ({mb.type})
              </option>
            ))}
          </select>
          <p id="settings-catchall-hint" className="text-xs text-zinc-400">
            Routes mail sent to unmatched addresses on {domain.name}.
          </p>
        </div>
      </div>

      {(fieldError || submitError) && (
        <div
          role="alert"
          className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200"
        >
          {fieldError ?? submitError}
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-sm text-emerald-200"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-emerald-400"
            aria-hidden="true"
          />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          disabled={isSaving || !isDirty}
          onClick={handleReset}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-800"
        >
          Reset
        </Button>
        <Button
          type="submit"
          disabled={isSaving || mailboxesLoading || !isDirty}
          className="bg-indigo-600 text-white hover:bg-indigo-500"
        >
          {isSaving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Saving…
            </>
          ) : (
            "Save Settings"
          )}
        </Button>
      </div>
    </form>
  );
}

function DomainSettingsLiveSection({
  requestedDomainId,
  isPro,
  hasManagedOutbound,
  isProLoading,
  ownerUserId,
  onTrackEvent,
}: {
  requestedDomainId: string | null;
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  ownerUserId: string | null;
  onTrackEvent: ActivationEventRecorder;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();

  const domains = useQuery(
    domainsListBasicRef,
    isAuthenticated ? {} : "skip"
  );

  const { selectedId: selectedDomainId, wasInvalidRequest } = useMemo(
    () => resolveSelectedDomainId(domains ?? [], requestedDomainId),
    [domains, requestedDomainId]
  );

  const selectedDomain = useMemo(
    () => (domains ?? []).find((d) => d._id === selectedDomainId) ?? null,
    [domains, selectedDomainId]
  );

  const mailboxes = useQuery(
    mailboxesListByDomainRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId }
      : "skip"
  );

  const dnsRecords = useQuery(
    domainsGetDnsRecordsRef,
    isAuthenticated && selectedDomainId ? { id: selectedDomainId } : "skip"
  );

  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const [isFormBusy, setIsFormBusy] = useState(false);
  const [isDnsBusy, setIsDnsBusy] = useState(false);
  const [isTestEmailBusy, setIsTestEmailBusy] = useState(false);
  const [transitionRevision, setTransitionRevision] = useState(0);
  const handledHashScrollKeyRef = useRef<string | null>(null);
  const suppressHashScrollRef = useRef(false);
  const selfNavigatedDomainIdRef = useRef<string | null>(null);
  const inMemoryFallbackIdsRef = useRef<Set<string>>(new Set());
  const inMemoryToastedKeysRef = useRef<Set<string>>(new Set());
  const inMemoryDismissedKeysRef = useRef<Set<string>>(new Set());
  const activeToastIdRef = useRef<string | null>(null);
  const isSettingsMountedRef = useRef(true);

  // Capture in-memory fallback state immediately (even while Clerk Pro entitlement hydrates)
  // so a fast live fallback -> Resend Verified transition during hydration is never missed.
  useEffect(() => {
    if (!isAuthenticated || !domains) return;
    for (const domain of domains) {
      if (isDomainOnFallbackSending(domain)) {
        inMemoryFallbackIdsRef.current.add(domain._id);
      }
    }
  }, [isAuthenticated, domains]);

  // Persist fallback observation (diff-gated) and auto-acknowledge completed custom tests
  useEffect(() => {
    if (!isAuthenticated || !domains || isProLoading || !hasManagedOutbound) {
      return;
    }
    const recordedFallback = recordFallbackDomainsSeen(domains, {
      inMemoryFallbackIds: inMemoryFallbackIdsRef.current,
      ownerUserId,
    });
    let completedAny = false;
    for (const domain of domains) {
      if (
        domain.status !== "suspended" &&
        isDomainSendReady(domain) &&
        isEffectiveResendVerified(domain) &&
        hasVerifiedTestEmail(domain)
      ) {
        const epochHash = computeResendVerificationEpochHash(domain);
        if (epochHash) {
          const toastId = `resend-verified:${domain._id}`;
          if (activeToastIdRef.current === toastId) {
            toast.dismiss(toastId);
            activeToastIdRef.current = null;
          }
          inMemoryDismissedKeysRef.current.add(`${domain._id}:${epochHash}`);
          const wrote = markResendPromptCompleted(domain._id, epochHash, {
            inMemoryFallbackIds: inMemoryFallbackIdsRef.current,
            inMemoryToastedKeys: inMemoryToastedKeysRef.current,
            ownerUserId,
          });
          if (wrote) completedAny = true;
        }
      }
    }
    if (recordedFallback || completedAny) {
      setTransitionRevision((rev) => rev + 1);
    }
  }, [isAuthenticated, domains, isProLoading, hasManagedOutbound, ownerUserId]);

  const resendTransitionState = useMemo(() => {
    void transitionRevision;
    return evaluateResendVerifiedTransition({
      domain: selectedDomain,
      mailboxes,
      isAuthenticated,
      isProLoading,
      hasManagedOutbound,
      wasInvalidRequest,
      hasFallbackNotice: Boolean(fallbackNotice),
      store: readResendTransitionStore(),
      inMemoryFallbackIds: inMemoryFallbackIdsRef.current,
      inMemoryToastedKeys: inMemoryToastedKeysRef.current,
      inMemoryDismissedKeys: inMemoryDismissedKeysRef.current,
    });
  }, [
    transitionRevision,
    selectedDomain,
    mailboxes,
    isAuthenticated,
    isProLoading,
    hasManagedOutbound,
    wasInvalidRequest,
    fallbackNotice,
  ]);

  // Fire strictly one-time informational Sonner toast when transitioning from fallback -> Resend Verified
  useEffect(() => {
    if (
      !resendTransitionState.shouldFireToast ||
      !selectedDomain ||
      !resendTransitionState.epochHash
    ) {
      return;
    }
    const toastId = `resend-verified:${selectedDomain._id}`;
    markResendPromptToastShown(
      selectedDomain._id,
      resendTransitionState.epochHash,
      {
        inMemoryToastedKeys: inMemoryToastedKeysRef.current,
        ownerUserId,
      }
    );
    activeToastIdRef.current = toastId;
    toast.success(`${selectedDomain.name} is now Resend Verified`, {
      id: toastId,
      description:
        resendTransitionState.writableMailboxCount > 0
          ? `Direct @${selectedDomain.name} sending is active. Send a self-only custom-domain test email below to confirm delivery.`
          : `Direct @${selectedDomain.name} sending is active. Create a mailbox to send a self-only custom-domain test email.`,
    });
    setTransitionRevision((rev) => rev + 1);
  }, [
    resendTransitionState.shouldFireToast,
    resendTransitionState.epochHash,
    resendTransitionState.writableMailboxCount,
    selectedDomain,
    ownerUserId,
  ]);

  // Dismiss any lingering Resend-verified toast on domain switch or unmount
  useEffect(() => {
    const expectedToastId = selectedDomainId
      ? `resend-verified:${selectedDomainId}`
      : null;
    if (
      activeToastIdRef.current &&
      activeToastIdRef.current !== expectedToastId
    ) {
      toast.dismiss(activeToastIdRef.current);
      activeToastIdRef.current = null;
    }
  }, [selectedDomainId]);

  useEffect(() => {
    isSettingsMountedRef.current = true;
    return () => {
      isSettingsMountedRef.current = false;
      const pendingToastId = activeToastIdRef.current;
      if (!pendingToastId) return;
      setTimeout(() => {
        if (
          !isSettingsMountedRef.current &&
          activeToastIdRef.current === pendingToastId
        ) {
          toast.dismiss(pendingToastId);
          activeToastIdRef.current = null;
        }
      }, 0);
    };
  }, []);

  // Re-arm hash scroll on external `?domainId=` navigation while keeping self-triggered
  // domain selector switches and invalid-domain fallback redirects suppressed.
  useEffect(() => {
    if (
      selfNavigatedDomainIdRef.current !== null &&
      requestedDomainId === selfNavigatedDomainIdRef.current
    ) {
      selfNavigatedDomainIdRef.current = null;
      return;
    }
    suppressHashScrollRef.current = false;
  }, [requestedDomainId]);

  useEffect(() => {
    if (!domains || !wasInvalidRequest) return;
    // Cancel any initial hash jump so fallbackNotice stays visible and we never scroll onto the wrong domain
    suppressHashScrollRef.current = true;
    selfNavigatedDomainIdRef.current = selectedDomainId;
    if (selectedDomainId) {
      setFallbackNotice(
        "The requested domain was not found under your account. Showing your available domain instead."
      );
      router.replace(
        `/dashboard/settings?domainId=${encodeURIComponent(selectedDomainId)}`,
        { scroll: false }
      );
    } else {
      router.replace("/dashboard/settings", { scroll: false });
    }
  }, [domains, wasInvalidRequest, selectedDomainId, router]);

  // Post-hydration hash scroll + WCAG focus management for allowlisted anchors.
  // Waits for dnsRecords, mailboxes, and Pro entitlement on `#send-test-email` to prevent
  // layout shift from DomainDnsPanel expanding above the card.
  useEffect(() => {
    if (suppressHashScrollRef.current) return;
    if (!selectedDomain || wasInvalidRequest || fallbackNotice) return;
    if (typeof window === "undefined") return;

    const rawHash = window.location.hash.replace(/^#/, "");
    if (rawHash !== "send-test-email" && rawHash !== "dns-dkim") {
      return;
    }

    const scrollKey = `${selectedDomain._id}:${rawHash}`;
    if (handledHashScrollKeyRef.current === scrollKey) return;

    if (
      rawHash === "send-test-email" &&
      (dnsRecords === undefined || mailboxes === undefined || isProLoading)
    ) {
      return;
    }

    const target = document.getElementById(rawHash);
    if (!target) return;

    handledHashScrollKeyRef.current = scrollKey;
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
    target.focus({ preventScroll: true });
  }, [selectedDomain, wasInvalidRequest, fallbackNotice, dnsRecords, mailboxes, isProLoading]);

  const handleSelectDomain = (nextDomainId: string) => {
    if (activeToastIdRef.current) {
      toast.dismiss(activeToastIdRef.current);
      activeToastIdRef.current = null;
    }
    suppressHashScrollRef.current = true;
    selfNavigatedDomainIdRef.current = nextDomainId;
    setFallbackNotice(null);
    router.replace(
      `/dashboard/settings?domainId=${encodeURIComponent(nextDomainId)}`,
      { scroll: false }
    );
  };

  const handleDismissResendBanner = () => {
    if (!selectedDomain || !resendTransitionState.epochHash) return;
    const epochKey = `${selectedDomain._id}:${resendTransitionState.epochHash}`;
    inMemoryDismissedKeysRef.current.add(epochKey);
    markResendPromptDismissed(
      selectedDomain._id,
      resendTransitionState.epochHash,
      {
        inMemoryFallbackIds: inMemoryFallbackIdsRef.current,
        inMemoryToastedKeys: inMemoryToastedKeysRef.current,
        ownerUserId,
      }
    );
    const toastId = `resend-verified:${selectedDomain._id}`;
    toast.dismiss(toastId);
    if (activeToastIdRef.current === toastId) {
      activeToastIdRef.current = null;
    }
    setTransitionRevision((rev) => rev + 1);
    setStatusAnnouncement(`Dismissed Resend verified notice for ${selectedDomain.name}.`);
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        const focusTarget =
          document.getElementById("settings-domain-selector") ??
          document.getElementById("dns-dkim");
        focusTarget?.focus({ preventScroll: true });
      });
    }
  };

  const handleScrollToSendTestEmail = () => {
    if (typeof window === "undefined") return;
    const target = document.getElementById("send-test-email");
    if (!target) return;
    const prefersReducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
    target.focus({ preventScroll: true });
  };

  if (isAuthLoading || (isAuthenticated && domains === undefined)) {
    return <SettingsDomainSkeleton />;
  }

  if (!isAuthenticated) {
    const redirectPath = requestedDomainId
      ? `/dashboard/settings?domainId=${encodeURIComponent(requestedDomainId)}`
      : "/dashboard/settings";
    return (
      <DashboardUnauthenticatedState
        redirectPath={redirectPath}
        resourceLabel="domain settings"
        testId="settings-unauthenticated-state"
      />
    );
  }

  const domainList = domains ?? [];
  if (domainList.length === 0 || !selectedDomain) {
    return (
      <DashboardNoDomainsState
        heading="No domains configured yet"
        description="Add a domain to configure spam thresholds, attachment size limits, and catch-all routing."
        testId="settings-no-domains-state"
      />
    );
  }

  return (
    <div className="space-y-6">
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      <DomainSelectorBar
        id="settings-domain-selector"
        domains={domainList}
        selectedDomainId={selectedDomain._id}
        onSelectDomain={handleSelectDomain}
        disabled={isFormBusy || isDnsBusy || isTestEmailBusy}
      />

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{fallbackNotice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setFallbackNotice(null)}
            className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded text-amber-200 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* One-time Resend Verified transition prompt */}
      {resendTransitionState.shouldShowBanner && (
        <ResendVerifiedTransitionBanner
          domainId={selectedDomain._id}
          domainName={selectedDomain.name}
          writableMailboxCount={resendTransitionState.writableMailboxCount}
          hadPriorFallbackTest={resendTransitionState.hadPriorFallbackTest}
          onSendTestEmailClick={handleScrollToSendTestEmail}
          onDismiss={handleDismissResendBanner}
          onTrackEvent={onTrackEvent}
        />
      )}

      {/* Card 1: DNS & DKIM Verification */}
      <section
        id="dns-dkim"
        tabIndex={-1}
        aria-labelledby="domain-dns-dkim-heading"
        className="scroll-mt-20 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Terminal className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="domain-dns-dkim-heading"
              className="text-lg font-medium text-white"
            >
              DNS &amp; DKIM Verification
            </h2>
            <p className="text-sm text-zinc-400">
              Exact Resend custom-sending records, per-domain 2048-bit RSA DKIM,
              MX, SPF, and DMARC records, live verification status, and key
              rotation
            </p>
          </div>
        </div>

        {dnsRecords === undefined ? (
          <div
            aria-busy="true"
            className="h-48 rounded-lg bg-zinc-800/50 animate-pulse"
          />
        ) : (
          <DomainDnsPanel
            key={selectedDomain._id}
            domain={selectedDomain}
            dnsRecords={dnsRecords}
            view="full"
            showDkimRotation
            isPro={isPro}
            isProLoading={isProLoading}
            onStatusAnnounce={setStatusAnnouncement}
            onBusyChange={setIsDnsBusy}
          />
        )}
      </section>

      {/* Card 2: In-App Send Test Email */}
      <DomainTestEmailCard
        key={selectedDomain._id}
        domain={selectedDomain}
        mailboxes={mailboxes}
        hasManagedOutbound={hasManagedOutbound}
        isProLoading={isProLoading}
        onStatusAnnounce={setStatusAnnouncement}
        onBusyChange={setIsTestEmailBusy}
      />

      {/* Card 2: Domain Email Settings */}
      <section
        aria-labelledby="domain-settings-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Settings className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="domain-settings-heading"
              className="text-lg font-medium text-white"
            >
              Domain Email Settings
            </h2>
            <p className="text-sm text-zinc-400">
              Live spam filtering, attachment limits, and catch-all routing per
              domain
            </p>
          </div>
        </div>

        <DomainSettingsForm
          key={selectedDomain._id}
          domain={selectedDomain}
          mailboxes={mailboxes}
          onStatusAnnounce={setStatusAnnouncement}
          onBusyChange={setIsFormBusy}
        />
      </section>
    </div>
  );
}

function ClerkAccountSecurityControls() {
  const { isLoaded, user } = useUser();
  const { openUserProfile } = useClerk();

  const openProfile = () => {
    openUserProfile({ appearance: clerkDarkAppearance });
  };

  if (!isLoaded) {
    return (
      <div
        aria-busy="true"
        className="h-28 rounded-lg bg-zinc-800/60 animate-pulse"
      />
    );
  }

  if (!user) {
    return (
      <p className="text-sm text-zinc-400">
        Sign in to manage two-factor authentication, password, and active
        sessions.
      </p>
    );
  }

  const primaryEmail = user.primaryEmailAddress?.emailAddress ?? "—";
  const displayName = user.fullName || user.username || primaryEmail;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-zinc-800/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">
            {displayName}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400 truncate">
            {primaryEmail}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openProfile}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-700"
        >
          Manage Profile
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4">
        <div>
          <p className="text-sm font-medium text-white">
            Two-factor authentication &amp; password
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            Configure authenticator apps, passkeys, and password settings
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openProfile}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-700"
        >
          Manage Security
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4">
        <div>
          <p className="text-sm font-medium text-white">
            Active sessions &amp; account removal
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            Review signed-in devices or permanently close your Clerk account
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={openProfile}
          className="border-zinc-600 text-zinc-100 hover:bg-zinc-700"
        >
          Manage Sessions
        </Button>
      </div>
    </div>
  );
}

function DomainSettingsLiveShell() {
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <DashboardErrorBoundary
      resetKey={`settings:${rawDomainId ?? ""}`}
      title="Unable to load domain settings"
      fallbackMessage="We could not load your domain settings right now. Please try again."
      testId="settings-error-state"
    >
      <ProEntitlementBridge>
        {({ isPro, hasManagedOutbound, isProLoading, userId }) => (
          <ActivationTrackerBridge>
            {(trackEvent) => (
              <DomainSettingsLiveSection
                requestedDomainId={rawDomainId}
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
    </DashboardErrorBoundary>
  );
}

export default function SettingsPage() {
  const convexEnabled = useConvexEnabled();
  const clerkEnabled = useClerkEnabled();

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold text-white">Settings</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Configure domain email rules, account security, and billing
        </p>
      </div>

      {/* Section 1: Live Domain DNS, DKIM & Email Settings (Convex-scoped) */}
      {convexEnabled ? (
        <Suspense fallback={<SettingsDomainSkeleton />}>
          <DomainSettingsLiveShell />
        </Suspense>
      ) : (
        <section
          aria-labelledby="domain-settings-unavailable-heading"
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4"
        >
          <h2
            id="domain-settings-unavailable-heading"
            className="text-lg font-medium text-white"
          >
            Domain DNS &amp; Email Settings
          </h2>
          <DashboardUnavailableState
            title="Live domain settings are unavailable"
            testId="settings-backend-unavailable"
          />
        </section>
      )}

      {/* Section 2: Account & Security (always accessible via Clerk, decoupled from domain state) */}
      <section
        aria-labelledby="account-security-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Shield className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="account-security-heading"
              className="text-lg font-medium text-white"
            >
              Account &amp; Security
            </h2>
            <p className="text-sm text-zinc-400">
              Protect your account with two-factor authentication and session
              controls
            </p>
          </div>
        </div>

        {clerkEnabled ? (
          <ClerkAccountSecurityControls />
        ) : (
          <p className="text-sm text-zinc-400">
            Account security controls require an active authentication provider
            configuration.
          </p>
        )}
      </section>

      {/* Section 3: Webmail Automation (always accessible, including for non-owner mailbox members) */}
      <section
        aria-labelledby="webmail-automation-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <SlidersHorizontal
              className="h-5 w-5 text-indigo-400"
              aria-hidden="true"
            />
          </div>
          <div>
            <h2
              id="webmail-automation-heading"
              className="text-lg font-medium text-white"
            >
              Inbox Rules &amp; Custom Labels
            </h2>
            <p className="text-sm text-zinc-400">
              Automatically label, archive, mark read, or star incoming mail
              per mailbox
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-white">
              Mailbox automation rules &amp; label folders
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">
              Configure server-side inbound filters and custom labels inside Web
              Mail (HustleMail Pro)
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="border-zinc-600 text-zinc-100 hover:bg-zinc-700"
          >
            <Link href="/mail/rules">Manage Inbox Rules</Link>
          </Button>
        </div>
      </section>

      {/* Section 4: Billing & Programmatic Access (always accessible) */}
      <section
        aria-labelledby="billing-api-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Key className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="billing-api-heading"
              className="text-lg font-medium text-white"
            >
              Billing &amp; Programmatic Access
            </h2>
            <p className="text-sm text-zinc-400">
              Manage your plan entitlements and infrastructure configuration
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-800/80 p-4">
            <div className="flex items-center gap-3">
              <CreditCard
                className="h-5 w-5 text-indigo-400 shrink-0"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-white">
                  Plan &amp; Managed Infrastructure
                </p>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Review your Free Forever or Pro ($8/month) plan and outbound
                  entitlements
                </p>
              </div>
            </div>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-zinc-600 text-zinc-100 hover:bg-zinc-700"
            >
              <Link href="/dashboard/billing">Open Billing</Link>
            </Button>
          </div>

          <div className="rounded-lg bg-zinc-800/50 border border-zinc-800 p-4">
            <p className="text-sm font-medium text-white">
              Programmatic API Keys
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Outbound email delivery and webhooks are currently configured via
              your deployment environment variables. Self-serve workspace API
              keys will be added in a future release.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
