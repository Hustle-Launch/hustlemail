/**
 * Pure, SSR-testable Activation Funnel & bounded `activation:*` telemetry read-out
 * for `/dashboard/analytics` (owner-only, zero cross-tenant exposure, zero PII).
 *
 * Displays:
 * 1. Account-wide 4-stage monotonic funnel (`Domain Added -> Domain Verified ->
 *    Resend Verified -> Test Email Sent`) derived from already-subscribed `domains:listBasic`,
 *    with selected-domain stage pills, fallback-only count transparency, and an accessible
 *    `sr-only` data table (`<caption>`, `<th scope="col">`, `<th scope="row">`).
 * 2. Selected-domain bounded 30-day `activation:*` `activityLog` telemetry read-out
 *    (CTA clicks by action & surface + recent zero-PII events with deterministic UTC `<time>`).
 * @module components/dashboard/activation-funnel-section
 */

"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  MailPlus,
  Send,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { DomainActivationFunnelResult } from "@/lib/convex-api";
import {
  buildActivationEventAttributes,
  formatActivationEventLabel,
  formatActivationMilestoneLabel,
  formatActivationSurfaceLabel,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import {
  buildDomainMailboxesHref,
  buildSendTestEmailHref,
  type AccountActivationFunnelSummary,
} from "@/lib/domains";

export interface ActivationFunnelSectionProps {
  accountFunnel: AccountActivationFunnelSummary;
  selectedDomainId: string;
  selectedDomainName: string;
  selectedDomainFunnel: DomainActivationFunnelResult | null | undefined;
  isProLoading: boolean;
  hasManagedOutbound: boolean;
  onTrackEvent?: ActivationEventRecorder;
}

function formatUtcTimestamp(tsMs: number | null | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs) || tsMs <= 0) {
    return "—";
  }
  try {
    return `${new Date(tsMs).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    })} UTC`;
  } catch {
    return "—";
  }
}

function toIsoDateTime(tsMs: number | null | undefined): string | undefined {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs) || tsMs <= 0) {
    return undefined;
  }
  try {
    return new Date(tsMs).toISOString();
  } catch {
    return undefined;
  }
}

function formatPct(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((numerator / denominator) * 100)));
}

type StagePillTone = "emerald" | "amber" | "indigo" | "red" | "zinc";

interface StagePill {
  label: string;
  tone: StagePillTone;
}

function StageStatusPill({ pill }: { pill: StagePill }) {
  const styles: Record<StagePillTone, string> = {
    emerald: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    amber: "border-amber-500/40 bg-amber-500/15 text-amber-200",
    indigo: "border-indigo-500/35 bg-indigo-500/15 text-indigo-200",
    red: "border-red-500/40 bg-red-500/15 text-red-200",
    zinc: "border-zinc-700 bg-zinc-800/80 text-zinc-300",
  };
  const Icon =
    pill.tone === "emerald"
      ? CheckCircle2
      : pill.tone === "red"
        ? ShieldAlert
        : Clock;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        styles[pill.tone]
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {pill.label}
    </span>
  );
}

function formatMilestoneSourceLabel(
  source?: "sync" | "manual_verify" | "scheduled_verify"
): string | null {
  if (source === "sync") return "Resend sync";
  if (source === "manual_verify") return "Manual check";
  if (source === "scheduled_verify") return "Automatic check";
  return null;
}

export function ActivationFunnelSection({
  accountFunnel,
  selectedDomainId,
  selectedDomainName,
  selectedDomainFunnel,
  isProLoading,
  hasManagedOutbound,
  onTrackEvent,
}: ActivationFunnelSectionProps) {
  const total = accountFunnel.totalDomains;
  const isSuspended = selectedDomainFunnel?.isSuspended === true;
  const isFreeTier = !isProLoading && !hasManagedOutbound;

  const resolveSelectedPill = (
    stageKey: "domainAdded" | "domainVerified" | "resendVerified" | "testEmailSent"
  ): StagePill | null => {
    if (!selectedDomainFunnel) return null;
    if (stageKey === "domainAdded") {
      return { label: "Complete", tone: "emerald" };
    }
    if (isSuspended) {
      return { label: "Suspended", tone: "red" };
    }
    if (stageKey === "domainVerified") {
      return selectedDomainFunnel.stages.domainVerified.completed
        ? { label: "Complete", tone: "emerald" }
        : { label: "Pending", tone: "amber" };
    }
    if (stageKey === "resendVerified") {
      if (selectedDomainFunnel.stages.resendVerified.completed) {
        return { label: "Complete", tone: "emerald" };
      }
      if (isFreeTier) {
        return { label: "Pro outbound", tone: "indigo" };
      }
      return { label: "Pending", tone: "amber" };
    }
    const testStage = selectedDomainFunnel.stages.testEmailSent;
    if (testStage.customCompleted) {
      return { label: "Complete", tone: "emerald" };
    }
    if (testStage.fallbackCompleted) {
      return { label: "Fallback only", tone: "amber" };
    }
    if (isFreeTier) {
      return { label: "Pro outbound", tone: "indigo" };
    }
    return { label: "Pending", tone: "amber" };
  };

  const funnelStages = [
    {
      key: "domainAdded" as const,
      step: 1,
      title: "Domain Added",
      subtitle: "Connected to your workspace",
      count: accountFunnel.totalDomains,
      sharePct: formatPct(accountFunnel.totalDomains, total),
      barClass: "bg-indigo-500",
      selectedPill: resolveSelectedPill("domainAdded"),
      selectedTimestamp: selectedDomainFunnel?.stages.domainAdded.completedAt ?? null,
      fallbackNote:
        accountFunnel.suspendedDomains > 0
          ? `${accountFunnel.suspendedDomains} suspended`
          : null,
    },
    {
      key: "domainVerified" as const,
      step: 2,
      title: "Domain Verified",
      subtitle: "MX, SPF & 2048-bit DKIM",
      count: accountFunnel.domainVerified,
      sharePct: formatPct(accountFunnel.domainVerified, total),
      barClass: "bg-indigo-400",
      selectedPill: resolveSelectedPill("domainVerified"),
      selectedTimestamp:
        selectedDomainFunnel?.stages.domainVerified.completedAt ?? null,
      fallbackNote: null,
    },
    {
      key: "resendVerified" as const,
      step: 3,
      title: "Resend Verified",
      subtitle: "Direct custom-domain sending",
      count: accountFunnel.resendVerified,
      sharePct: formatPct(accountFunnel.resendVerified, total),
      barClass: "bg-emerald-500",
      selectedPill: resolveSelectedPill("resendVerified"),
      selectedTimestamp:
        selectedDomainFunnel?.stages.resendVerified.completedAt ?? null,
      fallbackNote: null,
    },
    {
      key: "testEmailSent" as const,
      step: 4,
      title: "Test Email Sent",
      subtitle: "Confirmed custom-domain delivery",
      count: accountFunnel.customTestEmailSent,
      sharePct: formatPct(accountFunnel.customTestEmailSent, total),
      barClass: "bg-emerald-400",
      selectedPill: resolveSelectedPill("testEmailSent"),
      selectedTimestamp:
        selectedDomainFunnel?.stages.testEmailSent.completedAt ?? null,
      fallbackNote:
        accountFunnel.fallbackTestEmailSent > 0
          ? `+${accountFunnel.fallbackTestEmailSent} fallback-only`
          : null,
    },
  ];

  const showStep4Cta = Boolean(
    selectedDomainFunnel &&
      !isSuspended &&
      !isProLoading &&
      hasManagedOutbound &&
      selectedDomainFunnel.stages.domainVerified.completed &&
      selectedDomainFunnel.stages.resendVerified.completed &&
      !selectedDomainFunnel.stages.testEmailSent.customCompleted
  );
  const canSendDirectTest =
    showStep4Cta && (selectedDomainFunnel?.writableMailboxCount ?? 0) > 0;
  const needsWritableMailbox =
    showStep4Cta && (selectedDomainFunnel?.writableMailboxCount ?? 0) === 0;

  const nonZeroEvents =
    selectedDomainFunnel?.activity.byEvent
      .filter((e) => e.count > 0)
      .sort((a, b) => b.count - a.count) ?? [];
  const nonZeroSurfaces =
    selectedDomainFunnel?.activity.bySurface
      .filter((s) => s.count > 0)
      .sort((a, b) => b.count - a.count) ?? [];

  const domainWord = total === 1 ? "domain" : "domains";

  return (
    <section
      aria-labelledby="activation-funnel-heading"
      data-testid="activation-funnel-section"
      className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-500/10">
            <Sparkles className="h-5 w-5 text-indigo-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="activation-funnel-heading"
              className="text-lg font-medium text-white"
            >
              Activation Funnel
            </h2>
            <p className="mt-1 text-sm text-zinc-400 break-words">
              Owner-only setup progression across your account and bounded
              activation telemetry for{" "}
              <span className="font-mono text-zinc-200 break-all">
                {selectedDomainName}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center rounded-full border border-zinc-700 bg-zinc-950/70 px-2.5 py-0.5 text-xs font-medium text-zinc-200">
            Account-wide · {total} {domainWord}
          </span>
          {selectedDomainFunnel && (
            <span className="inline-flex items-center rounded-full border border-indigo-500/35 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-200">
              Selected domain · {selectedDomainFunnel.activity.windowDays}d ·{" "}
              {selectedDomainFunnel.activity.totalEvents}
              {selectedDomainFunnel.activity.truncated ? "+" : ""} events
            </span>
          )}
        </div>
      </div>

      {/* 4-Stage Visual Funnel */}
      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {funnelStages.map((stage) => {
          const tsIso = toIsoDateTime(stage.selectedTimestamp);
          return (
            <li
              key={stage.key}
              data-testid={`funnel-stage-${stage.key}`}
              className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-950/60 p-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-zinc-400">
                    Step {stage.step}
                  </span>
                  {stage.selectedPill && (
                    <StageStatusPill pill={stage.selectedPill} />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {stage.title}
                  </p>
                  <p className="text-xs text-zinc-400">{stage.subtitle}</p>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-semibold text-white">
                    {stage.count}
                    <span className="ml-1 text-xs font-normal text-zinc-400">
                      / {total}
                    </span>
                  </p>
                  <span className="text-xs font-medium text-zinc-300">
                    {stage.sharePct}%
                  </span>
                </div>

                <div
                  aria-hidden="true"
                  className="h-1.5 overflow-hidden rounded-full bg-zinc-800"
                >
                  <div
                    className={cn("h-full rounded-full transition-all", stage.barClass)}
                    style={{ width: `${stage.sharePct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-zinc-400">
                  {tsIso ? (
                    <time dateTime={tsIso}>
                      {formatUtcTimestamp(stage.selectedTimestamp)}
                    </time>
                  ) : (
                    <span>
                      {selectedDomainFunnel === undefined
                        ? "Loading…"
                        : selectedDomainFunnel === null
                          ? "Unavailable"
                          : "Not completed yet"}
                    </span>
                  )}
                  {stage.fallbackNote && (
                    <span
                      data-testid={`funnel-stage-note-${stage.key}`}
                      className="text-amber-200 font-medium"
                    >
                      {stage.fallbackNote}
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Accessible Screen-Reader Funnel Table */}
      <table className="sr-only" data-testid="activation-funnel-sr-table">
        <caption>
          Account-wide activation funnel across {total} {domainWord} with status
          for {selectedDomainName}
          {accountFunnel.fallbackTestEmailSent > 0
            ? ` (${accountFunnel.fallbackTestEmailSent} additional ${
                accountFunnel.fallbackTestEmailSent === 1 ? "domain has" : "domains have"
              } confirmed fallback-only test emails)`
            : ""}
          .
        </caption>
        <thead>
          <tr>
            <th scope="col">Stage</th>
            <th scope="col">Domains</th>
            <th scope="col">Share of Added</th>
            <th scope="col">Selected Domain Status</th>
          </tr>
        </thead>
        <tbody>
          {funnelStages.map((stage) => (
            <tr key={stage.key}>
              <th scope="row">{stage.title}</th>
              <td>
                {stage.count} of {total}
                {stage.fallbackNote ? ` (${stage.fallbackNote})` : ""}
              </td>
              <td>{stage.sharePct}%</td>
              <td>
                {stage.selectedPill?.label ??
                  (selectedDomainFunnel === undefined ? "Loading" : "Unavailable")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Step 4 Actionable Follow-Through CTA (Pro managed outbound only) */}
      {canSendDirectTest && (
        <div
          data-testid="funnel-step4-action"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/35 bg-emerald-950/25 px-4 py-3 text-sm text-emerald-100"
        >
          <p className="min-w-0 break-words">
            <strong className="text-white">{selectedDomainName}</strong> is
            Resend Verified.{" "}
            {selectedDomainFunnel?.stages.testEmailSent.fallbackCompleted
              ? "Your previous test email used platform fallback — send a fresh self-only custom-domain test email to finish Stage 4."
              : "Send one self-only custom-domain test email to confirm direct delivery and finish Stage 4."}
          </p>
          <Link
            href={buildSendTestEmailHref(selectedDomainId)}
            data-testid="funnel-send-test-email-cta"
            aria-label={`Send custom-domain test email for ${selectedDomainName}`}
            {...buildActivationEventAttributes({
              event: "cta_send_test_email",
              surface: "analytics_activation_funnel",
            })}
            onClick={() =>
              onTrackEvent?.({
                domainId: selectedDomainId,
                event: "cta_send_test_email",
                surface: "analytics_activation_funnel",
              })
            }
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
            Send custom-domain test email
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}

      {needsWritableMailbox && (
        <div
          data-testid="funnel-step4-mailbox-action"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-indigo-500/35 bg-indigo-950/25 px-4 py-3 text-sm text-indigo-100"
        >
          <p className="min-w-0 break-words">
            <strong className="text-white">{selectedDomainName}</strong> is
            Resend Verified, but has no personal or shared mailbox yet. Create a
            mailbox before sending a self-only custom-domain test email.
          </p>
          <Link
            href={buildDomainMailboxesHref(selectedDomainId)}
            data-testid="funnel-create-mailbox-cta"
            aria-label={`Create a mailbox for ${selectedDomainName}`}
            {...buildActivationEventAttributes({
              event: "cta_create_mailbox",
              surface: "analytics_activation_funnel",
            })}
            onClick={() =>
              onTrackEvent?.({
                domainId: selectedDomainId,
                event: "cta_create_mailbox",
                surface: "analytics_activation_funnel",
              })
            }
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
          >
            <MailPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            Create a mailbox
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Selected-Domain Bounded Activation Telemetry (30 UTC Days) */}
      {selectedDomainFunnel === undefined ? (
        <div
          aria-busy="true"
          data-testid="activation-funnel-telemetry-loading"
          className="grid grid-cols-1 lg:grid-cols-2 gap-4"
        >
          <div role="status" className="sr-only">
            Loading activation telemetry…
          </div>
          <div
            aria-hidden="true"
            className="h-36 rounded-lg border border-zinc-800 bg-zinc-950/60 animate-pulse"
          />
          <div
            aria-hidden="true"
            className="h-36 rounded-lg border border-zinc-800 bg-zinc-950/60 animate-pulse"
          />
        </div>
      ) : selectedDomainFunnel === null ? (
        <div
          data-testid="activation-funnel-unavailable"
          className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-sm text-zinc-400"
        >
          Activation telemetry is unavailable for {selectedDomainName}.
        </div>
      ) : (
        <div className="space-y-4">
          {selectedDomainFunnel.activity.truncated && (
            <div
              data-testid="activation-funnel-truncated-notice"
              className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/70 px-3.5 py-2 text-xs text-zinc-300"
            >
              <Info
                className="h-3.5 w-3.5 shrink-0 text-indigo-400"
                aria-hidden="true"
              />
              <span>
                Showing bounded counts up to the most recent events per action
                since {selectedDomainFunnel.activity.sinceDay} UTC.
              </span>
            </div>
          )}

          {selectedDomainFunnel.activity.totalEvents === 0 ? (
            <div
              data-testid="activation-funnel-empty-events"
              className="rounded-lg border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-400"
            >
              No activation CTA clicks or milestone events recorded for{" "}
              <span className="font-mono text-zinc-200">
                {selectedDomainName}
              </span>{" "}
              in the past {selectedDomainFunnel.activity.windowDays} UTC days.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* CTA Clicks by Action & Surface */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-medium text-white">
                    CTA Clicks ({selectedDomainFunnel.activity.windowDays}d)
                  </h3>
                  <span className="text-xs font-mono text-zinc-400">
                    {selectedDomainFunnel.activity.totalCtaClicks} total
                  </span>
                </div>

                {nonZeroEvents.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    No activation CTA clicks recorded in this window yet.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {nonZeroEvents.map((item) => (
                      <li
                        key={item.event}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="text-zinc-200 truncate">
                          {formatActivationEventLabel(item.event)}
                        </span>
                        <span className="font-mono text-xs text-zinc-300 shrink-0">
                          {item.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {nonZeroSurfaces.length > 0 && (
                  <div className="border-t border-zinc-800 pt-3 space-y-2">
                    <p className="text-xs font-medium text-zinc-400">
                      By surface
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {nonZeroSurfaces.map((item) => (
                        <span
                          key={item.surface}
                          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
                        >
                          <span>{formatActivationSurfaceLabel(item.surface)}</span>
                          <span className="font-mono text-indigo-300">
                            {item.count}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Recent Bounded Activation Events */}
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-medium text-white">
                    <Activity
                      className="h-4 w-4 text-indigo-400"
                      aria-hidden="true"
                    />
                    Recent Activation Events
                  </h3>
                  <span className="text-xs text-zinc-400">
                    Latest {selectedDomainFunnel.activity.recentEvents.length}
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {selectedDomainFunnel.activity.recentEvents.map((ev, idx) => {
                    const iso = toIsoDateTime(ev.createdAt);
                    const primaryLabel =
                      ev.kind === "milestone"
                        ? formatActivationMilestoneLabel(ev.event)
                        : formatActivationEventLabel(ev.event);
                    const secondaryParts: string[] = [];
                    if (ev.kind === "cta") {
                      secondaryParts.push(
                        formatActivationSurfaceLabel(ev.surface)
                      );
                    } else {
                      const src = formatMilestoneSourceLabel(ev.source);
                      if (src) secondaryParts.push(src);
                      if (ev.fromFallback) {
                        secondaryParts.push("from fallback");
                      }
                    }
                    if (ev.mode === "custom") {
                      secondaryParts.push("custom domain");
                    } else if (ev.mode === "fallback") {
                      secondaryParts.push("fallback sender");
                    }

                    return (
                      <li
                        key={`${ev.action}:${ev.createdAt}:${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-zinc-800/70 pb-2 last:border-b-0 last:pb-0"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-block h-1.5 w-1.5 rounded-full shrink-0",
                                ev.kind === "milestone"
                                  ? "bg-emerald-400"
                                  : "bg-indigo-400"
                              )}
                              aria-hidden="true"
                            />
                            <span className="font-medium text-zinc-100">
                              {primaryLabel}
                            </span>
                          </div>
                          {secondaryParts.length > 0 && (
                            <p className="pl-3 text-zinc-400">
                              {secondaryParts.join(" · ")}
                            </p>
                          )}
                        </div>
                        {iso ? (
                          <time
                            dateTime={iso}
                            className="font-mono text-zinc-400 shrink-0"
                          >
                            {formatUtcTimestamp(ev.createdAt)}
                          </time>
                        ) : (
                          <span className="font-mono text-zinc-400 shrink-0">
                            —
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
