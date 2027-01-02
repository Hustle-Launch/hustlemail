/**
 * Pure-client, zero-network, zero-PII interactive Outbound Deliverability, Resend Sync &
 * HMAC Retry Simulator embedded on `/docs/deliverability#outbound-deliverability-simulator`.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   or `@/lib/resend-transition` runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly closed-enum buttons, one overlaid
 *   `<input type="text" readOnly spellCheck={false}>` scenario-link fallback,
 *   and one overlaid `<textarea readOnly spellCheck={false}>` Markdown-trace fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect` via
 *   `parseDeliverabilitySearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly closed RFC-2606 allowlist (`example.com`, `partner.example.org`, `client.example.org`,
 *   `vendor.example.org`, `bounced.example.net`, fallback `mail.hustlelaunch.com`).
 * - Full WAI-ARIA Scenario Tabs (`tablist`/`tab`/`tabpanel`, roving `tabIndex`, Left/Right/
 *   Home/End keyboard navigation + programmatic focus); `Reset` lives strictly outside `tablist`,
 *   and peak-intent conversion CTAs live strictly outside `tabpanel`.
 * - Guaranteed `0.0px` CLS across all 80 states (`5 scenarios × 4 domain states × 2 plans ×
 *   2 delivery modes`) and clipboard-denied fallback swaps: deterministic non-empty single-line
 *   envelope strip, 2-line step header + dedicated `<= 24`-char badge row + `<= 120`-char
 *   summaries inside reserved `min-h`, exact 16-line trace output inside outer non-scrolling
 *   `relative h-[24rem]` frame hosting overlaid scenario-link fallback (WCAG 2.4.11 `onBlur`
 *   auto-dismiss, Safari `mousedown` guard, `Escape` focus restore), `font-semibold` locked
 *   on all buttons, fixed-width action buttons on `md+`, and reserved `min-h-[4.5rem] sm:min-h-[2.75rem]`
 *   caption.
 * @module components/marketing/outbound-deliverability-simulator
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
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Info,
  Link2,
  RotateCcw,
  Send,
  ShieldAlert,
  Terminal,
  X,
} from "lucide-react";
import {
  DEFAULT_DELIVERABILITY_SELECTION,
  DELIVERABILITY_DOMAIN_STATE_OPTIONS,
  DELIVERABILITY_MODE_OPTIONS,
  DELIVERABILITY_PLAN_OPTIONS,
  DELIVERABILITY_SCENARIOS,
  DELIVERABILITY_SIMULATOR_ANCHOR_ID,
  DELIVERABILITY_SIMULATOR_CTAS,
  buildDeliverabilityShareUrl,
  evaluateDeliverabilityTrace,
  formatDeliverabilityMarkdown,
  formatDeliverabilityTraceOutput,
  getDeliverabilityScenario,
  parseDeliverabilitySearchParams,
  type DeliverabilityDomainStateId,
  type DeliverabilityModeId,
  type DeliverabilityPlanId,
  type DeliverabilityScenarioId,
  type DeliverabilitySelection,
  type DeliverabilityTraceTone,
} from "@/lib/deliverability-playbook";

export interface OutboundDeliverabilitySimulatorProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyStatus = "idle" | "copied" | "fallback";
type LastCopyAction = "trace" | "link" | "markdown" | null;

function isDefaultSelection(sel: DeliverabilitySelection): boolean {
  return (
    sel.scenarioId === DEFAULT_DELIVERABILITY_SELECTION.scenarioId &&
    sel.domainState === DEFAULT_DELIVERABILITY_SELECTION.domainState &&
    sel.planId === DEFAULT_DELIVERABILITY_SELECTION.planId &&
    sel.deliveryMode === DEFAULT_DELIVERABILITY_SELECTION.deliveryMode
  );
}

function getToneCardClass(tone: DeliverabilityTraceTone): string {
  switch (tone) {
    case "ok":
      return "border-emerald-400/70 bg-emerald-950/25";
    case "warning":
      return "border-amber-400/70 bg-amber-950/25";
    case "danger":
      return "border-rose-400/80 bg-rose-950/25";
    case "info":
      return "border-accent-400/70 bg-accent-950/25";
    default:
      return "border-zinc-500 bg-zinc-950/85";
  }
}

function getToneBadgeClass(tone: DeliverabilityTraceTone): string {
  switch (tone) {
    case "ok":
      return "bg-emerald-950/60 border border-emerald-400/70 text-emerald-200";
    case "warning":
      return "bg-amber-950/60 border border-amber-400/70 text-amber-200";
    case "danger":
      return "bg-rose-950/60 border border-rose-400/80 text-rose-200";
    case "info":
      return "bg-accent-950/60 border border-accent-400/70 text-accent-200";
    default:
      return "bg-zinc-900 border border-zinc-500 text-zinc-200";
  }
}

function getVerdictTextClass(tone: DeliverabilityTraceTone): string {
  switch (tone) {
    case "ok":
      return "text-emerald-300";
    case "warning":
      return "text-amber-300";
    case "danger":
      return "text-rose-300";
    case "info":
      return "text-accent-200";
    default:
      return "text-zinc-200";
  }
}

function ToneIcon({ tone }: { readonly tone: DeliverabilityTraceTone }) {
  if (tone === "ok") {
    return (
      <CheckCircle2
        className="w-3.5 h-3.5 text-emerald-300 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (tone === "warning") {
    return (
      <AlertTriangle
        className="w-3.5 h-3.5 text-amber-300 shrink-0"
        aria-hidden="true"
      />
    );
  }
  if (tone === "danger") {
    return (
      <ShieldAlert
        className="w-3.5 h-3.5 text-rose-300 shrink-0"
        aria-hidden="true"
      />
    );
  }
  return (
    <Info
      className="w-3.5 h-3.5 text-accent-300 shrink-0"
      aria-hidden="true"
    />
  );
}

export function OutboundDeliverabilitySimulator({
  id = DELIVERABILITY_SIMULATOR_ANCHOR_ID,
  headingLevel = "h2",
}: OutboundDeliverabilitySimulatorProps) {
  const baseId = useId();
  const [selection, setSelection] = useState<DeliverabilitySelection>(
    () => DEFAULT_DELIVERABILITY_SELECTION
  );
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  const [linkCopyStatus, setLinkCopyStatus] = useState<CopyStatus>("idle");
  const [markdownCopyStatus, setMarkdownCopyStatus] =
    useState<CopyStatus>("idle");
  const [lastCopyAction, setLastCopyAction] = useState<LastCopyAction>(null);
  const [announcement, setAnnouncement] = useState<string>("");
  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const markdownCopyTimerRef = useRef<number | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyMarkdownButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const markdownFallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseDeliverabilitySearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    const { scenarioId, domainState, planId, deliveryMode } = parsed;
    setSelection({ scenarioId, domainState, planId, deliveryMode });
  }, []);

  const trace = useMemo(
    () => evaluateDeliverabilityTrace(selection),
    [selection]
  );
  const traceOutput = useMemo(
    () => formatDeliverabilityTraceOutput(selection),
    [selection]
  );
  const shareUrl = useMemo(
    () => buildDeliverabilityShareUrl(selection),
    [selection]
  );
  const markdownTrace = useMemo(
    () => formatDeliverabilityMarkdown(selection),
    [selection]
  );
  const isAtDefault = useMemo(() => isDefaultSelection(selection), [selection]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
      if (markdownCopyTimerRef.current !== null) {
        window.clearTimeout(markdownCopyTimerRef.current);
      }
    };
  }, []);

  // Post-mount focus & select when entering Scenario Link clipboard-denied fallback
  useEffect(() => {
    if (linkCopyStatus === "fallback" && linkFallbackInputRef.current) {
      linkFallbackInputRef.current.focus({ preventScroll: true });
      linkFallbackInputRef.current.select();
    }
  }, [linkCopyStatus]);

  // Post-mount focus & select when entering Markdown trace clipboard-denied fallback
  useEffect(() => {
    if (
      markdownCopyStatus === "fallback" &&
      markdownFallbackTextareaRef.current
    ) {
      const el = markdownFallbackTextareaRef.current;
      el.focus({ preventScroll: true });
      el.select();
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
  }, [markdownCopyStatus]);

  const clearTraceCopyTimer = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  };

  const clearLinkCopyTimer = () => {
    if (linkCopyTimerRef.current !== null) {
      window.clearTimeout(linkCopyTimerRef.current);
      linkCopyTimerRef.current = null;
    }
  };

  const clearMarkdownCopyTimer = () => {
    if (markdownCopyTimerRef.current !== null) {
      window.clearTimeout(markdownCopyTimerRef.current);
      markdownCopyTimerRef.current = null;
    }
  };

  const clearCopyState = () => {
    clearTraceCopyTimer();
    clearLinkCopyTimer();
    clearMarkdownCopyTimer();
    setCopyStatus("idle");
    setLinkCopyStatus("idle");
    setMarkdownCopyStatus("idle");
    setLastCopyAction(null);
  };

  const applySelectionUpdate = (
    nextSelection: DeliverabilitySelection,
    changeNote: string
  ) => {
    clearCopyState();
    setSelection(nextSelection);
    const nextTrace = evaluateDeliverabilityTrace(nextSelection);
    setAnnouncement(
      `${changeNote} Sender: ${nextTrace.steps[0].badge}. Outcome: ${nextTrace.envelope.verdictLabel}.`
    );
  };

  const handleSelectScenario = (scenarioId: DeliverabilityScenarioId) => {
    if (scenarioId === selection.scenarioId) return;
    const scenario = getDeliverabilityScenario(scenarioId);
    applySelectionUpdate(
      { ...selection, scenarioId },
      `Loaded ${scenario?.shortLabel ?? scenarioId} scenario.`
    );
  };

  const handleScenarioKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const count = DELIVERABILITY_SCENARIOS.length;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % count;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = count - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const nextScenario = DELIVERABILITY_SCENARIOS[nextIndex];
    handleSelectScenario(nextScenario.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleSelectDomainState = (
    domainState: DeliverabilityDomainStateId
  ) => {
    if (domainState === selection.domainState) return;
    applySelectionUpdate(
      { ...selection, domainState },
      `Set domain verification state to ${domainState}.`
    );
  };

  const handleSelectPlan = (planId: DeliverabilityPlanId) => {
    if (planId === selection.planId) return;
    applySelectionUpdate(
      { ...selection, planId },
      `Set plan tier to ${planId}.`
    );
  };

  const handleSelectMode = (deliveryMode: DeliverabilityModeId) => {
    if (deliveryMode === selection.deliveryMode) return;
    applySelectionUpdate(
      { ...selection, deliveryMode },
      `Set delivery mode to ${deliveryMode}.`
    );
  };

  const handleReset = () => {
    if (isAtDefault) return;
    applySelectionUpdate(
      DEFAULT_DELIVERABILITY_SELECTION,
      "Reset simulator to Clean Send on Resend Verified Pro queued mode."
    );
  };

  const handleCopyTrace = async () => {
    clearTraceCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("trace");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(traceOutput);
        setCopyStatus("copied");
        setAnnouncement("Copied outbound deliverability trace summary.");
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          copyTimerRef.current = null;
        }, 2500);
        return;
      }
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the trace output manually."
      );
    } catch {
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the trace output manually."
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopyTimer();
    setCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("link");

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
          "Copied canonical deliverability scenario link to clipboard."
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

  const handleCopyMarkdown = async () => {
    clearMarkdownCopyTimer();
    setCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("markdown");

    if (
      markdownCopyStatus === "fallback" &&
      markdownFallbackTextareaRef.current
    ) {
      const el = markdownFallbackTextareaRef.current;
      el.focus({ preventScroll: true });
      el.select();
      el.scrollTop = 0;
      el.scrollLeft = 0;
      setAnnouncement(
        "Markdown trace selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(markdownTrace);
        setMarkdownCopyStatus("copied");
        setAnnouncement(
          `Copied Markdown outbound deliverability trace for ${trace.scenario.shortLabel}.`
        );
        markdownCopyTimerRef.current = window.setTimeout(() => {
          setMarkdownCopyStatus("idle");
          markdownCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown trace is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown trace is selected below—press Ctrl+C or Cmd+C, or Esc to close."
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
  // cleanly (without trapping focus or dismissing on OS window switches).
  const handleLinkFallbackBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && e.currentTarget.contains(nextFocused)) return;
    setLinkCopyStatus("idle");
  };

  // Prevent Safari/WebKit premature blur when clicking Close or label inside overlay.
  const handleLinkFallbackMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (
      e.target !== linkFallbackInputRef.current &&
      e.target !== markdownFallbackTextareaRef.current
    ) {
      e.preventDefault();
    }
  };

  const closeMarkdownFallbackAndRestoreFocus = () => {
    setMarkdownCopyStatus("idle");
    setAnnouncement("Closed manual copy box.");
    copyMarkdownButtonRef.current?.focus({ preventScroll: true });
  };

  const handleMarkdownFallbackKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeMarkdownFallbackAndRestoreFocus();
    }
  };

  // WCAG 2.4.11: auto-dismiss floating Markdown fallback when focus leaves container.
  const handleMarkdownFallbackBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (typeof document !== "undefined" && !document.hasFocus()) return;
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && e.currentTarget.contains(nextFocused)) return;
    setMarkdownCopyStatus("idle");
  };

  const handleMarkdownFallbackMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (
      e.target !== linkFallbackInputRef.current &&
      e.target !== markdownFallbackTextareaRef.current
    ) {
      e.preventDefault();
    }
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  // Fallback states take priority; all branches strictly <= 95 chars so min-h never shifts
  const copyCaptionText =
    markdownCopyStatus === "fallback"
      ? "Clipboard blocked. Markdown trace selected above—press Ctrl+C/Cmd+C, or Esc to close."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : lastCopyAction === "markdown" && markdownCopyStatus === "copied"
          ? "Copied Markdown trace (4-step verdict, 16-line trace, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical scenario link. Shares bounded deliverability state IDs only (zero PII)."
            : lastCopyAction === "trace" && copyStatus === "copied"
              ? "Copied 16-line RFC-2606 deliverability trace summary to clipboard."
              : copyStatus === "fallback"
                ? "Clipboard blocked. Click the trace box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown trace (4-step verdict, 16-line trace, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical scenario link. Shares bounded deliverability state IDs only (zero PII)."
                    : copyStatus === "copied"
                      ? "Copied 16-line RFC-2606 deliverability trace summary to clipboard."
                      : "Zero PII, zero network calls—copy shareable links, traces, or Markdown exports.";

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
            <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
            Interactive Outbound Deliverability Simulator
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Simulate sender promotion, bounces &amp; HMAC retries live
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Test 80 deterministic RFC 2606 states locally in your browser—zero
            network calls, zero browser storage, and zero free-text inputs so
            production domains or emails never leave your machine.
          </p>
        </div>

        {/* Control Deck */}
        <div className="space-y-4 min-w-0">
          {/* Row 1: WAI-ARIA Scenario Tabs (Reset stays strictly outside tablist) */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                1 · Delivery / Failure Scenario (RFC 2606)
              </p>
              <button
                type="button"
                data-testid="deliv-reset"
                aria-disabled={isAtDefault}
                onClick={handleReset}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  isAtDefault
                    ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                    : "border-zinc-500 bg-white/5 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
                }`}
              >
                <RotateCcw
                  className="w-3.5 h-3.5 shrink-0"
                  aria-hidden="true"
                />
                Reset
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Illustrative outbound delivery scenarios"
              className="grid grid-cols-2 lg:grid-cols-5 gap-2 min-w-0"
            >
              {DELIVERABILITY_SCENARIOS.map((item, index) => {
                const active = selection.scenarioId === item.id;
                const isFifth = index === DELIVERABILITY_SCENARIOS.length - 1;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${baseId}-tab-${item.id}`}
                    type="button"
                    role="tab"
                    data-testid={`deliv-scenario-${item.id}`}
                    aria-selected={active}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => handleSelectScenario(item.id)}
                    onKeyDown={(e) => handleScenarioKeyDown(e, index)}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      isFifth ? "col-span-2 lg:col-span-1" : ""
                    } ${
                      active
                        ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                    }`}
                  >
                    <span className="block text-xs sm:text-sm font-semibold leading-snug truncate">
                      {item.shortLabel}
                    </span>
                    <span
                      className={`block text-[11px] font-semibold mt-0.5 truncate ${
                        active ? "text-accent-100" : "text-zinc-400"
                      }`}
                    >
                      {item.tabSublabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Full-width Domain DNS & Resend Sync State (4 options -> 2x2 mobile, 4-col sm+) */}
          <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              2 · Domain Verification &amp; Resend Sync State
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
              {DELIVERABILITY_DOMAIN_STATE_OPTIONS.map((opt) => {
                const active = selection.domainState === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`deliv-domain-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => handleSelectDomainState(opt.id)}
                    className={`min-h-[52px] px-2.5 py-2 rounded-xl border text-left sm:text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      active
                        ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                    }`}
                  >
                    <span className="block text-xs font-semibold leading-snug truncate">
                      {opt.label}
                    </span>
                    <span
                      className={`block font-mono text-[11px] font-semibold mt-0.5 truncate ${
                        active ? "text-accent-100" : "text-zinc-400"
                      }`}
                    >
                      {opt.sublabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Row 3: Plan Tier + Delivery Mode side-by-side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                3 · Workspace Plan Tier
              </legend>
              <div className="grid grid-cols-2 gap-2 min-w-0">
                {DELIVERABILITY_PLAN_OPTIONS.map((opt) => {
                  const active = selection.planId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`deliv-plan-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectPlan(opt.id)}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block text-xs font-semibold leading-snug truncate">
                        {opt.label}
                      </span>
                      <span
                        className={`block font-mono text-[11px] font-semibold mt-0.5 truncate ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {opt.sublabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                4 · Outbound Delivery Mode
              </legend>
              <div className="grid grid-cols-2 gap-2 min-w-0">
                {DELIVERABILITY_MODE_OPTIONS.map((opt) => {
                  const active = selection.deliveryMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`deliv-mode-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectMode(opt.id)}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block text-xs font-semibold leading-snug truncate">
                        {opt.label}
                      </span>
                      <span
                        className={`block font-mono text-[11px] font-semibold mt-0.5 truncate ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {opt.sublabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>

        {/* Active Scenario Tabpanel */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${trace.scenario.id}`}
          className="space-y-5 min-w-0"
        >
          {/* Deterministic Single-Line Envelope & Verdict Strip (0.0px CLS) */}
          <div
            data-testid="deliv-envelope"
            className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Effective From
              </p>
              <p className="text-xs font-mono text-zinc-100 truncate">
                {trace.envelope.fromLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Server-Locked Reply-To
              </p>
              <p className="text-xs font-mono text-accent-200 truncate">
                {trace.envelope.replyToLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Token / Idempotency
              </p>
              <p className="text-xs font-mono text-zinc-200 truncate">
                {trace.envelope.tokenOrKeyLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Outcome Verdict
              </p>
              <p
                className={`text-xs font-mono font-semibold truncate inline-flex items-center gap-1.5 max-w-full ${getVerdictTextClass(
                  trace.verdictTone
                )}`}
              >
                <ToneIcon tone={trace.verdictTone} />
                <span className="truncate">{trace.envelope.verdictLabel}</span>
              </p>
            </div>
          </div>

          {/* 4-Step Deterministic Evaluation Trace Grid (reserved min-h -> 0.0px CLS) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
            {trace.steps.map((step) => (
              <div
                key={step.id}
                data-testid={`deliv-step-${step.id}`}
                className={`rounded-xl border p-4 min-h-[12.5rem] md:min-h-[13.5rem] lg:min-h-[11.5rem] flex flex-col gap-2.5 min-w-0 ${getToneCardClass(
                  step.tone
                )}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                  {step.stepTitle}
                </p>
                <div className="min-w-0">
                  <span
                    data-testid={`deliv-badge-${step.id}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider whitespace-nowrap ${getToneBadgeClass(
                      step.tone
                    )}`}
                  >
                    <ToneIcon tone={step.tone} />
                    {step.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed break-words">
                  {step.summary}
                </p>
              </div>
            ))}
          </div>

          {/* Exact 16-Line Trace & Header Inspector (outer non-scrolling relative h-[24rem], inner overflow-auto -> 0.0px CLS) */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  outbound-trace.txt (example.com · 16 lines)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0 min-w-0">
                <button
                  ref={copyLinkButtonRef}
                  type="button"
                  data-testid="deliv-copy-link"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[172px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-zinc-900/90 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {linkCopyStatus === "copied" ? (
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Link2
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    key={linkCopyStatus}
                    className="inline-block w-[126px] text-center"
                  >
                    {linkCopyStatus === "copied"
                      ? "Copied link!"
                      : linkCopyStatus === "fallback"
                        ? "Select link"
                        : "Copy scenario link"}
                  </span>
                </button>
                <button
                  ref={copyMarkdownButtonRef}
                  type="button"
                  data-testid="deliv-copy-markdown"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[180px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-zinc-900/90 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {markdownCopyStatus === "copied" ? (
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileText
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    key={markdownCopyStatus}
                    className="inline-block w-[134px] text-center"
                  >
                    {markdownCopyStatus === "copied"
                      ? "Copied Markdown!"
                      : markdownCopyStatus === "fallback"
                        ? "Select Markdown"
                        : "Copy Markdown trace"}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="deliv-copy-trace"
                  onClick={handleCopyTrace}
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[148px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {copyStatus === "copied" ? (
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <Copy
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    key={copyStatus}
                    className="inline-block w-[100px] text-center"
                  >
                    {copyStatus === "copied"
                      ? "Copied!"
                      : copyStatus === "fallback"
                        ? "Select to copy"
                        : "Copy trace"}
                  </span>
                </button>
              </div>
            </div>

            <div
              data-testid="deliv-trace-frame"
              className="relative h-[24rem] w-full min-w-0"
            >
              <div
                role="region"
                aria-label="Simulated outbound deliverability trace and header summary"
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-black/80 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0 ${
                  linkCopyStatus === "fallback" ||
                  markdownCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="deliv-trace-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{traceOutput}</code>
                </pre>
              </div>

              {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {linkCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy deliverability scenario link"
                  data-testid="deliv-link-fallback"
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
                      data-testid="deliv-link-fallback-close"
                      aria-label="Close manual scenario link box"
                      onClick={closeLinkFallbackAndRestoreFocus}
                      className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>Close</span>
                    </button>
                  </div>
                  <input
                    ref={linkFallbackInputRef}
                    id={`${baseId}-link-fallback-input`}
                    data-testid="deliv-link-fallback-input"
                    type="text"
                    readOnly
                    spellCheck={false}
                    value={shareUrl}
                    aria-label="Canonical deliverability simulator scenario URL"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}

              {/* Tier-3 Markdown trace clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {markdownCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy deliverability Markdown trace"
                  data-testid="deliv-markdown-fallback"
                  onKeyDown={handleMarkdownFallbackKeyDown}
                  onBlur={handleMarkdownFallbackBlur}
                  onMouseDown={handleMarkdownFallbackMouseDown}
                  className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4 z-20 rounded-xl border border-accent-400 bg-zinc-950 p-3.5 shadow-2xl space-y-2.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <label
                      htmlFor={`${baseId}-markdown-fallback-textarea`}
                      className="text-xs font-semibold text-accent-200 truncate"
                    >
                      Copy Markdown trace (Ctrl+C / Cmd+C)
                    </label>
                    <button
                      type="button"
                      data-testid="deliv-markdown-fallback-close"
                      aria-label="Close manual Markdown trace box"
                      onClick={closeMarkdownFallbackAndRestoreFocus}
                      className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                      <span>Close</span>
                    </button>
                  </div>
                  <textarea
                    ref={markdownFallbackTextareaRef}
                    id={`${baseId}-markdown-fallback-textarea`}
                    data-testid="deliv-markdown-fallback-textarea"
                    readOnly
                    spellCheck={false}
                    rows={6}
                    value={markdownTrace}
                    aria-label="Canonical deliverability simulator Markdown trace"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="block w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black [color-scheme:dark] font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}
            </div>

            <p
              id={`${baseId}-copy-caption`}
              data-testid="deliv-copy-caption"
              className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
            >
              {copyCaptionText}
            </p>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Full untruncated headers, HMAC wire shapes, and retry fences are
              mirrored above for RFC 2606{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                example.com
              </code>
              . Production signing keys (
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                SENT_RECEIPT_SECRET
              </code>{" "}
              or{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                RESEND_API_KEY
              </code>
              ) stay strictly server-side and are never returned to the browser.
            </p>
          </div>
        </div>

        {/* Inline Peak-Intent Conversion Strip (strictly outside role="tabpanel") */}
        <div className="pt-4 border-t border-zinc-500 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Ship fail-closed Resend custom-domain sending, bounce suppression,
            and idempotent retries without per-seat mailbox fees.
          </p>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 shrink-0">
            {DELIVERABILITY_SIMULATOR_CTAS.map((cta, index) => (
              <a
                key={cta.href}
                href={cta.href}
                {...(cta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  index === 0
                    ? "border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white"
                    : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                }`}
              >
                {cta.label}
                {index === 0 && (
                  <ArrowRight
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </a>
            ))}
          </div>
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
