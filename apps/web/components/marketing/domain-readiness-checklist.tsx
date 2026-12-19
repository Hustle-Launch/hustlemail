/**
 * Interactive, pure-client Custom Domain & DNS Readiness Pre-Flight Checklist.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - Zero `@clerk/*`, `convex/*`, or `@hustlemail/config` runtime imports.
 * - Zero network calls, zero `localStorage`, zero user domain/email text inputs (zero PII).
 * - Strictly renders RFC 2606 `"example.com"` illustrative `mail.config.ts` snippets as plain
 *   React text (zero `dangerouslySetInnerHTML`) with equal 27-line count across all 3 modes.
 * - All controls meet `>=44px` touch targets, WCAG 1.4.11 checkbox contrast (`border-zinc-400` /
 *   `bg-accent-600`), explicit keyboard focus rings, reserved row/code/status heights (`0px` CLS),
 *   fixed-width Copy button with graceful clipboard fallback, and plain `<a href=...>` CTAs.
 * @module components/marketing/domain-readiness-checklist
 */

"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Copy,
  RotateCcw,
  Terminal,
} from "lucide-react";
import {
  SETUP_MODE_DEFINITIONS,
  buildIllustrativeMailConfig,
  createInitialChecklistSelections,
  getReadinessProgress,
  getSetupModeDefinition,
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

export function DomainReadinessChecklist({
  id = "dns-checklist",
  headingLevel = "h2",
}: DomainReadinessChecklistProps) {
  const baseId = useId();
  const [mode, setMode] = useState<SetupMode>("pro");
  const [selections, setSelections] = useState<ChecklistSelectionsByMode>(() =>
    createInitialChecklistSelections()
  );
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [announcement, setAnnouncement] = useState<string>("");
  const copyResetTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  const clearCopyTimer = () => {
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
      copyResetTimerRef.current = null;
    }
  };

  const handleModeChange = (nextMode: SetupMode) => {
    if (nextMode === mode) return;
    clearCopyTimer();
    setCopyState("idle");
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
    setSelections((prev) => resetChecklistMode(prev, activeDef.id));
    setAnnouncement(`Cleared ${activeDef.label} pre-flight checklist.`);
  };

  const handleCopySnippet = async () => {
    clearCopyTimer();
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
      } else {
        setCopyState("fallback");
        setAnnouncement(
          "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
        );
      }
    } catch {
      setCopyState("fallback");
      setAnnouncement(
        "Clipboard unavailable. Select and copy the mail.config.ts snippet manually."
      );
    }

    copyResetTimerRef.current = window.setTimeout(() => {
      setCopyState("idle");
      copyResetTimerRef.current = null;
    }, 2500);
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className="mt-10 sm:mt-12 min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 sm:p-6 lg:p-8 min-w-0">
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
                      ? "border-accent-400 bg-accent-500/15 text-white"
                      : "border-white/10 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.07] hover:border-white/20"
                  }`}
                >
                  <div className="text-sm font-semibold leading-snug">
                    {option.label}
                  </div>
                  <div className="text-xs text-zinc-300 mt-0.5">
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
            <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 space-y-3 min-w-0">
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
                      ? "border-white/10 bg-white/[0.02] text-zinc-400 opacity-50 cursor-not-allowed"
                      : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10 hover:text-white"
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
                className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden"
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
                        ? "border-emerald-400/40 bg-emerald-500/10"
                        : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20"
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
                          ? "border-accent-600 bg-accent-600 text-white"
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
          <div className="rounded-2xl border border-accent-400/30 bg-zinc-950/90 p-4 sm:p-5 flex flex-col justify-between gap-5 min-w-0">
            <div className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                  <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono">
                    mail.config.ts (example.com)
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="readiness-copy-config"
                  onClick={handleCopySnippet}
                  className="inline-flex items-center justify-center gap-1.5 min-w-[116px] min-h-[44px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-100 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {copyState === "copied" ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                        aria-hidden="true"
                      />
                      Copied!
                    </>
                  ) : copyState === "fallback" ? (
                    <span>Select to copy</span>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Copy snippet
                    </>
                  )}
                </button>
              </div>

              {/* Equal 27-line snippet with scrollbar-safe reserved min-h (0px CLS) */}
              <div
                role="region"
                aria-label="Illustrative mail.config.ts configuration for example.com"
                tabIndex={0}
                className="overflow-x-auto rounded-xl border border-white/10 bg-black/75 p-4 min-h-[34rem] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
              >
                <pre
                  data-testid="readiness-config-preview"
                  className="text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{snippet}</code>
                </pre>
              </div>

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
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-100 text-sm font-medium inline-flex items-center justify-center text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
