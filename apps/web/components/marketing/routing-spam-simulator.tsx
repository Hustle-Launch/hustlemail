/**
 * Pure-client, zero-network, zero-PII interactive Spam, Routing & Pro Inbox Rule
 * Simulator embedded on `/docs/spam-and-routing#simulator`.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, or `@/lib/pro-gate` runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly closed-enum buttons, one overlaid
 *   `<input type="text" readOnly spellCheck={false}>` scenario-link fallback,
 *   and one overlaid `<textarea readOnly spellCheck={false}>` Markdown-trace fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect`
 *   via `parseSpamRoutingSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly closed RFC-2606 allowlist (`example.com`, `example.org`, `example.net`).
 * - Full WAI-ARIA Scenario Tabs (`tablist`/`tab`/`tabpanel`, roving `tabIndex`, Left/Right/
 *   Home/End keyboard navigation + programmatic focus); `Reset` lives strictly outside `tablist`,
 *   and peak-intent conversion CTAs live strictly outside `tabpanel`.
 * - Guaranteed `0.0px` CLS across all 540 states (`5 scenarios × 4 spam modes × 3 list overrides ×
 *   3 largeFileStrategies × 3 storageProviders`): deterministic single-line envelope fields,
 *   2-line step header + dedicated badge row with `<= 120`-char summaries and reserved `min-h`,
 *   exact 31-line `mail.config.ts` output in a locked non-scrolling outer `relative h-[42rem]`
 *   frame wrapping inner `overflow-auto` region hosting overlaid scenario-link fallback with
 *   WCAG 2.4.11 `onBlur` auto-dismiss & Safari `mousedown` guard, `font-semibold` locked on
 *   all buttons, and fixed-width Copy buttons (`md:w-[180px]` / `md:w-[144px]`).
 * @module components/marketing/routing-spam-simulator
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
  ShieldAlert,
  SlidersHorizontal,
  Terminal,
  X,
} from "lucide-react";
import {
  DEFAULT_SIMULATOR_SELECTION,
  SIMULATOR_LARGE_FILE_STRATEGY_OPTIONS,
  SIMULATOR_LIST_OVERRIDE_OPTIONS,
  SIMULATOR_SCENARIOS,
  SIMULATOR_SPAM_MODE_OPTIONS,
  SIMULATOR_STORAGE_PROVIDER_OPTIONS,
  SPAM_ROUTING_SIMULATOR_ANCHOR_ID,
  SPAM_ROUTING_SIMULATOR_CTAS,
  buildSpamRoutingShareUrl,
  evaluateSimulatorTrace,
  formatSimulatorMailConfigTs,
  formatSpamRoutingMarkdown,
  getSimulatorScenario,
  parseSpamRoutingSearchParams,
  type SimulatorLargeFileStrategy,
  type SimulatorListOverride,
  type SimulatorScenarioId,
  type SimulatorSelection,
  type SimulatorSpamModeId,
  type SimulatorStorageProvider,
  type TraceTone,
} from "@/lib/spam-routing-playbook";

export interface RoutingSpamSimulatorProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyStatus = "idle" | "copied" | "fallback";
type LastCopyAction = "config" | "link" | "markdown" | null;

function isDefaultSelection(sel: SimulatorSelection): boolean {
  return (
    sel.scenarioId === DEFAULT_SIMULATOR_SELECTION.scenarioId &&
    sel.spamMode === DEFAULT_SIMULATOR_SELECTION.spamMode &&
    sel.listOverride === DEFAULT_SIMULATOR_SELECTION.listOverride &&
    sel.largeFileStrategy === DEFAULT_SIMULATOR_SELECTION.largeFileStrategy &&
    sel.storageProvider === DEFAULT_SIMULATOR_SELECTION.storageProvider
  );
}

function getToneCardClass(tone: TraceTone): string {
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

function getToneBadgeClass(tone: TraceTone): string {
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

function ToneIcon({ tone }: { readonly tone: TraceTone }) {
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
    <Info className="w-3.5 h-3.5 text-accent-300 shrink-0" aria-hidden="true" />
  );
}

export function RoutingSpamSimulator({
  id = SPAM_ROUTING_SIMULATOR_ANCHOR_ID,
  headingLevel = "h2",
}: RoutingSpamSimulatorProps) {
  const baseId = useId();
  const [selection, setSelection] = useState<SimulatorSelection>(
    () => DEFAULT_SIMULATOR_SELECTION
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyMarkdownButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const markdownFallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseSpamRoutingSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setSelection({
      scenarioId: parsed.scenarioId,
      spamMode: parsed.spamMode,
      listOverride: parsed.listOverride,
      largeFileStrategy: parsed.largeFileStrategy,
      storageProvider: parsed.storageProvider,
    });
  }, []);

  const trace = useMemo(() => evaluateSimulatorTrace(selection), [selection]);
  const snippet = useMemo(
    () => formatSimulatorMailConfigTs(selection),
    [selection]
  );
  const shareUrl = useMemo(
    () => buildSpamRoutingShareUrl(selection),
    [selection]
  );
  const markdownTrace = useMemo(
    () => formatSpamRoutingMarkdown(selection),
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

  const clearConfigCopyTimer = () => {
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
    clearConfigCopyTimer();
    clearLinkCopyTimer();
    clearMarkdownCopyTimer();
    setCopyStatus("idle");
    setLinkCopyStatus("idle");
    setMarkdownCopyStatus("idle");
    setLastCopyAction(null);
  };

  const applySelectionUpdate = (
    nextSelection: SimulatorSelection,
    changeNote: string
  ) => {
    clearCopyState();
    setSelection(nextSelection);
    const nextTrace = evaluateSimulatorTrace(nextSelection);
    setAnnouncement(
      `${changeNote} Spam: ${nextTrace.steps[0].badge}. Rules: ${nextTrace.steps[3].badge}.`
    );
  };

  const handleSelectScenario = (scenarioId: SimulatorScenarioId) => {
    if (scenarioId === selection.scenarioId) return;
    const scenario = getSimulatorScenario(scenarioId);
    applySelectionUpdate(
      { ...selection, scenarioId },
      `Loaded ${scenario?.shortLabel ?? scenarioId} scenario.`
    );
  };

  const handleScenarioKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const count = SIMULATOR_SCENARIOS.length;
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
    const nextScenario = SIMULATOR_SCENARIOS[nextIndex];
    handleSelectScenario(nextScenario.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleSelectSpamMode = (spamMode: SimulatorSpamModeId) => {
    if (spamMode === selection.spamMode) return;
    applySelectionUpdate(
      { ...selection, spamMode },
      `Set spam mode to ${spamMode}.`
    );
  };

  const handleSelectListOverride = (listOverride: SimulatorListOverride) => {
    if (listOverride === selection.listOverride) return;
    applySelectionUpdate(
      { ...selection, listOverride },
      `Set sender list override to ${listOverride}.`
    );
  };

  const handleSelectStrategy = (
    largeFileStrategy: SimulatorLargeFileStrategy
  ) => {
    if (largeFileStrategy === selection.largeFileStrategy) return;
    applySelectionUpdate(
      { ...selection, largeFileStrategy },
      `Set large-file strategy to ${largeFileStrategy}.`
    );
  };

  const handleSelectStorage = (storageProvider: SimulatorStorageProvider) => {
    if (storageProvider === selection.storageProvider) return;
    applySelectionUpdate(
      { ...selection, storageProvider },
      `Set attachment storageProvider to ${storageProvider}.`
    );
  };

  const handleReset = () => {
    if (isAtDefault) return;
    applySelectionUpdate(
      DEFAULT_SIMULATOR_SELECTION,
      "Reset simulator to default VIP Invoice and balanced 0.70 policy."
    );
  };

  const handleCopySnippet = async () => {
    clearConfigCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("config");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(snippet);
        setCopyStatus("copied");
        setAnnouncement("Copied validated mail.config.ts snippet.");
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          copyTimerRef.current = null;
        }, 2500);
        return;
      }
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
      );
    } catch {
      setCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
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
          "Copied canonical spam and routing scenario link to clipboard."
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
          `Copied Markdown spam and routing trace for ${trace.scenario.shortLabel}.`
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
          ? "Copied Markdown trace (4-step verdict, mail.config.ts, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical spam & routing scenario link. Shares allowlisted preset IDs only."
            : lastCopyAction === "config" && copyStatus === "copied"
              ? "Copied Zod-validated 31-line RFC-2606 mail.config.ts snippet to clipboard."
              : copyStatus === "fallback"
                ? "Clipboard blocked. Click the config box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown trace (4-step verdict, mail.config.ts, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical spam & routing scenario link. Shares allowlisted preset IDs only."
                    : copyStatus === "copied"
                      ? "Copied Zod-validated 31-line RFC-2606 mail.config.ts snippet to clipboard."
                      : "Zero PII, zero network calls—copy shareable links, configs, or Markdown traces.";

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
            <SlidersHorizontal
              className="w-4 h-4 shrink-0"
              aria-hidden="true"
            />
            Interactive Spam, Routing &amp; Rule Simulator
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Trace spam thresholds, routes, attachments &amp; Pro rules live
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Test 5 synthetic RFC 2606 inbound messages locally in your browser.
            Zero network calls, zero browser storage, and zero free-text inputs
            so customer data never touches the page.
          </p>
        </div>

        {/* Control Deck */}
        <div className="space-y-4 min-w-0">
          {/* Row 1: WAI-ARIA Scenario Tabs (Reset stays strictly outside tablist) */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                1 · Synthetic RFC 2606 Inbound Scenario
              </p>
              <button
                type="button"
                data-testid="sim-reset"
                aria-disabled={isAtDefault}
                onClick={handleReset}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  isAtDefault
                    ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                    : "border-zinc-500 bg-white/5 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Reset
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Illustrative inbound email scenarios"
              className="grid grid-cols-2 lg:grid-cols-5 gap-2 min-w-0"
            >
              {SIMULATOR_SCENARIOS.map((item, index) => {
                const active = selection.scenarioId === item.id;
                const isFifth = index === SIMULATOR_SCENARIOS.length - 1;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${baseId}-tab-${item.id}`}
                    type="button"
                    role="tab"
                    data-testid={`sim-scenario-${item.id}`}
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

          {/* Row 2: Spam Threshold/Mode + Sender List Precedence */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                2 · Spam Threshold / AI Mode
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
                {SIMULATOR_SPAM_MODE_OPTIONS.map((opt) => {
                  const active = selection.spamMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sim-spam-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectSpamMode(opt.id)}
                      className={`min-h-[52px] px-2 py-1.5 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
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
                        {opt.valueLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                3 · Sender Allowlist / Blocklist Override
              </legend>
              <div className="grid grid-cols-3 gap-2 min-w-0">
                {SIMULATOR_LIST_OVERRIDE_OPTIONS.map((opt) => {
                  const active = selection.listOverride === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sim-list-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectListOverride(opt.id)}
                      className={`min-h-[52px] px-1.5 py-2 rounded-xl border text-xs font-semibold text-center whitespace-nowrap transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Row 3: Attachment Strategy + Storage Provider (always mounted for 0.0px CLS) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                4 · Large-File Strategy (&gt; 10 MB Config)
              </legend>
              <div className="grid grid-cols-3 gap-2 min-w-0">
                {SIMULATOR_LARGE_FILE_STRATEGY_OPTIONS.map((opt) => {
                  const active = selection.largeFileStrategy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sim-strategy-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectStrategy(opt.id)}
                      className={`min-h-[44px] px-1.5 py-2 rounded-xl border text-xs font-semibold text-center whitespace-nowrap transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                5 · Attachment Storage Provider
              </legend>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)_minmax(0,1.28fr)] sm:grid-cols-3 gap-2 min-w-0">
                {SIMULATOR_STORAGE_PROVIDER_OPTIONS.map((opt) => {
                  const active = selection.storageProvider === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sim-storage-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectStorage(opt.id)}
                      className={`min-h-[44px] px-2 py-2 rounded-xl border text-xs font-semibold text-center whitespace-nowrap transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      {opt.label}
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
          {/* Deterministic Single-Line Scenario Envelope Strip (0.0px CLS) */}
          <div
            data-testid="sim-envelope"
            className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 min-w-0"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                From
              </p>
              <p className="text-xs font-mono text-zinc-100 truncate">
                {trace.scenario.fromAddress}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                To
              </p>
              <p className="text-xs font-mono text-accent-200 truncate">
                {trace.scenario.toAddress}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Subject
              </p>
              <p className="text-xs text-zinc-200 truncate">
                {trace.scenario.subject}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Attachment
              </p>
              <p className="text-xs font-mono text-zinc-200 truncate">
                {trace.scenario.attachment
                  ? `${trace.scenario.attachment.filename} (${trace.scenario.attachment.sizeLabel})`
                  : "None (0 KB)"}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Synthetic AI Score
              </p>
              <p className="text-xs font-mono text-zinc-100 truncate">
                {trace.scenario.syntheticSpamScore.toFixed(2)} / 1.00
              </p>
            </div>
          </div>

          {/* 4-Step Deterministic Evaluation Trace Grid (2-line header + reserved min-h -> 0.0px CLS) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
            {trace.steps.map((step) => (
              <div
                key={step.id}
                data-testid={`sim-step-${step.id}`}
                className={`rounded-xl border p-4 min-h-[12.5rem] sm:min-h-[11.5rem] lg:min-h-[10.5rem] flex flex-col gap-2.5 min-w-0 ${getToneCardClass(
                  step.tone
                )}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                  {step.stepTitle}
                </p>
                <div className="min-w-0">
                  <span
                    data-testid={`sim-badge-${step.id}`}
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

          {/* Exact 31-Line Validated mail.config.ts Snippet (outer non-scrolling relative h-[42rem], inner overflow-auto -> 0.0px CLS) */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  mail.config.ts (example.com · Zod-validated)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0 min-w-0">
                <button
                  ref={copyLinkButtonRef}
                  type="button"
                  data-testid="sr-copy-link"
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
                  data-testid="sr-copy-markdown"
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
                  data-testid="sim-copy-config"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[136px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                    className="inline-block w-[92px] text-center"
                  >
                    {copyStatus === "copied"
                      ? "Copied!"
                      : copyStatus === "fallback"
                        ? "Select to copy"
                        : "Copy config"}
                  </span>
                </button>
              </div>
            </div>

            <div
              data-testid="sr-config-frame"
              className="relative h-[42rem] w-full min-w-0"
            >
              <div
                role="region"
                aria-label="Generated mail.config.ts configuration snippet"
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-black/80 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0 ${
                  linkCopyStatus === "fallback" ||
                  markdownCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="sim-config-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{snippet}</code>
                </pre>
              </div>

              {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {linkCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy spam and routing scenario link"
                  data-testid="sr-link-fallback"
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
                      data-testid="sr-link-fallback-close"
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
                    data-testid="sr-link-fallback-input"
                    type="text"
                    readOnly
                    spellCheck={false}
                    value={shareUrl}
                    aria-label="Canonical spam and routing simulator scenario URL"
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
                  aria-label="Manual copy spam and routing Markdown trace"
                  data-testid="sr-markdown-fallback"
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
                      data-testid="sr-markdown-fallback-close"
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
                    data-testid="sr-markdown-fallback-textarea"
                    readOnly
                    spellCheck={false}
                    rows={6}
                    value={markdownTrace}
                    aria-label="Canonical spam and routing simulator Markdown trace"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="block w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black [color-scheme:dark] font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}
            </div>

            <p
              id={`${baseId}-copy-caption`}
              data-testid="sr-copy-caption"
              className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
            >
              {copyCaptionText}
            </p>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Note:{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                mail.config.ts
              </code>{" "}
              defines declarative domain boxes, routes, spam config, and
              attachment policy (never include API keys—supply{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                RESEND_API_KEY
              </code>{" "}
              and{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                OPENROUTER_API_KEY
              </code>{" "}
              via environment variables). Mailbox{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                inboxRules
              </code>{" "}
              live separately in Convex and are Pro-gated in hosted Web Mail.
            </p>
          </div>
        </div>

        {/* Inline Peak-Intent Conversion Strip (strictly outside role="tabpanel") */}
        <div className="pt-4 border-t border-zinc-500 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Ready to deploy custom-domain mailboxes, spam filtering, and Pro
            inbox automation without per-seat fees?
          </p>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 shrink-0">
            {SPAM_ROUTING_SIMULATOR_CTAS.map((cta, index) => (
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
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </a>
            ))}
          </div>
        </div>

        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
        >
          {announcement}
        </p>
      </div>
    </section>
  );
}
