/**
 * Pure, SSR-testable Pro fallback-sending readiness nudges for `/dashboard`.
 * Surfaces domain Resend-verification and test-email readiness nudges for Pro users
 * whose send-ready custom domain is still sending via platform fallback, each with
 * exactly one clear next action and zero-PII click tracking.
 * @module components/dashboard/dashboard-readiness-nudges
 */

"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Cloud,
  MailPlus,
  Send,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildActivationEventAttributes,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import type {
  DashboardFallbackReadinessNudgesModel,
  DashboardReadinessNudgeItem,
} from "@/lib/domains";

export interface DashboardFallbackReadinessNudgesProps {
  model: DashboardFallbackReadinessNudgesModel | null;
  onTrackEvent?: ActivationEventRecorder;
}

function ReadinessNudgeCard({
  nudge,
  onTrackEvent,
}: {
  nudge: DashboardReadinessNudgeItem;
  onTrackEvent?: ActivationEventRecorder;
}) {
  const analyticsAttrs = buildActivationEventAttributes({
    event: nudge.ctaEvent,
    surface: "dashboard_readiness_nudge",
  });

  const isRed = nudge.tone === "red";
  const isAmber = nudge.tone === "amber";

  const Icon =
    nudge.kind === "resend_verification"
      ? isRed
        ? AlertTriangle
        : Cloud
      : nudge.ctaEvent === "cta_create_mailbox"
        ? MailPlus
        : Send;

  const containerClass = isRed
    ? "border-red-900/60 bg-red-950/30"
    : isAmber
      ? "border-amber-500/40 bg-amber-950/25"
      : "border-indigo-500/35 bg-indigo-950/25";

  const iconBgClass = isRed
    ? "bg-red-500/15 text-red-300"
    : isAmber
      ? "bg-amber-500/15 text-amber-200"
      : "bg-indigo-500/15 text-indigo-300";

  const domainBadgeClass = isRed
    ? "border-red-500/30 bg-red-950/60 text-red-200"
    : isAmber
      ? "border-amber-400/30 bg-amber-950/60 text-amber-100"
      : "border-indigo-400/30 bg-indigo-950/60 text-indigo-200";

  const ctaClass = isRed
    ? "border border-red-400/50 bg-red-950/60 text-red-100 hover:bg-red-900/60"
    : isAmber
      ? "border border-amber-400/50 bg-amber-950/50 text-amber-100 hover:bg-amber-900/50"
      : "bg-indigo-600 text-white hover:bg-indigo-500";

  const testId =
    nudge.kind === "resend_verification"
      ? "nudge-resend-verification"
      : "nudge-test-email-readiness";

  return (
    <div
      data-testid={testId}
      className={cn(
        "flex flex-col justify-between gap-4 rounded-xl border p-4 sm:p-5",
        containerClass
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            iconBgClass
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-sm font-semibold text-white">{nudge.title}</h2>
            <span
              className={cn(
                "inline-flex max-w-full items-center rounded-full border px-2 py-0.5 font-mono text-xs break-all",
                domainBadgeClass
              )}
            >
              {nudge.domainName}
            </span>
            {nudge.additionalCount > 0 && (
              <span className="text-xs text-zinc-300">
                +{nudge.additionalCount} more on fallback
              </span>
            )}
          </div>
          <p className="text-sm leading-relaxed text-zinc-200 break-words">
            {nudge.description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-end">
        <Link
          href={nudge.ctaHref}
          aria-label={nudge.ctaAriaLabel}
          {...analyticsAttrs}
          onClick={() =>
            onTrackEvent?.({
              domainId: nudge.domainId,
              event: nudge.ctaEvent,
              surface: "dashboard_readiness_nudge",
            })
          }
          className={cn(
            "inline-flex min-h-10 w-full sm:w-auto items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950",
            ctaClass
          )}
        >
          {nudge.ctaLabel}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

export function DashboardFallbackReadinessNudges({
  model,
  onTrackEvent,
}: DashboardFallbackReadinessNudgesProps) {
  if (!model) return null;

  const hasTwoCards = Boolean(model.testEmailNudge);

  return (
    <section
      aria-label="Sending readiness actions"
      data-testid="dashboard-fallback-readiness-nudges"
      className={cn(
        "grid gap-4",
        hasTwoCards ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"
      )}
    >
      <ReadinessNudgeCard
        nudge={model.resendNudge}
        onTrackEvent={onTrackEvent}
      />
      {model.testEmailNudge && (
        <ReadinessNudgeCard
          nudge={model.testEmailNudge}
          onTrackEvent={onTrackEvent}
        />
      )}
    </section>
  );
}
