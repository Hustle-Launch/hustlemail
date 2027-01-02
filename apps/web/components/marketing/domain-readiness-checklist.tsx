/**
 * Interactive, pure-client Custom Domain & DNS Readiness Pre-Flight Checklist.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - Zero `@clerk/*`, `convex/*`, or `@hustlemail/config` runtime imports.
 * - Zero network calls, zero `localStorage`, zero history/navigation mutations, zero editable
 *   text inputs (strictly 5 checkboxes, one overlaid `<input type="text" readOnly
 *   spellCheck={false}>` scenario-link fallback, and one overlaid `<textarea readOnly
 *   spellCheck={false}>` Markdown-checklist fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect` via
 *   `parseDomainReadinessSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly renders RFC 2606 `"example.com"` illustrative `mail.config.ts` snippets as plain
 *   React text (zero `dangerouslySetInnerHTML`) with equal 27-line count across all 3 modes.
 * - All controls meet `>=44px` touch targets, WCAG 1.4.11 contrast (`border-zinc-500` /
 *   `border-zinc-400` / `bg-accent-600`), explicit keyboard focus rings, reserved row/code/status
 *   heights (`0.0000` CLS), locked non-scrolling `relative h-[37.5rem]` code frame hosting the
 *   WCAG 2.4.11 Tier-3 fallback, and plain `<a href=...>` CTAs.
 * @module components/marketing/domain-readiness-checklist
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
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  Link2,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import {
  READINESS_ANCHOR_ID,
  SETUP_MODE_DEFINITIONS,
  buildDomainReadinessShareUrl,
  buildIllustrativeMailConfig,
  createInitialChecklistSelections,
  formatDomainReadinessMarkdown,
  getReadinessProgress,
  getSetupModeDefinition,
  parseDomainReadinessSearchParams,
  resetChecklistMode,
  toggleChecklistStep,
  type ChecklistSelectionsByMode,
  type SetupMode,
} from "@/lib/domain-readiness";

export interface DomainReadinessChecklistProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyState = "idle" | "copied" | "fallback";
type LastCopyAction = "snippet" | "link" | "markdown" | null;

export function DomainReadinessChecklist({
  id = READINESS_ANCHOR_ID,
  headingLevel = "h2",
}: DomainReadinessChecklistProps) {
  const baseId = useId();
  const [mode, setMode] = useState<SetupMode>("pro");
  const [selections, setSelections] = useState<ChecklistSelectionsByMode>(() =>
    createInitialChecklistSelections()
  );
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [linkCopyStatus, setLinkCopyStatus] = useState<CopyState>("idle");
  const [markdownCopyStatus, setMarkdownCopyStatus] =
    useState<CopyState>("idle");
  const [lastCopyAction, setLastCopyAction] = useState<LastCopyAction>(null);
  const [announcement, setAnnouncement] = useState<string>("");
  const copyResetTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const markdownCopyTimerRef = useRef<number | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const copyMarkdownButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);
  const markdownFallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseDomainReadinessSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setMode(parsed.mode);
    if (parsed.checkedStepIds.length > 0) {
      const checkedMap: Record<string, boolean> = {};
      for (const stepId of parsed.checkedStepIds) {
        checkedMap[stepId] = true;
      }
      setSelections((prev) => ({
        ...prev,
        [parsed.mode]: checkedMap,
      }));
    }
  }, []);

  const activeDef = useMemo(
    () => getSetupModeDefinition(mode) ?? SETUP_MODE_DEFINITIONS[0],
    [mode]
  );

  const modeCheckedMap = selections[activeDef.id];
  const progress = useMemo(
    () => getReadinessProgress(activeDef.id, modeCheckedMap),
    [activeDef.id, modeCheckedMap]
  );
  const snippet = useMemo(
    () => buildIllustrativeMailConfig(activeDef.id),
    [activeDef.id]
  );

  const checkedStepIds = useMemo(
    () =>
      activeDef.steps
        .filter(
          (step) =>
            Object.prototype.hasOwnProperty.call(modeCheckedMap, step.id) &&
            modeCheckedMap[step.id] === true
        )
        .map((step) => step.id),
    [activeDef, modeCheckedMap]
  );

  const shareUrl = useMemo(
    () =>
      buildDomainReadinessShareUrl({
        mode: activeDef.id,
        checkedStepIds,
      }),
    [activeDef.id, checkedStepIds]
  );

  const markdownChecklist = useMemo(
    () =>
      formatDomainReadinessMarkdown({
        mode: activeDef.id,
        checkedStepIds,
      }),
    [activeDef.id, checkedStepIds]
  );

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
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

  // Post-mount focus & select when entering Markdown checklist clipboard-denied fallback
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

  const clearCopyTimer = () => {
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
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
    clearCopyTimer();
    clearLinkCopyTimer();
    clearMarkdownCopyTimer();
    setCopyState("idle");
    setLinkCopyStatus("idle");
    setMarkdownCopyStatus("idle");
    setLastCopyAction(null);
  };

  const handleModeChange = (nextMode: SetupMode) => {
    if (nextMode === mode) return;
    clearCopyState();
    setMode(nextMode);
    const nextDef = getSetupModeDefinition(nextMode);
    if (nextDef) {
      const nextProgress = getReadinessProgress(nextMode, selections[nextMode]);
      setAnnouncement(
        `Switched to ${nextDef.label} mode. ${nextProgress.statusMessage}`
      );
    }
  };

  const handleToggleStep = (stepId: string, stepTitle: string) => {
    clearCopyState();
    const nextSelections = toggleChecklistStep(selections, activeDef.id, stepId);
    setSelections(nextSelections);
    const isNowChecked = Boolean(nextSelections[activeDef.id][stepId]);
    const nextProgress = getReadinessProgress(
      activeDef.id,
      nextSelections[activeDef.id]
    );
    setAnnouncement(
      `${stepTitle} marked ${isNowChecked ? "ready" : "not ready"}. ${nextProgress.statusMessage}`
    );
  };

  const handleReset = () => {
    if (progress.completedCount === 0) return;
    clearCopyState();
    setSelections((prev) => resetChecklistMode(prev, activeDef.id));
    setAnnouncement(`Cleared ${activeDef.label} pre-flight checklist.`);
  };

  const handleCopySnippet = async () => {
    clearCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("snippet");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(snippet);
        setCopyState("copied");
        setAnnouncement(
          `Copied illustrative example.com mail.config.ts for ${activeDef.label}.`
        );
        copyResetTimerRef.current = window.setTimeout(() => {
          setCopyState("idle");
          copyResetTimerRef.current = null;
        }, 2500);
        return;
      }
      setCopyState("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
      );
    } catch {
      setCopyState("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopyTimer();
    setCopyState((prev) => (prev === "fallback" ? "idle" : prev));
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
          "Copied canonical DNS pre-flight checklist scenario link to clipboard."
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
    setCopyState((prev) => (prev === "fallback" ? "idle" : prev));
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
        "Markdown checklist selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(markdownChecklist);
        setMarkdownCopyStatus("copied");
        setAnnouncement(
          `Copied Markdown DNS pre-flight checklist for ${activeDef.label} (${progress.completedCount}/${progress.totalCount} ready).`
        );
        markdownCopyTimerRef.current = window.setTimeout(() => {
          setMarkdownCopyStatus("idle");
          markdownCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown checklist is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown checklist is selected below—press Ctrl+C or Cmd+C, or Esc to close."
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

  // All caption states strictly <= 90 chars so min-h-[4.5rem] sm:min-h-[2.75rem] never shifts
  const copyCaptionText =
    markdownCopyStatus === "fallback"
      ? "Clipboard blocked. Markdown checklist selected above—press Ctrl+C/Cmd+C or Esc."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : lastCopyAction === "markdown" && markdownCopyStatus === "copied"
          ? "Copied Markdown DNS checklist (GFM checkboxes, example.com, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical checklist link. Shares allowlisted mode and step IDs only."
            : lastCopyAction === "snippet" && copyState === "copied"
              ? "Copied illustrative example.com mail.config.ts snippet to clipboard."
              : copyState === "fallback"
                ? "Clipboard blocked. Click the snippet box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown DNS checklist (GFM checkboxes, example.com, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical checklist link. Shares allowlisted mode and step IDs only."
                    : copyState === "copied"
                      ? "Copied illustrative example.com mail.config.ts snippet to clipboard."
                      : "Zero PII, zero network calls—copy shareable links or Markdown checklists safely.";

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className="mt-10 sm:mt-12 min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-4 sm:p-6 lg:p-8 min-w-0">
        {/* Header */}
        <div className="flex flex-col gap-2 mb-6 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
            <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            Custom Domain &amp; DNS Pre-Flight
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Check your DNS &amp; mail.config.ts readiness
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Toggle your deployment mode and walk through DNS, Resend, and config
            checks locally in your browser. Zero accounts, zero network calls,
            and strictly illustrative{" "}
            <code className="font-mono text-zinc-100">example.com</code>{" "}
            snippets—nothing you check leaves this page.
          </p>
        </div>

        {/* Mode selector (3 two-line buttons matching MailboxEstimator) */}
        <div className="mb-6 min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-zinc-400 mb-2">
            Deployment mode
          </p>
          <div
            role="group"
            aria-label="Deployment mode"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0"
          >
            {SETUP_MODE_DEFINITIONS.map((option) => {
              const active = option.id === activeDef.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`readiness-mode-${option.id}`}
                  aria-pressed={active}
                  onClick={() => handleModeChange(option.id)}
                  className={`min-h-[52px] px-4 py-2.5 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white"
                      : "border-zinc-500 bg-zinc-950/70 text-zinc-100 hover:bg-white/[0.07] hover:border-accent-400/70"
                  }`}
                >
                  <div className="text-sm font-semibold leading-snug">
                    {option.label}
                  </div>
                  <div
                    className={`text-xs mt-0.5 ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    {option.badge}
                  </div>
                </button>
              );
            })}
          </div>
          <p
            data-testid="readiness-mode-summary"
            className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed min-h-[4.75rem] sm:min-h-[2.75rem]"
          >
            {activeDef.summary}
          </p>
        </div>

        {/* Main 2-column checklist + live mail.config.ts grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-6 lg:gap-8 items-start min-w-0">
          {/* Left column: progress + 5 fixed-height checklist rows */}
          <div className="space-y-4 min-w-0">
            <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-3 min-h-[2.75rem] sm:min-h-[2.75rem]">
                <div className="min-w-0 flex-1">
                  <p
                    data-testid="readiness-progress-text"
                    className={`text-xs sm:text-sm font-semibold tabular-nums leading-snug min-h-[2.5rem] sm:min-h-[1.5rem] flex items-center ${
                      progress.isComplete ? "text-emerald-300" : "text-white"
                    }`}
                  >
                    {progress.statusMessage}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="readiness-reset"
                  aria-disabled={progress.completedCount === 0}
                  onClick={handleReset}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-medium shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    progress.completedCount === 0
                      ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                      : "border-zinc-500 bg-white/5 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Reset
                </button>
              </div>

              <div
                role="progressbar"
                aria-label="Pre-flight readiness progress"
                aria-valuemin={0}
                aria-valuemax={progress.totalCount}
                aria-valuenow={progress.completedCount}
                className="h-2.5 w-full rounded-full border border-zinc-500 bg-zinc-800 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    progress.isComplete ? "bg-emerald-500" : "bg-accent-500"
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>

            <fieldset className="space-y-2.5 min-w-0">
              <legend className="sr-only">
                {activeDef.label} custom domain readiness steps
              </legend>
              {activeDef.steps.map((step) => {
                const checked = Boolean(
                  Object.prototype.hasOwnProperty.call(
                    modeCheckedMap,
                    step.id
                  ) && modeCheckedMap[step.id]
                );
                const inputId = `${baseId}-${activeDef.id}-${step.id}`;
                return (
                  <label
                    key={step.id}
                    htmlFor={inputId}
                    data-testid={`readiness-step-${step.id}`}
                    className={`flex items-start gap-3.5 rounded-xl border p-3.5 min-h-[6.25rem] sm:min-h-[4.75rem] cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-400 ${
                      checked
                        ? "border-emerald-400/70 bg-emerald-500/10"
                        : "border-zinc-500 bg-white/[0.03] hover:bg-white/[0.06] hover:border-accent-400/70"
                    }`}
                  >
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleStep(step.id, step.title)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 h-5 w-5 shrink-0 rounded-md border-2 inline-flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent-400 ${
                        checked
                          ? "border-accent-400 bg-accent-600 text-white"
                          : "border-zinc-400 bg-zinc-950 text-transparent"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="block text-sm font-semibold text-white leading-snug">
                        {step.title}
                      </span>
                      <span className="block text-xs text-zinc-300 leading-relaxed">
                        {step.detail}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </div>

          {/* Right column: illustrative mail.config.ts + fixed 2-slot CTA stack */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 sm:p-5 flex flex-col justify-between gap-5 min-w-0">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center lg:items-stretch xl:items-center sm:justify-between gap-2 min-w-0">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0 flex-1">
                    <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate font-mono">
                      mail.config.ts (example.com)
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="readiness-copy-config"
                    onClick={handleCopySnippet}
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-[144px] lg:w-full xl:w-[144px] shrink-0 min-h-[44px] px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  >
                    {copyState === "copied" ? (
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
                      key={copyState}
                      className="inline-block w-[96px] text-center"
                    >
                      {copyState === "copied"
                        ? "Copied!"
                        : copyState === "fallback"
                          ? "Select to copy"
                          : "Copy snippet"}
                    </span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2 min-w-0">
                  <button
                    ref={copyLinkButtonRef}
                    type="button"
                    data-testid="readiness-copy-link"
                    onClick={handleCopyLink}
                    className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-2.5 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                    data-testid="readiness-copy-markdown"
                    onClick={handleCopyMarkdown}
                    className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-2.5 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                      className="inline-block w-[154px] text-center"
                    >
                      {markdownCopyStatus === "copied"
                        ? "Copied Markdown!"
                        : markdownCopyStatus === "fallback"
                          ? "Select Markdown"
                          : "Copy Markdown checklist"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Equal 27-line snippet inside locked non-scrolling h-[37.5rem] frame (0.0000 CLS) */}
              <div className="relative h-[37.5rem] w-full min-w-0">
                <div
                  role="region"
                  aria-label="Illustrative mail.config.ts configuration for example.com"
                  tabIndex={0}
                  className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-black/75 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0 ${
                    linkCopyStatus === "fallback" ||
                    markdownCopyStatus === "fallback"
                      ? "border-accent-400"
                      : "border-zinc-500"
                  }`}
                >
                  <pre
                    data-testid="readiness-config-preview"
                    className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                  >
                    <code>{snippet}</code>
                  </pre>
                </div>

                {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
                {linkCopyStatus === "fallback" && (
                  <div
                    role="region"
                    aria-label="Manual copy DNS checklist scenario link"
                    data-testid="readiness-link-fallback"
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
                        data-testid="readiness-link-fallback-close"
                        aria-label="Close manual scenario link box"
                        onClick={closeLinkFallbackAndRestoreFocus}
                        className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                        <span>Close</span>
                      </button>
                    </div>
                    <input
                      ref={linkFallbackInputRef}
                      id={`${baseId}-link-fallback-input`}
                      data-testid="readiness-link-fallback-input"
                      type="text"
                      readOnly
                      spellCheck={false}
                      value={shareUrl}
                      aria-label="Canonical DNS pre-flight checklist scenario URL"
                      aria-describedby={`${baseId}-copy-caption`}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    />
                  </div>
                )}

                {/* Tier-3 Markdown checklist clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
                {markdownCopyStatus === "fallback" && (
                  <div
                    role="region"
                    aria-label="Manual copy DNS pre-flight Markdown checklist"
                    data-testid="readiness-markdown-fallback"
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
                        Copy Markdown checklist (Ctrl+C / Cmd+C)
                      </label>
                      <button
                        type="button"
                        data-testid="readiness-markdown-fallback-close"
                        aria-label="Close manual Markdown checklist box"
                        onClick={closeMarkdownFallbackAndRestoreFocus}
                        className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                        <span>Close</span>
                      </button>
                    </div>
                    <textarea
                      ref={markdownFallbackTextareaRef}
                      id={`${baseId}-markdown-fallback-textarea`}
                      data-testid="readiness-markdown-fallback-textarea"
                      readOnly
                      spellCheck={false}
                      rows={6}
                      value={markdownChecklist}
                      aria-label="Canonical DNS pre-flight Markdown checklist"
                      aria-describedby={`${baseId}-copy-caption`}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    />
                  </div>
                )}
              </div>

              <p
                id={`${baseId}-copy-caption`}
                data-testid="readiness-copy-caption"
                className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
              >
                {copyCaptionText}
              </p>

              <p className="text-xs text-zinc-400 leading-relaxed min-h-[2.5rem]">
                Illustrative RFC 2606{" "}
                <code className="font-mono text-zinc-300">example.com</code>{" "}
                template valid under{" "}
                <code className="font-mono text-zinc-300">
                  bun run config:validate
                </code>
                .
              </p>
            </div>

            {/* Fixed 2-slot CTA stack (plain <a> links, concise labels <= 24 chars, 0px CLS) */}
            <div className="grid grid-cols-1 gap-2.5 min-w-0">
              <a
                data-testid="readiness-primary-cta"
                href={activeDef.primaryCta.href}
                {...(activeDef.primaryCta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <span>{activeDef.primaryCta.label}</span>
                {activeDef.primaryCta.external && (
                  <span className="sr-only"> (opens in a new tab)</span>
                )}
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                data-testid="readiness-secondary-cta"
                href={activeDef.secondaryCta.href}
                {...(activeDef.secondaryCta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-medium inline-flex items-center justify-center text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <span>{activeDef.secondaryCta.label}</span>
                {activeDef.secondaryCta.external && (
                  <span className="sr-only"> (opens in a new tab)</span>
                )}
              </a>
            </div>
          </div>
        </div>

        {/* Polite screen-reader status announcements */}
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
