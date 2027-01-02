/**
 * Pure-client, zero-network, zero-PII interactive API & Webhook Schema / cURL Builder
 * embedded on `/docs/api#api-webhook-reference-builder`.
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
 *   via `parseApiBuilderSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Guaranteed `0.0000` CLS across category filtering, endpoint switching, scenario switches,
 *   tab switches, and clipboard-denied fallback swaps (fixed `h-[16rem]` endpoint list with
 *   `[scrollbar-gutter:stable]`, exact 3 uniform scenarios per endpoint, locked
 *   `relative h-[22rem]` output box hosting overlaid scenario-link fallback with
 *   WCAG 2.4.11 `onBlur` auto-dismiss & Safari `mousedown` guard, fixed link-button
 *   width on `sm+`, and reserved caption height `min-h-[4.5rem] sm:min-h-[2.75rem]`).
 * - Full WAI-ARIA `role="tablist"` / `role="tab"` / `role="tabpanel"` with arrow-key roving
 *   tabindex; multi-button Tier-3 clipboard fallback automatically switches `activeTab` to
 *   the requested format and returns Escape focus to the exact triggering Copy button.
 * @module components/marketing/api-webhook-reference-builder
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
  Code2,
  Copy,
  FileText,
  Link2,
  RotateCcw,
  Terminal,
  X,
} from "lucide-react";
import {
  API_CATEGORY_OPTIONS,
  API_DOCS_BUILDER_ANCHOR_ID,
  API_OUTPUT_TAB_IDS,
  DEFAULT_API_CATEGORY,
  DEFAULT_API_ENDPOINT_ID,
  DEFAULT_API_OUTPUT_TAB,
  DEFAULT_API_SCENARIO_ID,
  FREE_SIGNUP_HREF,
  PRO_SIGNUP_HREF,
  TOTAL_DOCUMENTED_ENDPOINTS,
  buildApiBuilderShareUrl,
  buildApiRefTelemetryAttributes,
  buildEndpointCurlCommand,
  emitApiRefTelemetryEvent,
  formatApiEndpointSpecMarkdown,
  formatEndpointPayloadJson,
  getApiCategoryCount,
  getApiEndpointsByCategory,
  parseApiBuilderSearchParams,
  resolveApiEndpointAndScenario,
  type ApiCategoryId,
  type ApiHttpMethod,
  type ApiOutputTabId,
} from "@/lib/api-reference-playbook";
import { getPricingTier } from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

export interface ApiWebhookReferenceBuilderProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyState = "idle" | "copied" | "fallback";

const BUILDER_SURFACE = "docs_api_builder" as const;

const METHOD_BADGE_CLASSES: Readonly<Record<ApiHttpMethod, string>> =
  Object.freeze({
    GET: "bg-zinc-950 border-zinc-300 text-emerald-200",
    POST: "bg-zinc-950 border-zinc-300 text-sky-200",
  });

const OUTPUT_TAB_META: Readonly<
  Record<
    ApiOutputTabId,
    { readonly label: string; readonly shortLabel: string; readonly fileLabel: string }
  >
> = Object.freeze({
  curl: Object.freeze({
    label: "cURL Command",
    shortLabel: "cURL",
    fileLabel: "example-request.sh",
  }),
  json: Object.freeze({
    label: "JSON Payload",
    shortLabel: "JSON",
    fileLabel: "synthetic-payload.json",
  }),
  markdown: Object.freeze({
    label: "Markdown Spec",
    shortLabel: "Markdown",
    fileLabel: "endpoint-spec.md",
  }),
});

export function ApiWebhookReferenceBuilder({
  id = API_DOCS_BUILDER_ANCHOR_ID,
  headingLevel = "h2",
}: ApiWebhookReferenceBuilderProps) {
  const baseId = useId();
  const [category, setCategory] = useState<ApiCategoryId>(DEFAULT_API_CATEGORY);
  const [endpointId, setEndpointId] = useState<string>(DEFAULT_API_ENDPOINT_ID);
  const [scenarioId, setScenarioId] = useState<string>(DEFAULT_API_SCENARIO_ID);
  const [activeTab, setActiveTab] = useState<ApiOutputTabId>(
    DEFAULT_API_OUTPUT_TAB
  );
  const [copyStatus, setCopyStatus] = useState<CopyState>("idle");
  const [copiedTarget, setCopiedTarget] = useState<ApiOutputTabId | null>(null);
  const [fallbackTarget, setFallbackTarget] = useState<ApiOutputTabId | null>(
    null
  );
  const [linkCopyStatus, setLinkCopyStatus] = useState<CopyState>("idle");
  const [announcement, setAnnouncement] = useState<string>("");

  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);
  const endpointListRef = useRef<HTMLDivElement | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const fallbackTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyLinkButtonRef = useRef<HTMLButtonElement | null>(null);
  const linkFallbackInputRef = useRef<HTMLInputElement | null>(null);

  // Strictly post-hydration query readback: preserves `force-static` SSR & 0.0000 CLS.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parsed = parseApiBuilderSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setCategory(parsed.category);
    setEndpointId(parsed.endpointId);
    setScenarioId(parsed.scenarioId);
    setActiveTab(parsed.activeTab);
  }, []);

  const tabButtonRefs = useRef<Record<ApiOutputTabId, HTMLButtonElement | null>>({
    curl: null,
    json: null,
    markdown: null,
  });

  const copyButtonRefs = useRef<Record<ApiOutputTabId, HTMLButtonElement | null>>({
    curl: null,
    json: null,
    markdown: null,
  });

  const filteredEndpoints = useMemo(
    () => getApiEndpointsByCategory(category),
    [category]
  );

  const { endpoint, scenario } = useMemo(
    () => resolveApiEndpointAndScenario(endpointId, scenarioId),
    [endpointId, scenarioId]
  );

  const curlOutput = useMemo(
    () => buildEndpointCurlCommand(endpoint.id, scenario.id),
    [endpoint.id, scenario.id]
  );

  const jsonOutput = useMemo(
    () => formatEndpointPayloadJson(endpoint.id, scenario.id),
    [endpoint.id, scenario.id]
  );

  const markdownOutput = useMemo(
    () => formatApiEndpointSpecMarkdown(endpoint.id, scenario.id),
    [endpoint.id, scenario.id]
  );

  const outputByTab: Readonly<Record<ApiOutputTabId, string>> = useMemo(
    () => ({
      curl: curlOutput,
      json: jsonOutput,
      markdown: markdownOutput,
    }),
    [curlOutput, jsonOutput, markdownOutput]
  );

  const activeOutput = outputByTab[activeTab];

  const shareUrl = useMemo(
    () =>
      buildApiBuilderShareUrl({
        category,
        endpointId: endpoint.id,
        scenarioId: scenario.id,
        activeTab,
      }),
    [category, endpoint.id, scenario.id, activeTab]
  );

  const isAtDefault =
    category === DEFAULT_API_CATEGORY &&
    endpoint.id === DEFAULT_API_ENDPOINT_ID &&
    scenario.id === DEFAULT_API_SCENARIO_ID &&
    activeTab === DEFAULT_API_OUTPUT_TAB;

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

  const handleCategorySelect = (nextCategory: ApiCategoryId) => {
    resetCopyState();
    setCategory(nextCategory);
    const nextList = getApiEndpointsByCategory(nextCategory);
    if (endpointListRef.current) {
      endpointListRef.current.scrollTop = 0;
    }
    const stillVisible = nextList.some((ep) => ep.id === endpoint.id);
    if (!stillVisible && nextList.length > 0) {
      const first = nextList[0];
      setEndpointId(first.id);
      setScenarioId(first.scenarios[0].id);
      resetPreviewScroll();
      setAnnouncement(
        `Filtered to ${nextCategory} (${nextList.length} endpoints). Selected ${first.method} ${first.path}.`
      );
    } else {
      setAnnouncement(
        `Filtered to ${nextCategory} (${nextList.length} endpoints).`
      );
    }
    emitApiRefTelemetryEvent({
      event: "api_ref_category_filtered",
      surface: BUILDER_SURFACE,
    });
  };

  const handleEndpointSelect = (nextId: string) => {
    const resolved = resolveApiEndpointAndScenario(nextId, undefined);
    resetCopyState();
    setEndpointId(resolved.endpoint.id);
    setScenarioId(resolved.scenario.id);
    resetPreviewScroll();
    emitApiRefTelemetryEvent({
      event: "api_ref_endpoint_selected",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement(
      `Selected ${resolved.endpoint.method} ${resolved.endpoint.path} (${resolved.scenario.label}, ${resolved.scenario.statusBadge}).`
    );
  };

  const handleScenarioSelect = (nextScenarioId: string) => {
    const resolved = resolveApiEndpointAndScenario(endpoint.id, nextScenarioId);
    resetCopyState();
    setScenarioId(resolved.scenario.id);
    resetPreviewScroll();
    emitApiRefTelemetryEvent({
      event: "api_ref_scenario_selected",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement(
      `Selected scenario ${resolved.scenario.label} (${resolved.scenario.statusBadge}) for ${resolved.endpoint.method} ${resolved.endpoint.path}.`
    );
  };

  const handleTabSelect = (nextTab: ApiOutputTabId) => {
    resetCopyState();
    setActiveTab(nextTab);
    resetPreviewScroll();
    emitApiRefTelemetryEvent({
      event: "api_ref_output_tab_changed",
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
      targetIndex = (currentIndex + 1) % API_OUTPUT_TAB_IDS.length;
    } else if (e.key === "ArrowLeft") {
      targetIndex =
        (currentIndex - 1 + API_OUTPUT_TAB_IDS.length) %
        API_OUTPUT_TAB_IDS.length;
    } else if (e.key === "Home") {
      targetIndex = 0;
    } else if (e.key === "End") {
      targetIndex = API_OUTPUT_TAB_IDS.length - 1;
    }
    if (targetIndex !== null) {
      e.preventDefault();
      const nextTab = API_OUTPUT_TAB_IDS[targetIndex];
      handleTabSelect(nextTab);
      tabButtonRefs.current[nextTab]?.focus();
    }
  };

  const handleReset = () => {
    if (isAtDefault) return;
    resetCopyState();
    setCategory(DEFAULT_API_CATEGORY);
    setEndpointId(DEFAULT_API_ENDPOINT_ID);
    setScenarioId(DEFAULT_API_SCENARIO_ID);
    setActiveTab(DEFAULT_API_OUTPUT_TAB);
    if (endpointListRef.current) {
      endpointListRef.current.scrollTop = 0;
    }
    resetPreviewScroll();
    emitApiRefTelemetryEvent({
      event: "api_ref_builder_reset",
      surface: BUILDER_SURFACE,
    });
    setAnnouncement("Reset API & Webhook builder to default selection.");
  };

  const handleCopyExport = async (target: ApiOutputTabId) => {
    clearCopyTimer();
    clearLinkCopyTimer();
    setLinkCopyStatus("idle");
    const textToCopy = outputByTab[target];
    const telemetryEvent =
      target === "curl"
        ? "api_ref_curl_copied"
        : target === "json"
          ? "api_ref_json_copied"
          : "api_ref_markdown_copied";

    emitApiRefTelemetryEvent({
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
          `Copied ${OUTPUT_TAB_META[target].label} for ${endpoint.method} ${endpoint.path} to clipboard.`
        );
        copyTimerRef.current = window.setTimeout(() => {
          setCopyStatus("idle");
          setCopiedTarget(null);
          copyTimerRef.current = null;
        }, 2500);
        return;
      }

      // Clipboard API unavailable: sync activeTab to requested format & enter Tier-3 fallback
      setActiveTab(target);
      setCopiedTarget(null);
      setFallbackTarget(target);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard unavailable. ${OUTPUT_TAB_META[target].label} is selected below — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    } catch {
      // Clipboard denied: sync activeTab to requested format & enter Tier-3 fallback
      setActiveTab(target);
      setCopiedTarget(null);
      setFallbackTarget(target);
      setCopyStatus("fallback");
      setAnnouncement(
        `Clipboard permission denied. ${OUTPUT_TAB_META[target].label} is selected below — press Ctrl+C or Cmd+C, or Esc to close.`
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopyTimer();
    clearCopyTimer();
    setCopyStatus("idle");
    setCopiedTarget(null);
    setFallbackTarget(null);
    emitApiRefTelemetryEvent({
      event: "api_ref_link_copied",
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
        setAnnouncement("Copied canonical API scenario link to clipboard.");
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
    emitApiRefTelemetryEvent({
      event: "api_ref_cta_clicked",
      surface: BUILDER_SURFACE,
    });
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  // All 5 caption states strictly <= 95 chars so min-h-[4.5rem] sm:min-h-[2.75rem] never shifts
  const copyCaptionText =
    linkCopyStatus === "copied"
      ? "Copied canonical API scenario link. Shares allowlisted route & tab IDs only (zero PII)."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : copyStatus === "copied" && copiedTarget !== null
          ? `Copied ${OUTPUT_TAB_META[copiedTarget].label}. Replace <PLACEHOLDERS> locally before running.`
          : copyStatus === "fallback" && fallbackTarget !== null
            ? `Clipboard blocked. ${OUTPUT_TAB_META[fallbackTarget].label} selected above—Ctrl+C/Cmd+C or Esc.`
            : "Zero PII, zero network calls—RFC-2606 example.com hosts and placeholder credentials.";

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
            Interactive Zero-PII API &amp; Webhook Builder
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Inspect all {TOTAL_DOCUMENTED_ENDPOINTS} verified routes &amp; copy
            safe cURL, JSON, or Markdown
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Runs 100% locally in your browser—zero network calls, zero storage,
            and zero free-text inputs. Every command uses single-quoted POSIX
            arguments, RFC-2606 example domains, and placeholder headers.
          </p>
        </div>

        {/* Row 1: Category Filter Bar (Reset strictly outside role="group") */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-3 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
              1 · Filter by Surface ({TOTAL_DOCUMENTED_ENDPOINTS} Shipped
              Endpoints)
            </p>
            <button
              type="button"
              data-testid="api-ref-reset"
              aria-disabled={isAtDefault}
              onClick={handleReset}
              {...buildApiRefTelemetryAttributes({
                event: "api_ref_builder_reset",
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
            aria-label="Filter API endpoints by category"
            className="flex flex-wrap gap-2 min-w-0"
          >
            {API_CATEGORY_OPTIONS.map((cat) => {
              const active = category === cat.id;
              const count = getApiCategoryCount(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`api-cat-${cat.id}`}
                  aria-pressed={active}
                  onClick={() => handleCategorySelect(cat.id)}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_category_filtered",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span>{cat.label}</span>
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

        {/* Row 2: Fixed-Height Endpoint Selector (0.0000 CLS across filter counts) */}
        <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
              2 · Choose Verified Endpoint ({filteredEndpoints.length} Shown)
            </p>
            <span className="text-xs font-mono font-semibold text-accent-200 whitespace-nowrap shrink-0">
              {endpoint.runtimeShortLabel} · {endpoint.method}
            </span>
          </div>

          <div
            ref={endpointListRef}
            role="group"
            aria-label="API and webhook endpoints"
            className="h-[16rem] overflow-y-auto [scrollbar-gutter:stable] [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950 p-2 grid grid-cols-1 md:grid-cols-2 gap-2 content-start min-w-0"
          >
            {filteredEndpoints.map((ep) => {
              const active = ep.id === endpoint.id;
              return (
                <button
                  key={ep.id}
                  type="button"
                  data-testid={`api-ep-${ep.id}`}
                  aria-pressed={active}
                  onClick={() => handleEndpointSelect(ep.id)}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_endpoint_selected",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left transition-colors min-w-0 flex flex-col justify-center gap-1 scroll-my-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    active
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 w-full">
                    <span
                      className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded border font-mono text-[11px] font-bold shrink-0 ${METHOD_BADGE_CLASSES[ep.method]}`}
                    >
                      {ep.method}
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-semibold truncate min-w-0 flex-1">
                      {ep.path}
                    </span>
                  </span>
                  <span
                    className={`flex items-center justify-between gap-2 text-[11px] font-semibold min-w-0 w-full ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    <span className="truncate">{ep.authShortLabel}</span>
                    <span className="shrink-0 font-mono">
                      {ep.runtimeShortLabel}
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
            aria-label="Synthetic endpoint scenario presets"
            className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
          >
            {endpoint.scenarios.map((sc) => {
              const active = sc.id === scenario.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`api-scenario-${sc.id}`}
                  aria-pressed={active}
                  onClick={() => handleScenarioSelect(sc.id)}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_scenario_selected",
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
                    className={`block text-[11px] font-mono font-semibold mt-0.5 truncate tabular-nums ${
                      active ? "text-accent-100" : "text-zinc-300"
                    }`}
                  >
                    {sc.statusBadge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Deterministic Single-Line Summary Strip (0.0000 CLS) */}
        <div
          data-testid="api-summary-strip"
          className="rounded-xl border border-zinc-500 bg-zinc-950/90 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.6fr_0.9fr_1.1fr_0.8fr] gap-3 min-w-0"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Method &amp; Route Path
            </p>
            <p
              data-testid="api-summary-route"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 whitespace-nowrap truncate"
            >
              {endpoint.method} {endpoint.path}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Runtime Plane
            </p>
            <p
              data-testid="api-summary-runtime"
              className="text-xs sm:text-sm font-mono font-semibold text-accent-200 whitespace-nowrap truncate"
            >
              {endpoint.runtimeLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Auth Boundary
            </p>
            <p
              data-testid="api-summary-auth"
              className="text-xs sm:text-sm font-mono font-semibold text-zinc-100 whitespace-nowrap truncate"
            >
              {endpoint.authShortLabel}
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 truncate">
              Scenario Status
            </p>
            <p
              data-testid="api-summary-status"
              className={`text-xs sm:text-sm font-mono font-semibold tabular-nums whitespace-nowrap truncate ${
                scenario.statusCode >= 500
                  ? "text-rose-300"
                  : scenario.statusCode >= 400
                    ? "text-amber-300"
                    : "text-emerald-300"
              }`}
            >
              HTTP {scenario.statusCode}
            </p>
          </div>
        </div>

        {/* Row 4: Output View Tabs (WAI-ARIA tablist) + Share Link + 3 Copy Export Actions + Persistent Output Box */}
        <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">
                {OUTPUT_TAB_META[activeTab].fileLabel} ({endpoint.id})
              </span>
            </div>
            <button
              ref={copyLinkButtonRef}
              type="button"
              data-testid="api-copy-link"
              onClick={handleCopyLink}
              {...buildApiRefTelemetryAttributes({
                event: "api_ref_link_copied",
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

          {/* WAI-ARIA Tablist (strictly 3 output tabs) */}
          <div
            role="tablist"
            aria-label="Generated API output formats"
            className="grid grid-cols-3 gap-2 min-w-0"
          >
            {API_OUTPUT_TAB_IDS.map((tabId, idx) => {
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
                  data-testid={`api-tab-${tabId}`}
                  onClick={() => handleTabSelect(tabId)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_output_tab_changed",
                    surface: BUILDER_SURFACE,
                  })}
                  className={`min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    selected
                      ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                      : "border-zinc-500 bg-zinc-900/90 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                  }`}
                >
                  {tabId === "curl" && (
                    <Terminal
                      className="w-3.5 h-3.5 shrink-0 hidden sm:inline"
                      aria-hidden="true"
                    />
                  )}
                  {tabId === "json" && (
                    <Code2
                      className="w-3.5 h-3.5 shrink-0 hidden sm:inline"
                      aria-hidden="true"
                    />
                  )}
                  {tabId === "markdown" && (
                    <FileText
                      className="w-3.5 h-3.5 shrink-0 hidden sm:inline"
                      aria-hidden="true"
                    />
                  )}
                  <span className="sm:hidden">{meta.shortLabel}</span>
                  <span className="hidden sm:inline">{meta.label}</span>
                </button>
              );
            })}
          </div>

          {/* 3 Dedicated Export Copy Buttons strictly OUTSIDE role="tablist" (0px overflow at 375px) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 min-w-0">
            {(
              [
                {
                  id: "curl" as const,
                  label: "Copy cURL",
                  fallbackLabel: "Select cURL",
                  testId: "api-copy-curl",
                  telemetry: "api_ref_curl_copied" as const,
                  spanClass: "",
                },
                {
                  id: "json" as const,
                  label: "Copy JSON",
                  fallbackLabel: "Select JSON",
                  testId: "api-copy-json",
                  telemetry: "api_ref_json_copied" as const,
                  spanClass: "",
                },
                {
                  id: "markdown" as const,
                  label: "Copy Markdown",
                  fallbackLabel: "Select Markdown",
                  testId: "api-copy-markdown",
                  telemetry: "api_ref_markdown_copied" as const,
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
                  {...buildApiRefTelemetryAttributes({
                    event: btn.telemetry,
                    surface: BUILDER_SURFACE,
                  })}
                  className={`${btn.spanClass} min-h-[44px] w-full px-3 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-zinc-900/90 hover:bg-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400`}
                >
                  {isCopied ? (
                    <>
                      <Check
                        className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                        aria-hidden="true"
                      />
                      Copied!
                    </>
                  ) : isFallback ? (
                    <>
                      <Copy
                        className="w-3.5 h-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      {btn.fallbackLabel}
                    </>
                  ) : (
                    <>
                      <Copy
                        className="w-3.5 h-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      {btn.label}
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
                data-testid="api-copy-fallback"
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
                  data-testid="api-preview-output"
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
                aria-label="Manual copy API scenario link"
                data-testid="api-link-fallback"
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
                    data-testid="api-link-fallback-close"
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
                  data-testid="api-link-fallback-input"
                  type="text"
                  readOnly
                  spellCheck={false}
                  value={shareUrl}
                  aria-label="Canonical API builder scenario URL"
                  aria-describedby={`${baseId}-copy-caption`}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 min-h-[44px] px-3 py-2 rounded-lg border border-zinc-500 bg-black font-mono text-xs text-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                />
              </div>
            )}
          </div>

          <p
            id={`${baseId}-copy-caption`}
            data-testid="api-copy-caption"
            className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
          >
            {copyCaptionText}
          </p>
        </div>

        {/* Fixed 2-Slot Contextual Entitlement & Conversion Bar strictly OUTSIDE role="tabpanel" (0.0px height delta across all 13 endpoints) */}
        <div className="rounded-xl border border-accent-400/70 bg-zinc-950/90 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/20 border border-accent-400/70 text-accent-200 whitespace-nowrap shrink-0 self-start sm:self-auto">
                {endpoint.proRequired
                  ? `${PRO_TIER.name} (${PRO_TIER.price}/mo) Entitlement Gate`
                  : endpoint.authBoundary === "svix-hmac"
                    ? "Svix HMAC Webhook Route"
                    : `Included on Free (${FREE_TIER.price}) & ${PRO_TIER.name} (${PRO_TIER.price}/mo)`}
              </span>
              <code className="font-mono text-xs text-zinc-300 bg-transparent p-0 min-w-0 truncate">
                {endpoint.sourceFile}
              </code>
            </div>
            <p
              data-testid="api-entitlement-note"
              className="text-xs sm:text-sm text-zinc-200 leading-relaxed min-h-[5.5rem] sm:min-h-[4.5rem] xl:min-h-[3.5rem]"
            >
              {endpoint.entitlementNote}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <a
              data-testid="api-builder-primary-cta"
              href={PRO_SIGNUP_HREF}
              onClick={handleCtaClick}
              {...buildApiRefTelemetryAttributes({
                event: "api_ref_cta_clicked",
                surface: BUILDER_SURFACE,
              })}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start {PRO_TIER.name} ({PRO_TIER.price}/mo)
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              data-testid="api-builder-secondary-cta"
              href={FREE_SIGNUP_HREF}
              onClick={handleCtaClick}
              {...buildApiRefTelemetryAttributes({
                event: "api_ref_cta_clicked",
                surface: BUILDER_SURFACE,
              })}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-semibold inline-flex items-center justify-center transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start Free Forever
            </a>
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
