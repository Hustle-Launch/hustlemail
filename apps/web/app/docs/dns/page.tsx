/**
 * Public static `/docs/dns` (Custom-Domain Migration & DNS Troubleshooting Playbook) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `@/lib/domains`, or `../../packages/*`
 *   runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + `BreadcrumbList` + `FAQPage` JSON-LD with
 *   1:1 parity against visible `#faq` cards.
 * - Responsive stacked cards (`md:hidden`) with `break-all [overflow-wrap:anywhere]` + desktop
 *   keyboard-scrollable tables (`hidden md:block`, `role="region"`, `tabIndex={0}`) for `0px`
 *   horizontal overflow at `375px` and `1280px`.
 * @module app/docs/dns/page
 */

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Globe,
  LifeBuoy,
  RefreshCw,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { DnsRecordFormatter } from "@/components/marketing/dns-record-formatter";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import {
  DNS_DOCS_ANCHOR_LINKS,
  DNS_DOCS_BOTTOM_PRIMARY_CTAS,
  DNS_DOCS_BOTTOM_SECONDARY_LINKS,
  DNS_DOCS_FAQS,
  DNS_DOCS_HERO_CTAS,
  DNS_DOCS_PAGE_META,
  DNS_FALLBACK_SENDER_EMAIL,
  DNS_MAX_SCHEDULED_DNS_RETRIES,
  DNS_MAX_SCHEDULED_RESEND_RETRIES,
  DNS_MIGRATION_INTRO,
  DNS_MIGRATION_STEPS,
  DNS_PROVIDER_PLAYBOOKS,
  DNS_TROUBLESHOOTING_MATRIX,
} from "@/lib/dns-playbook";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { MANAGED_CONTACT_HREF, getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: DNS_DOCS_PAGE_META.title,
  description: DNS_DOCS_PAGE_META.description,
  path: DNS_DOCS_PAGE_META.path,
  ...createRouteOgImages("docs/dns", DNS_DOCS_PAGE_META.alt),
});

const DNS_DOCS_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "DNS & Migration", path: "/docs/dns" },
];

export default function DocsDnsPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: DNS_DOCS_PAGE_META.headline,
    description: DNS_DOCS_PAGE_META.description,
    path: DNS_DOCS_PAGE_META.path,
    imagePath: DNS_DOCS_PAGE_META.ogImagePath,
    breadcrumbs: DNS_DOCS_BREADCRUMBS,
    faqs: DNS_DOCS_FAQS,
    proficiencyLevel: "Beginner",
    dependencies:
      "DNS (Cloudflare, AWS Route 53, Namecheap, Vercel DNS), RFC 1035 255-octet DKIM TXT, SPF, DMARC, Persistent Port-25 TCP SMTP, Resend",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Compact Hero (keeps primary CTAs above the 375x667 fold) */}
        <div className="space-y-4 min-w-0">
          <nav aria-label="Breadcrumb" className="text-sm text-zinc-400">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <a
                  href="/"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Home
                </a>
              </li>
              <li aria-hidden="true" className="text-zinc-400">
                <ChevronRight className="w-4 h-4" />
              </li>
              <li>
                <a
                  href="/docs"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Docs
                </a>
              </li>
              <li aria-hidden="true" className="text-zinc-400">
                <ChevronRight className="w-4 h-4" />
              </li>
              <li>
                <span
                  aria-current="page"
                  className="inline-flex items-center min-h-[44px] px-1 text-zinc-200 font-medium"
                >
                  DNS &amp; Migration
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              DNS &amp; Migration Playbook
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Custom-Domain DNS &amp; Migration Playbook
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Configure MX, SPF, 2048-bit DKIM, and DMARC cleanly across
              Cloudflare, Route 53, Namecheap, or Vercel DNS—and cut over with
              zero dropped mail.
            </p>

            {/* Primary conversion CTAs (2 focused buttons) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {DNS_DOCS_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    index === 0
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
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

            {/* Quick-jump section pills */}
            <nav
              aria-label="DNS playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {DNS_DOCS_ANCHOR_LINKS.map((anchor) => (
                <a
                  key={anchor.href}
                  href={anchor.href}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-full border border-zinc-500 hover:border-accent-400/70 bg-white/[0.04] hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {anchor.label}
                </a>
              ))}
            </nav>
          </header>
        </div>

        {/* Pure-Client Interactive DNS Record & 255-Char DKIM Formatter */}
        <DnsRecordFormatter id="formatter" headingLevel="h2" />

        {/* Provider-Specific DNS Setup Playbooks */}
        <section
          id="providers"
          aria-labelledby="providers-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              Provider-Specific Rules &amp; Gotchas
            </div>
            <h2
              id="providers-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              DNS Setup Playbooks by Provider
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Most DNS failures come from provider-specific syntax quirks:
              proxied SMTP hosts, unsplit 255-octet DKIM keys, duplicated apex
              suffixes, or apex CNAME collisions.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            {DNS_PROVIDER_PLAYBOOKS.map((provider) => (
              <article
                key={provider.id}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 flex flex-col justify-between gap-4 min-w-0"
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <h3 className="text-lg font-bold text-white">
                      {provider.name}
                    </h3>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                      {provider.badge}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {provider.summary}
                  </p>
                  <ul className="space-y-2">
                    {provider.rules.map((rule) => (
                      <li
                        key={rule}
                        className="flex items-start gap-2 text-xs sm:text-sm text-zinc-300 leading-relaxed min-w-0"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-400/70 bg-amber-950/35 p-3 flex items-start gap-2.5 min-w-0">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-300 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="text-xs text-amber-100 leading-relaxed min-w-0 break-words">
                    <strong className="font-semibold text-amber-200">
                      Common pitfall:
                    </strong>{" "}
                    {provider.gotcha}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Zero-Downtime Migration Runbook */}
        <section
          id="migration"
          aria-labelledby="migration-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              Zero-Downtime Cutover Sequence
            </div>
            <h2
              id="migration-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Zero-Downtime Migration Runbook
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              {DNS_MIGRATION_INTRO}
            </p>
          </div>

          <ol className="space-y-4 min-w-0">
            {DNS_MIGRATION_STEPS.map((step) => (
              <li
                key={step.stepNumber}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 flex flex-col sm:flex-row gap-4 min-w-0"
              >
                <div className="w-10 h-10 rounded-xl bg-accent-600/20 border border-accent-400/70 text-accent-200 font-mono text-sm font-bold inline-flex items-center justify-center shrink-0">
                  {step.stepNumber}
                </div>
                <div className="space-y-2.5 min-w-0 flex-1">
                  <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm text-zinc-300 leading-relaxed break-words">
                    {step.detail}
                  </p>
                  {step.commandOrRecord && (
                    <div
                      role="region"
                      aria-label={`Step ${step.stepNumber} command or DNS record`}
                      tabIndex={0}
                      className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-black/75 px-3.5 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
                    >
                      <pre className="m-0 text-xs font-mono text-accent-200 whitespace-pre">
                        <code>{step.commandOrRecord}</code>
                      </pre>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {/* Two-Layer Verification & Retry State Summary */}
          <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-3 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              Verification &amp; Fallback Switchover States
            </div>
            <div className="grid sm:grid-cols-3 gap-3 min-w-0 text-xs sm:text-sm">
              <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-3.5 space-y-1 min-w-0">
                <p className="font-semibold text-white">
                  Layer 1 · Core DNS &amp; DKIM
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  Checks MX, SPF, and 2048-bit DKIM across{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    pending
                  </code>
                  ,{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    verifying
                  </code>
                  ,{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    verified
                  </code>
                  , and{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    failed
                  </code>{" "}
                  (up to {DNS_MAX_SCHEDULED_DNS_RETRIES} scheduled retries).
                </p>
              </div>
              <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-3.5 space-y-1 min-w-0">
                <p className="font-semibold text-white">
                  Layer 2 · Resend Custom-Domain Sync
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  Verifies Resend DKIM &amp;{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    send
                  </code>{" "}
                  Return-Path records across{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    pending
                  </code>
                  ,{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    verified
                  </code>
                  , and{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    failed
                  </code>{" "}
                  (up to {DNS_MAX_SCHEDULED_RESEND_RETRIES} scheduled retries).
                </p>
              </div>
              <div className="rounded-xl border border-zinc-500 bg-zinc-950/80 p-3.5 space-y-1 min-w-0">
                <p className="font-semibold text-white">
                  Outbound Fallback -&gt; Custom From
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  Uses{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {DNS_FALLBACK_SENDER_EMAIL}
                  </code>{" "}
                  (+ custom Reply-To) until Resend clears, then unlocks direct{" "}
                  <code className="font-mono text-zinc-100 bg-transparent p-0">
                    @example.com
                  </code>{" "}
                  sending.
                </p>
              </div>
            </div>
            <div className="pt-1 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-500">
              <p className="text-xs text-zinc-300 leading-relaxed">
                Next after DNS clears: inspect Resend custom-domain sync &amp;
                HMAC retries, or tune OpenRouter spam thresholds and Pro inbox
                rules.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="/docs/deliverability#outbound-deliverability-simulator"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Deliverability Simulator
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="/docs/spam-and-routing#simulator"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Open Spam &amp; Routing Simulator
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="/docs/security#security-architecture-inspector"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Security &amp; DKIM Vault
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>

          {/* White-Glove Managed Migration Callout */}
          <div className="rounded-2xl border border-accent-400/70 bg-accent-950/25 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
            <div className="space-y-1 min-w-0">
              <p className="text-sm sm:text-base font-semibold text-white">
                Migrating multiple production domains or client zones?
              </p>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                HustleMail {MANAGED_TIER.name} ({MANAGED_TIER.price}
                {MANAGED_TIER.period}) includes hands-on migration and DNS
                assistance,{" "}
                <code className="font-mono text-zinc-100 bg-transparent p-0">
                  mail.config.ts
                </code>{" "}
                review, 1TB file bandwidth/month, and priority Slack support.
              </p>
            </div>
            <a
              href={MANAGED_CONTACT_HREF}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-xs sm:text-sm font-semibold transition-colors shrink-0 self-start sm:self-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <LifeBuoy className="w-4 h-4 shrink-0" aria-hidden="true" />
              Request Managed Migration
            </a>
          </div>
        </section>

        {/* DNS & Deliverability Troubleshooting Matrix */}
        <section
          id="troubleshooting"
          aria-labelledby="troubleshooting-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              Diagnostics &amp; Remediation
            </div>
            <h2
              id="troubleshooting-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              DNS &amp; Deliverability Troubleshooting Matrix
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Match the exact failure symptom to its root cause and verified
              fix before re-running DNS verification in Dashboard Settings.
            </p>
          </div>

          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {DNS_TROUBLESHOOTING_MATRIX.map((row) => (
              <div
                key={row.id}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-3 min-w-0"
              >
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                    Symptom
                  </p>
                  <h3 className="text-sm font-semibold text-white leading-snug break-words">
                    {row.symptom}
                  </h3>
                </div>
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Root Cause
                  </p>
                  <p className="text-xs text-zinc-300 leading-relaxed break-words">
                    {row.rootCause}
                  </p>
                </div>
                <div className="space-y-1 min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Exact Fix
                  </p>
                  <p className="text-xs text-zinc-200 leading-relaxed break-words">
                    {row.exactFix}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Keyboard-Scrollable Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="DNS and deliverability troubleshooting matrix"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[28%]">
                      Symptom
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[36%]">
                      Root Cause
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[36%]">
                      Exact Fix
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {DNS_TROUBLESHOOTING_MATRIX.map((row) => (
                    <tr key={row.id}>
                      <th
                        scope="row"
                        className="p-4 font-semibold text-white leading-relaxed"
                      >
                        {row.symptom}
                      </th>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.rootCause}
                      </td>
                      <td className="p-4 text-zinc-200 leading-relaxed">
                        {row.exactFix}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Always-Visible FAQ (1:1 parity with FAQPage JSON-LD, zero CLS) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            DNS &amp; Migration FAQ
          </h2>
          <div className="space-y-4">
            {DNS_DOCS_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2"
              >
                <h3 className="text-base font-semibold text-white">
                  {faq.question}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed break-words">
                  {faq.answer}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Bottom Conversion Banner (2 primary CTAs + secondary link row) */}
        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl font-bold text-white">
                Launch verified custom-domain email without per-seat fees
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Get {PRO_TIER.includedManagedDomains} managed domain with
                unlimited mailboxes on {PRO_TIER.name} for {PRO_TIER.price}
                {PRO_TIER.period}, start free forever with BYO keys (
                {FREE_TIER.price}), or choose {MANAGED_TIER.name} (
                {MANAGED_TIER.price}
                {MANAGED_TIER.period}) for white-glove DNS &amp; migration.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {DNS_DOCS_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    index === 0
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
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

          <div className="pt-4 border-t border-zinc-500 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            {DNS_DOCS_BOTTOM_SECONDARY_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                {...(link.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="inline-flex items-center min-h-[44px] min-w-[44px] rounded-md text-accent-300 hover:text-white underline underline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {link.label}
              </a>
            ))}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
