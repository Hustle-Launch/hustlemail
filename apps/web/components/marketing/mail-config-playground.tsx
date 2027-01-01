/**
 * Pure-client, zero-network, zero-PII interactive `mail.config.ts` Playground & Validator
 * embedded on `/docs#playground`.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, or `../../packages/*` runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations, ZERO editable
 *   free-text inputs (strictly closed-enum buttons, one overlaid `<input type="text" readOnly
 *   spellCheck={false}>` scenario-link fallback, and one overlaid `<textarea readOnly
 *   spellCheck={false}>` Markdown-spec fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect` via
 *   `parsePlaygroundSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly RFC-2606 `"example.com"` only; all string output is plain React text.
 * - Every interactive control meets `>=44px` touch target height, WCAG 1.4.11 (`border-zinc-500`)
 *   and WCAG AA contrast (`text-white` on `bg-accent-600`), explicit `aria-pressed` / `aria-disabled`,
 *   reserved heights (`0.0px` CLS), locked non-scrolling `relative h-[37.5rem]` code frame (`<=27`
 *   lines, zero vertical scroll trap) hosting the WCAG 2.4.11 Tier-3 fallback, and plain `<a href=...>` CTAs.
 * @module components/marketing/mail-config-playground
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
  Code2,
  Copy,
  FileText,
  Link2,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import {
  PLAYGROUND_ANCHOR_ID,
  PLAYGROUND_BOX_OPTIONS,
  PLAYGROUND_CTAS,
  PLAYGROUND_DOMAIN,
  PLAYGROUND_LARGE_FILE_STRATEGIES,
  PLAYGROUND_PRESETS,
  PLAYGROUND_ROUTE_OPTIONS,
  PLAYGROUND_SPAM_PROVIDERS,
  PLAYGROUND_SPAM_THRESHOLDS,
  PLAYGROUND_STORAGE_PROVIDERS,
  buildPlaygroundMailConfigObject,
  buildPlaygroundShareUrl,
  buildRouteResolutionRows,
  createPlaygroundStateFromPreset,
  formatPlaygroundConfigMarkdown,
  formatPlaygroundMailConfigTs,
  getPlaygroundPreset,
  parsePlaygroundSearchParams,
  resolveActiveCatchAllTarget,
  setPlaygroundCatchAll,
  setPlaygroundLargeFileStrategy,
  setPlaygroundSpamProvider,
  setPlaygroundSpamThreshold,
  setPlaygroundStorageProvider,
  togglePlaygroundBox,
  togglePlaygroundRoute,
  validatePlaygroundMailConfig,
  type PlaygroundBoxId,
  type PlaygroundLargeFileStrategy,
  type PlaygroundPresetId,
  type PlaygroundRouteId,
  type PlaygroundSpamProvider,
  type PlaygroundSpamThreshold,
  type PlaygroundState,
  type PlaygroundStorageProvider,
} from "@/lib/mail-config-playground";

export interface MailConfigPlaygroundProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyState = "idle" | "copied" | "fallback";
type LastCopyAction = "code" | "link" | "markdown" | null;

const THRESHOLD_LABELS: Readonly<Record<PlaygroundSpamThreshold, string>> = {
  0.5: "0.5 · Strict",
  0.7: "0.7 · Default",
  0.85: "0.85 · Relaxed",
};

const STRATEGY_LABELS: Readonly<Record<PlaygroundLargeFileStrategy, string>> = {
  bounce: "bounce",
  store: "store",
  byo: "byo",
};

const STORAGE_LABELS: Readonly<Record<PlaygroundStorageProvider, string>> = {
  convex: "convex",
  s3: "s3",
  uploadthing: "uploadthing",
};

function isStateEqualToPreset(state: PlaygroundState): boolean {
  const preset = getPlaygroundPreset(state.presetId) ?? PLAYGROUND_PRESETS[0];
  const base = preset.initialState;
  return (
    state.catchAllEnabled === base.catchAllEnabled &&
    state.spamProvider === base.spamProvider &&
    state.spamThreshold === base.spamThreshold &&
    state.largeFileStrategy === base.largeFileStrategy &&
    state.storageProvider === base.storageProvider &&
    state.enabledBoxes.length === base.enabledBoxes.length &&
    state.enabledBoxes.every((b, idx) => b === base.enabledBoxes[idx]) &&
    state.enabledRoutes.length === base.enabledRoutes.length &&
    state.enabledRoutes.every((r, idx) => r === base.enabledRoutes[idx])
  );
}

export function MailConfigPlayground({
  id = PLAYGROUND_ANCHOR_ID,
  headingLevel = "h2",
}: MailConfigPlaygroundProps) {
  const baseId = useId();
  const [state, setState] = useState<PlaygroundState>(() =>
    createPlaygroundStateFromPreset("founder-starter")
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
    const parsed = parsePlaygroundSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setState({
      presetId: parsed.presetId,
      enabledBoxes: [...parsed.enabledBoxes],
      enabledRoutes: [...parsed.enabledRoutes],
      catchAllEnabled: parsed.catchAllEnabled,
      spamProvider: parsed.spamProvider,
      spamThreshold: parsed.spamThreshold,
      largeFileStrategy: parsed.largeFileStrategy,
      storageProvider: parsed.storageProvider,
    });
  }, []);

  const activePreset = useMemo(
    () => getPlaygroundPreset(state.presetId) ?? PLAYGROUND_PRESETS[0],
    [state.presetId]
  );

  const rawConfigObject = useMemo(
    () => buildPlaygroundMailConfigObject(state),
    [state]
  );

  const validation = useMemo(
    () => validatePlaygroundMailConfig(rawConfigObject),
    [rawConfigObject]
  );

  const routeRows = useMemo(
    () => buildRouteResolutionRows(validation),
    [validation]
  );

  const formattedCode = useMemo(
    () => formatPlaygroundMailConfigTs(state),
    [state]
  );

  const shareUrl = useMemo(() => buildPlaygroundShareUrl(state), [state]);

  const markdownSpec = useMemo(
    () => formatPlaygroundConfigMarkdown(state),
    [state]
  );

  const catchAllTarget = useMemo(
    () => resolveActiveCatchAllTarget(state),
    [state]
  );

  const isAtDefault = useMemo(() => isStateEqualToPreset(state), [state]);
  const spamDisabled = state.spamProvider === "none";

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

  // Post-mount focus & select when entering Markdown spec clipboard-denied fallback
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

  const resetCopyOnMutation = () => {
    clearCopyTimer();
    clearLinkCopyTimer();
    clearMarkdownCopyTimer();
    setCopyState("idle");
    setLinkCopyStatus("idle");
    setMarkdownCopyStatus("idle");
    setLastCopyAction(null);
  };

  const announceConfigUpdate = (prefix: string, nextState: PlaygroundState) => {
    const nextValidation = validatePlaygroundMailConfig(
      buildPlaygroundMailConfigObject(nextState)
    );
    const status = nextValidation.success
      ? `Config valid with ${nextValidation.data.boxes.length} boxes.`
      : `Config invalid: ${nextValidation.issues[0]?.message ?? "Check schema fields."}`;
    setAnnouncement(`${prefix} ${status}`);
  };

  const handleSelectPreset = (presetId: PlaygroundPresetId) => {
    resetCopyOnMutation();
    const next = createPlaygroundStateFromPreset(presetId);
    setState(next);
    const def = getPlaygroundPreset(presetId);
    if (def) {
      announceConfigUpdate(`Loaded ${def.label} preset.`, next);
    }
  };

  const handleReset = () => {
    if (isAtDefault) return;
    resetCopyOnMutation();
    const next = createPlaygroundStateFromPreset(state.presetId);
    setState(next);
    announceConfigUpdate(`Reset ${activePreset.label} preset.`, next);
  };

  const handleToggleBox = (boxId: PlaygroundBoxId) => {
    resetCopyOnMutation();
    const next = togglePlaygroundBox(state, boxId);
    setState(next);
    const enabled = next.enabledBoxes.includes(boxId);
    announceConfigUpdate(
      `${boxId}@${PLAYGROUND_DOMAIN} ${enabled ? "enabled" : "disabled"}.`,
      next
    );
  };

  const handleToggleRoute = (routeId: PlaygroundRouteId) => {
    resetCopyOnMutation();
    const next = togglePlaygroundRoute(state, routeId);
    setState(next);
    const enabled = next.enabledRoutes.includes(routeId);
    announceConfigUpdate(
      `Route for ${routeId}@ ${enabled ? "enabled" : "disabled"}.`,
      next
    );
  };

  const handleToggleCatchAll = () => {
    resetCopyOnMutation();
    const next = setPlaygroundCatchAll(state, !state.catchAllEnabled);
    setState(next);
    announceConfigUpdate(
      `Catch-all fallback ${next.catchAllEnabled ? "enabled" : "disabled"}.`,
      next
    );
  };

  const handleSpamProvider = (provider: PlaygroundSpamProvider) => {
    if (provider === state.spamProvider) return;
    resetCopyOnMutation();
    const next = setPlaygroundSpamProvider(state, provider);
    setState(next);
    announceConfigUpdate(`Spam provider set to ${provider}.`, next);
  };

  const handleSpamThreshold = (threshold: PlaygroundSpamThreshold) => {
    if (spamDisabled || threshold === state.spamThreshold) return;
    resetCopyOnMutation();
    const next = setPlaygroundSpamThreshold(state, threshold);
    setState(next);
    announceConfigUpdate(`Spam threshold set to ${threshold}.`, next);
  };

  const handleLargeFileStrategy = (strategy: PlaygroundLargeFileStrategy) => {
    if (strategy === state.largeFileStrategy) return;
    resetCopyOnMutation();
    const next = setPlaygroundLargeFileStrategy(state, strategy);
    setState(next);
    announceConfigUpdate(`Attachment strategy set to ${strategy}.`, next);
  };

  const handleStorageProvider = (provider: PlaygroundStorageProvider) => {
    if (provider === state.storageProvider) return;
    resetCopyOnMutation();
    const next = setPlaygroundStorageProvider(state, provider);
    setState(next);
    announceConfigUpdate(`Storage provider set to ${provider}.`, next);
  };

  const handleCopyCode = async () => {
    clearCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction("code");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(formattedCode);
        setCopyState("copied");
        setAnnouncement(
          `Copied mail.config.ts for ${PLAYGROUND_DOMAIN} (${activePreset.label}).`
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
          "Copied canonical mail.config.ts playground scenario link to clipboard."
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
        "Markdown spec selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
      );
      return;
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(markdownSpec);
        setMarkdownCopyStatus("copied");
        setAnnouncement(
          `Copied Markdown mail.config.ts spec for ${PLAYGROUND_DOMAIN} (${activePreset.label}).`
        );
        markdownCopyTimerRef.current = window.setTimeout(() => {
          setMarkdownCopyStatus("idle");
          markdownCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown spec is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown spec is selected below—press Ctrl+C or Cmd+C, or Esc to close."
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
      ? "Clipboard blocked. Markdown spec selected above—press Ctrl+C/Cmd+C, or Esc to close."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : lastCopyAction === "markdown" && markdownCopyStatus === "copied"
          ? "Copied Markdown mail.config.ts spec (example.com, zero PII, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical playground link. Shares allowlisted example.com config IDs only."
            : lastCopyAction === "code" && copyState === "copied"
              ? "Copied generated example.com mail.config.ts TypeScript snippet to clipboard."
              : copyState === "fallback"
                ? "Clipboard blocked. Click the config box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown mail.config.ts spec (example.com, zero PII, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical playground link. Shares allowlisted example.com config IDs only."
                    : copyState === "copied"
                      ? "Copied generated example.com mail.config.ts TypeScript snippet to clipboard."
                      : "Zero PII, zero network calls—copy shareable links or Markdown specs for example.com.";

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
            <Code2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            Interactive mail.config.ts Playground
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Build &amp; validate mail.config.ts live in your browser
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Pick a preset, toggle boxes, routing rules, spam scoring, and
            attachment storage, and inspect live{" "}
            <code className="font-mono text-zinc-100">@hustlemail/config</code>{" "}
            schema validation and route resolution on{" "}
            <code className="font-mono text-zinc-100">{PLAYGROUND_DOMAIN}</code>
            . Runs 100% client-side with zero network requests and zero PII.
          </p>
        </div>

        {/* Preset selector */}
        <div className="min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Preset template
            </p>
            <button
              type="button"
              data-testid="playground-reset"
              aria-disabled={isAtDefault}
              onClick={handleReset}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-medium shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                isAtDefault
                  ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                  : "border-zinc-500 bg-white/5 text-zinc-100 hover:bg-white/10 hover:border-accent-400/70 hover:text-white"
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Reset preset
            </button>
          </div>

          <div
            role="group"
            aria-label="mail.config.ts preset templates"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0"
          >
            {PLAYGROUND_PRESETS.map((preset) => {
              const active = preset.id === activePreset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`playground-preset-${preset.id}`}
                  aria-pressed={active}
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`min-h-[52px] px-4 py-2.5 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white"
                      : "border-zinc-500 bg-zinc-950/70 text-zinc-100 hover:bg-white/[0.07] hover:border-accent-400/70"
                  }`}
                >
                  <div className="text-sm font-semibold leading-snug">
                    {preset.label}
                  </div>
                  <div
                    className={`text-xs mt-0.5 ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    {preset.badge}
                  </div>
                </button>
              );
            })}
          </div>

          <p
            data-testid="playground-preset-summary"
            className="text-xs sm:text-sm text-zinc-300 leading-relaxed min-h-[4.75rem] sm:min-h-[3rem]"
          >
            {activePreset.summary}
          </p>
        </div>

        {/* Main 2-column controls + live output grid */}
        <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-6 lg:gap-8 items-start min-w-0">
          {/* Left column: interactive controls */}
          <div className="space-y-5 min-w-0">
            {/* Boxes */}
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Boxes ({state.enabledBoxes.length} enabled)
              </legend>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
                {PLAYGROUND_BOX_OPTIONS.map((box) => {
                  const active = state.enabledBoxes.includes(box.id);
                  return (
                    <button
                      key={box.id}
                      type="button"
                      data-testid={`playground-box-${box.id}`}
                      aria-pressed={active}
                      onClick={() => handleToggleBox(box.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block font-mono text-xs font-semibold leading-tight">
                        {box.label}
                      </span>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {box.kindLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Uncheck every box to test{" "}
                <code className="font-mono text-zinc-300">
                  MailConfigSchema
                </code>{" "}
                rejection when <code className="font-mono text-zinc-300">boxes</code> is
                omitted.
              </p>
            </fieldset>

            {/* Routes & Catch-All */}
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Routes &amp; Catch-All
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                {PLAYGROUND_ROUTE_OPTIONS.map((route) => {
                  const active = state.enabledRoutes.includes(route.id);
                  return (
                    <button
                      key={route.id}
                      type="button"
                      data-testid={`playground-route-${route.id}`}
                      aria-pressed={active}
                      onClick={() => handleToggleRoute(route.id)}
                      className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block font-mono text-xs font-semibold">
                        routes.{route.id}
                      </span>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {active ? "Explicit fan-out active" : "Direct delivery"}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  data-testid="playground-catchall-toggle"
                  aria-pressed={state.catchAllEnabled}
                  onClick={handleToggleCatchAll}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    state.catchAllEnabled
                      ? "border-accent-400 bg-accent-600 text-white"
                      : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span className="block font-mono text-xs font-semibold">
                    catchAll + routes[&quot;*&quot;]
                  </span>
                  <span
                    className={`block text-[11px] mt-0.5 ${
                      state.catchAllEnabled ? "text-accent-100" : "text-zinc-400"
                    }`}
                  >
                    {state.catchAllEnabled
                      ? catchAllTarget
                        ? `Fallback -> ${catchAllTarget}@`
                        : "Needs >=1 enabled box"
                      : "Catch-all disabled"}
                  </span>
                </button>
              </div>
            </fieldset>

            {/* Spam detection */}
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Spam Detection
              </legend>
              <div className="space-y-2.5">
                <div
                  role="group"
                  aria-label="Spam provider"
                  className="grid grid-cols-2 gap-2"
                >
                  {PLAYGROUND_SPAM_PROVIDERS.map((provider) => {
                    const active = state.spamProvider === provider;
                    return (
                      <button
                        key={provider}
                        type="button"
                        data-testid={`playground-spam-provider-${provider}`}
                        aria-pressed={active}
                        onClick={() => handleSpamProvider(provider)}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                          active
                            ? "border-accent-400 bg-accent-600 text-white"
                            : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                        }`}
                      >
                        {provider}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Spam threshold"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  {PLAYGROUND_SPAM_THRESHOLDS.map((threshold) => {
                    const active = state.spamThreshold === threshold;
                    return (
                      <button
                        key={threshold}
                        type="button"
                        data-testid={`playground-spam-threshold-${String(threshold).replace(".", "-")}`}
                        aria-pressed={active}
                        aria-disabled={spamDisabled}
                        onClick={() => handleSpamThreshold(threshold)}
                        className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                          spamDisabled
                            ? "border-zinc-500 bg-zinc-950/60 text-zinc-400 cursor-not-allowed"
                            : active
                              ? "border-accent-400 bg-accent-600 text-white"
                              : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                        }`}
                      >
                        {THRESHOLD_LABELS[threshold]}
                      </button>
                    );
                  })}
                </div>

                {/* Always mounted for 0.0px CLS */}
                <p
                  data-testid="playground-spam-note"
                  className="text-xs text-zinc-300 leading-relaxed min-h-[2.75rem] sm:min-h-[1.5rem]"
                >
                  {spamDisabled
                    ? 'AI scoring disabled (provider: "none"). Threshold value stays schema-valid.'
                    : "Threshold (0..1) tunes OpenRouter AI spam scoring; 0.7 is the schema default."}
                </p>
              </div>
            </fieldset>

            {/* Attachments */}
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Attachments (maxSize: &quot;10mb&quot;)
              </legend>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-xs text-zinc-300 font-medium">
                    largeFileStrategy
                  </p>
                  <div
                    role="group"
                    aria-label="Attachment large file strategy"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    {PLAYGROUND_LARGE_FILE_STRATEGIES.map((strategy) => {
                      const active = state.largeFileStrategy === strategy;
                      return (
                        <button
                          key={strategy}
                          type="button"
                          data-testid={`playground-strategy-${strategy}`}
                          aria-pressed={active}
                          onClick={() => handleLargeFileStrategy(strategy)}
                          className={`min-h-[44px] px-3 py-2 rounded-lg border font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                            active
                              ? "border-accent-400 bg-accent-600 text-white"
                              : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                          }`}
                        >
                          {STRATEGY_LABELS[strategy]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs text-zinc-300 font-medium">
                    storageProvider
                  </p>
                  <div
                    role="group"
                    aria-label="Attachment storage provider"
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                  >
                    {PLAYGROUND_STORAGE_PROVIDERS.map((provider) => {
                      const active = state.storageProvider === provider;
                      return (
                        <button
                          key={provider}
                          type="button"
                          data-testid={`playground-storage-${provider}`}
                          aria-pressed={active}
                          onClick={() => handleStorageProvider(provider)}
                          className={`min-h-[44px] px-3 py-2 rounded-lg border font-mono text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                            active
                              ? "border-accent-400 bg-accent-600 text-white"
                              : "border-zinc-500 bg-zinc-900/80 text-zinc-200 hover:bg-white/[0.08] hover:border-accent-400/70"
                          }`}
                        >
                          {STORAGE_LABELS[provider]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </fieldset>
          </div>

          {/* Right column: live validation badge + TypeScript snippet + resolved route table */}
          <div className="space-y-5 min-w-0">
            {/* Live Valid/Invalid Status Banner (reserved height, icon + text WCAG 1.4.1) */}
            <div
              data-testid="playground-validation-status"
              className={`rounded-xl border p-3.5 min-h-[6.5rem] sm:min-h-[5rem] flex items-center gap-3 min-w-0 ${
                validation.success
                  ? "border-emerald-400/70 bg-emerald-950/35 text-emerald-100"
                  : "border-amber-400/70 bg-amber-950/40 text-amber-100"
              }`}
            >
              {validation.success ? (
                <CheckCircle2
                  className="w-5 h-5 text-emerald-300 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className="w-5 h-5 text-amber-300 shrink-0"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-testid="playground-validation-badge"
                    className={`inline-flex items-center justify-center min-w-[72px] px-2 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider ${
                      validation.success
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/70"
                        : "bg-amber-500/20 text-amber-200 border border-amber-400/70"
                    }`}
                  >
                    {validation.success ? "Valid" : "Invalid"}
                  </span>
                  <span className="text-xs font-mono text-zinc-200">
                    MailConfigSchema
                  </span>
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  {validation.success
                    ? `Passes @hustlemail/config validation (${validation.data.boxes.length} ${validation.data.boxes.length === 1 ? "box" : "boxes"}, domain "${validation.data.domain}").`
                    : validation.issues[0]?.message ??
                      "Schema validation failed."}
                </p>
              </div>
            </div>

            {/* Generated TypeScript mail.config.ts (outer non-scrolling relative h-[37.5rem], <=27 lines, 0.0000 CLS) */}
            <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row sm:items-center lg:items-stretch xl:items-center sm:justify-between gap-2 min-w-0">
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0 flex-1">
                    <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate font-mono">
                      mail.config.ts ({PLAYGROUND_DOMAIN})
                    </span>
                  </div>
                  <button
                    type="button"
                    data-testid="playground-copy-code"
                    onClick={handleCopyCode}
                    className="inline-flex items-center justify-center gap-1.5 w-full sm:w-[144px] lg:w-full xl:w-[144px] shrink-0 min-h-[44px] px-3 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                          : "Copy config"}
                    </span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2 min-w-0">
                  <button
                    ref={copyLinkButtonRef}
                    type="button"
                    data-testid="playground-copy-link"
                    onClick={handleCopyLink}
                    className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-zinc-900/90 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                    data-testid="playground-copy-markdown"
                    onClick={handleCopyMarkdown}
                    className="inline-flex items-center justify-center gap-1.5 w-full min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-zinc-900/90 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                      className="inline-block w-[128px] text-center"
                    >
                      {markdownCopyStatus === "copied"
                        ? "Copied Markdown!"
                        : markdownCopyStatus === "fallback"
                          ? "Select Markdown"
                          : "Copy Markdown spec"}
                    </span>
                  </button>
                </div>
              </div>

              <div
                className={`relative h-[37.5rem] w-full rounded-xl border overflow-hidden bg-black/80 transition-colors min-w-0 ${
                  linkCopyStatus === "fallback" ||
                  markdownCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <div
                  role="region"
                  aria-label={`Generated mail.config.ts for ${PLAYGROUND_DOMAIN}`}
                  tabIndex={0}
                  className="h-full w-full overflow-auto [color-scheme:dark] p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
                >
                  <pre
                    data-testid="playground-code-output"
                    className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                  >
                    <code>{formattedCode}</code>
                  </pre>
                </div>

                {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
                {linkCopyStatus === "fallback" && (
                  <div
                    role="region"
                    aria-label="Manual copy playground scenario link"
                    data-testid="playground-link-fallback"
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
                        data-testid="playground-link-fallback-close"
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
                      data-testid="playground-link-fallback-input"
                      type="text"
                      readOnly
                      spellCheck={false}
                      value={shareUrl}
                      aria-label="Canonical mail.config.ts playground scenario URL"
                      aria-describedby={`${baseId}-copy-caption`}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    />
                  </div>
                )}

                {/* Tier-3 Markdown spec clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
                {markdownCopyStatus === "fallback" && (
                  <div
                    role="region"
                    aria-label="Manual copy playground Markdown specification"
                    data-testid="playground-markdown-fallback"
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
                        Copy Markdown spec (Ctrl+C / Cmd+C)
                      </label>
                      <button
                        type="button"
                        data-testid="playground-markdown-fallback-close"
                        aria-label="Close manual Markdown spec box"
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
                      data-testid="playground-markdown-fallback-textarea"
                      readOnly
                      spellCheck={false}
                      rows={6}
                      value={markdownSpec}
                      aria-label="Canonical mail.config.ts playground Markdown specification"
                      aria-describedby={`${baseId}-copy-caption`}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 h-36 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    />
                  </div>
                )}
              </div>

              <p
                id={`${baseId}-copy-caption`}
                data-testid="playground-copy-caption"
                className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
              >
                {copyCaptionText}
              </p>

              <p className="text-xs text-zinc-400 leading-relaxed">
                Validate locally with{" "}
                <code className="font-mono text-zinc-300">
                  bun run config:validate
                </code>
                . Supply{" "}
                <code className="font-mono text-zinc-300">RESEND_API_KEY</code>{" "}
                via environment variables—never commit secrets.
              </p>
            </div>

            {/* Live Resolved Route Recipients Table (fixed 5 rows, min-h-[17.5rem] for 0.0px CLS) */}
            <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h3 className="text-sm font-semibold text-white">
                  Live Route Resolution (
                  <code className="font-mono text-accent-300">
                    getRouteRecipients
                  </code>
                  )
                </h3>
              </div>

              <div
                role="region"
                aria-label="Resolved route recipients for example.com"
                tabIndex={0}
                className="overflow-x-auto min-h-[17.5rem] rounded-lg border border-zinc-500 bg-black/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
              >
                <table
                  data-testid="playground-route-table"
                  className="w-full text-left text-xs border-collapse"
                >
                  <thead>
                    <tr className="border-b border-zinc-500 bg-white/[0.03] text-zinc-300">
                      <th scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                        Inbound Address
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                        Resolved Recipients
                      </th>
                      <th scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">
                        Match
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-500">
                    {routeRows.map((row) => (
                      <tr key={row.probe} className="h-11">
                        <th
                          scope="row"
                          className="px-3 py-2 font-mono font-normal text-zinc-100 whitespace-nowrap"
                        >
                          {row.address}
                        </th>
                        <td
                          data-testid={`playground-route-result-${row.probe}`}
                          className="px-3 py-2 font-mono text-zinc-200 whitespace-nowrap"
                        >
                          {row.recipientsLabel}
                        </td>
                        <td className="px-3 py-2 text-zinc-300 whitespace-nowrap">
                          {row.matchType}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom conversion CTA strip */}
        <div className="pt-2 border-t border-zinc-500 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-xs sm:text-sm text-zinc-300">
            Ready to deploy your real{" "}
            <code className="font-mono text-zinc-100">mail.config.ts</code>?
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            {PLAYGROUND_CTAS.map((cta, index) => (
              <a
                key={cta.href}
                href={cta.href}
                {...(cta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  index === 0
                    ? "bg-accent-600 hover:bg-accent-700 text-white"
                    : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                }`}
              >
                {cta.label}
                {index === 0 && (
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
              </a>
            ))}
          </div>
        </div>

        {/* Polite screen-reader announcements (empty on initial mount) */}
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
