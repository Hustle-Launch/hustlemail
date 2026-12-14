/**
 * Client Billing & Entitlement Panel for /dashboard/billing.
 * - Renders Clerk <PricingTable for="user" /> with WCAG AA dark theme & ErrorBoundary.
 * - Verifies post-checkout and in-place plan transitions strictly against cookie-backed
 *   JWT claims (`jwtSynced === true`) via bounded `getToken({ skipCache: true })` refreshes.
 * - Announces sync state and failures via persistent ARIA live regions.
 */

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PricingTable, useAuth } from "@clerk/nextjs";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Lock,
  Mail,
  RefreshCw,
  Sparkles,
  TestTube2,
} from "lucide-react";
import {
  AUTH_REDIRECT_STORAGE_KEY,
  BillingEntitlement,
  EntitlementApiResponse,
  PRO_FEATURES,
  PRO_FEATURE_LABELS,
  PRO_PLAN_SLUG,
  isBillingSyncComplete,
  mergeEntitlementUpdate,
  resolveUpgradedEffectAction,
  shouldInitBillingSync,
} from "@/lib/billing";
import { clerkDarkAppearance, useClerkEnabled } from "@/components/clerk-provider";
import { Button } from "@/components/ui/button";

const MAX_SYNC_ATTEMPTS = 6;
const SYNC_RETRY_DELAY_MS = 1200;
const FOCUS_REVALIDATE_COOLDOWN_MS = 5000;

interface BillingPanelProps {
  initialEntitlement: BillingEntitlement;
  upgradedParam: boolean;
  requestedPro: boolean;
  isTestMode: boolean;
}

class PricingTableErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-xl border border-red-900/60 bg-red-950/30 p-6 space-y-3"
        >
          <p className="text-sm font-medium text-white">
            Plans &amp; checkout could not be loaded.
          </p>
          <p className="text-sm text-zinc-300">
            Retry loading the checkout table, or email{" "}
            <a
              href="mailto:support@hustlelaunch.com"
              className="text-accent-300 underline hover:text-white"
            >
              support@hustlelaunch.com
            </a>{" "}
            for help.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
            onClick={() => this.setState({ hasError: false })}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

function PricingTableSkeleton() {
  return (
    <div aria-busy="true">
      <div role="status" className="sr-only">
        Loading subscription plans
      </div>
      <div aria-hidden="true" className="grid md:grid-cols-2 gap-6">
        <div className="h-80 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/60" />
        <div className="h-80 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/60" />
      </div>
    </div>
  );
}

function formatDate(tsMs: number | null | undefined): string | null {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return null;
  try {
    return new Date(tsMs).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return null;
  }
}

function ClerkBillingSyncAndTable({
  entitlement,
  setEntitlement,
  upgradedParam,
  isSyncing,
  setIsSyncing,
  setStatusMessage,
  setSyncError,
  onManualSyncRef,
}: {
  entitlement: BillingEntitlement;
  setEntitlement: React.Dispatch<React.SetStateAction<BillingEntitlement>>;
  upgradedParam: boolean;
  isSyncing: boolean;
  setIsSyncing: React.Dispatch<React.SetStateAction<boolean>>;
  setStatusMessage: React.Dispatch<React.SetStateAction<string>>;
  setSyncError: React.Dispatch<React.SetStateAction<string | null>>;
  onManualSyncRef: React.MutableRefObject<(() => void) | null>;
}) {
  const router = useRouter();
  const { isLoaded, isSignedIn, has, getToken } = useAuth();
  const billingDisabled = entitlement.billingEnabled === false;

  const unmountedRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const syncAbortRef = useRef<AbortController | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusAbortRef = useRef<AbortController | null>(null);
  const lastFocusFetchAtRef = useRef(0);
  const upgradedHandledRef = useRef(false);
  const lastDivergenceKeyRef = useRef<string | null>(null);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (syncAbortRef.current) {
        syncAbortRef.current.abort();
        syncAbortRef.current = null;
        syncInFlightRef.current = false;
        upgradedHandledRef.current = false;
        lastDivergenceKeyRef.current = null;
      }
      focusAbortRef.current?.abort();
      focusAbortRef.current = null;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  const sleepCancellable = useCallback(
    (ms: number, signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        if (unmountedRef.current || signal.aborted) {
          resolve();
          return;
        }
        const onAbort = () => {
          if (retryTimerRef.current) {
            clearTimeout(retryTimerRef.current);
            retryTimerRef.current = null;
          }
          resolve();
        };
        signal.addEventListener("abort", onAbort, { once: true });
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          signal.removeEventListener("abort", onAbort);
          resolve();
        }, ms);
      }),
    []
  );

  const runSync = useCallback(
    async (expectProActivation: boolean) => {
      if (syncInFlightRef.current || unmountedRef.current) return;
      syncInFlightRef.current = true;

      const controller = new AbortController();
      syncAbortRef.current = controller;

      setIsSyncing(true);
      setSyncError(null);
      setStatusMessage(
        expectProActivation
          ? "Confirming your Pro subscription…"
          : "Syncing your subscription status…"
      );

      try {
        for (let attempt = 1; attempt <= MAX_SYNC_ATTEMPTS; attempt++) {
          if (unmountedRef.current || controller.signal.aborted) return;

          try {
            // Force a fresh session JWT with updated Clerk billing claims (pla/fea)
            // and rotate the __session cookie atomically without clearing lastActiveToken.
            await getToken({ skipCache: true });
          } catch {
            // Continue and verify cookie state via entitlement endpoint
          }

          if (unmountedRef.current || controller.signal.aborted) return;

          const res = await fetch("/api/billing/entitlement?fresh=1", {
            method: "GET",
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          });

          if (unmountedRef.current || controller.signal.aborted) return;

          if (res.ok) {
            const data = (await res.json()) as EntitlementApiResponse;

            if (unmountedRef.current || controller.signal.aborted) return;

            setEntitlement((prev) =>
              mergeEntitlementUpdate(prev, {
                isAuthenticated: true,
                userId: data.userId,
                plan: data.plan,
                isPro: data.isPro,
                features: data.features,
                subscription: data.subscription,
                jwtSynced: data.jwtSynced,
                billingEnabled: data.billingEnabled,
              })
            );

            const ready = isBillingSyncComplete({
              expectProActivation,
              isPro: data.isPro,
              managedOutbound: data.features.managed_outbound,
              jwtSynced: data.jwtSynced,
              billingEnabled: data.billingEnabled,
            });

            if (ready) {
              setStatusMessage(
                data.billingEnabled === false
                  ? "Free Forever is active. Self-serve Pro checkout is pending live payment activation."
                  : data.isPro
                    ? "Pro plan is active and unlocked."
                    : "Subscription status is up to date."
              );
              if (upgradedParam) {
                router.replace("/dashboard/billing", { scroll: false });
              }
              router.refresh();
              return;
            }
          }

          if (attempt < MAX_SYNC_ATTEMPTS) {
            await sleepCancellable(SYNC_RETRY_DELAY_MS, controller.signal);
            if (unmountedRef.current || controller.signal.aborted) return;
          }
        }

        if (unmountedRef.current || controller.signal.aborted) return;

        setSyncError(
          expectProActivation
            ? "Your payment was submitted, but your session token hasn't refreshed with Pro claims yet. Click 'Re-check subscription status' below."
            : "Subscription status is still syncing. Click 'Re-check subscription status' below."
        );
        setStatusMessage("");
      } catch (err: unknown) {
        if (
          unmountedRef.current ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setSyncError(
          "Could not verify subscription status right now. Click 'Re-check subscription status' to try again."
        );
        setStatusMessage("");
      } finally {
        if (syncAbortRef.current === controller) {
          syncAbortRef.current = null;
          syncInFlightRef.current = false;
          if (!unmountedRef.current) {
            setIsSyncing(false);
          }
        }
      }
    },
    [
      getToken,
      router,
      setEntitlement,
      setIsSyncing,
      setStatusMessage,
      setSyncError,
      sleepCancellable,
      upgradedParam,
    ]
  );

  useEffect(() => {
    onManualSyncRef.current = () => {
      void runSync(
        !billingDisabled &&
          (upgradedParam ||
            (!entitlement.isPro && Boolean(entitlement.subscription?.isLivePro)))
      );
    };
  }, [
    billingDisabled,
    entitlement.isPro,
    entitlement.subscription?.isLivePro,
    onManualSyncRef,
    runSync,
    upgradedParam,
  ]);

  // 1. Post-checkout ?upgraded=1 handler (clears spinner & strips param cleanly if billing
  //    is disabled or session ended before sync started, without stomping in-flight/completed syncs)
  useEffect(() => {
    const action = resolveUpgradedEffectAction({
      upgradedParam,
      billingDisabled,
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      syncInFlight: syncInFlightRef.current,
      upgradedHandled: upgradedHandledRef.current,
    });

    if (action === "reset_handled") {
      upgradedHandledRef.current = false;
      return;
    }
    if (action === "clear_disabled_noop") {
      setIsSyncing(false);
      setStatusMessage("");
      router.replace("/dashboard/billing", { scroll: false });
      return;
    }
    if (action === "clear_signed_out") {
      setIsSyncing(false);
      setStatusMessage("");
      return;
    }
    if (action === "start_sync") {
      upgradedHandledRef.current = true;
      void runSync(true);
    }
  }, [
    upgradedParam,
    billingDisabled,
    isLoaded,
    isSignedIn,
    router,
    runSync,
    setIsSyncing,
    setStatusMessage,
  ]);

  // 2. In-place divergence or server-detected stale JWT cookie sync
  //    (handles closing drawer with ×/Esc, upgrading in another tab, or stale Pro JWT rotation)
  const clientIsPro =
    isLoaded && isSignedIn ? Boolean(has?.({ plan: PRO_PLAN_SLUG })) : null;
  const liveSubscriptionPro = entitlement.subscription?.isLivePro ?? null;
  useEffect(() => {
    if (!isLoaded || !isSignedIn || clientIsPro === null) return;
    if (syncInFlightRef.current) return;
    if (upgradedParam && !billingDisabled) return;

    if (clientIsPro !== entitlement.isPro) {
      const key = `client:${String(clientIsPro)}->${String(entitlement.isPro)}`;
      if (lastDivergenceKeyRef.current !== key) {
        lastDivergenceKeyRef.current = key;
        void runSync(!billingDisabled && clientIsPro);
      }
      return;
    }

    if (!entitlement.jwtSynced) {
      const key = `jwt-unsynced:${String(entitlement.isPro)}->${String(liveSubscriptionPro ?? "unknown")}`;
      if (lastDivergenceKeyRef.current !== key) {
        lastDivergenceKeyRef.current = key;
        void runSync(!billingDisabled && Boolean(liveSubscriptionPro));
      }
      return;
    }

    lastDivergenceKeyRef.current = null;
  }, [
    billingDisabled,
    clientIsPro,
    entitlement.isPro,
    entitlement.jwtSynced,
    isLoaded,
    isSignedIn,
    liveSubscriptionPro,
    runSync,
    upgradedParam,
  ]);

  // 3. Revalidate subscription display metadata on window focus (throttled + abort-safe;
  //    skipped when billing is disabled to avoid repeated 403 BAPI calls on tab switch)
  useEffect(() => {
    if (!isLoaded || !isSignedIn || billingDisabled) return;
    const onFocus = () => {
      if (syncInFlightRef.current || unmountedRef.current) return;
      const now = Date.now();
      if (now - lastFocusFetchAtRef.current < FOCUS_REVALIDATE_COOLDOWN_MS) {
        return;
      }
      lastFocusFetchAtRef.current = now;

      focusAbortRef.current?.abort();
      const controller = new AbortController();
      focusAbortRef.current = controller;

      void fetch("/api/billing/entitlement?fresh=1", {
        cache: "no-store",
        credentials: "same-origin",
        signal: controller.signal,
      })
        .then((res) =>
          res.ok ? (res.json() as Promise<EntitlementApiResponse>) : null
        )
        .then((data) => {
          if (!data || unmountedRef.current || controller.signal.aborted) return;
          setEntitlement((prev) => mergeEntitlementUpdate(prev, data));
        })
        .catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      focusAbortRef.current?.abort();
      focusAbortRef.current = null;
    };
  }, [isLoaded, isSignedIn, billingDisabled, setEntitlement]);

  return (
    <section
      aria-labelledby="plans-heading"
      className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="plans-heading" className="text-lg font-semibold text-white">
            Available Plans
          </h2>
          <p className="text-sm text-zinc-400">
            {billingDisabled
              ? "Free Forever is active now. Self-serve Pro ($8/month) checkout is pending live payment activation on this instance."
              : "Select Pro ($8/month) to open checkout, or manage your current plan below."}
          </p>
        </div>
        {isSyncing && (
          <span className="inline-flex items-center gap-2 text-xs text-accent-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Syncing…
          </span>
        )}
      </div>

      {billingDisabled ? (
        <div
          data-testid="billing-pending-activation"
          className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-6 space-y-4"
        >
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-white">
              Self-serve Pro ($8/month) checkout is being finalized
            </p>
            <p className="text-sm text-zinc-300">
              Your <strong className="text-white">Free Forever</strong> account
              is active now with unlimited mailboxes and domains using your own
              keys. Live card checkout for Pro ($8/month) will unlock
              automatically as soon as production payment processing is
              activated.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              asChild
              size="sm"
              className="bg-accent-600 hover:bg-accent-700 text-white"
            >
              <a href="mailto:support@hustlelaunch.com?subject=HustleMail%20Pro%20Activation">
                Request Pro Activation
              </a>
            </Button>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
            >
              <Link href="/dashboard/domains/new">Add Domain</Link>
            </Button>
            <a
              href="mailto:support@hustlelaunch.com?subject=HustleMail%20Managed%20Tier"
              className="text-xs text-zinc-300 underline hover:text-white"
            >
              Need Managed ($80/domain/mo)? Contact support
            </a>
          </div>
        </div>
      ) : (
        <PricingTableErrorBoundary>
          {!isLoaded ? (
            <PricingTableSkeleton />
          ) : (
            <PricingTable
              for="user"
              newSubscriptionRedirectUrl="/dashboard/billing?upgraded=1"
              fallback={<PricingTableSkeleton />}
              appearance={clerkDarkAppearance}
              checkoutProps={{ appearance: clerkDarkAppearance }}
            />
          )}
        </PricingTableErrorBoundary>
      )}
    </section>
  );
}

export function BillingPanel({
  initialEntitlement,
  upgradedParam,
  requestedPro,
  isTestMode,
}: BillingPanelProps) {
  const clerkEnabled = useClerkEnabled();
  const [entitlement, setEntitlement] =
    useState<BillingEntitlement>(initialEntitlement);
  const initSync = shouldInitBillingSync({
    upgradedParam,
    clerkEnabled,
    billingEnabled: initialEntitlement.billingEnabled,
  });
  const [isSyncing, setIsSyncing] = useState(initSync);
  const [statusMessage, setStatusMessage] = useState(
    initSync ? "Confirming your Pro subscription…" : ""
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const manualSyncRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setEntitlement((prev) => mergeEntitlementUpdate(prev, initialEntitlement));
  }, [initialEntitlement]);

  // Clear persisted post-auth redirect target once the user arrives at /dashboard/billing
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const billingDisabled = entitlement.billingEnabled === false;

  const sub = entitlement.subscription;
  const periodEndFormatted = formatDate(sub?.periodEnd);
  const isScheduledCancel =
    entitlement.isPro && sub?.status === "canceled" && Boolean(periodEndFormatted);
  const isPastDue = sub?.status === "past_due";

  let planBadgeLabel = "Free Forever";
  let planBadgeClass = "border-zinc-700 bg-zinc-800 text-zinc-200";
  if (
    !billingDisabled &&
    isSyncing &&
    (upgradedParam || Boolean(entitlement.subscription?.isLivePro)) &&
    !entitlement.isPro
  ) {
    planBadgeLabel = "Confirming Pro…";
    planBadgeClass = "border-accent-500/40 bg-accent-950/60 text-accent-200";
  } else if (!billingDisabled && syncError && upgradedParam && !entitlement.isPro) {
    planBadgeLabel = "Sync Pending";
    planBadgeClass = "border-amber-500/50 bg-amber-950/50 text-amber-200";
  } else if (isPastDue) {
    planBadgeLabel = "Past Due — Action Required";
    planBadgeClass = "border-amber-500/50 bg-amber-950/50 text-amber-200";
  } else if (isScheduledCancel) {
    planBadgeLabel = `Pro (Cancels ${periodEndFormatted})`;
    planBadgeClass = "border-amber-500/50 bg-amber-950/40 text-amber-200";
  } else if (entitlement.isPro) {
    planBadgeLabel = "Pro Plan Active — $8/mo";
    planBadgeClass = "border-emerald-500/40 bg-emerald-950/40 text-emerald-200";
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Billing &amp; Plan</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Manage your HustleMail subscription, Pro entitlements, and invoices.
          </p>
        </div>
        {clerkEnabled && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={isSyncing}
            aria-busy={isSyncing}
            className={`border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white ${
              isSyncing ? "opacity-60 cursor-not-allowed" : ""
            }`}
            onClick={() => {
              if (isSyncing) return;
              manualSyncRef.current?.();
            }}
          >
            <RefreshCw
              className={`mr-2 h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh status
          </Button>
        )}
      </div>

      {/* Test mode notice */}
      {isTestMode && !billingDisabled && (
        <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-4 flex items-start gap-3">
          <TestTube2
            className="h-5 w-5 text-indigo-300 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-sm text-zinc-200 space-y-1">
            <p className="font-medium text-white">Test Mode Billing Active</p>
            <p className="text-zinc-300">
              This instance uses Clerk&apos;s development payment gateway. No
              real charges occur. Use test card{" "}
              <code className="text-indigo-200">4242 4242 4242 4242</code> with
              any future expiry date and CVC to verify Pro checkout.
            </p>
          </div>
        </div>
      )}

      {/* Contextual Pro funnel banner */}
      {requestedPro && (
        <div className="rounded-xl border border-accent-500/40 bg-accent-950/30 p-4 flex items-center gap-3">
          <Sparkles
            className="h-5 w-5 text-accent-400 shrink-0"
            aria-hidden="true"
          />
          <p className="text-sm text-zinc-200">
            {entitlement.isPro
              ? "You're already on the HustleMail Pro plan. All managed Pro capabilities below are unlocked."
              : billingDisabled
                ? "Your Free Forever account is ready. Self-serve Pro ($8/month) checkout is pending live payment activation — request activation below or check back shortly."
                : "Select the Pro ($8/month) plan in the table below to open checkout and unlock managed HustleMail infrastructure."}
          </p>
        </div>
      )}

      {/* Persistent live regions mounted above Current Plan so feedback is always visible */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={
          statusMessage
            ? "rounded-lg border border-accent-500/40 bg-accent-950/40 px-4 py-3 text-sm text-accent-100"
            : "sr-only"
        }
      >
        {statusMessage}
      </div>

      <div
        className={
          syncError
            ? "rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 space-y-3"
            : ""
        }
      >
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          className={
            syncError ? "flex items-start gap-2.5 text-sm text-amber-200" : "sr-only"
          }
        >
          {syncError ? (
            <>
              <AlertCircle
                className="h-4 w-4 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>{syncError}</span>
            </>
          ) : null}
        </div>
        {syncError && (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-disabled={isSyncing}
              aria-busy={isSyncing}
              className={`border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white ${
                isSyncing ? "opacity-60 cursor-not-allowed" : ""
              }`}
              onClick={() => {
                if (isSyncing) return;
                manualSyncRef.current?.();
              }}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Re-check subscription status
            </Button>
            <a
              href="mailto:support@hustlelaunch.com"
              className="text-xs text-zinc-300 underline hover:text-white"
            >
              Contact support
            </a>
          </div>
        )}
      </div>

      {/* Current plan & feature entitlements summary */}
      <section
        aria-labelledby="current-plan-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent-600/20">
              <CreditCard
                className="h-5 w-5 text-accent-400"
                aria-hidden="true"
              />
            </div>
            <div>
              <h2
                id="current-plan-heading"
                className="text-lg font-medium text-white"
              >
                Current Plan
              </h2>
              <p className="text-sm text-zinc-400">
                {entitlement.isPro
                  ? isScheduledCancel
                    ? `Pro remains unlocked until ${periodEndFormatted}.`
                    : "Managed HustleMail infrastructure is unlocked for your account."
                  : billingDisabled
                    ? "You are on Free Forever (BYO keys). Self-serve Pro ($8/month) checkout is pending live payment activation."
                    : "You are on Free Forever (BYO keys). Upgrade to Pro ($8/month) for managed infrastructure."}
              </p>
            </div>
          </div>
          <span
            data-testid="billing-plan-badge"
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${planBadgeClass}`}
          >
            {planBadgeLabel}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          {PRO_FEATURES.map((featureKey) => {
            const enabled = entitlement.features[featureKey];
            const meta = PRO_FEATURE_LABELS[featureKey];
            return (
              <div
                key={featureKey}
                data-testid={`entitlement-${featureKey}`}
                data-enabled={enabled ? "true" : "false"}
                className={`rounded-lg border p-4 flex items-start justify-between gap-3 ${
                  enabled
                    ? "border-emerald-500/30 bg-emerald-950/20"
                    : "border-zinc-800 bg-zinc-900/80"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {enabled ? (
                      <CheckCircle2
                        className="h-4 w-4 text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Lock
                        className="h-4 w-4 text-zinc-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span className="text-sm font-medium text-white">
                      {meta.name}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">{meta.description}</p>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                    enabled
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {enabled ? "Active" : "Pro required"}
                </span>
              </div>
            );
          })}
        </div>

        {entitlement.isPro && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-white">
                Pro capabilities unlocked
              </p>
              <p className="text-xs text-zinc-300">
                Managed outbound email API, managed infrastructure, AI spam
                filtering, and email support are active. Manage payment methods
                and invoices anytime via your profile menu in the top bar.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                asChild
                size="sm"
                variant="outline"
                className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
              >
                <Link href="/dashboard/domains/new">Add Domain</Link>
              </Button>
              <Button asChild size="sm" className="bg-accent-600 hover:bg-accent-700 text-white">
                <Link href="/mail/inbox">
                  <Mail className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Web Mail
                </Link>
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Clerk PricingTable & checkout drawer */}
      {clerkEnabled ? (
        <ClerkBillingSyncAndTable
          entitlement={entitlement}
          setEntitlement={setEntitlement}
          upgradedParam={upgradedParam}
          isSyncing={isSyncing}
          setIsSyncing={setIsSyncing}
          setStatusMessage={setStatusMessage}
          setSyncError={setSyncError}
          onManualSyncRef={manualSyncRef}
        />
      ) : (
        <div
          role="alert"
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-sm text-zinc-300"
        >
          Clerk Billing is unavailable in this environment (missing publishable
          key).
        </div>
      )}
    </div>
  );
}
