/**
 * Public static `/docs/spam-and-routing` (Spam Filtering, Mailbox Routing,
 * Attachment Limits & Pro Inbox Rules Playbook) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, or `@/lib/pro-gate` runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Responsive stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`) for `0px` horizontal overflow at `375px` and `1280px`.
 * @module app/docs/spam-and-routing/page
 */

import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  GitBranch,
  Info,
  Paperclip,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { RoutingSpamSimulator } from "@/components/marketing/routing-spam-simulator";
import { JsonLd } from "@/components/seo/json-ld";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";
import {
  ATTACHMENT_RUNTIME_LIMITS,
  ATTACHMENT_STRATEGY_ROWS,
  BOX_TYPE_DOCS,
  DEFAULT_SPAM_MODEL,
  PRO_RULE_CAPABILITY_CARDS,
  ROUTING_PARITY_MATRIX,
  RUNTIME_ALLOWED_SKIPPED_REASONS,
  RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS,
  RUNTIME_LABEL_COLORS,
  RUNTIME_PRO_GATE_ACTIONS,
  SPAM_PRECEDENCE_STAGES,
  SPAM_ROUTING_ANCHOR_LINKS,
  SPAM_ROUTING_BOTTOM_PRIMARY_CTAS,
  SPAM_ROUTING_BOTTOM_SECONDARY_LINKS,
  SPAM_ROUTING_FAQS,
  SPAM_ROUTING_HERO_CTAS,
  SPAM_ROUTING_PAGE_META,
  SPAM_THRESHOLD_GUIDANCE,
} from "@/lib/spam-routing-playbook";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: SPAM_ROUTING_PAGE_META.title,
  description: SPAM_ROUTING_PAGE_META.description,
  path: SPAM_ROUTING_PAGE_META.path,
  ...createRouteOgImages("docs/spam-and-routing", SPAM_ROUTING_PAGE_META.alt),
});

const SPAM_ROUTING_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "Spam & Routing", path: "/docs/spam-and-routing" },
];

export default function DocsSpamAndRoutingPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: SPAM_ROUTING_PAGE_META.headline,
    description: SPAM_ROUTING_PAGE_META.description,
    path: SPAM_ROUTING_PAGE_META.path,
    imagePath: SPAM_ROUTING_PAGE_META.ogImagePath,
    breadcrumbs: SPAM_ROUTING_BREADCRUMBS,
    faqs: SPAM_ROUTING_FAQS,
    proficiencyLevel: "Beginner",
    dependencies:
      "@hustlemail/config (SpamConfigSchema, BoxSchema, RouteSchema, AttachmentConfigSchema), OpenRouter AI, Convex File Storage, Pro HMAC Gate",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Compact Hero (keeps both primary CTAs above y=667 on 375x667) */}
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
                  className="inline-flex items-center min-h-[44px] px-1 text-zinc-200 font-medium whitespace-nowrap"
                >
                  Spam &amp; Routing
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Spam, Routing &amp; Automation Playbook
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Spam, Routing &amp; Inbox Rules Playbook
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Configure OpenRouter spam thresholds, shared-box and catch-all
              routing, attachment offloading, and Pro inbox rules—then test
              every policy live.
            </p>

            {/* Primary conversion CTAs (2 focused buttons) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {SPAM_ROUTING_HERO_CTAS.map((cta, index) => (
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

            {/* Quick-jump section pills (WCAG 1.4.11 border-zinc-500, >=44px targets) */}
            <nav
              aria-label="Spam and routing playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {SPAM_ROUTING_ANCHOR_LINKS.map((anchor) => (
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

        {/* Pure-Client Interactive Spam, Routing & Rule Evaluation Simulator */}
        <RoutingSpamSimulator id="simulator" headingLevel="h2" />

        {/* Section 1: AI Spam Detection & Allowlist/Blocklist Precedence */}
        <section
          id="spam"
          aria-labelledby="spam-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              SpamConfigSchema &amp; Threshold Precedence
            </div>
            <h2
              id="spam-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              AI Spam Detection &amp; Allowlist/Blocklist Precedence
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                SpamConfigSchema
              </code>{" "}
              in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                packages/config/src/index.ts
              </code>{" "}
              validates{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                provider: &quot;openrouter&quot; | &quot;none&quot;
              </code>{" "}
              (default{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;openrouter&quot;
              </code>
              ),{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                model: &quot;{DEFAULT_SPAM_MODEL}&quot;
              </code>
              ,{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                threshold
              </code>{" "}
              (<code className="font-mono text-zinc-100 bg-transparent p-0">0..1</code>,
              default <code className="font-mono text-zinc-100 bg-transparent p-0">0.7</code>),
              and optional{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                allowlist
              </code>{" "}
              and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                blocklist
              </code>{" "}
              string arrays.
            </p>
          </div>

          {/* 3-Stage Precedence Cards */}
          <div className="grid md:grid-cols-3 gap-4 min-w-0">
            {SPAM_PRECEDENCE_STAGES.map((stage) => (
              <article
                key={stage.order}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-600/20 border border-accent-400/70 font-mono text-xs font-bold text-accent-200 shrink-0">
                    {stage.order}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 truncate">
                    {stage.scope}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">
                  {stage.stage}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed break-words">
                  {stage.behavior}
                </p>
              </article>
            ))}
          </div>

          {/* Threshold Guidance: Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {SPAM_THRESHOLD_GUIDANCE.map((row) => (
              <div
                key={row.preset}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <h3 className="text-sm font-bold text-white">{row.preset}</h3>
                <p className="min-w-0">
                  <code className="font-mono text-xs text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.configValue}
                  </code>
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  <strong className="text-white">Best for:</strong> {row.bestFor}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  <strong className="text-zinc-200">Trade-off:</strong>{" "}
                  {row.tradeoff}
                </p>
              </div>
            ))}
          </div>

          {/* Threshold Guidance: Desktop Keyboard-Scrollable Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="OpenRouter spam threshold tuning guidance"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[20%]">
                      Preset
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[28%]">
                      mail.config.ts Setting
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Best For
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Operational Trade-Off
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {SPAM_THRESHOLD_GUIDANCE.map((row) => (
                    <tr key={row.preset}>
                      <th
                        scope="row"
                        className="p-4 font-semibold text-white whitespace-nowrap"
                      >
                        {row.preset}
                      </th>
                      <td className="p-4 font-mono text-xs text-accent-200 break-words">
                        {row.configValue}
                      </td>
                      <td className="p-4 text-zinc-200 leading-relaxed">
                        {row.bestFor}
                      </td>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.tradeoff}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Honest Declarative Config vs Live Convex Runtime Callout */}
          <aside className="rounded-2xl border border-accent-400/70 bg-accent-950/25 p-4 sm:p-5 flex items-start gap-3 min-w-0">
            <Info
              className="w-5 h-5 text-accent-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1.5 text-xs sm:text-sm text-zinc-200 leading-relaxed min-w-0">
              <p className="font-semibold text-white">
                Declarative mail.config.ts vs Live Convex Workspace Runtime
              </p>
              <p>
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  allowlist
                </code>
                ,{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  blocklist
                </code>
                ,{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  provider
                </code>
                , and{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  model
                </code>{" "}
                live in{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  @hustlemail/config
                </code>{" "}
                for your config-as-code and SMTP spam pipeline. In live Convex
                inbound ingestion (
                <code className="font-mono text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  convex/lib/inbound.ts
                </code>
                ,{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  convex/lib/messages.ts
                </code>
                ), Convex reads{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  domains.config.spamThreshold
                </code>{" "}
                (default <code className="font-mono text-zinc-100 bg-transparent p-0">0.7</code>,
                validated <code className="font-mono text-zinc-100 bg-transparent p-0">0..1</code>)
                and marks spam when{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  Boolean(args.isSpam) || spamScore &gt;= threshold
                </code>
                ; it does not call OpenRouter directly or write to the reserved{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  spamEvaluations
                </code>{" "}
                audit table (which is cascade-purged on deletion in{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  convex/lib/cleanup.ts
                </code>
                ). Also note:{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  defineMailConfig()
                </code>{" "}
                uses Zod&apos;s output type (
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  MailConfig
                </code>
                ), so include{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  model
                </code>{" "}
                and{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  threshold
                </code>{" "}
                even when{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  provider: &quot;none&quot;
                </code>
                , whereas{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  parseMailConfig()
                </code>{" "}
                applies schema defaults automatically.
              </p>
            </div>
          </aside>
        </section>

        {/* Section 2: Mailbox Routing, Shared Boxes & Catch-All Resolution */}
        <section
          id="routing"
          aria-labelledby="routing-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <GitBranch className="w-4 h-4 shrink-0" aria-hidden="true" />
              BoxSchema, RouteSchema &amp; Live Inbound Resolution
            </div>
            <h2
              id="routing-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Mailbox Routing, Shared Boxes &amp; Catch-All Resolution
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Model personal, shared, and forwarding alias boxes alongside
              typed fan-out routes in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                mail.config.ts
              </code>
              —and understand exactly how live Convex inbound webhooks map
              active domains, catch-all mailboxes, and 1-hop same-domain
              aliases.
            </p>
          </div>

          {/* Box Types Grid */}
          <div className="grid md:grid-cols-3 gap-4 min-w-0">
            {BOX_TYPE_DOCS.map((box) => (
              <article
                key={box.type}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-3 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <h3 className="text-base font-bold text-white font-mono">
                    type: &quot;{box.type}&quot;
                  </h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200 shrink-0">
                    {box.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {box.summary}
                </p>
                <ul className="space-y-2 pt-1">
                  {box.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed min-w-0"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words">{cap}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          {/* Declarative vs Live Convex Routing Parity Matrix: Mobile (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {ROUTING_PARITY_MATRIX.map((row) => (
              <div
                key={row.dimension}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2.5 min-w-0"
              >
                <h3 className="text-sm font-bold text-white">{row.dimension}</h3>
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-300">
                    mail.config.ts (@hustlemail/config)
                  </p>
                  <p className="text-xs text-zinc-300 leading-relaxed break-words">
                    {row.declarativeConfig}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Live Convex Runtime (convex/lib/inbound.ts)
                  </p>
                  <p className="text-xs text-zinc-200 leading-relaxed break-words">
                    {row.convexRuntime}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Declarative vs Live Convex Routing Parity Matrix: Desktop (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Declarative mail.config.ts routing versus live Convex inbound runtime"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[22%]">
                      Routing Dimension
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[39%]">
                      mail.config.ts (@hustlemail/config)
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[39%]">
                      Live Convex Runtime (convex/lib/inbound.ts)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {ROUTING_PARITY_MATRIX.map((row) => (
                    <tr key={row.dimension}>
                      <th
                        scope="row"
                        className="p-4 font-semibold text-white leading-relaxed"
                      >
                        {row.dimension}
                      </th>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.declarativeConfig}
                      </td>
                      <td className="p-4 text-zinc-200 leading-relaxed">
                        {row.convexRuntime}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 3: Attachment Size Limits & Large-File Offloading */}
        <section
          id="attachments"
          aria-labelledby="attachments-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Paperclip className="w-4 h-4 shrink-0" aria-hidden="true" />
              AttachmentConfigSchema &amp; Hardened File Storage
            </div>
            <h2
              id="attachments-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Attachment Size Limits &amp; Large-File Offloading Strategies
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                AttachmentConfigSchema
              </code>{" "}
              accepts{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                maxSize
              </code>{" "}
              (default{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;10mb&quot;
              </code>
              , converted to bytes via{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                parseSize()
              </code>{" "}
              outside Zod parsing),{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                largeFileStrategy
              </code>{" "}
              (<code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;store&quot; | &quot;bounce&quot; | &quot;byo&quot;
              </code>
              , default{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;bounce&quot;
              </code>
              ), optional{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                bounceMessage
              </code>
              , and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                storageProvider
              </code>{" "}
              (<code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;convex&quot; | &quot;s3&quot; | &quot;uploadthing&quot;
              </code>
              , default{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                &quot;convex&quot;
              </code>
              ).
            </p>
          </div>

          {/* Strategy Table: Mobile (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {ATTACHMENT_STRATEGY_ROWS.map((row) => (
              <div
                key={row.strategy}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2.5 min-w-0"
              >
                <h3 className="text-sm font-bold font-mono text-accent-200">
                  {row.strategy}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-white">Declarative Policy:</strong>{" "}
                  {row.configMeaning}
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed break-words">
                  <strong className="text-emerald-300">
                    Live Convex Runtime:
                  </strong>{" "}
                  {row.convexRuntimeNote}
                </p>
              </div>
            ))}
          </div>

          {/* Strategy Table: Desktop (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Attachment large-file strategies and live Convex runtime caps"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[22%]">
                      largeFileStrategy
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[39%]">
                      Declarative mail.config.ts Meaning
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[39%]">
                      Live Convex Runtime Enforcement
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {ATTACHMENT_STRATEGY_ROWS.map((row) => (
                    <tr key={row.strategy}>
                      <th
                        scope="row"
                        className="p-4 font-mono text-accent-200 font-semibold whitespace-nowrap"
                      >
                        {row.strategy}
                      </th>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.configMeaning}
                      </td>
                      <td className="p-4 text-zinc-200 leading-relaxed">
                        {row.convexRuntimeNote}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Verified Convex Attachment Runtime Limits & Security Cards */}
          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {ATTACHMENT_RUNTIME_LIMITS.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white">{card.label}</h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {card.value}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {card.detail}
                </p>
              </div>
            ))}
          </div>

          {/* All 6 Verified skippedReason Values */}
          <div className="rounded-xl border border-zinc-500 bg-zinc-900/70 p-4 space-y-2 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Verified Metadata-Only{" "}
              <code className="font-mono text-accent-200 bg-transparent p-0">
                skippedReason
              </code>{" "}
              Values (convex/lib/messages.ts)
            </p>
            <div className="flex flex-wrap gap-2">
              {RUNTIME_ALLOWED_SKIPPED_REASONS.map((reason) => (
                <code
                  key={reason}
                  className="inline-flex items-center px-2.5 py-1 rounded-md border border-zinc-500 bg-zinc-950 font-mono text-xs text-zinc-200"
                >
                  {reason}
                </code>
              ))}
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Inbound webhooks record the first 5 codes when a blob is blocked,
              over limit, empty, or unreachable;{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0">
                expired
              </code>{" "}
              marks a pending outbound attachment blob whose TTL lapsed before
              late Sent recording or manual retry.
            </p>
            <div className="pt-0.5 min-w-0">
              <a
                href="/docs/security#attachments-and-routes"
                className="inline-flex items-center gap-1.5 min-h-[44px] min-w-[44px] rounded-md text-xs text-accent-300 underline underline-offset-4 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Inspect attachment SSRF, magic-byte &amp; CSP sandbox headers{" "}
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        </section>

        {/* Section 4: Workspace Rules, Labels & Pro Automation */}
        <section
          id="rules"
          aria-labelledby="rules-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              Convex Inbox Rules, Custom Labels &amp; Pro Gate
            </div>
            <h2
              id="rules-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Workspace Rules, Custom Labels &amp; Pro Automation
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Mailbox automation rules live separately from{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                mail.config.ts
              </code>{" "}
              inside Convex&apos;s{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                inboxRules
              </code>{" "}
              and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                labels
              </code>{" "}
              tables—evaluated server-side with strict ReDoS prevention,
              anti-spoofing checks, and downgrade-safe cleanup.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 min-w-0">
            {PRO_RULE_CAPABILITY_CARDS.map((card) => (
              <article
                key={card.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-3 min-w-0"
              >
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                  {card.badge}
                </span>
                <h3 className="text-base font-bold text-white">{card.title}</h3>
                <ul className="space-y-2.5 pt-1">
                  {card.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-2 text-xs sm:text-sm text-zinc-300 leading-relaxed min-w-0"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words">{bullet}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          {/* Exact Pro-Gated Actions vs Downgrade-Safe Cleanup & Label Palette */}
          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-3 min-w-0">
              <h3 className="text-sm font-bold text-white">
                Pro-Gated Write Actions (HMAC Token · 5-Min TTL)
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {RUNTIME_PRO_GATE_ACTIONS.map((action) => (
                  <code
                    key={action}
                    className="inline-flex items-center px-2 py-0.5 rounded-md border border-accent-400/70 bg-accent-950/40 font-mono text-xs text-accent-200"
                  >
                    {action}
                  </code>
                ))}
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Hosted Web Mail writes verify Clerk {PRO_TIER.name} (
                {PRO_TIER.price}
                {PRO_TIER.period}) server-side and mint domain-separated
                HMAC-SHA256 tokens bound to{" "}
                <code className="font-mono text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  (userId, mailboxId, action, targetDigest)
                </code>
                —never returned to the browser.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-3 min-w-0">
              <h3 className="text-sm font-bold text-white">
                5 Downgrade-Safe Cleanup Mutations &amp; 8 Label Colors
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS.map((mut) => (
                  <code
                    key={mut}
                    className="inline-flex items-center px-2 py-0.5 rounded-md border border-emerald-400/70 bg-emerald-950/35 font-mono text-xs text-emerald-200"
                  >
                    {mut}
                  </code>
                ))}
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                WCAG-AA label palette:{" "}
                <span className="font-mono text-zinc-200">
                  {RUNTIME_LABEL_COLORS.join(", ")}
                </span>
                . Deleting a label synchronously strips{" "}
                <code className="font-mono text-zinc-200 bg-transparent p-0">
                  applyLabelId
                </code>{" "}
                from referencing rules and disables any rule left with 0 active
                actions.
              </p>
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
            Spam, Routing &amp; Rules FAQ
          </h2>
          <div className="space-y-4">
            {SPAM_ROUTING_FAQS.map((faq) => (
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

        {/* Bottom Conversion Banner */}
        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl font-bold text-white">
                Ship clean custom-domain routing &amp; Pro automation today
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Launch {PRO_TIER.includedManagedDomains} managed domain with
                unlimited mailboxes, spam AI, and {PRO_TIER.name} inbox rules
                for {PRO_TIER.price}
                {PRO_TIER.period}, start free forever with BYO keys (
                {FREE_TIER.price}), or choose {MANAGED_TIER.name} (
                {MANAGED_TIER.price}
                {MANAGED_TIER.period}) for white-glove config review and 1TB
                file bandwidth/mo.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {SPAM_ROUTING_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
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
            {SPAM_ROUTING_BOTTOM_SECONDARY_LINKS.map((link) => (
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
