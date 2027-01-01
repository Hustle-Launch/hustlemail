/**
 * Interactive Unlimited-Mailbox Flat-Rate Cost & Plan Estimator.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - Zero `@clerk/*` or `convex/*` imports (respects BaseProviders isolation).
 * - Plain `<a href=...>` tags for all CTAs (never Next.js `<Link>` to Clerk auth routes).
 * - Never fabricates named competitor prices; comparison rate is strictly user-controlled.
 * - All controls have `>=44px` touch targets, `aria-disabled` steppers (zero focus loss),
 *   custom range keyboard handling with `e.preventDefault()` (no double-stepping),
 *   high-contrast `#818cf8` slider styling, reserved summary slot heights (0px CLS),
 *   and debounced `sr-only` polite status announcements.
 * @module components/marketing/mailbox-estimator
 */

"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  ArrowRight,
  Calculator,
  Check,
  FileText,
  Link2,
  Minus,
  Plus,
  X,
} from "lucide-react";
import {
  ESTIMATOR_PRESETS,
  MAX_DOMAINS,
  MAX_MAILBOXES,
  MAX_PER_MAILBOX_RATE,
  MIN_DOMAINS,
  MIN_MAILBOXES,
  MIN_PER_MAILBOX_RATE,
  buildMailboxEstimatorShareUrl,
  calculateMailboxEstimate,
  formatMailboxEstimatorMarkdown,
  formatUsd,
  formatUsdPerMailbox,
  parseMailboxEstimatorSearchParams,
  resolveInitialEstimatorState,
  type EstimatorPreset,
  type EstimatorPresetId,
  type HostingMode,
} from "@/lib/mailbox-estimator";
import { getPricingTier } from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export interface MailboxEstimatorProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
  readonly defaultPresetId?: EstimatorPresetId;
  readonly sharePath?: string;
}

type CopyKind = "link" | "markdown";
type CopyStatus = "idle" | "copied" | "fallback";

interface RangeStepperControlProps {
  readonly inputId: string;
  readonly label: string;
  readonly helperText: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly pageStep: number;
  readonly displayValue: string;
  readonly valueText: string;
  readonly decrementLabel: string;
  readonly incrementLabel: string;
  readonly onChange: (next: number) => void;
}

function RangeStepperControl({
  inputId,
  label,
  helperText,
  value,
  min,
  max,
  step = 1,
  pageStep,
  displayValue,
  valueText,
  decrementLabel,
  incrementLabel,
  onChange,
}: RangeStepperControlProps) {
  const helperId = `${inputId}-help`;
  const atMin = value <= min;
  const atMax = value >= max;

  const commit = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  const handleSliderKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        e.preventDefault();
        commit(value - step);
        break;
      case "ArrowRight":
      case "ArrowUp":
        e.preventDefault();
        commit(value + step);
        break;
      case "PageDown":
        e.preventDefault();
        commit(value - pageStep);
        break;
      case "PageUp":
        e.preventDefault();
        commit(value + pageStep);
        break;
      case "Home":
        e.preventDefault();
        commit(min);
        break;
      case "End":
        e.preventDefault();
        commit(max);
        break;
      default:
        break;
    }
  };

  // Preserve fractional hydrated URL rates (e.g. `?rate=6.5`) without range stepMismatch
  const sliderStep = Number.isInteger(value) ? step : 0.01;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 min-h-[2.75rem]">
        <label
          htmlFor={inputId}
          className="text-sm font-medium text-zinc-100 leading-snug"
        >
          {label}
        </label>
        <span className="text-base font-semibold text-white tabular-nums shrink-0 whitespace-nowrap">
          {displayValue}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={decrementLabel}
          aria-disabled={atMin}
          onClick={() => {
            if (!atMin) commit(value - step);
          }}
          className={`h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
            atMin
              ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
              : "border-zinc-500 bg-white/5 text-white hover:bg-white/10 hover:border-accent-400/70"
          }`}
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>

        <input
          id={inputId}
          type="range"
          min={min}
          max={max}
          step={sliderStep}
          value={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={valueText}
          aria-describedby={helperId}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            commit(step === 1 ? Math.round(parsed) : parsed);
          }}
          onKeyDown={handleSliderKeyDown}
          className="estimator-range h-11 w-full min-w-0 cursor-pointer rounded-lg bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
        />

        <button
          type="button"
          aria-label={incrementLabel}
          aria-disabled={atMax}
          onClick={() => {
            if (!atMax) commit(value + step);
          }}
          className={`h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
            atMax
              ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
              : "border-zinc-500 bg-white/5 text-white hover:bg-white/10 hover:border-accent-400/70"
          }`}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <p id={helperId} className="text-xs text-zinc-400 leading-relaxed">
        {helperText}
      </p>
    </div>
  );
}

export function MailboxEstimator({
  id = "estimator",
  headingLevel = "h2",
  defaultPresetId,
  sharePath,
}: MailboxEstimatorProps) {
  const baseId = useId();
  const initial = useMemo(
    () => resolveInitialEstimatorState(defaultPresetId),
    [defaultPresetId]
  );

  const [domains, setDomains] = useState<number>(initial.domains);
  const [mailboxes, setMailboxes] = useState<number>(initial.mailboxes);
  const [mode, setMode] = useState<HostingMode>(initial.mode);
  const [perMailboxRate, setPerMailboxRate] = useState<number>(
    initial.perMailboxRate
  );
  const [announcement, setAnnouncement] = useState<string>("");

  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const [copiedKind, setCopiedKind] = useState<CopyKind | null>(null);
  const [fallbackKind, setFallbackKind] = useState<CopyKind | null>(null);

  const hasMountedRef = useRef(false);
  const skipNextEstimateAnnouncementRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyMarkdownButtonRef = useRef<HTMLButtonElement | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseMailboxEstimatorSearchParams(
      window.location.search,
      defaultPresetId
    );
    if (!parsed.hasExplicitParams) return;
    skipNextEstimateAnnouncementRef.current = true;
    setDomains(parsed.domains);
    setMailboxes(parsed.mailboxes);
    setMode(parsed.mode);
    setPerMailboxRate(parsed.perMailboxRate);
  }, [defaultPresetId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Focus & select Tier-3 manual copy field ONLY when opening or switching fallback mode.
  useEffect(() => {
    if (copyStatus !== "fallback" || fallbackKind === null) return;
    if (fallbackKind === "link" && fallbackInputRef.current) {
      const el = fallbackInputRef.current;
      el.focus({ preventScroll: true });
      el.select();
    } else if (fallbackKind === "markdown" && fallbackTextareaRef.current) {
      const el = fallbackTextareaRef.current;
      el.focus({ preventScroll: true });
      el.select();
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
  }, [copyStatus, fallbackKind]);

  const estimate = useMemo(
    () =>
      calculateMailboxEstimate({
        domains,
        mailboxes,
        perMailboxRate,
        mode,
      }),
    [domains, mailboxes, perMailboxRate, mode]
  );

  const shareUrl = useMemo(
    () =>
      buildMailboxEstimatorShareUrl(
        {
          domains: estimate.domains,
          mailboxes: estimate.mailboxes,
          perMailboxRate: estimate.perMailboxRate,
          mode: estimate.mode,
        },
        sharePath
      ),
    [
      estimate.domains,
      estimate.mailboxes,
      estimate.perMailboxRate,
      estimate.mode,
      sharePath,
    ]
  );

  const markdownSummary = useMemo(
    () => formatMailboxEstimatorMarkdown(estimate, shareUrl),
    [estimate, shareUrl]
  );

  // Debounce polite screen-reader announcement after user interaction (skip initial mount & hydration).
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (skipNextEstimateAnnouncementRef.current) {
      skipNextEstimateAnnouncementRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const savingsPart =
        estimate.comparisonState === "saves" &&
        estimate.monthlySavingsVsUserRate !== null
          ? ` Saves ${formatUsd(estimate.monthlySavingsVsUserRate)} per month versus your comparison rate.`
          : "";
      setAnnouncement(
        `${estimate.recommendedTierName}: ${formatUsd(estimate.recommendedMonthly)} per month for ${estimate.domains} ${estimate.domains === 1 ? "domain" : "domains"} and ${estimate.mailboxes} ${estimate.mailboxes === 1 ? "mailbox" : "mailboxes"}.${savingsPart}`
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    estimate.comparisonState,
    estimate.domains,
    estimate.mailboxes,
    estimate.monthlySavingsVsUserRate,
    estimate.recommendedMonthly,
    estimate.recommendedTierName,
  ]);

  const clearCopyTimer = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  };

  const resetCopyState = () => {
    clearCopyTimer();
    setCopyStatus("idle");
    setCopiedKind(null);
    setFallbackKind(null);
  };

  const updateDomains = (next: number) => {
    resetCopyState();
    setDomains(next);
  };

  const updateMailboxes = (next: number) => {
    resetCopyState();
    setMailboxes(next);
  };

  const updateMode = (next: HostingMode) => {
    resetCopyState();
    setMode(next);
  };

  const updatePerMailboxRate = (next: number) => {
    resetCopyState();
    setPerMailboxRate(next);
  };

  const applyPreset = (preset: EstimatorPreset) => {
    resetCopyState();
    setDomains(preset.domains);
    setMailboxes(preset.mailboxes);
    setMode(preset.mode);
  };

  const closeFallbackAndRestoreFocus = () => {
    const returnKind = fallbackKind;
    setCopyStatus("idle");
    setFallbackKind(null);
    setAnnouncement("Closed manual copy box.");
    if (returnKind === "link") {
      copyLinkButtonRef.current?.focus({ preventScroll: true });
    } else if (returnKind === "markdown") {
      copyMarkdownButtonRef.current?.focus({ preventScroll: true });
    }
  };

  const handleFallbackContainerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeFallbackAndRestoreFocus();
    }
  };

  // WCAG 2.4.11: auto-dismiss floating fallback when focus leaves the container
  // cleanly (without stealing focus or dismissing on OS window switches).
  const handleFallbackContainerBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && e.currentTarget.contains(nextFocused)) return;
    setCopyStatus("idle");
    setFallbackKind(null);
  };

  // Prevent Safari/WebKit premature blur when clicking Close or label inside overlay.
  const handleFallbackContainerMouseDown = (
    e: MouseEvent<HTMLDivElement>
  ) => {
    if (
      e.target !== fallbackInputRef.current &&
      e.target !== fallbackTextareaRef.current
    ) {
      e.preventDefault();
    }
  };

  const handleCopy = async (kind: CopyKind) => {
    clearCopyTimer();
    const payload = kind === "link" ? shareUrl : markdownSummary;
    const label =
      kind === "link" ? "scenario link" : "Markdown cost estimate";

    // If fallback is already open for this exact kind, re-focus and re-select.
    if (copyStatus === "fallback" && fallbackKind === kind) {
      if (kind === "link" && fallbackInputRef.current) {
        fallbackInputRef.current.focus({ preventScroll: true });
        fallbackInputRef.current.select();
      } else if (kind === "markdown" && fallbackTextareaRef.current) {
        fallbackTextareaRef.current.focus({ preventScroll: true });
        fallbackTextareaRef.current.select();
        fallbackTextareaRef.current.scrollTop = 0;
        fallbackTextareaRef.current.scrollLeft = 0;
      }
      setAnnouncement(
        `Selected ${label} in manual copy box. Press Ctrl+C or Cmd+C.`
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(payload);
        setFallbackKind(null);
        setCopiedKind(kind);
        setCopyStatus("copied");
        setAnnouncement(`Copied ${label} to clipboard.`);
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          setCopiedKind(null);
          copyTimerRef.current = null;
        }, 2500);
        return;
      }

      setCopiedKind(null);
      setFallbackKind(kind);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard unavailable. ${label} selected for manual copy — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    } catch {
      setCopiedKind(null);
      setFallbackKind(kind);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard access denied. ${label} selected for manual copy — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    }
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  const comparisonSummaryText = (() => {
    if (estimate.comparisonState === "no_rate") {
      return "Enter your current per-mailbox rate above to compare against your current bill.";
    }
    if (
      estimate.comparisonState === "saves" &&
      estimate.monthlySavingsVsUserRate !== null &&
      estimate.annualSavingsVsUserRate !== null &&
      estimate.userPerSeatMonthly !== null
    ) {
      return `Saves ${formatUsd(estimate.monthlySavingsVsUserRate)}/mo (${formatUsd(estimate.annualSavingsVsUserRate)}/yr) vs ${formatUsd(estimate.userPerSeatMonthly)}/mo at your entered rate.`;
    }
    if (
      estimate.comparisonState === "matches" &&
      estimate.userPerSeatMonthly !== null
    ) {
      return `Matches your entered rate (${formatUsd(estimate.userPerSeatMonthly)}/mo) with unlimited mailboxes and routes included.`;
    }
    const overage = Math.abs(estimate.monthlyDeltaVsUserRate ?? 0);
    return `${formatUsd(overage)}/mo above your entered rate—or use ${FREE_TIER.name} (BYO keys) at ${FREE_TIER.price}/mo to HustleMail across all ${estimate.domains} ${estimate.domains === 1 ? "domain" : "domains"}.`;
  })();

  const shareStatusText =
    copyStatus === "copied" && copiedKind === "link"
      ? "Copied canonical scenario link to clipboard."
      : copyStatus === "copied" && copiedKind === "markdown"
        ? "Copied Markdown cost breakdown to clipboard."
        : copyStatus === "fallback"
          ? "Clipboard blocked — copy manually or press Esc."
          : "Share this scenario URL or Markdown summary (zero PII).";

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className="max-w-6xl mx-auto w-full min-w-0 mt-14 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-4 sm:p-6 lg:p-8 min-w-0">
        {/* Header */}
        <div className="flex flex-col gap-2 mb-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
            <Calculator className="w-4 h-4" aria-hidden="true" />
            Interactive Cost &amp; Plan Estimator
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Model your flat-rate HustleMail cost
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-2xl">
            Adjust custom domains, total mailboxes or role aliases, and your own
            per-mailbox reference rate to see whether {FREE_TIER.name} (
            {FREE_TIER.price} BYO), {PRO_TIER.name} ({PRO_TIER.price}/mo), or{" "}
            {MANAGED_TIER.name} ({MANAGED_TIER.price}/domain/mo) fits best.
          </p>
        </div>

        {/* Quick presets */}
        <div className="mb-6">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
            Quick scenarios
          </p>
          <div
            role="group"
            aria-label="Quick scenarios"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          >
            {ESTIMATOR_PRESETS.map((preset) => {
              const active = estimate.matchedPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-preset={preset.id}
                  aria-pressed={active}
                  onClick={() => applyPreset(preset)}
                  className={`min-h-[52px] px-4 py-2.5 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-500/15 text-white"
                      : "border-zinc-500 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.07] hover:border-accent-400/70"
                  }`}
                >
                  <div className="text-sm font-semibold leading-snug">
                    {preset.label}
                  </div>
                  <div className="text-xs text-zinc-300 mt-0.5">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main 2-column estimator grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 lg:gap-8 items-start">
          {/* Controls column */}
          <div className="space-y-6 min-w-0">
            {/* Hosting preference */}
            <div className="space-y-2">
              <span className="block text-sm font-medium text-zinc-100">
                Hosting preference
              </span>
              <div
                role="group"
                aria-label="Hosting preference"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
              >
                <button
                  type="button"
                  data-mode="managed"
                  aria-pressed={mode === "managed"}
                  onClick={() => updateMode("managed")}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    mode === "managed"
                      ? "border-accent-400 bg-accent-500/15 text-white"
                      : "border-zinc-500 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:border-accent-400/70 hover:text-white"
                  }`}
                >
                  Managed by HustleMail
                </button>
                <button
                  type="button"
                  data-mode="byo"
                  aria-pressed={mode === "byo"}
                  onClick={() => updateMode("byo")}
                  className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    mode === "byo"
                      ? "border-accent-400 bg-accent-500/15 text-white"
                      : "border-zinc-500 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07] hover:border-accent-400/70 hover:text-white"
                  }`}
                >
                  {FREE_TIER.name} (BYO Keys)
                </button>
              </div>
            </div>

            <RangeStepperControl
              inputId={`${baseId}-domains`}
              label="Custom domains"
              helperText={`${PRO_TIER.name} includes ${PRO_TIER.includedManagedDomains ?? 1} managed domain (${PRO_TIER.price}/mo). Multiple managed domains use ${MANAGED_TIER.name} (${MANAGED_TIER.price}/domain/mo), or run unlimited domains at ${FREE_TIER.price} with BYO keys.`}
              value={estimate.domains}
              min={MIN_DOMAINS}
              max={MAX_DOMAINS}
              pageStep={5}
              displayValue={`${estimate.domains} ${estimate.domains === 1 ? "domain" : "domains"}`}
              valueText={`${estimate.domains} custom ${estimate.domains === 1 ? "domain" : "domains"}`}
              decrementLabel="Decrease custom domains"
              incrementLabel="Increase custom domains"
              onChange={updateDomains}
            />

            <RangeStepperControl
              inputId={`${baseId}-mailboxes`}
              label="Total mailboxes & role aliases"
              helperText="Include personal seats plus founder@, support@, billing@, hello@, and team boxes—all unlimited on every tier."
              value={estimate.mailboxes}
              min={MIN_MAILBOXES}
              max={MAX_MAILBOXES}
              pageStep={10}
              displayValue={`${estimate.mailboxes} ${estimate.mailboxes === 1 ? "mailbox" : "mailboxes"}`}
              valueText={`${estimate.mailboxes} ${estimate.mailboxes === 1 ? "mailbox" : "mailboxes"}`}
              decrementLabel="Decrease total mailboxes and role aliases"
              incrementLabel="Increase total mailboxes and role aliases"
              onChange={updateMailboxes}
            />

            <RangeStepperControl
              inputId={`${baseId}-rate`}
              label="Your current per-mailbox rate ($/mailbox/mo)"
              helperText={`Your own comparison rate—adjust to match what you pay per mailbox today, or set to ${formatUsd(0)} to hide per-seat comparison.`}
              value={estimate.perMailboxRate}
              min={MIN_PER_MAILBOX_RATE}
              max={MAX_PER_MAILBOX_RATE}
              pageStep={5}
              displayValue={
                estimate.perMailboxRate > 0
                  ? `${formatUsd(estimate.perMailboxRate)}/mailbox/mo`
                  : `${formatUsd(0)} (hidden)`
              }
              valueText={
                estimate.perMailboxRate > 0
                  ? `${formatUsd(estimate.perMailboxRate)} per mailbox per month`
                  : "0 dollars per mailbox, comparison hidden"
              }
              decrementLabel="Decrease your comparison per-mailbox rate"
              incrementLabel="Increase your comparison per-mailbox rate"
              onChange={updatePerMailboxRate}
            />
          </div>

          {/* Zero-CLS summary column */}
          <div className="relative rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-5 sm:p-6 flex flex-col justify-between min-w-0">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-accent-300">
                  Recommended Plan
                </span>
                <span
                  data-testid="estimator-tier-badge"
                  className="px-2.5 py-1 rounded-full text-xs font-semibold bg-accent-500/20 text-accent-200 border border-accent-400/70"
                >
                  {estimate.recommendedTierName}
                </span>
              </div>

              <div className="flex items-baseline gap-2 mb-1">
                <span
                  data-testid="estimator-monthly-total"
                  className="text-4xl font-bold text-white tabular-nums"
                >
                  {formatUsd(estimate.recommendedMonthly)}
                </span>
                <span className="text-sm text-zinc-400">/month to HustleMail</span>
              </div>

              <p
                data-testid="estimator-formula"
                className="text-xs text-zinc-300 min-h-[3.75rem] sm:min-h-[2.75rem] leading-relaxed mb-4"
              >
                {estimate.pricingFormula}
              </p>

              <dl className="divide-y divide-zinc-500 border-t border-b border-zinc-500 text-sm">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-400">HustleMail annual total</dt>
                  <dd className="font-semibold text-white tabular-nums">
                    {formatUsd(estimate.recommendedAnnual)}/yr
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-400">Effective cost / mailbox</dt>
                  <dd className="font-semibold text-white tabular-nums">
                    {formatUsdPerMailbox(estimate.effectiveCostPerMailbox)}/mo
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-400">{FREE_TIER.name} (BYO keys)</dt>
                  <dd className="font-semibold text-zinc-200 tabular-nums">
                    {formatUsd(estimate.freeByoMonthly)}/mo
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-zinc-400">Your entered per-seat bill</dt>
                  <dd className="font-semibold text-zinc-200 tabular-nums">
                    {estimate.userPerSeatMonthly !== null
                      ? `${formatUsd(estimate.userPerSeatMonthly)}/mo`
                      : "—"}
                  </dd>
                </div>
              </dl>

              {/* Reserved-height comparison readout (0px CLS across all 4 states) */}
              <div
                data-testid="estimator-comparison-box"
                className={`mt-4 rounded-xl border p-3.5 min-h-[7.25rem] sm:min-h-[5.5rem] flex items-center ${
                  estimate.comparisonState === "saves"
                    ? "border-emerald-400/70 bg-emerald-500/10 text-emerald-200"
                    : "border-zinc-500 bg-white/[0.03] text-zinc-200"
                }`}
              >
                <p className="text-xs sm:text-sm leading-relaxed tabular-nums">
                  {comparisonSummaryText}
                </p>
              </div>
            </div>

            {/* Always render BOTH CTA slots with fixed height (0px CLS) */}
            <div className="mt-5 grid grid-cols-1 gap-2.5">
              <a
                data-testid="estimator-primary-cta"
                href={estimate.primaryCta.href}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {estimate.primaryCta.label}
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                data-testid="estimator-secondary-cta"
                href={estimate.secondaryCta.href}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {estimate.secondaryCta.label}
              </a>
            </div>

            {/* Share scenario link & Markdown export controls (>= 44px, stacked to prevent narrow-column overflow) */}
            <div className="mt-4 pt-4 border-t border-zinc-500 space-y-2.5 min-w-0">
              <div className="grid grid-cols-1 gap-2 min-w-0">
                <button
                  ref={copyLinkButtonRef}
                  type="button"
                  data-testid="estimator-copy-link"
                  onClick={() => handleCopy("link")}
                  className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl border border-zinc-500 bg-white/[0.04] hover:bg-white/10 hover:border-accent-400/70 text-zinc-100 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {copyStatus === "copied" && copiedKind === "link" ? (
                    <Check
                      className="w-4 h-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <Link2
                      className="w-4 h-4 shrink-0 text-accent-300"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {copyStatus === "copied" && copiedKind === "link"
                      ? "Copied scenario link"
                      : "Copy scenario link"}
                  </span>
                </button>

                <button
                  ref={copyMarkdownButtonRef}
                  type="button"
                  data-testid="estimator-copy-markdown"
                  onClick={() => handleCopy("markdown")}
                  className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl border border-zinc-500 bg-white/[0.04] hover:bg-white/10 hover:border-accent-400/70 text-zinc-100 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {copyStatus === "copied" && copiedKind === "markdown" ? (
                    <Check
                      className="w-4 h-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileText
                      className="w-4 h-4 shrink-0 text-accent-300"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {copyStatus === "copied" && copiedKind === "markdown"
                      ? "Copied estimate (.md)"
                      : "Copy estimate (.md)"}
                  </span>
                </button>
              </div>

              <p
                data-testid="estimator-share-status"
                className="text-xs text-zinc-400 leading-relaxed min-h-[2.75rem] sm:min-h-[2.25rem]"
              >
                {shareStatusText}
              </p>
            </div>

            {/* Tier-3 clipboard fallback overlay inside summary card (zero CLS on open/close) */}
            {copyStatus === "fallback" && fallbackKind !== null && (
              <div
                role="region"
                aria-label={
                  fallbackKind === "link"
                    ? "Manual copy scenario link"
                    : "Manual copy Markdown estimate"
                }
                data-testid="estimator-copy-fallback"
                onKeyDown={handleFallbackContainerKeyDown}
                onBlur={handleFallbackContainerBlur}
                onMouseDown={handleFallbackContainerMouseDown}
                className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4 z-20 rounded-xl border border-accent-400 bg-zinc-950 p-3.5 shadow-2xl space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <label
                    htmlFor={`${baseId}-fallback-field`}
                    className="text-xs font-semibold text-accent-200 truncate"
                  >
                    {fallbackKind === "link"
                      ? "Copy scenario link (Ctrl+C / Cmd+C)"
                      : "Copy estimate Markdown (Ctrl+C / Cmd+C)"}
                  </label>
                  <button
                    type="button"
                    data-testid="estimator-copy-fallback-close"
                    aria-label="Close manual copy box"
                    onClick={closeFallbackAndRestoreFocus}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>

                {fallbackKind === "link" ? (
                  <input
                    ref={fallbackInputRef}
                    id={`${baseId}-fallback-field`}
                    data-testid="estimator-copy-fallback-input"
                    type="text"
                    readOnly
                    spellCheck={false}
                    value={shareUrl}
                    aria-label="Canonical estimator scenario URL"
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                ) : (
                  <textarea
                    ref={fallbackTextareaRef}
                    id={`${baseId}-fallback-field`}
                    data-testid="estimator-copy-fallback-textarea"
                    readOnly
                    spellCheck={false}
                    rows={6}
                    value={markdownSummary}
                    aria-label="Estimator Markdown cost summary"
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Single polite screen-reader status region for estimate & copy announcements */}
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
