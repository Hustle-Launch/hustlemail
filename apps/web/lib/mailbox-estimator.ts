/**
 * Pure, deterministic Unlimited-Mailbox Cost & Plan Estimator math.
 * Derives all tier prices and domain quotas strictly from `lib/pricing-tiers.ts`.
 * Uses integer-cent arithmetic to prevent IEEE-754 floating-point drift and `-0`.
 *
 * ZERO React, `@clerk/*`, or `convex/*` imports.
 * @module lib/mailbox-estimator
 */

import { COMPARE_SLUGS, USE_CASE_SLUGS } from "@/lib/acquisition-slugs";
import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";
import { SITE_URL } from "@/lib/seo";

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

/* -------------------------------------------------------------------------- */
/*  Pure-Client Shareable Scenario Deep-Links & Markdown Summary              */
/* -------------------------------------------------------------------------- */

export const MAX_ESTIMATOR_SEARCH_LENGTH = 512;
const MAX_SHARE_PATH_LENGTH = 256;
const MAX_PRESET_PARAM_LENGTH = 32;
const ESTIMATOR_HASH = "#estimator";

const UNSIGNED_INT_RE = /^\d{1,9}$/;
const UNSIGNED_RATE_RE = /^(?:\d{1,6}(?:\.\d{1,4})?|\.\d{1,4})$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const STRICT_SHARE_URL_CHARSET_RE = /^[A-Za-z0-9:/?&=._#-]+$/;

export const ALLOWED_ESTIMATOR_SHARE_PATHS: readonly string[] = Object.freeze([
  "/",
  "/pricing",
  ...COMPARE_SLUGS.map((slug) => `/compare/${slug}`),
  ...USE_CASE_SLUGS.map((slug) => `/use-cases/${slug}`),
]);

const ALLOWED_SHARE_PATH_SET: ReadonlySet<string> = new Set(
  ALLOWED_ESTIMATOR_SHARE_PATHS
);

const DEFAULT_PRESET_PATHS: ReadonlySet<string> = new Set(["/", "/pricing"]);

export interface EstimatorState {
  readonly domains: number;
  readonly mailboxes: number;
  readonly mode: HostingMode;
  readonly perMailboxRate: number;
}

export interface ParsedEstimatorParams extends EstimatorState {
  readonly hasExplicitParams: boolean;
}

export function resolveInitialEstimatorState(
  defaultPresetId?: EstimatorPresetId
): EstimatorState {
  const preset =
    typeof defaultPresetId === "string"
      ? getEstimatorPreset(defaultPresetId)
      : undefined;
  if (!preset) {
    return { ...DEFAULT_ESTIMATOR_STATE };
  }
  return {
    domains: preset.domains,
    mailboxes: preset.mailboxes,
    mode: preset.mode,
    perMailboxRate: DEFAULT_PER_MAILBOX_RATE,
  };
}

/**
 * Validates and normalizes an estimator share path against the strict closed
 * allowlist (`/`, `/pricing`, `/compare/<valid-slug>`, `/use-cases/<valid-slug>`).
 * Rejects control characters, whitespace, query/hash delimiters, traversal,
 * repeated slashes, and percent-encoding BEFORE trimming an optional single
 * trailing slash. Fails closed to `"/pricing"`.
 */
export function normalizeEstimatorSharePath(basePath?: string): string {
  if (typeof basePath !== "string" || basePath.length === 0) {
    return "/pricing";
  }
  if (basePath.length > MAX_SHARE_PATH_LENGTH) {
    return "/pricing";
  }
  if (
    CONTROL_CHAR_RE.test(basePath) ||
    /\s/.test(basePath) ||
    basePath.includes("?") ||
    basePath.includes("#") ||
    basePath.includes("\\") ||
    basePath.includes("..") ||
    basePath.includes("//") ||
    basePath.includes("%")
  ) {
    return "/pricing";
  }
  if (!basePath.startsWith("/")) {
    return "/pricing";
  }

  const normalized =
    basePath.length > 1 && basePath.endsWith("/")
      ? basePath.slice(0, -1)
      : basePath;

  return ALLOWED_SHARE_PATH_SET.has(normalized) ? normalized : "/pricing";
}

function getSingleParam(params: URLSearchParams, key: string): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  return values[0];
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `#estimator` query parameters:
 * `?preset=`, `?domains=`, `?mailboxes=`, `?mode=`, `?rate=`.
 *
 * Precedence: base state (from allowlisted `defaultPresetId` or `DEFAULT_ESTIMATOR_STATE`)
 * -> valid `preset` -> valid explicit overrides (`domains`, `mailboxes`, `mode`, `rate`).
 * Duplicate keys (HPP), control chars, `#`, negative/malformed numbers, overlong inputs,
 * and prototype keys fail closed silently with zero arbitrary string echo.
 */
export function parseMailboxEstimatorSearchParams(
  search: string,
  defaultPresetId?: EstimatorPresetId
): ParsedEstimatorParams {
  const base = resolveInitialEstimatorState(defaultPresetId);

  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_ESTIMATOR_SEARCH_LENGTH ||
    CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return { ...base, hasExplicitParams: false };
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0) {
    return { ...base, hasExplicitParams: false };
  }

  const params = new URLSearchParams(query);

  let domains = base.domains;
  let mailboxes = base.mailboxes;
  let mode: HostingMode = base.mode;
  let perMailboxRate = base.perMailboxRate;
  let hasExplicitParams = false;

  const rawPreset = getSingleParam(params, "preset");
  if (
    rawPreset !== null &&
    rawPreset.length > 0 &&
    rawPreset.length <= MAX_PRESET_PARAM_LENGTH
  ) {
    const preset = getEstimatorPreset(rawPreset);
    if (preset) {
      domains = preset.domains;
      mailboxes = preset.mailboxes;
      mode = preset.mode;
      hasExplicitParams = true;
    }
  }

  const rawDomains = getSingleParam(params, "domains");
  if (rawDomains !== null && UNSIGNED_INT_RE.test(rawDomains)) {
    const parsed = Number(rawDomains);
    if (Number.isSafeInteger(parsed)) {
      domains = clampDomains(parsed);
      hasExplicitParams = true;
    }
  }

  const rawMailboxes = getSingleParam(params, "mailboxes");
  if (rawMailboxes !== null && UNSIGNED_INT_RE.test(rawMailboxes)) {
    const parsed = Number(rawMailboxes);
    if (Number.isSafeInteger(parsed)) {
      mailboxes = clampMailboxes(parsed);
      hasExplicitParams = true;
    }
  }

  const rawMode = getSingleParam(params, "mode");
  if (rawMode === "managed" || rawMode === "byo") {
    mode = rawMode;
    hasExplicitParams = true;
  }

  const rawRate = getSingleParam(params, "rate");
  if (rawRate !== null && UNSIGNED_RATE_RE.test(rawRate)) {
    const parsed = Number(rawRate);
    if (Number.isFinite(parsed)) {
      perMailboxRate = normalizeZero(clampPerMailboxRateCents(parsed) / 100);
      hasExplicitParams = true;
    }
  }

  return {
    domains,
    mailboxes,
    mode,
    perMailboxRate,
    hasExplicitParams,
  };
}

function formatRateQueryParam(rateCents: number): string {
  if (rateCents % 100 === 0) {
    return String(rateCents / 100);
  }
  return String(Number((rateCents / 100).toFixed(2)));
}

/**
 * Builds a deterministic, canonical share URL on `https://mail.hustlelaunch.com`
 * anchored to `#estimator`.
 *
 * - Default-preset routes (`/` and `/pricing`) omit default query params cleanly.
 * - Detail routes (`/compare/<slug>` and `/use-cases/<slug>`) emit self-contained
 *   `?preset=` or `domains`/`mailboxes` params so shared links round-trip identically
 *   regardless of which `defaultPresetId` the target page mounts with.
 * - Unknown or unsafe `basePath` values fail closed to `"/pricing"`.
 */
export function buildMailboxEstimatorShareUrl(
  input: EstimatorInput = {},
  basePath?: string
): string {
  const safePath = normalizeEstimatorSharePath(basePath);
  const domains = clampDomains(input.domains);
  const mailboxes = clampMailboxes(input.mailboxes);
  const rateCents = clampPerMailboxRateCents(input.perMailboxRate);
  const perMailboxRate = normalizeZero(rateCents / 100);
  const mode = normalizeHostingMode(input.mode);

  const matchedPresetId = matchEstimatorPreset({ domains, mailboxes, mode });
  const isDefaultPresetPage = DEFAULT_PRESET_PATHS.has(safePath);
  const defaultRateCents = Math.round(DEFAULT_PER_MAILBOX_RATE * 100);
  const params = new URLSearchParams();

  if (matchedPresetId !== null) {
    const isDefaultStateOnDefaultPage =
      isDefaultPresetPage &&
      matchedPresetId === ESTIMATOR_PRESETS[0].id &&
      rateCents === defaultRateCents;

    if (!isDefaultStateOnDefaultPage) {
      if (
        !isDefaultPresetPage ||
        matchedPresetId !== ESTIMATOR_PRESETS[0].id
      ) {
        params.set("preset", matchedPresetId);
      }
      if (rateCents !== defaultRateCents) {
        params.set("rate", formatRateQueryParam(rateCents));
      }
    }
  } else {
    if (!isDefaultPresetPage || domains !== DEFAULT_ESTIMATOR_STATE.domains) {
      params.set("domains", String(domains));
    }
    if (
      !isDefaultPresetPage ||
      mailboxes !== DEFAULT_ESTIMATOR_STATE.mailboxes
    ) {
      params.set("mailboxes", String(mailboxes));
    }
    if (mode !== DEFAULT_ESTIMATOR_STATE.mode) {
      params.set("mode", mode);
    }
    if (rateCents !== defaultRateCents) {
      params.set("rate", formatRateQueryParam(rateCents));
    }
  }

  const queryString = params.toString();
  return `${SITE_URL}${safePath}${queryString ? `?${queryString}` : ""}${ESTIMATOR_HASH}`;
}

function extractValidatedSharePath(shareUrl: string): string {
  if (
    typeof shareUrl !== "string" ||
    shareUrl.length === 0 ||
    shareUrl.length > MAX_ESTIMATOR_SEARCH_LENGTH ||
    !STRICT_SHARE_URL_CHARSET_RE.test(shareUrl) ||
    !shareUrl.startsWith(`${SITE_URL}/`)
  ) {
    return "/pricing";
  }

  let parsed: URL;
  try {
    parsed = new URL(shareUrl);
  } catch {
    return "/pricing";
  }

  if (
    parsed.origin !== SITE_URL ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.port !== "" ||
    parsed.hash !== ESTIMATOR_HASH
  ) {
    return "/pricing";
  }

  const afterOrigin = shareUrl.slice(SITE_URL.length);
  const rawPathname = afterOrigin.split(/[?#]/, 1)[0];
  if (
    rawPathname !== parsed.pathname ||
    !ALLOWED_SHARE_PATH_SET.has(rawPathname)
  ) {
    return "/pricing";
  }

  return rawPathname;
}

function resolveAbsoluteCtaUrl(href: string): string {
  if (href.startsWith("/")) {
    return `${SITE_URL}${href}`;
  }
  return href;
}

/**
 * Generates a truthful, zero-PII Markdown cost breakdown strictly re-derived
 * from `lib/pricing-tiers.ts` via `calculateMailboxEstimate`.
 * Never interpolates untrusted `shareUrl` strings directly: validates only the
 * allowlisted pathname and reconstructs the canonical share URL deterministically.
 */
export function formatMailboxEstimatorMarkdown(
  estimate: MailboxEstimate,
  shareUrl: string
): string {
  const canonical = calculateMailboxEstimate({
    domains: estimate?.domains,
    mailboxes: estimate?.mailboxes,
    perMailboxRate: estimate?.perMailboxRate,
    mode: estimate?.mode,
  });

  const validatedPath = extractValidatedSharePath(shareUrl);
  const safeShareUrl = buildMailboxEstimatorShareUrl(
    {
      domains: canonical.domains,
      mailboxes: canonical.mailboxes,
      perMailboxRate: canonical.perMailboxRate,
      mode: canonical.mode,
    },
    validatedPath
  );

  const domainWord = canonical.domains === 1 ? "domain" : "domains";
  const mailboxWord = canonical.mailboxes === 1 ? "mailbox" : "mailboxes";
  const hostingLabel =
    canonical.mode === "byo"
      ? `${FREE_TIER.name} (BYO Keys)`
      : "Managed by HustleMail";
  const rateLabel =
    canonical.perMailboxRate > 0
      ? `${formatUsd(canonical.perMailboxRate)}/mailbox/mo`
      : "$0 (comparison hidden)";

  const proRowCost =
    canonical.proMonthly !== null
      ? `${formatUsd(canonical.proMonthly)}/mo`
      : `Not eligible (includes ${PRO_INCLUDED_MANAGED_DOMAINS} managed domain)`;

  let comparisonLine: string;
  if (canonical.comparisonState === "no_rate") {
    comparisonLine =
      "Per-seat comparison hidden ($0 comparison rate entered).";
  } else if (
    canonical.comparisonState === "saves" &&
    canonical.monthlySavingsVsUserRate !== null &&
    canonical.annualSavingsVsUserRate !== null &&
    canonical.userPerSeatMonthly !== null
  ) {
    comparisonLine = `Saves ${formatUsd(canonical.monthlySavingsVsUserRate)}/mo (${formatUsd(canonical.annualSavingsVsUserRate)}/yr) vs ${formatUsd(canonical.userPerSeatMonthly)}/mo at your entered ${formatUsd(canonical.perMailboxRate)}/mailbox/mo rate.`;
  } else if (
    canonical.comparisonState === "matches" &&
    canonical.userPerSeatMonthly !== null
  ) {
    comparisonLine = `Matches your entered per-seat bill (${formatUsd(canonical.userPerSeatMonthly)}/mo) with unlimited mailboxes, routes, and rules included.`;
  } else {
    const overage = Math.abs(canonical.monthlyDeltaVsUserRate ?? 0);
    comparisonLine = `${formatUsd(overage)}/mo above your entered rate — or choose ${FREE_TIER.name} (BYO Keys) at ${formatUsd(canonical.freeByoMonthly)}/mo to HustleMail + direct provider usage across all ${canonical.domains} ${domainWord}.`;
  }

  const ctaUrl = resolveAbsoluteCtaUrl(canonical.primaryCta.href);

  const lines: string[] = [
    "# HustleMail Flat-Rate Mailbox Cost Estimate",
    "",
    "## Scenario",
    `- **Custom domains:** ${canonical.domains} ${domainWord}`,
    `- **Mailboxes & role aliases:** ${canonical.mailboxes} ${mailboxWord}`,
    `- **Hosting preference:** ${hostingLabel}`,
    `- **Your comparison rate:** ${rateLabel}`,
    "",
    "## Recommended Plan",
    `- **Tier:** ${canonical.recommendedTierName} (${formatUsd(canonical.recommendedMonthly)}/mo · ${formatUsd(canonical.recommendedAnnual)}/yr)`,
    `- **Formula:** ${canonical.pricingFormula}`,
    `- **Effective cost / mailbox:** ${formatUsdPerMailbox(canonical.effectiveCostPerMailbox)}/mo`,
    `- **Comparison:** ${comparisonLine}`,
    "",
    "## Published HustleMail Tiers",
    "| Tier | Monthly Estimate | Scope |",
    "| --- | --- | --- |",
    `| ${FREE_TIER.name} (BYO Keys) | ${formatUsd(canonical.freeByoMonthly)}/mo + direct provider usage | Unlimited domains, mailboxes, routes & rules |`,
    `| ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}) | ${proRowCost} | ${PRO_INCLUDED_MANAGED_DOMAINS} managed domain, unlimited mailboxes |`,
    `| ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) | ${formatUsd(canonical.managedMonthly)}/mo | ${canonical.domains} ${domainWord} × ${MANAGED_TIER.price}/domain/mo, white-glove support |`,
    "",
    `> ${OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    `- **Reopen this scenario:** [Open estimate in HustleMail](${safeShareUrl})`,
    `- **Recommended next step:** [${canonical.primaryCta.label}](${ctaUrl})`,
  ];

  return lines.join("\n");
}
