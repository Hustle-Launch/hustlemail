/**
 * Pure Server Component quick-scenario jump strip for `/compare` and `/use-cases` hubs.
 * Links directly to canonical `buildMailboxEstimatorShareUrl` paths on `/pricing`
 * for `solo-founder`, `growing-team`, and `agency-multi-domain`.
 *
 * Security, Pricing & Accessibility invariants:
 * - Zero `"use client"`, zero `@clerk/*` or `convex/*` imports, zero static dollar literals.
 * - All pricing badges derive strictly from `calculateMailboxEstimate` -> `lib/pricing-tiers.ts`.
 * - Relative same-origin paths fail closed to `"/pricing#estimator"` if origin/path check fails.
 * - `>= 44px` tap targets, WCAG 1.4.11 `>= 3:1` interactive borders, WCAG AA contrast, `0.0000` CLS.
 * @module components/marketing/estimator-scenario-strip
 */

import { ArrowRight, Calculator } from "lucide-react";
import {
  ESTIMATOR_PRESETS,
  buildMailboxEstimatorShareUrl,
  calculateMailboxEstimate,
  formatUsd,
  formatUsdPerMailbox,
  type EstimatorPreset,
} from "@/lib/mailbox-estimator";
import { SITE_URL } from "@/lib/seo";

export interface EstimatorScenarioStripProps {
  readonly headingId: string;
}

interface ScenarioCardItem {
  readonly id: EstimatorPreset["id"];
  readonly label: string;
  readonly subtitle: string;
  readonly href: string;
  readonly tierName: string;
  readonly monthlyFormatted: string;
  readonly perMailboxFormatted: string;
}

function toCanonicalRelativePricingHref(preset: EstimatorPreset): string {
  const canonicalUrl = buildMailboxEstimatorShareUrl(
    {
      domains: preset.domains,
      mailboxes: preset.mailboxes,
      mode: preset.mode,
    },
    "/pricing"
  );
  try {
    const parsed = new URL(canonicalUrl);
    if (parsed.origin === SITE_URL && parsed.pathname === "/pricing") {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Fail closed below
  }
  return "/pricing#estimator";
}

const SCENARIO_ITEMS: readonly ScenarioCardItem[] = Object.freeze(
  ESTIMATOR_PRESETS.map((preset) => {
    const estimate = calculateMailboxEstimate({
      domains: preset.domains,
      mailboxes: preset.mailboxes,
      mode: preset.mode,
    });
    return Object.freeze({
      id: preset.id,
      label: preset.label,
      subtitle: preset.subtitle,
      href: toCanonicalRelativePricingHref(preset),
      tierName: estimate.recommendedTierName,
      monthlyFormatted: formatUsd(estimate.recommendedMonthly),
      perMailboxFormatted: formatUsdPerMailbox(
        estimate.effectiveCostPerMailbox
      ),
    });
  })
);

export function EstimatorScenarioStrip({
  headingId,
}: EstimatorScenarioStripProps) {
  return (
    <section
      aria-labelledby={headingId}
      data-testid="hub-estimator-scenario-strip"
      className="rounded-2xl border border-zinc-500 bg-zinc-900/60 p-5 sm:p-6 space-y-4 min-w-0"
    >
      <div className="space-y-1.5 min-w-0">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
          <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
          Interactive Cost Estimator Presets
        </p>
        <h2
          id={headingId}
          className="text-xl sm:text-2xl font-bold text-white tracking-tight"
        >
          Jump straight into a pre-filled cost scenario
        </h2>
        <p className="text-sm text-zinc-300 leading-relaxed max-w-2xl">
          Open the flat-rate estimator on Pricing with a realistic domain and
          mailbox footprint already loaded—then adjust sliders or switch to Free
          Forever (BYO keys).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
        {SCENARIO_ITEMS.map((item) => (
          <a
            key={item.id}
            href={item.href}
            data-testid={`hub-scenario-${item.id}`}
            className="group min-h-[44px] rounded-xl border border-zinc-500 bg-zinc-950/85 hover:bg-white/[0.06] hover:border-accent-400/70 p-4 flex flex-col justify-between gap-3 transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-semibold text-white group-hover:text-accent-300 transition-colors leading-snug">
                {item.label}
              </h3>
              <p className="text-xs text-zinc-300 leading-relaxed">
                {item.subtitle}
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-500 min-w-0">
              <span className="text-xs font-semibold text-accent-200 tabular-nums truncate">
                {item.tierName} · {item.monthlyFormatted}/mo (
                {item.perMailboxFormatted}/box)
              </span>
              <ArrowRight
                className="w-4 h-4 shrink-0 text-accent-300 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
