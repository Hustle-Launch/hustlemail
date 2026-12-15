/**
 * Live Analytics page backed by Convex (`domains:listBasic` + `queries:getAnalytics`,
 * O(7) `domainDailyStats` rollups — zero full-message scans).
 * Includes loading skeleton, unauthenticated/unavailable/no-domains/zero-traffic empty states,
 * `?domainId=` URL sync, responsive grids, grouped side-by-side bars, and sr-only data table.
 * @module app/(app)/(private)/dashboard/analytics/page
 */

"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";
import {
  AlertCircle,
  BarChart3,
  Inbox,
  Send,
  Shield,
  CheckCircle2,
  X,
} from "lucide-react";
import { useConvexEnabled } from "@/components/convex-provider";
import { ProEntitlementBridge } from "@/components/billing/pro-entitlement";
import { ActivationFunnelSection } from "@/components/dashboard/activation-funnel-section";
import { ActivationTrackerBridge } from "@/components/dashboard/activation-tracker-bridge";
import {
  DashboardErrorBoundary,
  DashboardNoDomainsState,
  DashboardUnauthenticatedState,
  DashboardUnavailableState,
  DomainSelectorBar,
} from "@/components/dashboard/dashboard-convex-states";
import {
  domainsListBasicRef,
  queriesGetActivationFunnelRef,
  queriesGetAnalyticsRef,
  type DomainAnalyticsResult,
} from "@/lib/convex-api";
import type { ActivationEventRecorder } from "@/lib/analytics";
import {
  computeAccountActivationFunnel,
  getActivationSinceDayUtc,
  getWeeklySinceDayUtc,
  resolveSelectedDomainId,
  type AccountActivationFunnelSummary,
} from "@/lib/domains";

function AnalyticsSkeleton() {
  return (
    <div aria-busy="true" className="space-y-6">
      <div role="status" className="sr-only">
        Loading email analytics…
      </div>
      <div
        aria-hidden="true"
        className="h-12 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="h-32 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div
          aria-hidden="true"
          className="lg:col-span-2 h-72 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
        />
        <div
          aria-hidden="true"
          className="h-72 rounded-xl border border-zinc-800 bg-zinc-900/50 animate-pulse"
        />
      </div>
    </div>
  );
}

/**
 * Pure helper computing summary KPIs and breakdown metrics from `queries:getAnalytics`.
 * Note: `totals.received` in `readDomainAnalytics` is total inbound (ham + spam),
 * while `daily[i].received` is ham-only (`!isSpam`).
 */
export function computeAnalyticsSummary(analytics: DomainAnalyticsResult) {
  const totalInbound = Math.max(0, analytics.totals.received);
  const totalSent = Math.max(0, analytics.totals.sent);
  const totalSpam = Math.max(0, Math.min(analytics.totals.spam, totalInbound));
  const cleanInbox = Math.max(0, totalInbound - totalSpam);
  const totalActivity = totalInbound + totalSent;

  const cleanDeliveryRatePct =
    totalInbound > 0 ? Math.round((cleanInbox / totalInbound) * 100) : null;
  const spamRatePct =
    totalInbound > 0 ? Math.round((totalSpam / totalInbound) * 100) : null;

  const maxDailyBar = Math.max(
    1,
    ...analytics.daily.map((d) => Math.max(d.received, d.sent, d.spam))
  );

  return {
    totalInbound,
    totalSent,
    totalSpam,
    cleanInbox,
    totalActivity,
    cleanDeliveryRatePct,
    spamRatePct,
    maxDailyBar,
  };
}

function AnalyticsActivationFunnelLive({
  accountFunnel,
  selectedDomainId,
  selectedDomainName,
  activationSinceDay,
  isAuthenticated,
  isProLoading,
  hasManagedOutbound,
  onTrackEvent,
}: {
  accountFunnel: AccountActivationFunnelSummary;
  selectedDomainId: string;
  selectedDomainName: string;
  activationSinceDay: string;
  isAuthenticated: boolean;
  isProLoading: boolean;
  hasManagedOutbound: boolean;
  onTrackEvent: ActivationEventRecorder;
}) {
  const selectedDomainFunnel = useQuery(
    queriesGetActivationFunnelRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId, sinceDay: activationSinceDay }
      : "skip"
  );

  return (
    <ActivationFunnelSection
      accountFunnel={accountFunnel}
      selectedDomainId={selectedDomainId}
      selectedDomainName={selectedDomainName}
      selectedDomainFunnel={selectedDomainFunnel}
      isProLoading={isProLoading}
      hasManagedOutbound={hasManagedOutbound}
      onTrackEvent={onTrackEvent}
    />
  );
}

function AnalyticsLiveSection({
  requestedDomainId,
  hasManagedOutbound,
  isProLoading,
  onTrackEvent,
}: {
  requestedDomainId: string | null;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  onTrackEvent: ActivationEventRecorder;
}) {
  const router = useRouter();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const [sinceDay] = useState(() => getWeeklySinceDayUtc());
  const [activationSinceDay] = useState(() => getActivationSinceDayUtc(30));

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

  const accountFunnel = useMemo(
    () => computeAccountActivationFunnel(domains ?? []),
    [domains]
  );

  const analytics = useQuery(
    queriesGetAnalyticsRef,
    isAuthenticated && selectedDomainId
      ? { domainId: selectedDomainId, sinceDay }
      : "skip"
  );

  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!domains || !wasInvalidRequest) return;
    if (selectedDomainId) {
      setFallbackNotice(
        "The requested domain was not found under your account. Showing your available domain instead."
      );
      router.replace(
        `/dashboard/analytics?domainId=${encodeURIComponent(selectedDomainId)}`,
        { scroll: false }
      );
    } else {
      router.replace("/dashboard/analytics", { scroll: false });
    }
  }, [domains, wasInvalidRequest, selectedDomainId, router]);

  const handleSelectDomain = (nextDomainId: string) => {
    setFallbackNotice(null);
    router.replace(
      `/dashboard/analytics?domainId=${encodeURIComponent(nextDomainId)}`,
      { scroll: false }
    );
  };

  if (isAuthLoading || (isAuthenticated && domains === undefined)) {
    return <AnalyticsSkeleton />;
  }

  if (!isAuthenticated) {
    const redirectPath = requestedDomainId
      ? `/dashboard/analytics?domainId=${encodeURIComponent(requestedDomainId)}`
      : "/dashboard/analytics";
    return (
      <DashboardUnauthenticatedState
        redirectPath={redirectPath}
        resourceLabel="analytics"
        testId="analytics-unauthenticated-state"
      />
    );
  }

  const domainList = domains ?? [];
  if (domainList.length === 0 || !selectedDomain) {
    return (
      <DashboardNoDomainsState
        heading="No domains configured yet"
        description="Add a domain and create a mailbox to start tracking live 7-day inbound, outbound, and spam metrics."
        testId="analytics-no-domains-state"
      />
    );
  }

  if (analytics === undefined) {
    return (
      <div className="space-y-6">
        <DomainSelectorBar
          id="analytics-domain-selector"
          domains={domainList}
          selectedDomainId={selectedDomain._id}
          onSelectDomain={handleSelectDomain}
        />
        <AnalyticsSkeleton />
      </div>
    );
  }

  if (analytics === null) {
    return (
      <div className="space-y-6">
        <DomainSelectorBar
          id="analytics-domain-selector"
          domains={domainList}
          selectedDomainId={selectedDomain._id}
          onSelectDomain={handleSelectDomain}
        />
        <div
          role="alert"
          data-testid="analytics-not-found-state"
          className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 text-sm text-amber-200"
        >
          Analytics could not be loaded for {selectedDomain.name}. Verify domain
          ownership and reload.
        </div>
      </div>
    );
  }

  const summary = computeAnalyticsSummary(analytics);
  const kpiCards = [
    {
      name: "Total Received (7d)",
      value: summary.totalInbound.toLocaleString(),
      note:
        summary.totalInbound > 0
          ? `${summary.cleanInbox.toLocaleString()} clean inbox`
          : "No inbound mail yet",
      icon: Inbox,
    },
    {
      name: "Total Sent (7d)",
      value: summary.totalSent.toLocaleString(),
      note:
        summary.totalSent > 0 ? "Outbound messages logged" : "No sent mail yet",
      icon: Send,
    },
    {
      name: "Spam Blocked (7d)",
      value: summary.totalSpam.toLocaleString(),
      note:
        summary.spamRatePct !== null
          ? `${summary.spamRatePct}% of inbound volume`
          : "No spam detected",
      icon: Shield,
    },
    {
      name: "Clean Delivery Rate (7d)",
      value:
        summary.cleanDeliveryRatePct !== null
          ? `${summary.cleanDeliveryRatePct}%`
          : "—",
      note:
        summary.totalInbound > 0
          ? "Non-spam share of inbound mail"
          : "No inbound mail yet",
      icon: CheckCircle2,
    },
  ];

  const breakdownItems = [
    {
      label: "Clean Inbox",
      count: summary.cleanInbox,
      percent:
        summary.totalActivity > 0
          ? Math.round((summary.cleanInbox / summary.totalActivity) * 100)
          : 0,
      barClass: "bg-indigo-500",
    },
    {
      label: "Sent",
      count: summary.totalSent,
      percent:
        summary.totalActivity > 0
          ? Math.round((summary.totalSent / summary.totalActivity) * 100)
          : 0,
      barClass: "bg-emerald-500",
    },
    {
      label: "Spam Blocked",
      count: summary.totalSpam,
      percent:
        summary.totalActivity > 0
          ? Math.round((summary.totalSpam / summary.totalActivity) * 100)
          : 0,
      barClass: "bg-red-500",
    },
  ];

  return (
    <div className="space-y-6">
      <DomainSelectorBar
        id="analytics-domain-selector"
        domains={domainList}
        selectedDomainId={selectedDomain._id}
        onSelectDomain={handleSelectDomain}
      />

      {fallbackNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="h-4 w-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>{fallbackNotice}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            onClick={() => setFallbackNotice(null)}
            className="text-amber-200 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((stat) => (
          <div
            key={stat.name}
            className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
          >
            <div className="flex items-center justify-between">
              <stat.icon
                className="h-5 w-5 text-indigo-400"
                aria-hidden="true"
              />
              <span className="text-xs text-zinc-400">UTC 7d</span>
            </div>
            <p className="mt-4 text-3xl font-semibold text-white">
              {stat.value}
            </p>
            <p className="mt-1 text-sm font-medium text-zinc-200">
              {stat.name}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">{stat.note}</p>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Weekly activity chart */}
        <section
          aria-labelledby="weekly-activity-heading"
          className="lg:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="weekly-activity-heading"
                className="text-lg font-medium text-white"
              >
                Weekly Activity
              </h2>
              <p className="mt-1 text-sm text-zinc-400">
                Daily clean received, sent, and blocked spam volume for{" "}
                {selectedDomain.name} (past 7 UTC days)
              </p>
            </div>
          </div>

          {summary.totalActivity === 0 ? (
            <div
              data-testid="analytics-empty-activity"
              className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 px-6 py-12 text-center"
            >
              <BarChart3
                className="h-8 w-8 text-zinc-400"
                aria-hidden="true"
              />
              <p className="mt-3 text-sm font-medium text-white">
                No email activity in the past 7 days
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-400">
                Once {selectedDomain.name} sends or receives messages, daily
                volume bars will update here automatically.
              </p>
            </div>
          ) : (
            <>
              <div
                aria-hidden="true"
                className="mt-6 flex items-end gap-3 sm:gap-4"
              >
                {analytics.daily.map((day) => {
                  const recPct = Math.round(
                    (day.received / summary.maxDailyBar) * 100
                  );
                  const sentPct = Math.round(
                    (day.sent / summary.maxDailyBar) * 100
                  );
                  const spamPct = Math.round(
                    (day.spam / summary.maxDailyBar) * 100
                  );
                  return (
                    <div key={day.date} className="flex-1 min-w-0">
                      <div className="flex flex-col items-center gap-2">
                        <div className="flex h-40 w-full items-end justify-center gap-1">
                          <div
                            title={`${day.date}: ${day.received} clean received`}
                            className="w-1/3 rounded-t bg-indigo-500 transition-all"
                            style={{
                              height: `${day.received > 0 ? Math.max(4, recPct) : 0}%`,
                            }}
                          />
                          <div
                            title={`${day.date}: ${day.sent} sent`}
                            className="w-1/3 rounded-t bg-emerald-500 transition-all"
                            style={{
                              height: `${day.sent > 0 ? Math.max(4, sentPct) : 0}%`,
                            }}
                          />
                          <div
                            title={`${day.date}: ${day.spam} spam`}
                            className="w-1/3 rounded-t bg-red-500/80 transition-all"
                            style={{
                              height: `${day.spam > 0 ? Math.max(4, spamPct) : 0}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs text-zinc-400">{day.day}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Accessible screen-reader data table */}
              <table className="sr-only">
                <caption>
                  Daily email volume for {selectedDomain.name} over the past 7
                  UTC days
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Clean Received</th>
                    <th scope="col">Sent</th>
                    <th scope="col">Spam Blocked</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.daily.map((day) => (
                    <tr key={day.date}>
                      <td>
                        {day.day} ({day.date})
                      </td>
                      <td>{day.received}</td>
                      <td>{day.sent}</td>
                      <td>{day.spam}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="mt-4 flex flex-wrap items-center gap-5">
                <span className="flex items-center gap-2 text-sm text-zinc-300">
                  <span
                    className="h-3 w-3 rounded bg-indigo-500"
                    aria-hidden="true"
                  />
                  Clean Received
                </span>
                <span className="flex items-center gap-2 text-sm text-zinc-300">
                  <span
                    className="h-3 w-3 rounded bg-emerald-500"
                    aria-hidden="true"
                  />
                  Sent
                </span>
                <span className="flex items-center gap-2 text-sm text-zinc-300">
                  <span
                    className="h-3 w-3 rounded bg-red-500/80"
                    aria-hidden="true"
                  />
                  Spam Blocked
                </span>
              </div>
            </>
          )}
        </section>

        {/* Top sender domains */}
        <section
          aria-labelledby="top-senders-heading"
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
        >
          <h2
            id="top-senders-heading"
            className="text-lg font-medium text-white"
          >
            Top Sender Domains
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Most frequent inbound sender domains (7d)
          </p>

          {analytics.topSenders.length === 0 ? (
            <div
              data-testid="analytics-empty-senders"
              className="mt-6 rounded-lg border border-dashed border-zinc-800 px-4 py-10 text-center text-sm text-zinc-400"
            >
              No inbound senders recorded yet for {selectedDomain.name}.
            </div>
          ) : (
            <ol className="mt-6 space-y-4">
              {analytics.topSenders.map((sender, i) => (
                <li key={sender.email} className="flex items-center gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-zinc-800 text-xs text-zinc-300">
                    {i + 1}
                  </span>
                  <span className="flex-1 truncate text-sm text-white">
                    {sender.email}
                  </span>
                  <span className="text-sm font-mono text-zinc-400 shrink-0">
                    {sender.count.toLocaleString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Live traffic breakdown */}
      <section
        aria-labelledby="traffic-breakdown-heading"
        className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6"
      >
        <h2
          id="traffic-breakdown-heading"
          className="text-lg font-medium text-white"
        >
          Traffic Breakdown
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Share of clean inbound, outbound sent, and blocked spam messages (7d)
        </p>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {breakdownItems.map((item) => (
            <div key={item.label} className="rounded-lg bg-zinc-800/80 p-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-zinc-300">{item.label}</span>
                <span className="text-sm text-zinc-400">{item.percent}%</span>
              </div>
              <p className="mt-2 text-2xl font-semibold text-white">
                {item.count.toLocaleString()}
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-700">
                <div
                  className={`h-full ${item.barClass}`}
                  style={{ width: `${item.percent}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Owner-only Activation Funnel & bounded 30-day telemetry (isolated boundary) */}
      <DashboardErrorBoundary
        resetKey={`activation-funnel:${selectedDomain._id}`}
        title="Unable to load activation funnel"
        fallbackMessage="We could not load activation funnel telemetry right now. Core 7-day email analytics remain available above."
        testId="activation-funnel-error-state"
      >
        <AnalyticsActivationFunnelLive
          accountFunnel={accountFunnel}
          selectedDomainId={selectedDomain._id}
          selectedDomainName={selectedDomain.name}
          activationSinceDay={activationSinceDay}
          isAuthenticated={isAuthenticated}
          isProLoading={isProLoading}
          hasManagedOutbound={hasManagedOutbound}
          onTrackEvent={onTrackEvent}
        />
      </DashboardErrorBoundary>
    </div>
  );
}

function AnalyticsLiveShell() {
  const searchParams = useSearchParams();
  const rawDomainId = searchParams.get("domainId")?.trim() || null;

  return (
    <DashboardErrorBoundary
      resetKey={`analytics:${rawDomainId ?? ""}`}
      title="Unable to load analytics"
      fallbackMessage="We could not load live email analytics right now. Please try again."
      testId="analytics-error-state"
    >
      <ProEntitlementBridge>
        {({ hasManagedOutbound, isProLoading }) => (
          <ActivationTrackerBridge>
            {(trackEvent) => (
              <AnalyticsLiveSection
                requestedDomainId={rawDomainId}
                hasManagedOutbound={hasManagedOutbound}
                isProLoading={isProLoading}
                onTrackEvent={trackEvent}
              />
            )}
          </ActivationTrackerBridge>
        )}
      </ProEntitlementBridge>
    </DashboardErrorBoundary>
  );
}

export default function AnalyticsPage() {
  const convexEnabled = useConvexEnabled();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-white">Analytics</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Live 7-day email activity and delivery metrics by domain
        </p>
      </div>

      {convexEnabled ? (
        <Suspense fallback={<AnalyticsSkeleton />}>
          <AnalyticsLiveShell />
        </Suspense>
      ) : (
        <DashboardUnavailableState
          title="Live analytics are unavailable"
          testId="analytics-backend-unavailable"
        />
      )}
    </div>
  );
}
