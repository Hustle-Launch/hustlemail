/**
 * Pure-client, zero-network, zero-PII interactive CLI Command & Runbook Builder
 * embedded on `/docs/cli#cli-command-builder`.
 *
 * Security, Accessibility, Telemetry & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`,
 *   `../../convex/*`, `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`,
 *   `@/lib/pro-gate`, `@/lib/sent-receipt`, `@/lib/resend-transition`,
 *   `@/lib/analytics`, `@/lib/convex-api`, `next/link`, or `next/navigation` imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly closed-enum buttons, a single
 *   `<textarea readOnly spellCheck={false}>` export fallback, and a single
 *   overlaid `<input type="text" readOnly spellCheck={false}>` scenario-link
 *   fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect`
 *   via `parseCliBuilderSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Guaranteed `0.0000` CLS across stage filtering, command switching, scenario switches,
 *   tab switches, and clipboard-denied fallback swaps (fixed `h-[17.5rem]` command list
 *   with `[scrollbar-gutter:stable]`, exact 3 uniform scenarios per command, locked
 *   `relative h-[22rem]` output box hosting overlaid scenario-link fallback with
 *   WCAG 2.4.11 `onBlur` auto-dismiss & Safari `mousedown` guard, fixed link-button
 *   width on `sm+`, reserved copy caption `min-h-[4.5rem] sm:min-h-[2.75rem]`,
 *   and reserved conversion note `min-h-[6rem] sm:min-h-[4.5rem]`).
 * - Full WAI-ARIA `role="tablist"` / `role="tab"` / `role="tabpanel"` with arrow-key
 *   roving tabindex; multi-button Tier-3 clipboard fallback syncs `activeTab` to the
 *   requested format, resets textarea scroll to `(0, 0)`, and restores `Escape` focus
 *   to the exact triggering Copy button.
 * @module components/marketing/cli-command-builder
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
  Copy,
  FileCode2,
  FileText,
  Link2,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import {
  CLI_DOCS_BUILDER_ANCHOR_ID,
  CLI_OUTPUT_TAB_IDS,
  CLI_STAGE_OPTIONS,
  DEFAULT_CLI_COMMAND_ID,
  DEFAULT_CLI_OUTPUT_TAB,
  DEFAULT_CLI_SCENARIO_ID,
  DEFAULT_CLI_STAGE,
  FREE_SIGNUP_HREF,
  PRO_SIGNUP_HREF,
  TOTAL_DOCUMENTED_CLI_COMMANDS,
  buildCliBuilderShareUrl,
  buildCliCommandSnippet,
  buildCliRefTelemetryAttributes,
  emitCliRefTelemetryEvent,
  formatCliCommandSpecMarkdown,
  formatCliMailConfigTs,
  getCliCommandsByStage,
  getCliStageCount,
  parseCliBuilderSearchParams,
  resolveCliCommandAndScenario,
  type CliOutputTabId,
  type CliRuntimeStatus,
  type CliStageId,
} from "@/lib/cli-reference-playbook";
import { getPricingTier } from "@/lib/pricing-tiers";

const PRO_TIER = getPricingTier("pro");

export interface CliCommandBuilderProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyState = "idle" | "copied" | "fallback";

const BUILDER_SURFACE = "docs_cli_builder" as const;

/**
 * Opaque high-contrast dark badges guaranteed >= 4.5:1 WCAG AA both on
 * inactive (`bg-zinc-900/90`) and active (`bg-accent-600`) selector buttons.
 */
const STATUS_BADGE_CLASSES: Readonly<Record<CliRuntimeStatus, string>> =
  Object.freeze({
    working: "bg-zinc-950 border-zinc-300 text-emerald-200",
    stub: "bg-zinc-950 border-zinc-300 text-amber-200",
  });

const OUTPUT_TAB_META: Readonly<
  Record<
    CliOutputTabId,
    { readonly label: string; readonly mobileLabel: string }
  >
> = Object.freeze({
  command: Object.freeze({
    label: "CLI Command",
    mobileLabel: "CLI",
  }),
  config: Object.freeze({
    label: "mail.config.ts",
    mobileLabel: "Config",
  }),
  markdown: Object.freeze({
    label: "Markdown Runbook",
    mobileLabel: "Runbook",
  }),
});

export function CliCommandBuilder({
  id = CLI_DOCS_BUILDER_ANCHOR_ID,
  headingLevel = "h2",
}: CliCommandBuilderProps) {
  const baseId = useId();
  const [stage, setStage] = useState<CliStageId>(DEFAULT_CLI_STAGE);
  const [commandId, setCommandId] = useState<string>(DEFAULT_CLI_COMMAND_ID);
  const [scenarioId, setScenarioId] = useState<string>(DEFAULT_CLI_SCENARIO_ID);
  const [activeTab, setActiveTab] = useState<CliOutputTabId>(
    DEFAULT_CLI_OUTPUT_TAB
  );
  const [copyStatus, setCopyStatus] = useState<CopyState>("idle");
  const [copiedTarget, setCopiedTarget] = useState<CliOutputTabId | null>(null);
  const [fallbackTarget, setFallbackTarget] = useState<CliOutputTabId | null>(
    null
  );
  const [linkCopyStatus, setLinkCopyStatus] = useState<CopyState>("idle");
  const [announcement, setAnnouncement] = useState<string>("");

  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const commandListRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseCliBuilderSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setStage(parsed.stage);
    setCommandId(parsed.commandId);
    setScenarioId(parsed.scenarioId);
    setActiveTab(parsed.activeTab);
  }, []);

  const tabButtonRefs = useRef<
    Record<CliOutputTabId, HTMLButtonElement | null>
  >({
    command: null,
    config: null,
    markdown: null,
  });

  const copyButtonRefs = useRef<
    Record<CliOutputTabId, HTMLButtonElement | null>
  >({
    command: null,
    config: null,
    markdown: null,
  });

  const filteredCommands = useMemo(
    () => getCliCommandsByStage(stage),
    [stage]
  );

  const { command, scenario } = useMemo(
    () => resolveCliCommandAndScenario(commandId, scenarioId),
    [commandId, scenarioId]
  );

  const commandOutput = useMemo(
    () => buildCliCommandSnippet(command.id, scenario.id),
    [command.id, scenario.id]
  );

  const configOutput = useMemo(
    () => formatCliMailConfigTs(command.id, scenario.id),
    [command.id, scenario.id]
  );

  const markdownOutput = useMemo(
    () => formatCliCommandSpecMarkdown(command.id, scenario.id),
    [command.id, scenario.id]
  );

  const outputByTab: Readonly<Record<CliOutputTabId, string>> = useMemo(
    () => ({
      command: commandOutput,
      config: configOutput,
      markdown: markdownOutput,
    }),
    [commandOutput, configOutput, markdownOutput]
  );

  const activeOutput = outputByTab[activeTab];

  const shareUrl = useMemo(
    () =>
      buildCliBuilderShareUrl({
        stage,
        commandId: command.id,
        scenarioId: scenario.id,
        activeTab,
      }),
    [stage, command.id, scenario.id, activeTab]
  );

  const isAtDefault =
    stage === DEFAULT_CLI_STAGE &&
    command.id === DEFAULT_CLI_COMMAND_ID &&
    scenario.id === DEFAULT_CLI_SCENARIO_ID &&
    activeTab === DEFAULT_CLI_OUTPUT_TAB;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
    };
  }, []);

  // Post-mount focus, full selection, and deterministic top-left scroll reset in Tier-3 fallback
  useEffect(() => {
    if (
      copyStatus === "fallback" &&
      fallbackTarget !== null &&
      fallbackTextareaRef.current
    ) {
      const textarea = fallbackTextareaRef.current;
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.scrollTop = 0;
      textarea.scrollLeft = 0;
    }
  }, [copyStatus, fallbackTarget]);

  // Post-mount focus & select when entering Scenario Link clipboard-denied fallback
  useEffect(() => {
    if (linkCopyStatus === "fallback" && linkFallbackInputRef.current) {
      linkFallbackInputRef.current.focus({ preventScroll: true });
      linkFallbackInputRef.current.select();
    }
  }, [linkCopyStatus]);

  const clearCopyTimer = () => {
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

  const resetCopyState = () => {
    clearCopyTimer();
    clearLinkCopyTimer();
    setCopyStatus("idle");
    setCopiedTarget(null);
    setFallbackTarget(null);
    setLinkCopyStatus("idle");
  };

  const resetPreviewScroll = () => {
    if (previewScrollRef.current) {
      previewScrollRef.current.scrollTop = 0;
      previewScrollRef.current.scrollLeft = 0;
    }
  };

  const handleStageSelect = (nextStage: CliStageId) => {
    resetCopyState();
    setStage(nextStage);
    const nextList = getCliCommandsByStage(nextStage);
    if (commandListRef.current) {
      commandListRef.current.scrollTop = 0;
    }
    const stillVisible = nextList.some((cmd) => cmd.id === command.id);
    if (!stillVisible && nextList.length > 0) {
      const first = nextList[0];
      setCommandId(first.id);
      setScenarioId(first.scenarios[0].id);
      resetPreviewScroll();
      setAnnouncement(
        `Filtered to ${nextStage} (${nextList.length} commands). Selected ${first.shortSyntax}.`
      );
    } else {
      resetPreviewScroll();
      setAnnouncement(
        `Filtered to ${nextStage} (${nextList.length} commands).`
      );
    }
    emitCliRefTelemetryEvent({
      event: "cli_ref_stage_filtered",
      surface: BUILDER_SURFACE,
    });
  };

  const handleCommandSelect = (nextId: string) => {
    const resolved = resolveCliCommandAndScenario(nextId, undefined);
    resetCopyState();
    setCommandId(resolved.command.id);
    setScenarioId(resolved.scenario.id);
    resetPreviewScroll();
    emitCliRefTelemetryEvent({
      event: "cli_ref_command_selected",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement(
      `Selected ${resolved.command.shortSyntax} (${resolved.command.statusBadge}, scenario ${resolved.scenario.label}).`
    );
  };

  const handleScenarioSelect = (nextScenarioId: string) => {
    const resolved = resolveCliCommandAndScenario(command.id, nextScenarioId);
    resetCopyState();
    setScenarioId(resolved.scenario.id);
    resetPreviewScroll();
    emitCliRefTelemetryEvent({
      event: "cli_ref_scenario_selected",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement(
      `Selected scenario ${resolved.scenario.label} for ${resolved.command.shortSyntax}.`
    );
  };

  const handleTabSelect = (nextTab: CliOutputTabId) => {
    resetCopyState();
    setActiveTab(nextTab);
    resetPreviewScroll();
    emitCliRefTelemetryEvent({
      event: "cli_ref_output_tab_changed",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement(`Showing ${OUTPUT_TAB_META[nextTab].label} preview.`);
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    let targetIndex: number | null = null;
    if (e.key === "ArrowRight") {
      targetIndex = (currentIndex + 1) % CLI_OUTPUT_TAB_IDS.length;
    } else if (e.key === "ArrowLeft") {
      targetIndex =
        (currentIndex - 1 + CLI_OUTPUT_TAB_IDS.length) %
        CLI_OUTPUT_TAB_IDS.length;
    } else if (e.key === "Home") {
      targetIndex = 0;
    } else if (e.key === "End") {
      targetIndex = CLI_OUTPUT_TAB_IDS.length - 1;
    }
    if (targetIndex !== null) {
      e.preventDefault();
      const nextTab = CLI_OUTPUT_TAB_IDS[targetIndex];
      handleTabSelect(nextTab);
      tabButtonRefs.current[nextTab]?.focus();
    }
  };

  const handleReset = () => {
    if (isAtDefault) return;
    resetCopyState();
    setStage(DEFAULT_CLI_STAGE);
    setCommandId(DEFAULT_CLI_COMMAND_ID);
    setScenarioId(DEFAULT_CLI_SCENARIO_ID);
    setActiveTab(DEFAULT_CLI_OUTPUT_TAB);
    if (commandListRef.current) {
      commandListRef.current.scrollTop = 0;
    }
    resetPreviewScroll();
    emitCliRefTelemetryEvent({
      event: "cli_ref_builder_reset",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement("Reset CLI command builder to default selection.");
  };

  const handleCopyExport = async (target: CliOutputTabId) => {
    clearCopyTimer();
    clearLinkCopyTimer();
    setLinkCopyStatus("idle");
    const textToCopy = outputByTab[target];
    const telemetryEvent =
      target === "command"
        ? "cli_ref_command_copied"
        : target === "config"
          ? "cli_ref_config_copied"
          : "cli_ref_markdown_copied";

    emitCliRefTelemetryEvent({
      event: telemetryEvent,
      surface: BUILDER_SURFACE,
    });

    // If already in fallback mode for this exact target, re-focus, re-select, and reset scroll
    if (
      copyStatus === "fallback" &&
      fallbackTarget === target &&
      fallbackTextareaRef.current
    ) {
      const textarea = fallbackTextareaRef.current;
      textarea.focus({ preventScroll: true });
      textarea.select();
      textarea.scrollTop = 0;
      textarea.scrollLeft = 0;
      setAnnouncement(
        `${OUTPUT_TAB_META[target].label} selected in manual copy box. Press Ctrl+C or Cmd+C.`
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(textToCopy);
        setFallbackTarget(null);
        setCopiedTarget(target);
        setCopyStatus("copied");
        setAnnouncement(
          `Copied ${OUTPUT_TAB_META[target].label} for ${command.shortSyntax} to clipboard.`
        );
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          setCopiedTarget(null);
          copyTimerRef.current = null;
        }, 2500);
        return;
      }

      setActiveTab(target);
      setCopiedTarget(null);
      setFallbackTarget(target);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard unavailable. ${OUTPUT_TAB_META[target].label} selected below — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    } catch {
      setActiveTab(target);
      setCopiedTarget(null);
      setFallbackTarget(target);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard permission denied. ${OUTPUT_TAB_META[target].label} selected below — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopyTimer();
    clearCopyTimer();
    setCopyStatus("idle");
    setCopiedTarget(null);
    setFallbackTarget(null);
    emitCliRefTelemetryEvent({
      event: "cli_ref_link_copied",
      surface: BUILDER_SURFACE,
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
        setAnnouncement("Copied canonical CLI scenario link to clipboard.");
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
  // cleanly (without trapping focus or dismissing on OS window switches).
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
      const returnTarget = fallbackTarget;
      setCopyStatus("idle");
      setFallbackTarget(null);
      setAnnouncement("Closed manual copy text box.");
      if (returnTarget) {
        copyButtonRefs.current[returnTarget]?.focus({ preventScroll: true });
      }
    }
  };

  const handleCtaClick = () => {
    emitCliRefTelemetryEvent({
      event: "cli_ref_cta_clicked",
      surface: BUILDER_SURFACE,
    });
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  // All 5 caption states strictly <= 95 chars so min-h-[4.5rem] sm:min-h-[2.75rem] never shifts
  const copyCaptionText =
    linkCopyStatus === "copied"
      ? "Copied canonical CLI scenario link. Shares allowlisted command & tab IDs only (zero PII)."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : copyStatus === "copied" && copiedTarget !== null
          ? `Copied ${OUTPUT_TAB_META[copiedTarget].label}. Replace <PLACEHOLDERS> locally before running.`
          : copyStatus === "fallback" && fallbackTarget !== null
            ? `Clipboard blocked. ${OUTPUT_TAB_META[fallbackTarget].label} selected above—Ctrl+C/Cmd+C or Esc.`
            : "Zero PII, zero network calls—RFC-2606 example domains and POSIX single-quoted placeholders.";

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
            <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
            Interactive Zero-PII CLI Command &amp; Runbook Builder
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Build POSIX-safe commands for all {TOTAL_DOCUMENTED_CLI_COMMANDS}{" "}
            shipped CLI commands
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Runs 100% locally in your browser—zero network calls, zero storage,
            and zero free-text inputs. Every command is grounded 1:1 in{" "}
            <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
              packages/cli/src/index.ts
            </code>{" "}
            with RFC-2606 example domains and single-quoted placeholders.
          </p>
        </div>

        {/* Row 1: Workflow-Stage Filter Bar (Reset strictly outside role="group") */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
              1 · Filter by Workflow Stage ({TOTAL_DOCUMENTED_CLI_COMMANDS}{" "}
              Leaf Commands)
            </p>
            <button
              type="button"
              data-testid="cli-ref-reset"
              aria-disabled={isAtDefault}
              onClick={handleReset}
              {...buildCliRefTelemetryAttributes({
                event: "cli_ref_builder_reset",
                surface: BUILDER_SURFACE,
              })}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                isAtDefault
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
            aria-label="Filter CLI commands by workflow stage"
            className="flex flex-wrap gap-2 min-w-0"
          >
            {CLI_STAGE_OPTIONS.map((opt) => {
              const active = stage === opt.id;
              const count = getCliStageCount(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`cli-stage-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => handleStageSelect(opt.id)}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_stage_filtered",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`tabular-nums text-[11px] font-semibold ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Fixed-Height Command Selector (h-[17.5rem] shows all 8 cleanly on md+, 0.0000 CLS) */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
              2 · Choose Shipped CLI Command ({filteredCommands.length} Shown)
            </p>
            <span className="text-xs font-mono font-semibold text-accent-200 whitespace-nowrap shrink-0">
              {command.statusBadge}
            </span>
          </div>

          <div
            ref={commandListRef}
            role="group"
            aria-label="Shipped hustlemail CLI commands"
            className="h-[17.5rem] overflow-y-auto [scrollbar-gutter:stable] [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950 p-2 grid grid-cols-1 md:grid-cols-2 gap-2 content-start min-w-0"
          >
            {filteredCommands.map((cmd) => {
              const active = cmd.id === command.id;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  data-testid={`cli-cmd-${cmd.id}`}
                  aria-pressed={active}
                  onClick={() => handleCommandSelect(cmd.id)}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_command_selected",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`min-h-[58px] px-3 py-2 rounded-xl border text-left transition-colors min-w-0 flex flex-col justify-center gap-1.5 scroll-my-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span className="font-mono text-xs sm:text-sm font-semibold truncate w-full min-w-0">
                    {cmd.shortSyntax}
                  </span>
                  <span className="flex items-center justify-between gap-2 w-full min-w-0">
                    <span
                      className={`inline-flex items-center justify-center px-2 py-0.5 rounded border font-mono text-[11px] font-bold shrink-0 ${STATUS_BADGE_CLASSES[cmd.runtimeStatus]}`}
                    >
                      {cmd.statusBadge}
                    </span>
                    <span
                      className={`text-[11px] font-semibold truncate min-w-0 ${
                        active ? "text-accent-100" : "text-zinc-300"
                      }`}
                    >
                      {cmd.stageLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Exact 3 Uniform RFC-2606 Scenario Presets (0.0000 CLS) */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
            3 · Synthetic RFC-2606 Scenario Presets
          </p>
          <div
            role="group"
            aria-label="Synthetic CLI scenario presets"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
          >
            {command.scenarios.map((sc) => {
              const active = sc.id === scenario.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`cli-scenario-${sc.id}`}
                  aria-pressed={active}
                  onClick={() => handleScenarioSelect(sc.id)}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_scenario_selected",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-semibold leading-snug truncate">
                    {sc.label}
                  </span>
                  <span
                    className={`block text-[11px] font-mono font-semibold mt-0.5 truncate ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    {sc.modeBadge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Deterministic Single-Line Summary Strip (weighted tracks, 0.0000 CLS) */}
        <div
          data-testid="cli-summary-strip"
          className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.85fr_1fr_1fr] gap-3 min-w-0"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Command
            </p>
            <p
              data-testid="cli-summary-command"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 whitespace-nowrap truncate"
            >
              {command.shortSyntax}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Runtime Status
            </p>
            <p
              data-testid="cli-summary-status"
              className={`text-xs sm:text-sm font-mono font-semibold whitespace-nowrap truncate ${
                command.runtimeStatus === "working"
                  ? "text-emerald-300"
                  : "text-amber-300"
              }`}
            >
              {command.summaryStatusLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Local Config
            </p>
            <p
              data-testid="cli-summary-config"
              className="text-xs sm:text-sm font-mono font-semibold text-accent-200 whitespace-nowrap truncate"
            >
              {command.summaryConfigLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Exit &amp; Runtime
            </p>
            <p
              data-testid="cli-summary-behavior"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 whitespace-nowrap truncate"
            >
              {command.summaryBehaviorLabel}
            </p>
          </div>
        </div>

        {/* Row 4: Output View Tabs (WAI-ARIA tablist) + Share Link + 3 Copy Buttons + Locked Output Box */}
        <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">
                hustlemail-cli-runbook ({command.id})
              </span>
            </div>
            <button
              ref={copyLinkButtonRef}
              type="button"
              data-testid="cli-copy-link"
              onClick={handleCopyLink}
              {...buildCliRefTelemetryAttributes({
                event: "cli_ref_link_copied",
                surface: BUILDER_SURFACE,
              })}
              className="inline-flex items-center justify-center gap-1.5 w-full sm:w-[180px] shrink-0 min-h-[44px] px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              {linkCopyStatus === "copied" ? (
                <>
                  <Check
                    className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Copied link!</span>
                </>
              ) : linkCopyStatus === "fallback" ? (
                <>
                  <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Select link</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Copy scenario link</span>
                </>
              )}
            </button>
          </div>

          {/* WAI-ARIA Tablist (3 output tabs; responsive labels prevent 375px & 640px overflow) */}
          <div
            role="tablist"
            aria-label="Generated CLI output formats"
            className="grid grid-cols-3 gap-2 min-w-0"
          >
            {CLI_OUTPUT_TAB_IDS.map((tabId, idx) => {
              const selected = activeTab === tabId;
              const meta = OUTPUT_TAB_META[tabId];
              return (
                <button
                  key={tabId}
                  ref={(el) => {
                    tabButtonRefs.current[tabId] = el;
                  }}
                  id={`${baseId}-tab-${tabId}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={selected ? 0 : -1}
                  data-testid={`cli-tab-${tabId}`}
                  onClick={() => handleTabSelect(tabId)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  {...buildCliRefTelemetryAttributes({
                    event: "cli_ref_output_tab_changed",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`min-h-[44px] px-1.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    selected
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  {tabId === "command" && (
                    <Terminal
                      className="w-3.5 h-3.5 shrink-0 hidden md:inline"
                      aria-hidden="true"
                    />
                  )}
                  {tabId === "config" && (
                    <FileCode2
                      className="w-3.5 h-3.5 shrink-0 hidden md:inline"
                      aria-hidden="true"
                    />
                  )}
                  {tabId === "markdown" && (
                    <FileText
                      className="w-3.5 h-3.5 shrink-0 hidden md:inline"
                      aria-hidden="true"
                    />
                  )}
                  <span className="sm:hidden">{meta.mobileLabel}</span>
                  <span className="hidden sm:inline">{meta.label}</span>
                </button>
              );
            })}
          </div>

          {/* 3 Dedicated Copy Buttons strictly OUTSIDE role="tablist" (0px overflow at 375px & 640px) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
            {(
              [
                {
                  id: "command" as const,
                  mobileLabel: "Copy CLI",
                  fullLabel: "Copy Command",
                  mobileFallback: "Select CLI",
                  fullFallback: "Select Command",
                  testId: "cli-copy-command",
                  telemetry: "cli_ref_command_copied" as const,
                  spanClass: "",
                },
                {
                  id: "config" as const,
                  mobileLabel: "Copy Config",
                  fullLabel: "Copy mail.config.ts",
                  mobileFallback: "Select Config",
                  fullFallback: "Select mail.config.ts",
                  testId: "cli-copy-config",
                  telemetry: "cli_ref_config_copied" as const,
                  spanClass: "",
                },
                {
                  id: "markdown" as const,
                  mobileLabel: "Copy Markdown",
                  fullLabel: "Copy Markdown",
                  mobileFallback: "Select Markdown",
                  fullFallback: "Select Markdown",
                  testId: "cli-copy-markdown",
                  telemetry: "cli_ref_markdown_copied" as const,
                  spanClass: "col-span-2 sm:col-span-1",
                },
              ] as const
            ).map((btn) => {
              const isCopied =
                copyStatus === "copied" && copiedTarget === btn.id;
              const isFallback =
                copyStatus === "fallback" && fallbackTarget === btn.id;
              return (
                <button
                  key={btn.id}
                  ref={(el) => {
                    copyButtonRefs.current[btn.id] = el;
                  }}
                  type="button"
                  data-testid={btn.testId}
                  onClick={() => handleCopyExport(btn.id)}
                  {...buildCliRefTelemetryAttributes({
                    event: btn.telemetry,
                    surface: BUILDER_SURFACE,
                  })}
                  className={`${btn.spanClass} min-h-[44px] w-full px-2 md:px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap min-w-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400`}
                >
                  {isCopied ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Copied!</span>
                    </>
                  ) : isFallback ? (
                    <>
                      <Copy
                        className="w-3.5 h-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="md:hidden">{btn.mobileFallback}</span>
                      <span className="hidden md:inline">
                        {btn.fullFallback}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy
                        className="w-3.5 h-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="md:hidden">{btn.mobileLabel}</span>
                      <span className="hidden md:inline">{btn.fullLabel}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Single Persistent Locked-Height Tabpanel Output Box (0.0000 CLS across textarea & link fallback overlay) */}
          <div
            id={`${baseId}-panel`}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-${activeTab}`}
            className="relative h-[22rem] w-full"
          >
            {copyStatus === "fallback" ? (
              <textarea
                ref={fallbackTextareaRef}
                readOnly
                spellCheck={false}
                value={activeOutput}
                data-testid="cli-copy-fallback"
                aria-label={`${OUTPUT_TAB_META[activeTab].label} for manual copy`}
                aria-describedby={`${baseId}-copy-caption`}
                onKeyDown={handleFallbackKeyDown}
                className="block h-full w-full resize-none rounded-xl border border-accent-400 bg-zinc-950 text-zinc-100 p-4 text-xs font-mono leading-5 [color-scheme:dark] selection:bg-accent-600 selection:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              />
            ) : (
              <div
                ref={previewScrollRef}
                role="region"
                aria-label={`Generated ${OUTPUT_TAB_META[activeTab].label} preview`}
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-zinc-950 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  linkCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="cli-preview-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{activeOutput}</code>
                </pre>
              </div>
            )}

            {/* Tier-3 scenario-link clipboard fallback overlay anchored inside locked-height frame (0.0000 CLS) */}
            {linkCopyStatus === "fallback" && (
              <div
                role="region"
                aria-label="Manual copy CLI scenario link"
                data-testid="cli-link-fallback"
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
                    data-testid="cli-link-fallback-close"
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
                  data-testid="cli-link-fallback-input"
                  type="text"
                  readOnly
                  spellCheck={false}
                  value={shareUrl}
                  aria-label="Canonical CLI builder scenario URL"
                  aria-describedby={`${baseId}-copy-caption`}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                />
              </div>
            )}
          </div>

          <p
            id={`${baseId}-copy-caption`}
            data-testid="cli-copy-caption"
            className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
          >
            {copyCaptionText}
          </p>
        </div>

        {/* Fixed-Height Contextual Conversion Bar strictly OUTSIDE role="tabpanel" (0.0px height delta) */}
        <div
          data-testid="cli-conversion-bar"
          className="rounded-xl border border-accent-400/70 bg-zinc-950/90 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0"
        >
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 self-start sm:self-auto ${
                  command.runtimeStatus === "working"
                    ? "bg-accent-500/20 border-accent-400/70 text-accent-200"
                    : "bg-amber-950/70 border-amber-400/70 text-amber-200"
                }`}
              >
                {command.conversionBadge}
              </span>
              <code className="font-mono text-xs text-zinc-300 bg-transparent p-0 min-w-0 truncate">
                {command.sourceLines}
              </code>
            </div>
            <p
              data-testid="cli-conversion-note"
              className="text-xs sm:text-sm text-zinc-200 leading-relaxed min-h-[6rem] sm:min-h-[4.5rem]"
            >
              {command.conversionNote}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <a
              data-testid="cli-builder-primary-cta"
              href={PRO_SIGNUP_HREF}
              onClick={handleCtaClick}
              {...buildCliRefTelemetryAttributes({
                event: "cli_ref_cta_clicked",
                surface: BUILDER_SURFACE,
              })}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start {PRO_TIER.name} ({PRO_TIER.price}/mo)
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              data-testid="cli-builder-secondary-cta"
              href={FREE_SIGNUP_HREF}
              onClick={handleCtaClick}
              {...buildCliRefTelemetryAttributes({
                event: "cli_ref_cta_clicked",
                surface: BUILDER_SURFACE,
              })}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start Free Forever
            </a>
          </div>
        </div>

        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcement}
        </p>
      </div>
    </section>
  );
}
