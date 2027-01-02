/**
 * Public static `/docs` (`mail.config.ts` Config-as-Code Quickstart & Reference) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, or `../../packages/*` runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + `BreadcrumbList` + `FAQPage` JSON-LD with
 *   1:1 parity against visible `#faq` cards.
 * - Responsive stacked cards (`md:hidden`) with `break-all min-w-0` + desktop keyboard-scrollable
 *   tables (`hidden md:block`, `role="region"`, `tabIndex={0}`) for `0px` horizontal overflow.
 * @module app/docs/page
 */

import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Code2,
  Server,
  Terminal,
} from "lucide-react";
import { InteractiveToolsHub } from "@/components/marketing/interactive-tools-hub";
import { MailConfigPlayground } from "@/components/marketing/mail-config-playground";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import {
  DOCS_ANCHOR_LINKS,
  DOCS_ARCHITECTURE_BLOCKS,
  DOCS_BOTTOM_PRIMARY_CTAS,
  DOCS_BOTTOM_SECONDARY_LINKS,
  DOCS_CLI_VALIDATE_SNIPPET,
  DOCS_DNS_RECORDS,
  DOCS_FAQS,
  DOCS_HELPER_APIS,
  DOCS_HERO_CTAS,
  DOCS_PAGE_META,
  DOCS_SCHEMA_FIELDS,
} from "@/lib/docs-content";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import {
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRICING_TIERS,
  getPricingTier,
} from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: DOCS_PAGE_META.title,
  description: DOCS_PAGE_META.description,
  path: DOCS_PAGE_META.path,
  ...createRouteOgImages("docs", DOCS_PAGE_META.alt),
});

const DOCS_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
];

export default function DocsPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: DOCS_PAGE_META.headline,
    description: DOCS_PAGE_META.description,
    path: DOCS_PAGE_META.path,
    imagePath: DOCS_PAGE_META.ogImagePath,
    breadcrumbs: DOCS_BREADCRUMBS,
    faqs: DOCS_FAQS,
    proficiencyLevel: "Beginner",
    dependencies:
      "TypeScript, Zod (@hustlemail/config), DNS (MX/SPF/DKIM/DMARC), Persistent Node.js Port-25 SMTP, Convex, Resend",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Hero (tight vertical rhythm so primary CTAs stay high on 375x667) */}
        <div className="space-y-4 min-w-0">
          <nav aria-label="Breadcrumb" className="text-sm text-zinc-400">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <a
                  href="/"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Home
                </a>
              </li>
              <li aria-hidden="true" className="text-zinc-500">
                <ChevronRight className="w-4 h-4" />
              </li>
              <li>
                <span
                  aria-current="page"
                  className="inline-flex items-center min-h-[44px] px-1 text-zinc-200 font-medium"
                >
                  Docs
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-5 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Config-as-Code Reference
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              <code className="font-mono text-accent-300 bg-transparent p-0">
                mail.config.ts
              </code>{" "}
              Docs &amp; Quickstart
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Define custom-domain mailboxes, routing rules, OpenRouter spam
              thresholds, attachment policies, and Resend outbound settings in
              typed TypeScript validated by{" "}
              <code className="font-mono text-zinc-100">@hustlemail/config</code>
              .
            </p>

            {/* Primary conversion CTAs (2 focused buttons) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {DOCS_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-6 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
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

            {/* Quick-jump section pills */}
            <nav
              aria-label="Documentation sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {DOCS_ANCHOR_LINKS.map((anchor) => (
                <a
                  key={anchor.href}
                  href={anchor.href}
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-full border border-zinc-500 bg-white/[0.04] hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-medium text-zinc-200 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  {anchor.label}
                </a>
              ))}
            </nav>
          </header>
        </div>

        {/* Interactive Playground */}
        <MailConfigPlayground id="playground" headingLevel="h2" />

        {/* 10/10 Interactive Markdown Tools Discovery Hub */}
        <InteractiveToolsHub
          id="interactive-tools"
          headingId="docs-interactive-tools-heading"
          currentPath="/docs"
        />

        {/* Config-as-Code Schema Reference */}
        <section
          id="schema"
          aria-labelledby="schema-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Code2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              @hustlemail/config Zod Schema
            </div>
            <h2
              id="schema-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              mail.config.ts Schema Reference
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every field below is enforced by{" "}
              <code className="font-mono text-zinc-100">MailConfigSchema</code>{" "}
              in{" "}
              <code className="font-mono text-zinc-100">
                packages/config/src/index.ts
              </code>
              . Deprecated{" "}
              <code className="font-mono text-zinc-100">mailboxes</code> is
              still accepted for backwards compatibility and normalized into{" "}
              <code className="font-mono text-zinc-100">boxes</code>.
            </p>
          </div>

          {/* Mobile stacked schema cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {DOCS_SCHEMA_FIELDS.map((item) => (
              <div
                key={item.field}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <code className="font-mono text-sm font-semibold text-accent-300 break-all">
                    {item.field}
                  </code>
                  <span className="shrink-0 px-2 py-0.5 rounded-md text-xs font-medium bg-white/5 border border-zinc-500 text-zinc-200">
                    {item.requirement}
                  </span>
                </div>
                <div className="space-y-1 text-xs min-w-0">
                  <p className="text-zinc-400 uppercase tracking-wider font-semibold">
                    Type
                  </p>
                  <p className="min-w-0">
                    <code className="font-mono text-zinc-200 break-all [overflow-wrap:anywhere]">
                      {item.type}
                    </code>
                  </p>
                </div>
                <div className="space-y-1 text-xs min-w-0">
                  <p className="text-zinc-400 uppercase tracking-wider font-semibold">
                    Default
                  </p>
                  <p className="min-w-0">
                    <code className="font-mono text-zinc-200 break-all [overflow-wrap:anywhere]">
                      {item.defaultValue}
                    </code>
                  </p>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {item.notes}
                </p>
              </div>
            ))}
          </div>

          {/* Desktop schema table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="mail.config.ts schema reference table"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold">
                      Field
                    </th>
                    <th scope="col" className="p-4 font-semibold">
                      Type
                    </th>
                    <th scope="col" className="p-4 font-semibold">
                      Default
                    </th>
                    <th scope="col" className="p-4 font-semibold">
                      Notes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {DOCS_SCHEMA_FIELDS.map((item) => (
                    <tr key={item.field}>
                      <th scope="row" className="p-4 font-mono whitespace-nowrap">
                        <span className="text-accent-300 font-semibold">
                          {item.field}
                        </span>
                        <span className="block text-xs font-sans font-normal text-zinc-400 mt-1">
                          {item.requirement}
                        </span>
                      </th>
                      <td className="p-4 font-mono text-xs text-zinc-200 max-w-xs break-words">
                        {item.type}
                      </td>
                      <td className="p-4 font-mono text-xs text-zinc-300 max-w-[14rem] break-words">
                        {item.defaultValue}
                      </td>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {item.notes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Helper APIs */}
          <div className="space-y-4 min-w-0">
            <h3 className="text-xl font-bold text-white tracking-tight">
              Exported Helper APIs (
              <code className="font-mono text-accent-300 bg-transparent p-0">
                @hustlemail/config
              </code>
              )
            </h3>
            <div className="grid sm:grid-cols-2 gap-4 min-w-0">
              {DOCS_HELPER_APIS.map((api) => (
                <div
                  key={api.signature}
                  className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2 min-w-0"
                >
                  <p className="min-w-0">
                    <code className="font-mono text-xs sm:text-sm text-accent-200 break-all [overflow-wrap:anywhere]">
                      {api.signature}
                    </code>
                  </p>
                  <p className="text-sm text-zinc-300 leading-relaxed">
                    {api.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* CLI Validation */}
          <div className="rounded-2xl border border-accent-400/70 bg-black/70 p-4 sm:p-5 space-y-3 min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-accent-300">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <h3>CLI Validation (bun run config:validate)</h3>
            </div>
            <div
              role="region"
              aria-label="CLI validation command and output"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
            >
              <pre className="text-xs sm:text-sm font-mono text-zinc-200 leading-relaxed whitespace-pre">
                <code>{DOCS_CLI_VALIDATE_SNIPPET}</code>
              </pre>
            </div>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              <code className="font-mono text-zinc-100">
                scripts/validate-mail-config.ts
              </code>{" "}
              exits with code <code className="font-mono text-zinc-100">1</code>{" "}
              if <code className="font-mono text-zinc-100">mail.config.ts</code>{" "}
              is missing or fails{" "}
              <code className="font-mono text-zinc-100">parseMailConfig()</code>
              , making it safe to run before commits and deploys.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <a
                href="/docs/spam-and-routing#simulator"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Spam, Routing &amp; Pro Rules Simulator
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/deliverability#outbound-deliverability-simulator"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Outbound Deliverability Simulator
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/security#security-architecture-inspector"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Security &amp; Webhook Inspector
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/self-hosting#self-hosting-readiness-planner"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Self-Hosting Guide &amp; TCO Planner
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/api#api-webhook-reference-builder"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                API &amp; Webhook Reference
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/cli#cli-command-builder"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                CLI &amp; mail.config.ts Reference
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        {/* Deployment & Tier Quickstart */}
        <section
          id="quickstart"
          aria-labelledby="quickstart-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
              Deployment &amp; Tier Quickstart
            </div>
            <h2
              id="quickstart-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Choose your tier &amp; wire DNS, SMTP, Convex, and Resend
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every HustleMail tier includes unlimited mailboxes, routes, and
              rules. Choose whether HustleMail operates your infrastructure or
              whether you connect your own keys or self-host the MIT repository.
            </p>
          </div>

          {/* Canonical PRICING_TIERS comparison grid */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.id}
                className={`rounded-2xl p-5 flex flex-col justify-between gap-5 min-w-0 ${
                  tier.highlighted
                    ? "border-2 border-accent-400/70 bg-accent-950/25"
                    : "border border-zinc-500 bg-white/[0.02]"
                }`}
              >
                <div className="space-y-3 min-w-0">
                  <div>
                    <h3 className="text-lg font-semibold text-white">
                      {tier.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {tier.description}
                    </p>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold text-white">
                      {tier.price}
                    </span>
                    <span className="text-xs text-zinc-300">{tier.period}</span>
                  </div>
                  <ul className="space-y-2">
                    {tier.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed"
                      >
                        <Check
                          className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href={tier.href}
                  aria-label={`${tier.cta} — ${tier.name} plan${tier.external ? " (opens in a new tab)" : ""}`}
                  {...(tier.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`inline-flex items-center justify-center w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    tier.highlighted
                      ? "border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white"
                      : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                  }`}
                >
                  {tier.cta}
                </a>
              </div>
            ))}
          </div>

          <aside className="rounded-xl border border-zinc-500 bg-white/[0.02] p-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <strong className="text-white">† Outbound delivery note:</strong>{" "}
            {OUTBOUND_DELIVERY_NOTE_SHORT}
          </aside>

          {/* Architecture building blocks */}
          <div className="grid md:grid-cols-3 gap-4 min-w-0">
            {DOCS_ARCHITECTURE_BLOCKS.map((block) => (
              <div
                key={block.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-3 min-w-0"
              >
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
                  {block.badge}
                </span>
                <h3 className="text-base font-semibold text-white">
                  {block.title}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
                  {block.summary}
                </p>
                <ul className="space-y-2 pt-1">
                  {block.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* DNS Records Reference */}
          <div className="space-y-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <h3 className="text-xl font-bold text-white tracking-tight">
                  Required DNS Records (MX, SPF, DKIM, DMARC)
                </h3>
                <p className="text-sm text-zinc-300">
                  Illustrative records for{" "}
                  <code className="font-mono text-zinc-100">example.com</code>.
                  Never place a{" "}
                  <code className="font-mono text-zinc-100">CNAME</code> on{" "}
                  <code className="font-mono text-zinc-100">mail</code>{" "}
                  alongside the{" "}
                  <code className="font-mono text-zinc-100">A</code> record
                  targeted by your{" "}
                  <code className="font-mono text-zinc-100">MX</code> record.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
                <a
                  href="/docs/dns#formatter"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-accent-400 bg-accent-600 hover:bg-accent-700 text-xs sm:text-sm font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  DNS Playbook &amp; DKIM Formatter
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="/demo#dns-checklist"
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  DNS Pre-Flight Checklist
                </a>
              </div>
            </div>

            {/* Mobile stacked DNS cards (< md) */}
            <div className="md:hidden space-y-3 min-w-0">
              {DOCS_DNS_RECORDS.map((rec) => (
                <div
                  key={`${rec.type}-${rec.host}`}
                  className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs font-bold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                      {rec.type}
                    </span>
                    <span className="text-xs text-zinc-400 font-mono">
                      Priority: {rec.priority}
                    </span>
                  </div>
                  <div className="text-xs space-y-1 min-w-0">
                    <p className="text-zinc-400 uppercase tracking-wider font-semibold">
                      Host
                    </p>
                    <p className="min-w-0">
                      <code className="font-mono text-zinc-100 break-all [overflow-wrap:anywhere]">
                        {rec.host}
                      </code>
                    </p>
                  </div>
                  <div className="text-xs space-y-1 min-w-0">
                    <p className="text-zinc-400 uppercase tracking-wider font-semibold">
                      Value
                    </p>
                    <p className="min-w-0">
                      <code className="font-mono text-zinc-200 break-all [overflow-wrap:anywhere]">
                        {rec.value}
                      </code>
                    </p>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {rec.note}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop DNS table (md+) */}
            <div className="hidden md:block min-w-0">
              <div
                role="region"
                aria-label="Required DNS records for custom domains"
                tabIndex={0}
                className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                      <th scope="col" className="p-4 font-semibold">
                        Type
                      </th>
                      <th scope="col" className="p-4 font-semibold">
                        Host
                      </th>
                      <th scope="col" className="p-4 font-semibold">
                        Value
                      </th>
                      <th scope="col" className="p-4 font-semibold">
                        Priority
                      </th>
                      <th scope="col" className="p-4 font-semibold">
                        Notes
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-500 align-top">
                    {DOCS_DNS_RECORDS.map((rec) => (
                      <tr key={`${rec.type}-${rec.host}`}>
                        <th
                          scope="row"
                          className="p-4 font-mono text-accent-300 font-semibold whitespace-nowrap"
                        >
                          {rec.type}
                        </th>
                        <td className="p-4 font-mono text-xs text-zinc-100 whitespace-nowrap">
                          {rec.host}
                        </td>
                        <td className="p-4 font-mono text-xs text-zinc-200 break-all max-w-xs">
                          {rec.value}
                        </td>
                        <td className="p-4 font-mono text-xs text-zinc-300 whitespace-nowrap">
                          {rec.priority}
                        </td>
                        <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                          {rec.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Always-visible Developer FAQ (1:1 parity with FAQPage JSON-LD, zero CLS) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Developer FAQ
          </h2>
          <div className="space-y-4">
            {DOCS_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2 min-w-0"
              >
                <h3 className="text-base font-semibold text-white break-words">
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
        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 space-y-6 min-w-0">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl font-bold text-white">
                Ship custom-domain email from your repo today
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Launch {PRO_TIER.includedManagedDomains} managed domain with
                unlimited mailboxes on {PRO_TIER.name} for {PRO_TIER.price}
                {PRO_TIER.period}, start {FREE_TIER.name.toLowerCase()} with BYO
                keys, or talk to us about {MANAGED_TIER.name} (
                {MANAGED_TIER.price}
                {MANAGED_TIER.period}).
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {DOCS_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...(cta.external
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                  className={`min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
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

          <div className="pt-4 border-t border-zinc-500 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            {DOCS_BOTTOM_SECONDARY_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                {...(link.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="inline-flex items-center min-h-[44px] min-w-[44px] px-1 rounded text-accent-300 hover:text-white underline underline-offset-4 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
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
