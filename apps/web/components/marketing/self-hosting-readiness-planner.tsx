/**
 * Pure-client, zero-network, zero-PII interactive Self-Hosting Readiness &
 * Managed-Pro TCO Planner embedded on
 * `/docs/self-hosting#self-hosting-readiness-planner`.
 *
 * Security, Accessibility, Telemetry & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`,
 *   `../../convex/*`, `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`,
 *   `@/lib/pro-gate`, `@/lib/sent-receipt`, `@/lib/resend-transition`,
 *   `@/lib/analytics`, `@/lib/convex-api`, `next/link`, or `next/navigation` imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly `<input type="range">` controls,
 *   `button[role="checkbox"]` toggles, and read-only clipboard fallback fields).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect`
 *   via `parseSelfHostingPlannerSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Closed-allowlist zero-PII telemetry (`data-analytics-event`, `data-analytics-surface`,
 *   and SSR-safe `CustomEvent("hustlemail:analytics")`).
 * - Guaranteed `0.0000` CLS across all preset switches, checklist toggles, slider updates,
 *   and clipboard-denied fallback swaps (persistent `relative h-[22rem]` frame,
 *   fixed button widths on `md+`, reserved caption height, `block h-full w-full resize-none`
 *   textarea, overlaid read-only scenario link fallback with WCAG 2.4.11 `onBlur`
 *   auto-dismiss, auto-reset timer only on `"copied"`, Escape returns focus to Copy button).
 * @module components/marketing/self-hosting-readiness-planner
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
  Copy,
  FileText,
  Link2,
  Minus,
  Plus,
  RotateCcw,
  Server,
  X,
} from "lucide-react";
import {
  DEFAULT_SELF_HOSTING_STATE,
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  PRO_SIGNUP_HREF,
  SELF_HOSTING_CHECKLIST_ITEMS,
  SELF_HOSTING_HOURLY_RATE_STEP_USD,
  SELF_HOSTING_INFRA_STEP_USD,
  SELF_HOSTING_MAX_DOMAINS,
  SELF_HOSTING_MAX_HOURLY_RATE_USD,
  SELF_HOSTING_MAX_INFRA_USD,
  SELF_HOSTING_MAX_MAILBOXES,
  SELF_HOSTING_MAX_OPS_HOURS,
  SELF_HOSTING_MIN_DOMAINS,
  SELF_HOSTING_MIN_HOURLY_RATE_USD,
  SELF_HOSTING_MIN_INFRA_USD,
  SELF_HOSTING_MIN_MAILBOXES,
  SELF_HOSTING_MIN_OPS_HOURS,
  SELF_HOSTING_PLANNER_ANCHOR_ID,
  SELF_HOSTING_PRESETS,
  TOTAL_CHECKLIST_ITEMS,
  buildSelfHostingPlannerShareUrl,
  buildSelfHostingTelemetryAttributes,
  emitSelfHostingTelemetryEvent,
  evaluateSelfHostingPlan,
  formatSelfHostingChecklistMarkdown,
  formatSelfHostingUsd,
  formatSelfHostingUsdPerMailbox,
  parseSelfHostingPlannerSearchParams,
  type SelfHostingChecklistItemId,
  type SelfHostingPlannerState,
  type SelfHostingPreset,
} from "@/lib/self-hosting-playbook";
import { getPricingTier } from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export interface SelfHostingReadinessPlannerProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyStatus = "idle" | "copied" | "fallback";

const PLANNER_SURFACE = "docs_self_hosting_planner" as const;

interface PlannerRangeControlProps {
  readonly inputId: string;
  readonly testId: string;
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

function PlannerRangeControl({
  inputId,
  testId,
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
}: PlannerRangeControlProps) {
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

  return (
    <div className="space-y-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2 min-h-[3rem] sm:min-h-[2.75rem] min-w-0">
        <label
          htmlFor={inputId}
          className="text-xs sm:text-sm font-semibold text-zinc-100 leading-snug min-w-0"
        >
          {label}
        </label>
        <span
          data-testid={`${testId}-value`}
          className="text-sm sm:text-base font-bold text-white tabular-nums shrink-0 whitespace-nowrap"
        >
          {displayValue}
        </span>
      </div>

      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          data-testid={`${testId}-dec`}
          aria-label={decrementLabel}
          aria-disabled={atMin}
          onClick={() => {
            if (!atMin) commit(value - step);
          }}
          className={`h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
            atMin
              ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
              : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
          }`}
        >
          <Minus className="w-4 h-4" aria-hidden="true" />
        </button>

        <input
          id={inputId}
          data-testid={`${testId}-range`}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={valueText}
          aria-describedby={helperId}
          onChange={(e) => commit(Number(e.target.value))}
          onKeyDown={handleSliderKeyDown}
          className="planner-range h-11 w-full min-w-0 cursor-pointer bg-transparent [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
        />

        <button
          type="button"
          data-testid={`${testId}-inc`}
          aria-label={incrementLabel}
          aria-disabled={atMax}
          onClick={() => {
            if (!atMax) commit(value + step);
          }}
          className={`h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
            atMax
              ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
              : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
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

function isAtDefaultState(state: SelfHostingPlannerState): boolean {
  return (
    state.domains === DEFAULT_SELF_HOSTING_STATE.domains &&
    state.mailboxes === DEFAULT_SELF_HOSTING_STATE.mailboxes &&
    state.monthlyInfraUsd === DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd &&
    state.monthlyOpsHours === DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours &&
    state.hourlyOpsRateUsd === DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd &&
    state.completedChecklistIds.length === 0
  );
}

export function SelfHostingReadinessPlanner({
  id = SELF_HOSTING_PLANNER_ANCHOR_ID,
  headingLevel = "h2",
}: SelfHostingReadinessPlannerProps) {
  const baseId = useId();
  const [domains, setDomains] = useState<number>(
    DEFAULT_SELF_HOSTING_STATE.domains
  );
  const [mailboxes, setMailboxes] = useState<number>(
    DEFAULT_SELF_HOSTING_STATE.mailboxes
  );
  const [monthlyInfraUsd, setMonthlyInfraUsd] = useState<number>(
    DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd
  );
  const [monthlyOpsHours, setMonthlyOpsHours] = useState<number>(
    DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours
  );
  const [hourlyOpsRateUsd, setHourlyOpsRateUsd] = useState<number>(
    DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd
  );
  const [completedChecklistIds, setCompletedChecklistIds] = useState<
    readonly SelfHostingChecklistItemId[]
  >(() => DEFAULT_SELF_HOSTING_STATE.completedChecklistIds);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const [linkCopyStatus, setLinkCopyStatus] = useState<CopyStatus>("idle");
  const [announcement, setAnnouncement] = useState<string>("");

  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const sliderAnnounceTimerRef = useRef<number | null>(null);
  const sliderTelemetryTimerRef = useRef<number | null>(null);
  const hasMountedRef = useRef(false);
  const skipNextSliderAnnouncementRef = useRef(false);
  const completedChecklistIdsRef = useRef<readonly SelfHostingChecklistItemId[]>(
    DEFAULT_SELF_HOSTING_STATE.completedChecklistIds
  );
  const copyButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseSelfHostingPlannerSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;

    const sliderChanged =
      parsed.domains !== DEFAULT_SELF_HOSTING_STATE.domains ||
      parsed.mailboxes !== DEFAULT_SELF_HOSTING_STATE.mailboxes ||
      parsed.monthlyInfraUsd !== DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd ||
      parsed.monthlyOpsHours !== DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours ||
      parsed.hourlyOpsRateUsd !== DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd;

    if (sliderChanged) {
      skipNextSliderAnnouncementRef.current = true;
    }

    setDomains(parsed.domains);
    setMailboxes(parsed.mailboxes);
    setMonthlyInfraUsd(parsed.monthlyInfraUsd);
    setMonthlyOpsHours(parsed.monthlyOpsHours);
    setHourlyOpsRateUsd(parsed.hourlyOpsRateUsd);
    completedChecklistIdsRef.current = parsed.completedChecklistIds;
    setCompletedChecklistIds(parsed.completedChecklistIds);
  }, []);

  const evaluation = useMemo(
    () =>
      evaluateSelfHostingPlan({
        domains,
        mailboxes,
        monthlyInfraUsd,
        monthlyOpsHours,
        hourlyOpsRateUsd,
        completedChecklistIds,
      }),
    [
      domains,
      mailboxes,
      monthlyInfraUsd,
      monthlyOpsHours,
      hourlyOpsRateUsd,
      completedChecklistIds,
    ]
  );

  const shareUrl = useMemo(
    () => buildSelfHostingPlannerShareUrl(evaluation.state),
    [evaluation.state]
  );

  const markdown = useMemo(
    () => formatSelfHostingChecklistMarkdown(evaluation.state, shareUrl),
    [evaluation.state, shareUrl]
  );

  const checkedSet = useMemo(
    () => new Set<SelfHostingChecklistItemId>(evaluation.state.completedChecklistIds),
    [evaluation.state.completedChecklistIds]
  );

  const isDefault = useMemo(
    () => isAtDefaultState(evaluation.state),
    [evaluation.state]
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
      if (sliderAnnounceTimerRef.current !== null) {
        window.clearTimeout(sliderAnnounceTimerRef.current);
      }
      if (sliderTelemetryTimerRef.current !== null) {
        window.clearTimeout(sliderTelemetryTimerRef.current);
      }
    };
  }, []);

  // Post-mount focus & select when entering Markdown clipboard-denied fallback (preventScroll avoids viewport jump)
  useEffect(() => {
    if (copyStatus === "fallback" && fallbackTextareaRef.current) {
      fallbackTextareaRef.current.focus({ preventScroll: true });
      fallbackTextareaRef.current.select();
    }
  }, [copyStatus]);

  // Post-mount focus & select when entering Scenario Link clipboard-denied fallback
  useEffect(() => {
    if (linkCopyStatus === "fallback" && linkFallbackInputRef.current) {
      linkFallbackInputRef.current.focus({ preventScroll: true });
      linkFallbackInputRef.current.select();
    }
  }, [linkCopyStatus]);

  // Debounced polite screen-reader announcement for slider adjustments (skip initial mount & URL hydration)
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (skipNextSliderAnnouncementRef.current) {
      skipNextSliderAnnouncementRef.current = false;
      return;
    }
    if (sliderAnnounceTimerRef.current !== null) {
      window.clearTimeout(sliderAnnounceTimerRef.current);
    }
    sliderAnnounceTimerRef.current = window.setTimeout(() => {
      setAnnouncement(
        `Updated estimate: ${evaluation.state.domains} ${evaluation.state.domains === 1 ? "domain" : "domains"}, ${evaluation.state.mailboxes} ${evaluation.state.mailboxes === 1 ? "mailbox" : "mailboxes"}, illustrative self-host ${formatSelfHostingUsd(evaluation.selfHostTotalMonthlyUsd)} per month versus ${evaluation.hustledComparisonLabel} at ${formatSelfHostingUsd(evaluation.hustledComparisonMonthlyUsd)} per month.`
      );
      sliderAnnounceTimerRef.current = null;
    }, 300);

    return () => {
      if (sliderAnnounceTimerRef.current !== null) {
        window.clearTimeout(sliderAnnounceTimerRef.current);
        sliderAnnounceTimerRef.current = null;
      }
    };
  }, [
    evaluation.hustledComparisonLabel,
    evaluation.hustledComparisonMonthlyUsd,
    evaluation.selfHostTotalMonthlyUsd,
    evaluation.state.domains,
    evaluation.state.mailboxes,
  ]);

  const clearCopiedTimer = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  };

  const clearLinkCopiedTimer = () => {
    if (linkCopyTimerRef.current !== null) {
      window.clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
  };

  const resetCopiedIndicatorOnly = () => {
    if (copyStatus === "copied") {
      clearCopiedTimer();
      setCopyStatus("idle");
    }
    if (linkCopyStatus === "copied") {
      clearLinkCopiedTimer();
      setLinkCopyStatus("idle");
    }
  };

  const emitDebouncedTcoTelemetry = () => {
    if (sliderTelemetryTimerRef.current !== null) {
      window.clearTimeout(sliderTelemetryTimerRef.current);
    }
    sliderTelemetryTimerRef.current = window.setTimeout(() => {
      emitSelfHostingTelemetryEvent({
        event: "self_hosting_tco_adjusted",
        surface: PLANNER_SURFACE,
      });
      sliderTelemetryTimerRef.current = null;
    }, 300);
  };

  const handleSliderChange = (
    setter: (value: number) => void,
    next: number
  ) => {
    resetCopiedIndicatorOnly();
    setter(next);
    emitDebouncedTcoTelemetry();
  };

  const handleApplyPreset = (preset: SelfHostingPreset) => {
    resetCopiedIndicatorOnly();
    setDomains(preset.domains);
    setMailboxes(preset.mailboxes);
    setMonthlyInfraUsd(preset.monthlyInfraUsd);
    setMonthlyOpsHours(preset.monthlyOpsHours);
    setHourlyOpsRateUsd(preset.hourlyOpsRateUsd);
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_preset_selected",
      surface: PLANNER_SURFACE,
    });
    setAnnouncement(
      `Applied ${preset.label} workload preset (${preset.domains} ${preset.domains === 1 ? "domain" : "domains"}, ${preset.mailboxes} mailboxes). Checklist progress kept.`
    );
  };

  const handleToggleChecklistItem = (
    itemId: SelfHostingChecklistItemId,
    title: string
  ) => {
    resetCopiedIndicatorOnly();
    const prev = completedChecklistIdsRef.current;
    const isCurrentlyChecked = prev.includes(itemId);
    const nextIds = isCurrentlyChecked
      ? prev.filter((idVal) => idVal !== itemId)
      : [...prev, itemId];
    completedChecklistIdsRef.current = nextIds;
    setCompletedChecklistIds(nextIds);
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_checklist_toggled",
      surface: PLANNER_SURFACE,
    });
    setAnnouncement(
      `${isCurrentlyChecked ? "Unchecked" : "Checked"} ${title}. ${nextIds.length} of ${TOTAL_CHECKLIST_ITEMS} pre-flight checks ready.`
    );
  };

  const handleReset = () => {
    if (isDefault) return;
    clearCopiedTimer();
    clearLinkCopiedTimer();
    setCopyStatus("idle");
    setLinkCopyStatus("idle");
    setDomains(DEFAULT_SELF_HOSTING_STATE.domains);
    setMailboxes(DEFAULT_SELF_HOSTING_STATE.mailboxes);
    setMonthlyInfraUsd(DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd);
    setMonthlyOpsHours(DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours);
    setHourlyOpsRateUsd(DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd);
    completedChecklistIdsRef.current =
      DEFAULT_SELF_HOSTING_STATE.completedChecklistIds;
    setCompletedChecklistIds(DEFAULT_SELF_HOSTING_STATE.completedChecklistIds);
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_planner_reset",
      surface: PLANNER_SURFACE,
    });
    setAnnouncement(
      "Reset self-hosting readiness checklist and workload estimates to defaults."
    );
  };

  const handleCopyMarkdown = async () => {
    clearCopiedTimer();
    clearLinkCopiedTimer();
    setLinkCopyStatus("idle");
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_checklist_copied",
      surface: PLANNER_SURFACE,
    });

    if (copyStatus === "fallback" && fallbackTextareaRef.current) {
      fallbackTextareaRef.current.focus({ preventScroll: true });
      fallbackTextareaRef.current.select();
      setAnnouncement(
        "Markdown checklist selected in the read-only text box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(markdown);
        setCopyStatus("copied");
        setAnnouncement(
          "Copied .env.example-safe Markdown deployment checklist to clipboard."
        );
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          copyTimerRef.current = null;
        }, 2500);
        return;
      }
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown checklist is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown checklist is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopiedTimer();
    clearCopiedTimer();
    setCopyStatus("idle");
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_link_copied",
      surface: PLANNER_SURFACE,
    });

    if (linkCopyStatus === "fallback" && linkFallbackInputRef.current) {
      linkFallbackInputRef.current.focus({ preventScroll: true });
      linkFallbackInputRef.current.select();
      setAnnouncement(
        "Scenario link selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(shareUrl);
        setLinkCopyStatus("copied");
        setAnnouncement(
          "Copied canonical self-hosting scenario link to clipboard."
        );
        linkCopyTimerRef.current = window.setTimeout(() => {
          setLinkCopyStatus("idle");
          linkCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setLinkCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Scenario link is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setLinkCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Scenario link is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    }
  };

  const closeLinkFallbackAndRestoreFocus = () => {
    setLinkCopyStatus("idle");
    setAnnouncement("Closed manual copy box.");
    copyLinkButtonRef.current?.focus({ preventScroll: true });
  };

  const handleLinkFallbackKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeLinkFallbackAndRestoreFocus();
    }
  };

  // WCAG 2.4.11: auto-dismiss floating fallback when focus leaves the container
  // cleanly (without trapping/stealing focus or dismissing on OS window switches).
  const handleLinkFallbackBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && e.currentTarget.contains(nextFocused)) return;
    setLinkCopyStatus("idle");
  };

  // Prevent Safari/WebKit premature blur when clicking Close or label inside overlay.
  const handleLinkFallbackMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== linkFallbackInputRef.current) {
      e.preventDefault();
    }
  };

  const handleFallbackKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setCopyStatus("idle");
      setAnnouncement("Closed manual copy text box.");
      copyButtonRef.current?.focus({ preventScroll: true });
    }
  };

  const handleCtaClick = () => {
    emitSelfHostingTelemetryEvent({
      event: "self_hosting_cta_clicked",
      surface: PLANNER_SURFACE,
    });
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  const copyCaptionText =
    linkCopyStatus === "copied"
      ? "Copied canonical scenario link. Shares bounded slider & checklist IDs only (zero PII)."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link is selected above—press Ctrl+C or Cmd+C, or Esc to close."
        : copyStatus === "copied"
          ? "Copied placeholder-only Markdown checklist. Replace <placeholders> in your secret manager."
          : copyStatus === "fallback"
            ? "Clipboard blocked. Text is selected above—press Ctrl+C or Cmd+C to copy, or Esc to close."
            : "Zero PII, zero live secrets, unquoted KEY=<placeholder> format safe for .env.example.";

  const primaryCta = evaluation.proCoversAllDomains
    ? {
        label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
        href: PRO_SIGNUP_HREF,
        external: false,
        ariaLabel: undefined as string | undefined,
      }
    : {
        label: `Contact for ${MANAGED_TIER.name}`,
        href: MANAGED_CONTACT_HREF,
        external: false,
        ariaLabel: `Contact for ${MANAGED_TIER.name} (${MANAGED_TIER.price}/domain/mo) — email HustleMail support`,
      };

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className="min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-4 sm:p-6 lg:p-8 min-w-0 space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-2 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
            <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
            Interactive Self-Hosting Readiness &amp; Managed-Pro TCO Planner
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Check pre-flight readiness &amp; compare self-hosting vs{" "}
            {PRO_TIER.name} ({PRO_TIER.price}/mo)
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Runs 100% locally in your browser—zero network calls, zero storage,
            and zero free-text inputs. Track all 10 verified stack checks, model
            illustrative operator hours, and export an{" "}
            <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
              .env.example
            </code>
            -safe Markdown runbook.
          </p>
        </div>

        {/* Row 1: Workload Presets (Reset strictly outside role="group") */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
              1 · Workload Profile Presets (Sliders Only)
            </p>
            <button
              type="button"
              data-testid="sh-reset"
              aria-disabled={isDefault}
              onClick={handleReset}
              {...buildSelfHostingTelemetryAttributes({
                event: "self_hosting_planner_reset",
                surface: PLANNER_SURFACE,
              })}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                isDefault
                  ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                  : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Reset
            </button>
          </div>

          <div
            role="group"
            aria-label="Deployment profile presets"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0"
          >
            {SELF_HOSTING_PRESETS.map((preset) => {
              const active = evaluation.matchedPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`sh-preset-${preset.id}`}
                  aria-pressed={active}
                  onClick={() => handleApplyPreset(preset)}
                  {...buildSelfHostingTelemetryAttributes({
                    event: "self_hosting_preset_selected",
                    surface: PLANNER_SURFACE,
                  })}
                  className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-left transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-semibold leading-snug truncate">
                    {preset.label}
                  </span>
                  <span
                    className={`block text-[11px] font-semibold mt-0.5 truncate ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    {preset.subtitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Deterministic Single-Line Summary Strip (0.0000 CLS) */}
        <div
          data-testid="sh-summary-strip"
          className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Pre-Flight Checklist
            </p>
            <p
              data-testid="sh-summary-readiness"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 tabular-nums whitespace-nowrap truncate"
            >
              {evaluation.summary.readinessLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Recommended Fit
            </p>
            <p
              data-testid="sh-summary-fit"
              className="text-xs sm:text-sm font-mono font-semibold text-accent-200 whitespace-nowrap truncate"
            >
              {evaluation.summary.primaryFitLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              {evaluation.hustledComparisonLabel}
            </p>
            <p
              data-testid="sh-summary-hustlemail"
              className="text-xs sm:text-sm font-mono font-semibold text-emerald-300 tabular-nums whitespace-nowrap truncate"
            >
              {evaluation.summary.hustleMailPlanLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Illustrative Self-Host
            </p>
            <p
              data-testid="sh-summary-selfhost"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 tabular-nums whitespace-nowrap truncate"
            >
              {evaluation.summary.selfHostEstimateLabel}
            </p>
          </div>
        </div>

        {/* Row 2: 10-Item Verified Pre-Flight Checklist Across 5 Real Stack Layers */}
        <div
          role="group"
          aria-labelledby={`${baseId}-checklist-heading`}
          className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3.5 min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
            <p
              id={`${baseId}-checklist-heading`}
              className="text-xs font-semibold uppercase tracking-wider text-zinc-300"
            >
              2 · Verified Pre-Flight Checklist (5 Stack Layers)
            </p>
            <span className="text-xs font-mono font-semibold text-accent-200 tabular-nums shrink-0">
              {evaluation.completedCount}/{TOTAL_CHECKLIST_ITEMS} ·{" "}
              {evaluation.readinessPercent}% ({evaluation.readinessStatus})
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="Self-hosting pre-flight readiness progress"
            aria-valuemin={0}
            aria-valuemax={TOTAL_CHECKLIST_ITEMS}
            aria-valuenow={evaluation.completedCount}
            aria-valuetext={`${evaluation.completedCount} of ${TOTAL_CHECKLIST_ITEMS} checks completed`}
            className="h-2.5 w-full rounded-full border border-zinc-500 bg-zinc-800 overflow-hidden"
          >
            <div
              className={`h-full transition-all duration-200 ${
                evaluation.completedCount === TOTAL_CHECKLIST_ITEMS
                  ? "bg-emerald-500"
                  : "bg-accent-500"
              }`}
              style={{ width: `${evaluation.readinessPercent}%` }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 min-w-0">
            {SELF_HOSTING_CHECKLIST_ITEMS.map((item) => {
              const checked = checkedSet.has(item.id);
              const titleId = `${baseId}-chk-title-${item.id}`;
              const descId = `${baseId}-chk-desc-${item.id}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-labelledby={titleId}
                  aria-describedby={descId}
                  data-testid={`sh-check-${item.id}`}
                  onClick={() => handleToggleChecklistItem(item.id, item.title)}
                  {...buildSelfHostingTelemetryAttributes({
                    event: "self_hosting_checklist_toggled",
                    surface: PLANNER_SURFACE,
                  })}
                  className={`min-h-[60px] w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    checked
                      ? "border-emerald-400/70 bg-emerald-950/30 text-zinc-100 hover:bg-emerald-950/45"
                      : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.06] hover:border-accent-400/70"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? "border-emerald-400 bg-emerald-600 text-white"
                        : "border-zinc-400 bg-zinc-950 text-transparent"
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200 whitespace-nowrap">
                        {item.layerLabel}
                      </span>
                      <span
                        id={titleId}
                        className="text-xs sm:text-sm font-semibold text-white leading-snug break-words"
                      >
                        {item.title}
                      </span>
                    </span>
                    <span
                      id={descId}
                      className="block text-xs font-normal text-zinc-300 leading-relaxed break-words"
                    >
                      {item.detail}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Illustrative Self-Host Ops vs Managed Pro TCO Planner */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-6 items-start min-w-0">
          {/* Left: Bounded Numeric Sliders */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 sm:p-5 space-y-5 min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              <Server className="w-4 h-4 text-accent-300 shrink-0" aria-hidden="true" />
              3 · Bounded Workload &amp; Illustrative Ops Inputs
            </div>

            <PlannerRangeControl
              inputId={`${baseId}-domains`}
              testId="sh-domains"
              label="Custom domains"
              helperText={`${PRO_TIER.name} (${PRO_TIER.price}/mo) covers ${PRO_TIER.includedManagedDomains} managed domain. Multi-domain teams use ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${MANAGED_TIER.name} (${MANAGED_TIER.price}/domain/mo), or self-hosting.`}
              value={evaluation.state.domains}
              min={SELF_HOSTING_MIN_DOMAINS}
              max={SELF_HOSTING_MAX_DOMAINS}
              pageStep={5}
              displayValue={`${evaluation.state.domains} ${evaluation.state.domains === 1 ? "domain" : "domains"}`}
              valueText={`${evaluation.state.domains} custom ${evaluation.state.domains === 1 ? "domain" : "domains"}`}
              decrementLabel="Decrease custom domains"
              incrementLabel="Increase custom domains"
              onChange={(next) => handleSliderChange(setDomains, next)}
            />

            <PlannerRangeControl
              inputId={`${baseId}-mailboxes`}
              testId="sh-mailboxes"
              label="Total mailboxes & role aliases"
              helperText={`Unlimited mailboxes are included on ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}/mo), ${MANAGED_TIER.name} (${MANAGED_TIER.price}/domain/mo), and Self-Hosted OSS.`}
              value={evaluation.state.mailboxes}
              min={SELF_HOSTING_MIN_MAILBOXES}
              max={SELF_HOSTING_MAX_MAILBOXES}
              pageStep={10}
              displayValue={`${evaluation.state.mailboxes} ${evaluation.state.mailboxes === 1 ? "mailbox" : "mailboxes"}`}
              valueText={`${evaluation.state.mailboxes} ${evaluation.state.mailboxes === 1 ? "mailbox" : "mailboxes"}`}
              decrementLabel="Decrease total mailboxes"
              incrementLabel="Increase total mailboxes"
              onChange={(next) => handleSliderChange(setMailboxes, next)}
            />

            <PlannerRangeControl
              inputId={`${baseId}-infra`}
              testId="sh-infra"
              label="Illustrative monthly hosting/provider bills"
              helperText={`Your own estimate for self-managed Vercel/Node, Convex, Clerk, and Resend usage (set to ${formatSelfHostingUsd(SELF_HOSTING_MIN_INFRA_USD)} if all accounts stay inside free quotas).`}
              value={evaluation.state.monthlyInfraUsd}
              min={SELF_HOSTING_MIN_INFRA_USD}
              max={SELF_HOSTING_MAX_INFRA_USD}
              step={SELF_HOSTING_INFRA_STEP_USD}
              pageStep={25}
              displayValue={`${formatSelfHostingUsd(evaluation.state.monthlyInfraUsd)}/mo`}
              valueText={`${formatSelfHostingUsd(evaluation.state.monthlyInfraUsd)} per month illustrative hosting bill`}
              decrementLabel="Decrease illustrative monthly hosting bill"
              incrementLabel="Increase illustrative monthly hosting bill"
              onChange={(next) => handleSliderChange(setMonthlyInfraUsd, next)}
            />

            <PlannerRangeControl
              inputId={`${baseId}-ops-hours`}
              testId="sh-ops-hours"
              label="Illustrative monthly ops & rotation time"
              helperText="Your estimated engineering hours per month for deploys, webhook monitoring, upstream pulls, DNS troubleshooting, and DKIM rotation."
              value={evaluation.state.monthlyOpsHours}
              min={SELF_HOSTING_MIN_OPS_HOURS}
              max={SELF_HOSTING_MAX_OPS_HOURS}
              pageStep={5}
              displayValue={`${evaluation.state.monthlyOpsHours} ${evaluation.state.monthlyOpsHours === 1 ? "hr/mo" : "hrs/mo"}`}
              valueText={`${evaluation.state.monthlyOpsHours} engineering hours per month`}
              decrementLabel="Decrease monthly engineering ops hours"
              incrementLabel="Increase monthly engineering ops hours"
              onChange={(next) => handleSliderChange(setMonthlyOpsHours, next)}
            />

            <PlannerRangeControl
              inputId={`${baseId}-hourly-rate`}
              testId="sh-hourly-rate"
              label="Illustrative engineering hourly rate"
              helperText={`Your internal engineering valuation for maintenance hours—set to ${formatSelfHostingUsd(SELF_HOSTING_MIN_HOURLY_RATE_USD)}/hr to compare cash infra bills and raw hours only.`}
              value={evaluation.state.hourlyOpsRateUsd}
              min={SELF_HOSTING_MIN_HOURLY_RATE_USD}
              max={SELF_HOSTING_MAX_HOURLY_RATE_USD}
              step={SELF_HOSTING_HOURLY_RATE_STEP_USD}
              pageStep={25}
              displayValue={`${formatSelfHostingUsd(evaluation.state.hourlyOpsRateUsd)}/hr`}
              valueText={`${formatSelfHostingUsd(evaluation.state.hourlyOpsRateUsd)} per hour illustrative rate`}
              decrementLabel="Decrease illustrative engineering hourly rate"
              incrementLabel="Increase illustrative engineering hourly rate"
              onChange={(next) => handleSliderChange(setHourlyOpsRateUsd, next)}
            />
          </div>

          {/* Right: Zero-CLS TCO Comparison Card */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-5 sm:p-6 flex flex-col justify-between min-w-0 space-y-5">
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-xs font-semibold uppercase tracking-wider text-accent-300 truncate">
                  Illustrative Monthly Comparison
                </span>
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-accent-500/20 text-accent-200 border border-accent-400/70 whitespace-nowrap shrink-0">
                  {evaluation.primaryFitBadge}
                </span>
              </div>

              <div>
                <div className="flex items-baseline gap-2 min-w-0">
                  <span
                    data-testid="sh-selfhost-monthly"
                    className="text-3xl sm:text-4xl font-bold text-white tabular-nums"
                  >
                    {formatSelfHostingUsd(evaluation.selfHostTotalMonthlyUsd)}
                  </span>
                  <span className="text-xs sm:text-sm text-zinc-300">
                    /mo illustrative self-host
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-1 tabular-nums min-h-[2.25rem] sm:min-h-[1.25rem]">
                  {formatSelfHostingUsd(evaluation.selfHostInfraMonthlyUsd)}/mo
                  infra + {evaluation.state.monthlyOpsHours} hrs ×{" "}
                  {formatSelfHostingUsd(evaluation.state.hourlyOpsRateUsd)}/hr (
                  {evaluation.selfHostAnnualOpsHours} hrs/yr)
                </p>
              </div>

              <dl className="divide-y divide-zinc-500 border-t border-b border-zinc-500 text-xs sm:text-sm">
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">
                    {evaluation.proCoversAllDomains
                      ? `HustleMail ${PRO_TIER.name} (${PRO_TIER.includedManagedDomains} domain)`
                      : `${PRO_TIER.name} (${PRO_TIER.includedManagedDomains} managed domain max)`}
                  </dt>
                  <dd className="font-semibold text-white tabular-nums whitespace-nowrap">
                    {PRO_TIER.price}/mo
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">
                    {MANAGED_TIER.name} ({evaluation.state.domains}{" "}
                    {evaluation.state.domains === 1 ? "domain" : "domains"})
                  </dt>
                  <dd className="font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                    {formatSelfHostingUsd(evaluation.managedMonthlyUsd)}/mo
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">
                    {FREE_TIER.name} (BYO keys, unlimited)
                  </dt>
                  <dd className="font-semibold text-zinc-200 tabular-nums whitespace-nowrap">
                    {FREE_TIER.price}/mo
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <dt className="text-zinc-300">
                    Effective{" "}
                    {evaluation.proCoversAllDomains
                      ? PRO_TIER.name
                      : MANAGED_TIER.name}{" "}
                    / mailbox
                  </dt>
                  <dd className="font-semibold text-emerald-300 tabular-nums whitespace-nowrap">
                    {formatSelfHostingUsdPerMailbox(
                      evaluation.hustledEffectivePerMailboxUsd
                    )}
                    /mo
                  </dd>
                </div>
              </dl>

              {/* Reserved-height narrative readout (0.0000 CLS) */}
              <div
                data-testid="sh-comparison-narrative"
                className="rounded-xl border border-zinc-500 bg-white/[0.03] p-3.5 min-h-[7rem] sm:min-h-[5.5rem] flex items-center"
              >
                <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed tabular-nums">
                  {evaluation.comparisonNarrative}
                </p>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Illustrative operator estimate based strictly on your bounded
                inputs — not guaranteed savings. Only HustleMail Free (
                {FREE_TIER.price}), {PRO_TIER.name} ({PRO_TIER.price}/mo), and{" "}
                {MANAGED_TIER.name} ({MANAGED_TIER.price}/domain/mo) represent
                published plan prices.
              </p>
            </div>

            {/* Fixed 2-slot CTA stack (0.0000 CLS, plain <a> links) */}
            <div className="grid grid-cols-1 gap-2.5">
              <a
                data-testid="sh-primary-cta"
                href={primaryCta.href}
                aria-label={primaryCta.ariaLabel}
                onClick={handleCtaClick}
                {...(primaryCta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                {...buildSelfHostingTelemetryAttributes({
                  event: "self_hosting_cta_clicked",
                  surface: PLANNER_SURFACE,
                })}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {primaryCta.label}
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                data-testid="sh-secondary-cta"
                href={FREE_SIGNUP_HREF}
                onClick={handleCtaClick}
                {...buildSelfHostingTelemetryAttributes({
                  event: "self_hosting_cta_clicked",
                  surface: PLANNER_SURFACE,
                })}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Start Free Forever
              </a>
            </div>
          </div>
        </div>

        {/* Row 4: Pure-Client Zero-PII Markdown Deployment Checklist & Share Link Export */}
        <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
              <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">
                hustlemail-self-hosting-checklist.md
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:items-center gap-2 shrink-0 min-w-0">
              <button
                ref={copyLinkButtonRef}
                type="button"
                data-testid="sh-copy-link"
                onClick={handleCopyLink}
                {...buildSelfHostingTelemetryAttributes({
                  event: "self_hosting_link_copied",
                  surface: PLANNER_SURFACE,
                })}
                className="inline-flex items-center justify-center gap-1.5 w-full md:w-[180px] shrink-0 min-h-[44px] px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {linkCopyStatus === "copied" ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                    Copied link!
                  </>
                ) : linkCopyStatus === "fallback" ? (
                  <>
                    <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Select link
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Copy scenario link
                  </>
                )}
              </button>
              <button
                ref={copyButtonRef}
                type="button"
                data-testid="sh-copy-markdown"
                onClick={handleCopyMarkdown}
                {...buildSelfHostingTelemetryAttributes({
                  event: "self_hosting_checklist_copied",
                  surface: PLANNER_SURFACE,
                })}
                className="inline-flex items-center justify-center gap-1.5 w-full md:w-[164px] shrink-0 min-h-[44px] px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {copyStatus === "copied" ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                    Copied!
                  </>
                ) : copyStatus === "fallback" ? (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Select Markdown
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Copy Markdown
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Single persistent locked-height box (0.0000 CLS across <pre> <-> <textarea readOnly> & link fallback overlay) */}
          <div className="relative h-[22rem] w-full">
            {copyStatus === "fallback" ? (
              <textarea
                ref={fallbackTextareaRef}
                readOnly
                spellCheck={false}
                value={markdown}
                data-testid="sh-markdown-fallback"
                aria-label="Markdown deployment checklist for manual copy"
                aria-describedby={`${baseId}-copy-caption`}
                onKeyDown={handleFallbackKeyDown}
                className="block h-full w-full resize-none rounded-xl border border-accent-400 bg-zinc-950 text-zinc-100 p-4 text-xs font-mono leading-5 [color-scheme:dark] selection:bg-accent-600 selection:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              />
            ) : (
              <div
                role="region"
                aria-label="Generated self-hosting Markdown deployment checklist"
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-zinc-950 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  linkCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="sh-markdown-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{markdown}</code>
                </pre>
              </div>
            )}

            {/* Tier-3 scenario-link clipboard fallback overlay anchored inside locked-height frame (0.0000 CLS) */}
            {linkCopyStatus === "fallback" && (
              <div
                role="region"
                aria-label="Manual copy self-hosting scenario link"
                data-testid="sh-link-fallback"
                onKeyDown={handleLinkFallbackKeyDown}
                onBlur={handleLinkFallbackBlur}
                onMouseDown={handleLinkFallbackMouseDown}
                className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4 z-20 rounded-xl border border-accent-400 bg-zinc-950 p-3.5 shadow-2xl space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <label
                    htmlFor={`${baseId}-link-fallback-input`}
                    className="text-xs font-semibold text-accent-200 truncate"
                  >
                    Copy scenario link (Ctrl+C / Cmd+C)
                  </label>
                  <button
                    type="button"
                    data-testid="sh-link-fallback-close"
                    aria-label="Close manual scenario link box"
                    onClick={closeLinkFallbackAndRestoreFocus}
                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-medium inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>
                <input
                  ref={linkFallbackInputRef}
                  id={`${baseId}-link-fallback-input`}
                  data-testid="sh-link-fallback-input"
                  type="text"
                  readOnly
                  spellCheck={false}
                  value={shareUrl}
                  aria-label="Canonical self-hosting scenario URL"
                  aria-describedby={`${baseId}-copy-caption`}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                />
              </div>
            )}
          </div>

          <p
            id={`${baseId}-copy-caption`}
            data-testid="sh-copy-caption"
            className="text-xs text-zinc-300 leading-relaxed min-h-[4rem] sm:min-h-[2.5rem]"
          >
            {copyCaptionText}
          </p>
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
