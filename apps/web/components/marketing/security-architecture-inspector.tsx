/**
 * Pure-client, zero-network, zero-PII interactive Security & Webhook Verification Inspector
 * embedded on `/docs/security#security-architecture-inspector`.
 *
 * Security, Accessibility, Telemetry & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, or `@/lib/convex-api` runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly closed-enum buttons, one overlaid
 *   `<input type="text" readOnly spellCheck={false}>` scenario-link fallback,
 *   and one overlaid `<textarea readOnly spellCheck={false}>` Markdown-brief fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect`
 *   via `parseSecurityInspectorSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly closed RFC-2606 allowlist (`example.com`, `ops.example.com`).
 * - Closed-allowlist zero-PII client telemetry (`data-analytics-event`, `data-analytics-surface`,
 *   and SSR-safe `CustomEvent("hustlemail:analytics")`).
 * - Full WAI-ARIA Scenario Tabs (`tablist`/`tab`/`tabpanel`, roving `tabIndex`, Left/Right/
 *   Home/End keyboard navigation + programmatic focus); `Reset` stays strictly outside `tablist`,
 *   and peak-intent conversion CTAs stay strictly outside `tabpanel`.
 * - Guaranteed `0.0000` CLS across all 90 states (`5 scenarios × 2 domains × 3 roles × 3 postures`):
 *   deterministic single-line summary strip, reserved `min-h` gate cards (`<= 24`-char badges,
 *   `<= 110`-char summaries), exact 16-line trace in locked non-scrolling outer `relative h-[24rem]`
 *   frame wrapping inner `overflow-auto` region (WCAG 1.4.4 200% zoom safe) hosting overlaid
 *   scenario-link fallback with WCAG 2.4.11 `onBlur` auto-dismiss & Safari `mousedown` guard,
 *   locked `font-semibold` on all buttons, and fixed-width Copy buttons.
 * @module components/marketing/security-architecture-inspector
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
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import {
  DEFAULT_SECURITY_SELECTION,
  SECURITY_DOMAIN_OPTIONS,
  SECURITY_INSPECTOR_ANCHOR_ID,
  SECURITY_INSPECTOR_CTAS,
  SECURITY_POSTURE_OPTIONS,
  SECURITY_ROLE_OPTIONS,
  SECURITY_SCENARIOS,
  buildSecurityInspectorShareUrl,
  buildSecurityTelemetryAttributes,
  emitSecurityTelemetryEvent,
  evaluateSecurityInspection,
  formatSecurityInspectionMarkdown,
  formatSecurityTraceOutput,
  getSecurityScenario,
  parseSecurityInspectorSearchParams,
  type SecurityDomainId,
  type SecurityInspectionSelection,
  type SecurityPostureId,
  type SecurityRoleId,
  type SecurityScenarioId,
  type SecurityTraceTone,
} from "@/lib/security-playbook";

export interface SecurityArchitectureInspectorProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyStatus = "idle" | "copied" | "fallback";
type LastCopyAction = "trace" | "link" | "markdown" | null;

const INSPECTOR_SURFACE = "docs_security_inspector" as const;

function isDefaultSelection(sel: SecurityInspectionSelection): boolean {
  return (
    sel.scenarioId === DEFAULT_SECURITY_SELECTION.scenarioId &&
    sel.domainId === DEFAULT_SECURITY_SELECTION.domainId &&
    sel.roleId === DEFAULT_SECURITY_SELECTION.roleId &&
    sel.postureId === DEFAULT_SECURITY_SELECTION.postureId
  );
}

function getToneCardClass(tone: SecurityTraceTone): string {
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

function getToneBadgeClass(tone: SecurityTraceTone): string {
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

function getVerdictTextClass(tone: SecurityTraceTone): string {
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

function ToneIcon({ tone }: { readonly tone: SecurityTraceTone }) {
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

export function SecurityArchitectureInspector({
  id = SECURITY_INSPECTOR_ANCHOR_ID,
  headingLevel = "h2",
}: SecurityArchitectureInspectorProps) {
  const baseId = useId();
  const [selection, setSelection] = useState<SecurityInspectionSelection>(
    () => DEFAULT_SECURITY_SELECTION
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
    const parsed = parseSecurityInspectorSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setSelection({
      scenarioId: parsed.scenarioId,
      domainId: parsed.domainId,
      roleId: parsed.roleId,
      postureId: parsed.postureId,
    });
  }, []);

  const trace = useMemo(
    () => evaluateSecurityInspection(selection),
    [selection]
  );
  const traceOutput = useMemo(
    () => formatSecurityTraceOutput(selection),
    [selection]
  );
  const shareUrl = useMemo(
    () => buildSecurityInspectorShareUrl(selection),
    [selection]
  );
  const markdownBrief = useMemo(
    () => formatSecurityInspectionMarkdown(selection),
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

  // Post-mount focus & select when entering Markdown brief clipboard-denied fallback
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
    nextSelection: SecurityInspectionSelection,
    changeNote: string
  ) => {
    clearCopyState();
    setSelection(nextSelection);
    const nextTrace = evaluateSecurityInspection(nextSelection);
    setAnnouncement(
      `${changeNote} Webhook: ${nextTrace.steps[0].badge}. Verdict: ${nextTrace.summary.verdictLabel}.`
    );
  };

  const handleSelectScenario = (scenarioId: SecurityScenarioId) => {
    if (scenarioId === selection.scenarioId) return;
    const scenario = getSecurityScenario(scenarioId);
    emitSecurityTelemetryEvent({
      event: "security_scenario_selected",
      surface: INSPECTOR_SURFACE,
    });
    applySelectionUpdate(
      { ...selection, scenarioId },
      `Loaded ${scenario?.shortLabel ?? scenarioId} probe.`
    );
  };

  const handleScenarioKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const count = SECURITY_SCENARIOS.length;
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
    const nextScenario = SECURITY_SCENARIOS[nextIndex];
    handleSelectScenario(nextScenario.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleSelectDomain = (domainId: SecurityDomainId) => {
    if (domainId === selection.domainId) return;
    emitSecurityTelemetryEvent({
      event: "security_domain_changed",
      surface: INSPECTOR_SURFACE,
    });
    applySelectionUpdate(
      { ...selection, domainId },
      `Switched tenant domain fixture to ${domainId}.`
    );
  };

  const handleSelectRole = (roleId: SecurityRoleId) => {
    if (roleId === selection.roleId) return;
    emitSecurityTelemetryEvent({
      event: "security_role_changed",
      surface: INSPECTOR_SURFACE,
    });
    applySelectionUpdate(
      { ...selection, roleId },
      `Set caller RBAC role to ${roleId}.`
    );
  };

  const handleSelectPosture = (postureId: SecurityPostureId) => {
    if (postureId === selection.postureId) return;
    emitSecurityTelemetryEvent({
      event: "security_posture_changed",
      surface: INSPECTOR_SURFACE,
    });
    applySelectionUpdate(
      { ...selection, postureId },
      `Set key and DNS posture to ${postureId}.`
    );
  };

  const handleReset = () => {
    if (isAtDefault) return;
    emitSecurityTelemetryEvent({
      event: "security_inspector_reset",
      surface: INSPECTOR_SURFACE,
    });
    applySelectionUpdate(
      DEFAULT_SECURITY_SELECTION,
      "Reset inspector to Clean Verified on example.com owner primary-active posture."
    );
  };

  const handleCopyTrace = async () => {
    clearTraceCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("trace");
    emitSecurityTelemetryEvent({
      event: "security_trace_copied",
      surface: INSPECTOR_SURFACE,
    });
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(traceOutput);
        setCopyStatus("copied");
        setAnnouncement("Copied 16-line security verification trace.");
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
    emitSecurityTelemetryEvent({
      event: "security_link_copied",
      surface: INSPECTOR_SURFACE,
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
          "Copied canonical security scenario link to clipboard."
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
    emitSecurityTelemetryEvent({
      event: "security_markdown_copied",
      surface: INSPECTOR_SURFACE,
    });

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
        "Markdown security brief selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(markdownBrief);
        setMarkdownCopyStatus("copied");
        setAnnouncement(
          `Copied Markdown security brief for ${trace.scenario.shortLabel} (${trace.domain.id}).`
        );
        markdownCopyTimerRef.current = window.setTimeout(() => {
          setMarkdownCopyStatus("idle");
          markdownCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown security brief is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown security brief is selected below—press Ctrl+C or Cmd+C, or Esc to close."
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

  const handleCtaClick = () => {
    emitSecurityTelemetryEvent({
      event: "security_cta_clicked",
      surface: INSPECTOR_SURFACE,
    });
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  // Fallback states take priority; all branches strictly <= 95 chars so min-h never shifts
  const copyCaptionText =
    markdownCopyStatus === "fallback"
      ? "Clipboard blocked. Markdown brief selected above—press Ctrl+C/Cmd+C, or Esc to close."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : lastCopyAction === "markdown" && markdownCopyStatus === "copied"
          ? "Copied Markdown security brief (4-gate verdict, 16-line trace, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical security scenario link. Shares allowlisted probe IDs only (zero PII)."
            : lastCopyAction === "trace" && copyStatus === "copied"
              ? "Copied 16-line RFC-2606 security boundary trace summary to clipboard."
              : copyStatus === "fallback"
                ? "Clipboard blocked. Click the trace box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown security brief (4-gate verdict, 16-line trace, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical security scenario link. Shares allowlisted probe IDs only (zero PII)."
                    : copyStatus === "copied"
                      ? "Copied 16-line RFC-2606 security boundary trace summary to clipboard."
                      : "Zero PII, zero network calls—copy shareable links, traces, or Markdown briefs.";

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
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            Interactive Security &amp; Webhook Verification Inspector
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Inspect Svix webhooks, DKIM vault &amp; tenant isolation live
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Test 90 deterministic RFC 2606 states locally in your browser—zero
            network requests, zero browser storage, and zero free-text inputs so
            real secrets, domains, or headers never leave your machine.
          </p>
        </div>

        {/* Control Deck */}
        <div className="space-y-4 min-w-0">
          {/* Row 1: WAI-ARIA Scenario Tabs (Reset strictly outside tablist) */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                1 · Security Boundary Probe (RFC 2606)
              </p>
              <button
                type="button"
                data-testid="sec-reset"
                aria-disabled={isAtDefault}
                onClick={handleReset}
                {...buildSecurityTelemetryAttributes({
                  event: "security_inspector_reset",
                  surface: INSPECTOR_SURFACE,
                })}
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
              aria-label="Illustrative security verification scenarios"
              className="grid grid-cols-2 lg:grid-cols-5 gap-2 min-w-0"
            >
              {SECURITY_SCENARIOS.map((item, index) => {
                const active = selection.scenarioId === item.id;
                const isFifth = index === SECURITY_SCENARIOS.length - 1;
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${baseId}-tab-${item.id}`}
                    type="button"
                    role="tab"
                    data-testid={`sec-scenario-${item.id}`}
                    aria-selected={active}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => handleSelectScenario(item.id)}
                    onKeyDown={(e) => handleScenarioKeyDown(e, index)}
                    {...buildSecurityTelemetryAttributes({
                      event: "security_scenario_selected",
                      surface: INSPECTOR_SURFACE,
                    })}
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

          {/* Row 2: Tenant Domain (2 cols) + Caller RBAC Role (3 cols) -> equal width lg:grid-cols-5 */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 min-w-0">
            <fieldset className="lg:col-span-2 rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                2 · Tenant Domain (RFC 2606)
              </legend>
              <div className="grid grid-cols-2 gap-2 min-w-0">
                {SECURITY_DOMAIN_OPTIONS.map((opt) => {
                  const active = selection.domainId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sec-domain-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectDomain(opt.id)}
                      {...buildSecurityTelemetryAttributes({
                        event: "security_domain_changed",
                        surface: INSPECTOR_SURFACE,
                      })}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block font-mono text-xs font-semibold leading-snug truncate">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[11px] font-semibold mt-0.5 truncate ${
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

            <fieldset className="lg:col-span-3 rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                3 · Caller Role &amp; JWT Context
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
                {SECURITY_ROLE_OPTIONS.map((opt, index) => {
                  const active = selection.roleId === opt.id;
                  const isThird = index === 2;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`sec-role-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectRole(opt.id)}
                      {...buildSecurityTelemetryAttributes({
                        event: "security_role_changed",
                        surface: INSPECTOR_SURFACE,
                      })}
                      className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        isThird ? "col-span-2 sm:col-span-1" : ""
                      } ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block text-xs font-semibold leading-snug truncate">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[11px] font-semibold mt-0.5 truncate ${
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

          {/* Row 3: Runtime Key & DNS Posture (3 options -> 2+1 on <sm, 3-col on sm+) */}
          <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
              4 · Runtime Secret, Key Rollover &amp; DNS Posture
            </legend>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
              {SECURITY_POSTURE_OPTIONS.map((opt, index) => {
                const active = selection.postureId === opt.id;
                const isThird = index === 2;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`sec-posture-${opt.id}`}
                    aria-pressed={active}
                    onClick={() => handleSelectPosture(opt.id)}
                    {...buildSecurityTelemetryAttributes({
                      event: "security_posture_changed",
                      surface: INSPECTOR_SURFACE,
                    })}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-center transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      isThird ? "col-span-2 sm:col-span-1" : ""
                    } ${
                      active
                        ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                    }`}
                  >
                    <span className="block text-xs font-semibold leading-snug truncate">
                      {opt.label}
                    </span>
                    <span
                      className={`block text-[11px] font-semibold mt-0.5 truncate ${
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

        {/* Active Scenario Tabpanel */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${trace.scenario.id}`}
          className="space-y-5 min-w-0"
        >
          {/* Deterministic Single-Line Summary Strip (0.0000 CLS) */}
          <div
            data-testid="sec-summary-strip"
            className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Tenant / Selector
              </p>
              <p className="text-xs font-mono text-zinc-100 truncate">
                {trace.summary.tenantLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Webhook Gate
              </p>
              <p className="text-xs font-mono text-accent-200 truncate">
                {trace.summary.webhookLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                DKIM &amp; Auth
              </p>
              <p className="text-xs font-mono text-zinc-200 truncate">
                {trace.summary.cryptoAuthLabel}
              </p>
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Overall Verdict
              </p>
              <p
                className={`text-xs font-mono font-semibold truncate inline-flex items-center gap-1.5 max-w-full ${getVerdictTextClass(
                  trace.verdictTone
                )}`}
              >
                <ToneIcon tone={trace.verdictTone} />
                <span className="truncate">{trace.summary.verdictLabel}</span>
              </p>
            </div>
          </div>

          {/* 4-Gate Deterministic Evaluation Grid (reserved min-h -> 0.0000 CLS) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
            {trace.steps.map((step) => (
              <div
                key={step.id}
                data-testid={`sec-step-${step.id}`}
                className={`rounded-xl border p-4 min-h-[12.5rem] md:min-h-[14rem] lg:min-h-[12rem] flex flex-col gap-2.5 min-w-0 ${getToneCardClass(
                  step.tone
                )}`}
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                  {step.stepTitle}
                </p>
                <div className="min-w-0">
                  <span
                    data-testid={`sec-badge-${step.id}`}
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

          {/* Exact 16-Line Audit Trace (outer non-scrolling relative h-[24rem], inner overflow-auto for WCAG 1.4.4 zoom + 0.0000 CLS) */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  security-audit-trace.txt ({trace.domain.id} · 16 lines)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0 min-w-0">
                <button
                  ref={copyLinkButtonRef}
                  type="button"
                  data-testid="sec-copy-link"
                  onClick={handleCopyLink}
                  {...buildSecurityTelemetryAttributes({
                    event: "security_link_copied",
                    surface: INSPECTOR_SURFACE,
                  })}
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
                  data-testid="sec-copy-markdown"
                  onClick={handleCopyMarkdown}
                  {...buildSecurityTelemetryAttributes({
                    event: "security_markdown_copied",
                    surface: INSPECTOR_SURFACE,
                  })}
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
                        : "Copy Markdown brief"}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="sec-copy-trace"
                  onClick={handleCopyTrace}
                  {...buildSecurityTelemetryAttributes({
                    event: "security_trace_copied",
                    surface: INSPECTOR_SURFACE,
                  })}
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
              data-testid="sec-trace-frame"
              className="relative h-[24rem] w-full min-w-0"
            >
              <div
                role="region"
                aria-label="Simulated security architecture and webhook verification trace"
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-black/80 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0 ${
                  linkCopyStatus === "fallback" ||
                  markdownCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="sec-trace-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{traceOutput}</code>
                </pre>
              </div>

              {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {linkCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy security scenario link"
                  data-testid="sec-link-fallback"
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
                      data-testid="sec-link-fallback-close"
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
                    data-testid="sec-link-fallback-input"
                    type="text"
                    readOnly
                    spellCheck={false}
                    value={shareUrl}
                    aria-label="Canonical security inspector scenario URL"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}

              {/* Tier-3 Markdown brief clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {markdownCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy security Markdown brief"
                  data-testid="sec-markdown-fallback"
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
                      Copy Markdown brief (Ctrl+C / Cmd+C)
                    </label>
                    <button
                      type="button"
                      data-testid="sec-markdown-fallback-close"
                      aria-label="Close manual Markdown brief box"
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
                    data-testid="sec-markdown-fallback-textarea"
                    readOnly
                    spellCheck={false}
                    rows={6}
                    value={markdownBrief}
                    aria-label="Canonical security architecture inspector Markdown brief"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="block w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black [color-scheme:dark] font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}
            </div>

            <p
              id={`${baseId}-copy-caption`}
              data-testid="sec-copy-caption"
              className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
            >
              {copyCaptionText}
            </p>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Every decision above runs locally against mirrored Convex
              invariants on RFC 2606{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                {trace.domain.id}
              </code>
              . Production webhook secrets and{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                DKIM_ENCRYPTION_KEY
              </code>{" "}
              remain strictly server-side and are never returned to clients.
            </p>
          </div>
        </div>

        {/* Inline Peak-Intent Conversion Strip (strictly outside role="tabpanel") */}
        <div className="pt-4 border-t border-zinc-500 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Run fail-closed Svix webhooks, AES-256-GCM RSA-2048 DKIM encryption,
            and strict multi-tenant RBAC with unlimited mailboxes—no per-seat
            fees.
          </p>
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 shrink-0">
            {SECURITY_INSPECTOR_CTAS.map((cta, index) => (
              <a
                key={cta.href}
                href={cta.href}
                onClick={handleCtaClick}
                aria-label={
                  cta.href.startsWith("mailto:")
                    ? `${cta.label} — email HustleMail support`
                    : undefined
                }
                {...buildSecurityTelemetryAttributes({
                  event: "security_cta_clicked",
                  surface: INSPECTOR_SURFACE,
                })}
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
