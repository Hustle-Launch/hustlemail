/**
 * Pure-client, zero-network, zero-PII interactive DNS Record & RFC 1035 255-Char DKIM
 * Formatter embedded on `/docs/dns#formatter`.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `@/lib/domains`, or `../../packages/*`
 *   runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO history/navigation mutations,
 *   ZERO editable free-text inputs (strictly closed-enum buttons, one overlaid
 *   `<input type="text" readOnly spellCheck={false}>` scenario-link fallback,
 *   and one overlaid `<textarea readOnly spellCheck={false}>` Markdown-spec fallback).
 * - Reads `window.location.search` strictly post-hydration inside `useEffect`
 *   via `parseDnsFormatterSearchParams` (preserving `force-static` & `0.0000` CLS).
 * - Strictly closed 2-label RFC 2606 illustrative domains (`example.com`,
 *   `acme-studio.example`, `example.org`) and synthetic non-secret 410-octet DKIM placeholder.
 * - Full WAI-ARIA Provider Tabs (`tablist`/`tab`/`tabpanel`, roving `tabIndex`, Left/Right/
 *   Home/End keyboard navigation + programmatic focus).
 * - Guaranteed `0.0px` CLS across all 72 combinations (`4 providers × 3 domains × 2 DKIM ×
 *   3 DMARC`): `table-fixed` desktop columns + fixed `h-[60px]` rows, exact `h-11` single-line
 *   `overflow-x-auto overflow-y-hidden` Host/Value strips absorbing custom `8px` scrollbars,
 *   exact 10-line BIND zone in locked non-scrolling outer `relative h-[16.5rem]` frame hosting
 *   overlaid scenario-link fallback with WCAG 2.4.11 `onBlur` auto-dismiss & Safari `mousedown`
 *   guard, always-mounted advisory callout with reserved `min-h`, `font-semibold` locked on
 *   active/inactive controls, and fixed-width Copy buttons (`min-w-[92px]` / `md:w-[156px]` /
 *   `md:w-[180px]`).
 * @module components/marketing/dns-record-formatter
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
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import {
  DEFAULT_DNS_FORMATTER_SELECTION,
  DNS_DKIM_FORMAT_OPTIONS,
  DNS_DMARC_PHASE_OPTIONS,
  DNS_DOMAIN_PRESETS,
  DNS_FORMATTER_ANCHOR_ID,
  DNS_FORMATTER_CTAS,
  DNS_PROVIDER_OPTIONS,
  buildBindZoneSnippet,
  buildDnsFormatterShareUrl,
  buildDnsRecordsForSelection,
  formatDnsFormatterMarkdown,
  getDnsProviderOption,
  getProviderAdvisory,
  parseDnsFormatterSearchParams,
  type DnsDkimFormat,
  type DnsDmarcPhase,
  type DnsDomainPreset,
  type DnsFormatterSelection,
  type DnsProviderId,
} from "@/lib/dns-playbook";

export interface DnsRecordFormatterProps {
  readonly id?: string;
  readonly headingLevel?: "h2" | "h3";
}

type CopyTarget = "zone" | "mx" | "a" | "spf" | "dkim" | "dmarc" | "cname";
type CopyFeedback = {
  readonly target: CopyTarget;
  readonly status: "copied" | "fallback";
} | null;
type CopyStatus = "idle" | "copied" | "fallback";
type LastCopyAction = "record" | "zone" | "link" | "markdown" | null;

function isDefaultSelection(sel: DnsFormatterSelection): boolean {
  return (
    sel.domain === DEFAULT_DNS_FORMATTER_SELECTION.domain &&
    sel.provider === DEFAULT_DNS_FORMATTER_SELECTION.provider &&
    sel.dkimFormat === DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat &&
    sel.dmarcPhase === DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase
  );
}

export function DnsRecordFormatter({
  id = DNS_FORMATTER_ANCHOR_ID,
  headingLevel = "h2",
}: DnsRecordFormatterProps) {
  const baseId = useId();
  const [selection, setSelection] = useState<DnsFormatterSelection>(
    () => DEFAULT_DNS_FORMATTER_SELECTION
  );
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>(null);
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
    const parsed = parseDnsFormatterSearchParams(window.location.search);
    if (!parsed.hasExplicitParams) return;
    setSelection({
      domain: parsed.domain,
      provider: parsed.provider,
      dkimFormat: parsed.dkimFormat,
      dmarcPhase: parsed.dmarcPhase,
    });
  }, []);

  const activeProvider = useMemo(
    () =>
      getDnsProviderOption(selection.provider) ?? DNS_PROVIDER_OPTIONS[0],
    [selection.provider]
  );

  const advisory = useMemo(
    () => getProviderAdvisory(selection.provider, selection.dkimFormat),
    [selection.provider, selection.dkimFormat]
  );

  const records = useMemo(
    () => buildDnsRecordsForSelection(selection),
    [selection]
  );

  const bindZone = useMemo(
    () => buildBindZoneSnippet(selection),
    [selection]
  );

  const shareUrl = useMemo(
    () => buildDnsFormatterShareUrl(selection),
    [selection]
  );

  const markdownSpec = useMemo(
    () => formatDnsFormatterMarkdown(selection),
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

  const clearRecordCopyTimer = () => {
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
    clearRecordCopyTimer();
    clearLinkCopyTimer();
    clearMarkdownCopyTimer();
    setCopyFeedback(null);
    setLinkCopyStatus("idle");
    setMarkdownCopyStatus("idle");
    setLastCopyAction(null);
  };

  const handleSelectDomain = (domain: DnsDomainPreset) => {
    if (domain === selection.domain) return;
    clearCopyState();
    setSelection((prev) => ({ ...prev, domain }));
    setAnnouncement(`Switched illustrative RFC 2606 domain preset to ${domain}.`);
  };

  const handleSelectProvider = (provider: DnsProviderId) => {
    if (provider === selection.provider) return;
    clearCopyState();
    setSelection((prev) => ({ ...prev, provider }));
    const meta = getDnsProviderOption(provider);
    if (meta) {
      setAnnouncement(
        `Switched DNS provider format to ${meta.label} (${meta.hostFormatLabel}).`
      );
    }
  };

  const handleProviderKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    const count = DNS_PROVIDER_OPTIONS.length;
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
    const nextOption = DNS_PROVIDER_OPTIONS[nextIndex];
    handleSelectProvider(nextOption.id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleSelectDkimFormat = (dkimFormat: DnsDkimFormat) => {
    if (dkimFormat === selection.dkimFormat) return;
    clearCopyState();
    setSelection((prev) => ({ ...prev, dkimFormat }));
    setAnnouncement(
      dkimFormat === "split-255"
        ? "Formatted 2048-bit DKIM placeholder as RFC 1035 255-character quoted chunks."
        : "Formatted 2048-bit DKIM placeholder as a single TXT string."
    );
  };

  const handleSelectDmarcPhase = (dmarcPhase: DnsDmarcPhase) => {
    if (dmarcPhase === selection.dmarcPhase) return;
    clearCopyState();
    setSelection((prev) => ({ ...prev, dmarcPhase }));
    setAnnouncement(`Updated _dmarc policy to p=${dmarcPhase}.`);
  };

  const handleReset = () => {
    if (isAtDefault) return;
    clearCopyState();
    setSelection(DEFAULT_DNS_FORMATTER_SELECTION);
    setAnnouncement(
      "Reset DNS formatter to example.com, Cloudflare, 255-Char Quoted Split, and DMARC p=none."
    );
  };

  const handleCopyText = async (
    target: CopyTarget,
    text: string,
    label: string
  ) => {
    clearRecordCopyTimer();
    setLinkCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setMarkdownCopyStatus((prev) => (prev === "fallback" ? "idle" : prev));
    setLastCopyAction(target === "zone" ? "zone" : "record");
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(text);
        setCopyFeedback({ target, status: "copied" });
        setAnnouncement(`Copied ${label} for ${selection.domain}.`);
        copyTimerRef.current = window.setTimeout(() => {
          setCopyFeedback(null);
          copyTimerRef.current = null;
        }, 2500);
        return;
      }
      setCopyFeedback({ target, status: "fallback" });
      setAnnouncement(
        `Clipboard unavailable. Select and copy ${label} manually.`
      );
    } catch {
      setCopyFeedback({ target, status: "fallback" });
      setAnnouncement(
        `Clipboard unavailable. Select and copy ${label} manually.`
      );
    }
  };

  const handleCopyLink = async () => {
    clearLinkCopyTimer();
    setCopyFeedback((prev) => (prev?.status === "fallback" ? null : prev));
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
          "Copied canonical DNS formatter scenario link to clipboard."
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
    setCopyFeedback((prev) => (prev?.status === "fallback" ? null : prev));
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
        "Markdown DNS spec selected in the read-only box. Press Ctrl+C or Cmd+C to copy."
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
          `Copied Markdown DNS spec for ${selection.domain} (${activeProvider.label}).`
        );
        markdownCopyTimerRef.current = window.setTimeout(() => {
          setMarkdownCopyStatus("idle");
          markdownCopyTimerRef.current = null;
        }, 2500);
        return;
      }
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard unavailable. Markdown DNS spec is selected below—press Ctrl+C or Cmd+C, or Esc to close."
      );
    } catch {
      setMarkdownCopyStatus("fallback");
      setAnnouncement(
        "Clipboard permission denied. Markdown DNS spec is selected below—press Ctrl+C or Cmd+C, or Esc to close."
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
      ? "Clipboard blocked. Markdown spec selected above—press Ctrl+C/Cmd+C, or Esc to close."
      : linkCopyStatus === "fallback"
        ? "Clipboard blocked. Scenario link selected above—press Ctrl+C/Cmd+C, or Esc to close."
        : lastCopyAction === "markdown" && markdownCopyStatus === "copied"
          ? "Copied Markdown DNS spec (RFC-2606 records, BIND zone, canonical reopen link)."
          : lastCopyAction === "link" && linkCopyStatus === "copied"
            ? "Copied canonical DNS scenario link. Shares allowlisted RFC-2606 formatter IDs only."
            : lastCopyAction === "zone" &&
                copyFeedback?.target === "zone" &&
                copyFeedback.status === "copied"
              ? "Copied 10-line RFC 1035 BIND zone snippet with 255-octet DKIM chunks to clipboard."
              : copyFeedback?.target === "zone" &&
                  copyFeedback.status === "fallback"
                ? "Clipboard blocked. Click the zone box above and press Ctrl+C or Cmd+C to copy."
                : markdownCopyStatus === "copied"
                  ? "Copied Markdown DNS spec (RFC-2606 records, BIND zone, canonical reopen link)."
                  : linkCopyStatus === "copied"
                    ? "Copied canonical DNS scenario link. Shares allowlisted RFC-2606 formatter IDs only."
                    : copyFeedback?.target === "zone" &&
                        copyFeedback.status === "copied"
                      ? "Copied 10-line RFC 1035 BIND zone snippet with 255-octet DKIM chunks to clipboard."
                      : "Zero PII, zero network calls—copy shareable links, BIND zones, or Markdown specs.";

  const advisoryStyle =
    advisory.tone === "warning"
      ? "border-amber-400/70 bg-amber-950/40 text-amber-100"
      : advisory.tone === "ok"
        ? "border-emerald-400/70 bg-emerald-950/35 text-emerald-100"
        : "border-accent-400/70 bg-accent-950/35 text-zinc-100";

  const advisoryBadgeStyle =
    advisory.tone === "warning"
      ? "bg-amber-950/60 text-amber-200 border border-amber-400/70"
      : advisory.tone === "ok"
        ? "bg-emerald-950/60 text-emerald-200 border border-emerald-400/70"
        : "bg-accent-950/60 text-accent-200 border border-accent-400/70";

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
            Interactive DNS &amp; 255-Char DKIM Formatter
          </div>
          <HeadingTag
            id={`${baseId}-heading`}
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Preview provider-ready DNS records &amp; RFC 1035 DKIM splits
          </HeadingTag>
          <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
            Switch RFC 2606 illustrative domains, DNS providers, 255-octet DKIM
            chunking, and DMARC rollout phases locally in your browser. Zero
            network calls, zero cookies, and zero free-text inputs.
          </p>
        </div>

        {/* Control Deck */}
        <div className="space-y-4 min-w-0">
          {/* Row 1: Closed RFC-2606 Domain Preset + Reset */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                Illustrative RFC 2606 Domain
              </p>
              <button
                type="button"
                data-testid="dns-formatter-reset"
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
              role="group"
              aria-label="Illustrative RFC 2606 domain preset"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
            >
              {DNS_DOMAIN_PRESETS.map((preset) => {
                const active = selection.domain === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`dns-domain-${preset}`}
                    aria-pressed={active}
                    onClick={() => handleSelectDomain(preset)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border font-mono text-xs sm:text-sm font-semibold text-center whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      active
                        ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: WAI-ARIA Provider Mode Tabs */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              DNS Provider Mode
            </p>
            <div
              role="tablist"
              aria-label="DNS provider"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0"
            >
              {DNS_PROVIDER_OPTIONS.map((opt, index) => {
                const active = selection.provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${baseId}-tab-${opt.id}`}
                    type="button"
                    role="tab"
                    data-testid={`dns-provider-${opt.id}`}
                    aria-selected={active}
                    aria-controls={`${baseId}-panel`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => handleSelectProvider(opt.id)}
                    onKeyDown={(e) => handleProviderKeyDown(e, index)}
                    className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      active
                        ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                    }`}
                  >
                    <span className="block text-xs sm:text-sm font-semibold leading-snug truncate">
                      {opt.label}
                    </span>
                    <span
                      className={`block text-[11px] font-semibold mt-0.5 truncate ${
                        active ? "text-accent-100" : "text-zinc-400"
                      }`}
                    >
                      {opt.hostFormatLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 3: DKIM Format Toggle + DMARC Rollout Phase */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                2048-Bit DKIM TXT Format
              </legend>
              <div
                role="group"
                aria-label="DKIM TXT record format"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0"
              >
                {DNS_DKIM_FORMAT_OPTIONS.map((opt) => {
                  const active = selection.dkimFormat === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`dns-dkim-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectDkimFormat(opt.id)}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block text-xs sm:text-sm font-semibold leading-snug">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[11px] font-semibold mt-0.5 ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {opt.caption}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
                DMARC Rollout Phase
              </legend>
              <div
                role="group"
                aria-label="DMARC rollout phase"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0"
              >
                {DNS_DMARC_PHASE_OPTIONS.map((opt) => {
                  const active = selection.dmarcPhase === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`dns-dmarc-${opt.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectDmarcPhase(opt.id)}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                        active
                          ? "border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08] hover:border-accent-400/70"
                      }`}
                    >
                      <span className="block font-mono text-xs font-semibold leading-snug">
                        {opt.policyTag}
                      </span>
                      <span
                        className={`block text-[11px] font-semibold mt-0.5 ${
                          active ? "text-accent-100" : "text-zinc-400"
                        }`}
                      >
                        {opt.stageLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </div>

        {/* Active Provider Tabpanel */}
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeProvider.id}`}
          className="space-y-5 min-w-0"
        >
          {/* Always-mounted Provider Advisory Callout (reserved min-h -> 0.0px CLS) */}
          <div
            data-testid="dns-provider-advisory"
            className={`rounded-xl border p-3.5 sm:p-4 min-h-[9.5rem] sm:min-h-[7rem] flex items-start gap-3 min-w-0 ${advisoryStyle}`}
          >
            {advisory.tone === "warning" ? (
              <AlertTriangle
                className="w-5 h-5 text-amber-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : advisory.tone === "ok" ? (
              <CheckCircle2
                className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            ) : (
              <Info
                className="w-5 h-5 text-accent-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="dns-advisory-badge"
                  className={`inline-flex items-center justify-center min-w-[168px] px-2 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider ${advisoryBadgeStyle}`}
                >
                  {advisory.badge}
                </span>
                <span className="text-xs font-semibold text-zinc-200 truncate">
                  {`${activeProvider.label} · ${selection.domain}`}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed">
                {advisory.message}
              </p>
            </div>
          </div>

          {/* Mobile Stacked DNS Record Cards (< md, 0px horizontal page overflow, exact h-11 strips -> 0.0px CLS) */}
          <div className="md:hidden space-y-3 min-w-0">
            {records.map((rec) => {
              const rowFeedback =
                copyFeedback?.target === rec.id ? copyFeedback.status : "idle";
              return (
                <div
                  key={rec.id}
                  data-testid={`dns-mobile-card-${rec.id}`}
                  className="rounded-xl border border-zinc-500 bg-zinc-950/85 p-3.5 space-y-2.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-accent-950/60 border border-accent-400/70 text-accent-200 shrink-0">
                        {rec.type}
                      </span>
                      <span className="text-xs font-semibold text-zinc-200 truncate">
                        {rec.metaBadge}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid={`dns-mobile-copy-${rec.id}`}
                      aria-label={
                        rowFeedback === "copied"
                          ? `Copied ${rec.type} ${rec.purpose} value`
                          : `Copy ${rec.type} ${rec.purpose} value`
                      }
                      onClick={() =>
                        handleCopyText(
                          rec.id,
                          rec.value,
                          `${rec.type} ${rec.purpose} value`
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 min-w-[92px] min-h-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                    >
                      {rowFeedback === "copied" ? (
                        <>
                          <Check
                            className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                            aria-hidden="true"
                          />
                          Copied!
                        </>
                      ) : rowFeedback === "fallback" ? (
                        <span>Manual</span>
                      ) : (
                        <>
                          <Copy
                            className="w-3.5 h-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          Copy
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Host ({rec.purpose})
                    </p>
                    <div
                      role="region"
                      aria-label={`${rec.purpose} host for ${activeProvider.label}`}
                      tabIndex={0}
                      className="h-11 overflow-x-auto overflow-y-hidden [color-scheme:dark] flex items-center rounded-lg border border-zinc-500 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
                    >
                      <pre className="m-0 text-xs font-mono leading-5 whitespace-nowrap select-all text-zinc-100">
                        <code>{rec.host}</code>
                      </pre>
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Value
                    </p>
                    <div
                      role="region"
                      aria-label={`${rec.purpose} value for ${activeProvider.label}`}
                      tabIndex={0}
                      className="h-11 overflow-x-auto overflow-y-hidden [color-scheme:dark] flex items-center rounded-lg border border-zinc-500 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
                    >
                      <pre className="m-0 text-xs font-mono leading-5 whitespace-nowrap select-all text-zinc-200">
                        <code>{rec.value}</code>
                      </pre>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Fixed-Layout DNS Record Table (md+, table-fixed + h-[60px] rows -> 0.0px CLS) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label={`Formatted DNS records for ${selection.domain} on ${activeProvider.label}`}
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <table
                data-testid="dns-records-table"
                className="table-fixed w-full min-w-[820px] border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-zinc-300 uppercase tracking-wider">
                    <th scope="col" className="w-[72px] px-3 py-3 font-semibold">
                      Type
                    </th>
                    <th scope="col" className="w-[240px] px-3 py-3 font-semibold">
                      Host
                    </th>
                    <th scope="col" className="w-[272px] px-3 py-3 font-semibold">
                      Value
                    </th>
                    <th scope="col" className="w-[120px] px-3 py-3 font-semibold">
                      Setting
                    </th>
                    <th scope="col" className="w-[116px] px-3 py-3 font-semibold">
                      Copy
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500">
                  {records.map((rec) => {
                    const rowFeedback =
                      copyFeedback?.target === rec.id
                        ? copyFeedback.status
                        : "idle";
                    return (
                      <tr key={rec.id} className="h-[60px]">
                        <th
                          scope="row"
                          className="px-3 py-2 font-mono font-semibold text-accent-300 whitespace-nowrap"
                        >
                          {rec.type}
                        </th>
                        <td className="px-3 py-2 min-w-0">
                          <div
                            role="region"
                            aria-label={`${rec.purpose} host`}
                            tabIndex={0}
                            className="h-11 overflow-x-auto overflow-y-hidden [color-scheme:dark] scroll-m-2 flex items-center rounded-lg border border-zinc-500 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                          >
                            <pre
                              data-testid={`dns-host-${rec.id}`}
                              className="m-0 text-xs font-mono leading-5 whitespace-nowrap select-all text-zinc-100"
                            >
                              <code>{rec.host}</code>
                            </pre>
                          </div>
                        </td>
                        <td className="px-3 py-2 min-w-0">
                          <div
                            role="region"
                            aria-label={`${rec.purpose} value`}
                            tabIndex={0}
                            className="h-11 overflow-x-auto overflow-y-hidden [color-scheme:dark] scroll-m-2 flex items-center rounded-lg border border-zinc-500 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                          >
                            <pre
                              data-testid={`dns-value-${rec.id}`}
                              className="m-0 text-xs font-mono leading-5 whitespace-nowrap select-all text-zinc-200"
                            >
                              <code>{rec.value}</code>
                            </pre>
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono text-zinc-300 whitespace-nowrap truncate">
                          {rec.metaBadge}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <button
                            type="button"
                            data-testid={`dns-copy-${rec.id}`}
                            aria-label={
                              rowFeedback === "copied"
                                ? `Copied ${rec.type} ${rec.purpose} value`
                                : `Copy ${rec.type} ${rec.purpose} value`
                            }
                            onClick={() =>
                              handleCopyText(
                                rec.id,
                                rec.value,
                                `${rec.type} ${rec.purpose} value`
                              )
                            }
                            className="inline-flex items-center justify-center gap-1.5 min-w-[92px] min-h-[44px] px-2.5 scroll-m-2 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                          >
                            {rowFeedback === "copied" ? (
                              <>
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                                  aria-hidden="true"
                                />
                                Copied!
                              </>
                            ) : rowFeedback === "fallback" ? (
                              <span>Manual</span>
                            ) : (
                              <>
                                <Copy
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                Copy
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* BIND-Style Zone Snippet (exact 10 lines, outer non-scrolling relative h-[16.5rem], inner overflow-auto -> 0.0px CLS) */}
          <div className="rounded-2xl border border-accent-400/70 bg-zinc-950/90 p-4 space-y-3 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  BIND Zone File ({selection.domain})
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0 min-w-0">
                <button
                  ref={copyLinkButtonRef}
                  type="button"
                  data-testid="dns-copy-link"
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
                  data-testid="dns-copy-markdown"
                  onClick={handleCopyMarkdown}
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[176px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-zinc-900/90 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                    className="inline-block w-[130px] text-center"
                  >
                    {markdownCopyStatus === "copied"
                      ? "Copied Markdown!"
                      : markdownCopyStatus === "fallback"
                        ? "Select Markdown"
                        : "Copy Markdown spec"}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="dns-copy-zone"
                  onClick={() =>
                    handleCopyText("zone", bindZone, "BIND zone snippet")
                  }
                  className="inline-flex items-center justify-center gap-1.5 w-full lg:w-[148px] shrink-0 min-h-[44px] px-2.5 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {copyFeedback?.target === "zone" &&
                  copyFeedback.status === "copied" ? (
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
                    key={
                      copyFeedback?.target === "zone"
                        ? copyFeedback.status
                        : "idle"
                    }
                    className="inline-block w-[100px] text-center"
                  >
                    {copyFeedback?.target === "zone" &&
                    copyFeedback.status === "copied"
                      ? "Copied!"
                      : copyFeedback?.target === "zone" &&
                          copyFeedback.status === "fallback"
                        ? "Select to copy"
                        : "Copy zone file"}
                  </span>
                </button>
              </div>
            </div>

            <div
              data-testid="dns-zone-frame"
              className="relative h-[16.5rem] w-full min-w-0"
            >
              <div
                role="region"
                aria-label={`BIND zone snippet for ${selection.domain}`}
                tabIndex={0}
                className={`h-full w-full overflow-auto [color-scheme:dark] rounded-xl border bg-black/80 p-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0 ${
                  linkCopyStatus === "fallback" ||
                  markdownCopyStatus === "fallback"
                    ? "border-accent-400"
                    : "border-zinc-500"
                }`}
              >
                <pre
                  data-testid="dns-bind-output"
                  className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
                >
                  <code>{bindZone}</code>
                </pre>
              </div>

              {/* Tier-3 scenario-link clipboard fallback overlay anchored inside non-scrolling frame (0.0000 CLS) */}
              {linkCopyStatus === "fallback" && (
                <div
                  role="region"
                  aria-label="Manual copy DNS scenario link"
                  data-testid="dns-link-fallback"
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
                      data-testid="dns-link-fallback-close"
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
                    data-testid="dns-link-fallback-input"
                    type="text"
                    readOnly
                    spellCheck={false}
                    value={shareUrl}
                    aria-label="Canonical DNS formatter scenario URL"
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
                  aria-label="Manual copy DNS Markdown specification"
                  data-testid="dns-markdown-fallback"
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
                      data-testid="dns-markdown-fallback-close"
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
                    data-testid="dns-markdown-fallback-textarea"
                    readOnly
                    spellCheck={false}
                    rows={5}
                    value={markdownSpec}
                    aria-label="Canonical DNS formatter Markdown specification"
                    aria-describedby={`${baseId}-copy-caption`}
                    onFocus={(e) => e.currentTarget.select()}
                    className="block w-full min-w-0 h-32 resize-none px-3 py-2 rounded-lg border border-zinc-500 bg-black [color-scheme:dark] font-mono text-xs text-zinc-100 leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                  />
                </div>
              )}
            </div>

            <p
              id={`${baseId}-copy-caption`}
              data-testid="dns-copy-caption"
              className="text-xs text-zinc-300 leading-relaxed min-h-[4.5rem] sm:min-h-[2.75rem]"
            >
              {copyCaptionText}
            </p>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Illustrative RFC 2606 domain &amp; RFC 5737 IP (
              <code className="font-mono text-zinc-300 bg-transparent p-0">
                203.0.113.10
              </code>
              ). Production domains receive a unique per-domain CSPRNG DKIM
              selector (such as{" "}
              <code className="font-mono text-zinc-300 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                hm&lt;YYYYMM&gt;&lt;hex&gt;._domainkey
              </code>
              ) in Dashboard Settings{" "}
              <code className="font-mono text-zinc-300 bg-transparent p-0">
                #dns-dkim
              </code>
              .
            </p>
          </div>
        </div>

        {/* Inline Peak-Intent Conversion Strip (plain <a> links, >=44px targets) */}
        <div className="pt-4 border-t border-zinc-500 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Ready to generate your live 2048-bit DKIM selector and verify DNS in
            HustleMail?
          </p>
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            {DNS_FORMATTER_CTAS.map((cta, index) => (
              <a
                key={cta.href}
                href={cta.href}
                {...(cta.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  index === 0
                    ? "border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white"
                    : "border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-zinc-100"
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

        {/* Polite screen-reader status announcements (empty on mount) */}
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
