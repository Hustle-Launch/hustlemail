/**
 * Pure, SSR-testable onboarding progress checklist for `/dashboard`.
 * Compact responsive strip guiding domain activation (Add domain -> Create mailbox ->
 * Verify DNS & DKIM -> Send a test email for Pro managed outbound), linking directly to
 * `/dashboard/settings?domainId=...#send-test-email` once the custom domain verifies.
 * @module components/dashboard/dashboard-onboarding-checklist
 */

"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildActivationEventAttributes,
  type ActivationEventRecorder,
} from "@/lib/analytics";
import type { DashboardOnboardingChecklistModel } from "@/lib/domains";

export interface DashboardOnboardingChecklistProps {
  model: DashboardOnboardingChecklistModel | null;
  onTrackEvent?: ActivationEventRecorder;
}

export function DashboardOnboardingChecklist({
  model,
  onTrackEvent,
}: DashboardOnboardingChecklistProps) {
  if (!model) return null;

  const progressPct =
    model.totalCount > 0
      ? Math.round((model.completedCount / model.totalCount) * 100)
      : 0;

  const gridColsClass =
    model.steps.length === 4
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
      : "grid-cols-1 sm:grid-cols-3";

  return (
    <section
      aria-labelledby="onboarding-checklist-heading"
      data-testid="dashboard-onboarding-checklist"
      className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-300">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h2
                id="onboarding-checklist-heading"
                className="text-sm font-semibold text-white"
              >
                Getting started
              </h2>
              <span className="inline-flex max-w-full items-center rounded-full border border-zinc-700 bg-zinc-950/80 px-2 py-0.5 font-mono text-xs text-zinc-200 break-all">
                {model.focusDomainName}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              {model.completedCount} of {model.totalCount} steps complete
            </p>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Domain onboarding progress"
          aria-valuenow={model.completedCount}
          aria-valuemin={0}
          aria-valuemax={model.totalCount}
          className="h-2 w-full sm:w-36 overflow-hidden rounded-full bg-zinc-800"
        >
          <div
            className="h-full rounded-full bg-indigo-500 transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <ol className={cn("grid gap-3", gridColsClass)}>
        {model.steps.map((step, index) => {
          const analyticsAttrs = step.ctaEvent
            ? buildActivationEventAttributes({
                event: step.ctaEvent,
                surface: "dashboard_onboarding_checklist",
              })
            : undefined;

          return (
            <li
              key={step.id}
              data-testid={`onboarding-step-${step.id}`}
              data-step-completed={step.completed ? "true" : "false"}
              className={cn(
                "flex flex-col justify-between gap-3 rounded-lg border p-3.5",
                step.completed
                  ? "border-emerald-500/30 bg-emerald-950/20"
                  : "border-zinc-800 bg-zinc-950/60"
              )}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {step.completed ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-white">
                    <span className="sr-only">
                      {step.completed ? "Completed: " : "Pending: "}
                      Step {index + 1},{" "}
                    </span>
                    {step.title}
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-300 break-words">
                    {step.description}
                  </p>
                </div>
              </div>

              {!step.completed && step.ctaHref && step.ctaLabel && (
                <div className="pt-0.5">
                  <Link
                    href={step.ctaHref}
                    aria-label={step.ctaAriaLabel ?? step.ctaLabel}
                    {...analyticsAttrs}
                    onClick={() => {
                      if (step.ctaEvent) {
                        onTrackEvent?.({
                          domainId: model.focusDomainId,
                          event: step.ctaEvent,
                          surface: "dashboard_onboarding_checklist",
                        });
                      }
                    }}
                    className={cn(
                      "inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950",
                      step.ctaStyle === "outline"
                        ? "border border-zinc-600 bg-zinc-900 text-zinc-100 hover:bg-zinc-800"
                        : "bg-indigo-600 text-white hover:bg-indigo-500"
                    )}
                  >
                    {step.ctaLabel}
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
