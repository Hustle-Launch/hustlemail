/**
 * Pure-client, zero-network, zero-PII interactive DNS Record & RFC 1035 255-Char DKIM
 * Formatter embedded on `/docs/dns#formatter`.
 *
 * Security, Accessibility & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `@/lib/domains`, or `../../packages/*`
 *   runtime imports.
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash reads, ZERO free-text inputs.
 * - Strictly closed 2-label RFC 2606 illustrative domains (`example.com`,
 *   `acme-studio.example`, `example.org`) and synthetic non-secret 410-octet DKIM placeholder.
 * - Full WAI-ARIA Provider Tabs (`tablist`/`tab`/`tabpanel`, roving `tabIndex`, Left/Right/
 *   Home/End keyboard navigation + programmatic focus).
 * - Guaranteed `0.0px` CLS across all 72 combinations (`4 providers × 3 domains × 2 DKIM ×
 *   3 DMARC`): `table-fixed` desktop columns + fixed `h-[60px]` rows, exact `h-11` single-line
 *   `overflow-x-auto overflow-y-hidden` Host/Value strips absorbing custom `8px` scrollbars,
 *   exact 10-line BIND zone container (`h-[16.5rem]`), always-mounted advisory callout with
 *   reserved `min-h`, `font-semibold` locked on active/inactive controls, and fixed-width Copy
 *   buttons (`min-w-[92px]` / `min-w-[136px]`).
 * @module components/marketing/dns-record-formatter
 */

"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
  RotateCcw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import {
  DEFAULT_DNS_FORMATTER_SELECTION,
  DNS_DKIM_FORMAT_OPTIONS,
  DNS_DMARC_PHASE_OPTIONS,
  DNS_DOMAIN_PRESETS,
  DNS_FORMATTER_CTAS,
  DNS_PROVIDER_OPTIONS,
  buildBindZoneSnippet,
  buildDnsRecordsForSelection,
  getDnsProviderOption,
  getProviderAdvisory,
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

function isDefaultSelection(sel: DnsFormatterSelection): boolean {
  return (
    sel.domain === DEFAULT_DNS_FORMATTER_SELECTION.domain &&
    sel.provider === DEFAULT_DNS_FORMATTER_SELECTION.provider &&
    sel.dkimFormat === DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat &&
    sel.dmarcPhase === DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase
  );
}

export function DnsRecordFormatter({
  id = "formatter",
  headingLevel = "h2",
}: DnsRecordFormatterProps) {
  const baseId = useId();
  const [selection, setSelection] = useState<DnsFormatterSelection>(
    () => DEFAULT_DNS_FORMATTER_SELECTION
  );
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback>(null);
  const [announcement, setAnnouncement] = useState<string>("");
  const copyTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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

  const isAtDefault = useMemo(() => isDefaultSelection(selection), [selection]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const clearCopyState = () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyFeedback(null);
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
    clearCopyState();
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(text);
        setCopyFeedback({ target, status: "copied" });
        setAnnouncement(`Copied ${label} for ${selection.domain}.`);
      } else {
        setCopyFeedback({ target, status: "fallback" });
        setAnnouncement(
          `Clipboard unavailable. Select and copy ${label} manually.`
        );
      }
    } catch {
      setCopyFeedback({ target, status: "fallback" });
      setAnnouncement(
        `Clipboard unavailable. Select and copy ${label} manually.`
      );
    }

    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback(null);
      copyTimerRef.current = null;
    }, 2500);
  };

  const HeadingTag = headingLevel === "h3" ? "h3" : "h2";

  const advisoryStyle =
    advisory.tone === "warning"
      ? "border-amber-400/50 bg-amber-950/40 text-amber-100"
      : advisory.tone === "ok"
        ? "border-emerald-400/40 bg-emerald-950/35 text-emerald-100"
        : "border-accent-400/40 bg-accent-950/35 text-zinc-100";

  const advisoryBadgeStyle =
    advisory.tone === "warning"
      ? "bg-amber-500/20 text-amber-200 border border-amber-400/40"
      : advisory.tone === "ok"
        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
        : "bg-accent-500/20 text-accent-200 border border-accent-400/40";

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-heading`}
      className="min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 sm:p-6 lg:p-8 min-w-0 space-y-6">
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
          <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-3 min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300 truncate">
                Illustrative RFC 2606 Domain
              </p>
              <button
                type="button"
                data-testid="dns-formatter-reset"
                aria-disabled={isAtDefault}
                onClick={handleReset}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-lg border text-xs font-semibold shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  isAtDefault
                    ? "border-zinc-700 bg-white/[0.02] text-zinc-400 cursor-not-allowed"
                    : "border-zinc-500 bg-white/5 text-zinc-100 hover:bg-white/10 hover:text-white"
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
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08]"
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: WAI-ARIA Provider Mode Tabs */}
          <div className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 space-y-3 min-w-0">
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
                        : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08]"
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
            <fieldset className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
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
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08]"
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

            <fieldset className="rounded-xl border border-white/10 bg-zinc-950/80 p-4 space-y-2.5 min-w-0">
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
                          : "border-zinc-500 bg-zinc-900/80 text-zinc-100 hover:bg-white/[0.08]"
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
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider ${advisoryBadgeStyle}`}
                >
                  {advisory.badge}
                </span>
                <span className="text-xs font-semibold text-zinc-200 truncate">
                  {activeProvider.label} · {selection.domain}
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
                  className="rounded-xl border border-white/10 bg-zinc-950/85 p-3.5 space-y-2.5 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-accent-500/15 border border-accent-400/30 text-accent-200 shrink-0">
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
                      className="inline-flex items-center justify-center gap-1.5 min-w-[92px] min-h-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-100 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
                      className="h-11 overflow-x-auto overflow-y-hidden flex items-center rounded-lg border border-white/10 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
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
                      className="h-11 overflow-x-auto overflow-y-hidden flex items-center rounded-lg border border-white/10 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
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
              className="overflow-x-auto rounded-xl border border-white/10 bg-zinc-950/85 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <table
                data-testid="dns-records-table"
                className="table-fixed w-full min-w-[820px] border-collapse text-left text-xs"
              >
                <thead>
                  <tr className="border-b border-white/10 bg-white/[0.03] text-zinc-300 uppercase tracking-wider">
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
                <tbody className="divide-y divide-white/10">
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
                            className="h-11 overflow-x-auto overflow-y-hidden flex items-center rounded-lg border border-white/10 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400"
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
                            className="h-11 overflow-x-auto overflow-y-hidden flex items-center rounded-lg border border-white/10 bg-black/75 px-2.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400"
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
                            className="inline-flex items-center justify-center gap-1.5 min-w-[92px] min-h-[44px] px-2.5 rounded-lg border border-zinc-500 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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

          {/* BIND-Style Zone Snippet (exact 10 lines, locked h-[16.5rem] -> 0.0px CLS) */}
          <div className="rounded-2xl border border-accent-400/30 bg-zinc-950/90 p-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent-300 min-w-0">
                <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">
                  BIND Zone File ({selection.domain})
                </span>
              </div>
              <button
                type="button"
                data-testid="dns-copy-zone"
                onClick={() =>
                  handleCopyText("zone", bindZone, "BIND zone snippet")
                }
                className="inline-flex items-center justify-center gap-1.5 min-w-[136px] min-h-[44px] px-3 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-100 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {copyFeedback?.target === "zone" &&
                copyFeedback.status === "copied" ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-300 shrink-0"
                      aria-hidden="true"
                    />
                    Copied!
                  </>
                ) : copyFeedback?.target === "zone" &&
                  copyFeedback.status === "fallback" ? (
                  <span>Select to copy</span>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Copy zone file
                  </>
                )}
              </button>
            </div>

            <div
              role="region"
              aria-label={`BIND zone snippet for ${selection.domain}`}
              tabIndex={0}
              className="h-[16.5rem] overflow-x-auto overflow-y-hidden rounded-xl border border-white/10 bg-black/80 p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <pre
                data-testid="dns-bind-output"
                className="m-0 text-xs font-mono text-zinc-200 leading-5 whitespace-pre select-all"
              >
                <code>{bindZone}</code>
              </pre>
            </div>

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
        <div className="pt-4 border-t border-white/10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 min-w-0">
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
                    ? "bg-accent-600 hover:bg-accent-700 text-white"
                    : "border border-zinc-500 bg-white/5 hover:bg-white/10 text-zinc-100"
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
