/**
 * Pure, deterministic Unlimited-Mailbox Cost & Plan Estimator math.
 * Derives all tier prices and domain quotas strictly from `lib/pricing-tiers.ts`.
 * Uses integer-cent arithmetic to prevent IEEE-754 floating-point drift and `-0`.
 *
 * ZERO React, `@clerk/*`, or `convex/*` imports.
 * @module lib/mailbox-estimator
 */

import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

export const MIN_DOMAINS = 1;
export const MAX_DOMAINS = 20;

export const MIN_MAILBOXES = 1;
export const MAX_MAILBOXES = 100;

export const MIN_PER_MAILBOX_RATE = 0;
export const MAX_PER_MAILBOX_RATE = 25;
export const DEFAULT_PER_MAILBOX_RATE = 6;

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const FREE_MONTHLY_USD = FREE_TIER.monthlyPriceUsd;
export const PRO_MONTHLY_USD = PRO_TIER.monthlyPriceUsd;
export const PRO_INCLUDED_MANAGED_DOMAINS =
  PRO_TIER.includedManagedDomains ?? 1;
export const MANAGED_PER_DOMAIN_MONTHLY_USD = MANAGED_TIER.monthlyPriceUsd;

export type HostingMode = "managed" | "byo";
export type RecommendedTierId = "free" | "pro" | "managed";
export type ComparisonState =
  | "no_rate"
  | "saves"
  | "matches"
  | "higher_than_rate";

export type EstimatorPresetId =
  | "solo-founder"
  | "growing-team"
  | "agency-multi-domain";

export interface EstimatorPreset {
  readonly id: EstimatorPresetId;
  readonly label: string;
  readonly subtitle: string;
  readonly domains: number;
  readonly mailboxes: number;
  readonly mode: HostingMode;
}

export const ESTIMATOR_PRESETS: readonly EstimatorPreset[] = Object.freeze([
  Object.freeze({
    id: "solo-founder",
    label: "Solo founder + role aliases",
    subtitle: "1 domain · 6 mailboxes",
    domains: 1,
    mailboxes: 6,
    mode: "managed",
  }),
  Object.freeze({
    id: "growing-team",
    label: "Growing product team",
    subtitle: "1 domain · 25 mailboxes",
    domains: 1,
    mailboxes: 25,
    mode: "managed",
  }),
  Object.freeze({
    id: "agency-multi-domain",
    label: "Multi-domain agency",
    subtitle: "5 domains · 80 mailboxes",
    domains: 5,
    mailboxes: 80,
    mode: "managed",
  }),
]);

export const DEFAULT_ESTIMATOR_STATE = Object.freeze({
  domains: ESTIMATOR_PRESETS[0].domains,
  mailboxes: ESTIMATOR_PRESETS[0].mailboxes,
  mode: ESTIMATOR_PRESETS[0].mode,
  perMailboxRate: DEFAULT_PER_MAILBOX_RATE,
});

const PRESET_MAP: ReadonlyMap<string, EstimatorPreset> = new Map(
  ESTIMATOR_PRESETS.map((preset) => [preset.id, preset])
);

export function getEstimatorPreset(id: string): EstimatorPreset | undefined {
  if (typeof id !== "string") return undefined;
  return PRESET_MAP.get(id);
}

export interface EstimatorInput {
  domains?: number;
  mailboxes?: number;
  perMailboxRate?: number;
  mode?: HostingMode | string;
}

export interface EstimatorCta {
  readonly label: string;
  readonly href: string;
}

export interface MailboxEstimate {
  readonly domains: number;
  readonly mailboxes: number;
  readonly perMailboxRate: number;
  readonly mode: HostingMode;
  readonly matchedPresetId: EstimatorPresetId | null;
  readonly freeByoMonthly: number;
  /** `$8/mo` when `domains <= 1`; `null` when `domains > 1` (Pro includes 1 managed domain). */
  readonly proMonthly: number | null;
  readonly managedMonthly: number;
  readonly recommendedTierId: RecommendedTierId;
  readonly recommendedTierName: string;
  readonly pricingFormula: string;
  readonly recommendedMonthly: number;
  readonly recommendedAnnual: number;
  readonly effectiveCostPerMailbox: number;
  readonly userPerSeatMonthly: number | null;
  readonly userPerSeatAnnual: number | null;
  /** Signed difference (`userPerSeatMonthly - recommendedMonthly`), or `null` when comparison rate is `$0`. */
  readonly monthlyDeltaVsUserRate: number | null;
  readonly annualDeltaVsUserRate: number | null;
  /** Strictly positive monthly savings (`> 0`), or `null` when not saving vs user rate. */
  readonly monthlySavingsVsUserRate: number | null;
  /** Strictly positive annual savings (`> 0`), or `null` when not saving vs user rate. */
  readonly annualSavingsVsUserRate: number | null;
  readonly comparisonState: ComparisonState;
  readonly primaryCta: EstimatorCta;
  readonly secondaryCta: EstimatorCta;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

export function clampDomains(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_ESTIMATOR_STATE.domains;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return MIN_DOMAINS;
  return Math.min(MAX_DOMAINS, Math.max(MIN_DOMAINS, Math.round(raw)));
}

export function clampMailboxes(raw: number | undefined): number {
  if (raw === undefined) return DEFAULT_ESTIMATOR_STATE.mailboxes;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return MIN_MAILBOXES;
  return Math.min(MAX_MAILBOXES, Math.max(MIN_MAILBOXES, Math.round(raw)));
}

export function clampPerMailboxRateCents(raw: number | undefined): number {
  if (raw === undefined) return Math.round(DEFAULT_PER_MAILBOX_RATE * 100);
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  const clamped = Math.min(
    MAX_PER_MAILBOX_RATE,
    Math.max(MIN_PER_MAILBOX_RATE, raw)
  );
  return Math.round(clamped * 100);
}

export function normalizeHostingMode(raw: string | undefined): HostingMode {
  return raw === "byo" ? "byo" : "managed";
}

export function matchEstimatorPreset(input: {
  domains: number;
  mailboxes: number;
  mode: HostingMode;
}): EstimatorPresetId | null {
  for (const preset of ESTIMATOR_PRESETS) {
    if (
      preset.domains === input.domains &&
      preset.mailboxes === input.mailboxes &&
      preset.mode === input.mode
    ) {
      return preset.id;
    }
  }
  return null;
}

export function calculateMailboxEstimate(
  input: EstimatorInput = {}
): MailboxEstimate {
  const domains = clampDomains(input.domains);
  const mailboxes = clampMailboxes(input.mailboxes);
  const rateCents = clampPerMailboxRateCents(input.perMailboxRate);
  const perMailboxRate = normalizeZero(rateCents / 100);
  const mode = normalizeHostingMode(input.mode);

  const freeByoMonthly = FREE_MONTHLY_USD;
  const proMonthly =
    domains <= PRO_INCLUDED_MANAGED_DOMAINS ? PRO_MONTHLY_USD : null;
  const managedMonthly = domains * MANAGED_PER_DOMAIN_MONTHLY_USD;

  let recommendedTierId: RecommendedTierId;
  let recommendedTierName: string;
  let recommendedMonthly: number;
  let pricingFormula: string;
  let primaryCta: EstimatorCta;
  let secondaryCta: EstimatorCta;

  if (mode === "byo") {
    recommendedTierId = "free";
    recommendedTierName = FREE_TIER.name;
    recommendedMonthly = freeByoMonthly;
    pricingFormula = `${FREE_TIER.name} (BYO Keys) — $${freeByoMonthly}/mo to HustleMail + direct provider usage`;
    primaryCta = { label: "Start Free Forever", href: FREE_SIGNUP_HREF };
    secondaryCta =
      domains <= PRO_INCLUDED_MANAGED_DOMAINS
        ? {
            label: `Get Pro ($${PRO_MONTHLY_USD}/mo)`,
            href: PRO_SIGNUP_HREF,
          }
        : {
            label: "Contact for Managed",
            href: MANAGED_CONTACT_HREF,
          };
  } else if (domains <= PRO_INCLUDED_MANAGED_DOMAINS) {
    recommendedTierId = "pro";
    recommendedTierName = PRO_TIER.name;
    recommendedMonthly = PRO_MONTHLY_USD;
    pricingFormula = `${PRO_TIER.name} — $${PRO_MONTHLY_USD}/mo (1 managed domain, unlimited mailboxes)`;
    primaryCta = {
      label: `Start Pro ($${PRO_MONTHLY_USD}/mo)`,
      href: PRO_SIGNUP_HREF,
    };
    secondaryCta = { label: "Start Free (BYO)", href: FREE_SIGNUP_HREF };
  } else {
    recommendedTierId = "managed";
    recommendedTierName = MANAGED_TIER.name;
    recommendedMonthly = managedMonthly;
    pricingFormula = `${MANAGED_TIER.name} — $${MANAGED_PER_DOMAIN_MONTHLY_USD}/domain × ${domains} = $${managedMonthly}/mo`;
    primaryCta = { label: "Contact for Managed", href: MANAGED_CONTACT_HREF };
    secondaryCta = { label: "Start Free (BYO)", href: FREE_SIGNUP_HREF };
  }

  const recommendedMonthlyCents = Math.round(recommendedMonthly * 100);
  const recommendedAnnual = normalizeZero(recommendedMonthly * 12);
  const effectiveCostPerMailbox = normalizeZero(
    Math.round(recommendedMonthlyCents / mailboxes) / 100
  );

  let userPerSeatMonthly: number | null = null;
  let userPerSeatAnnual: number | null = null;
  let monthlyDeltaVsUserRate: number | null = null;
  let annualDeltaVsUserRate: number | null = null;
  let monthlySavingsVsUserRate: number | null = null;
  let annualSavingsVsUserRate: number | null = null;
  let comparisonState: ComparisonState = "no_rate";

  if (rateCents > 0) {
    const userMonthlyCents = mailboxes * rateCents;
    const deltaCents = userMonthlyCents - recommendedMonthlyCents;

    userPerSeatMonthly = normalizeZero(userMonthlyCents / 100);
    userPerSeatAnnual = normalizeZero((userMonthlyCents * 12) / 100);
    monthlyDeltaVsUserRate = normalizeZero(deltaCents / 100);
    annualDeltaVsUserRate = normalizeZero((deltaCents * 12) / 100);

    if (deltaCents > 0) {
      comparisonState = "saves";
      monthlySavingsVsUserRate = normalizeZero(deltaCents / 100);
      annualSavingsVsUserRate = normalizeZero((deltaCents * 12) / 100);
    } else if (deltaCents === 0) {
      comparisonState = "matches";
    } else {
      comparisonState = "higher_than_rate";
    }
  }

  return {
    domains,
    mailboxes,
    perMailboxRate,
    mode,
    matchedPresetId: matchEstimatorPreset({ domains, mailboxes, mode }),
    freeByoMonthly,
    proMonthly,
    managedMonthly,
    recommendedTierId,
    recommendedTierName,
    pricingFormula,
    recommendedMonthly,
    recommendedAnnual,
    effectiveCostPerMailbox,
    userPerSeatMonthly,
    userPerSeatAnnual,
    monthlyDeltaVsUserRate,
    annualDeltaVsUserRate,
    monthlySavingsVsUserRate,
    annualSavingsVsUserRate,
    comparisonState,
    primaryCta,
    secondaryCta,
  };
}

export function formatUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? normalizeZero(amount) : 0;
  const abs = Math.abs(safe);
  const isWhole = Math.abs(abs - Math.round(abs)) < 0.0001;
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return safe < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatUsdPerMailbox(amount: number): string {
  const safe = Number.isFinite(amount) ? normalizeZero(amount) : 0;
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
