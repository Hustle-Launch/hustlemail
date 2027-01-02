/**
 * Public static `/docs/deliverability` (Outbound Deliverability, Resend Custom-Domain
 * Sync, Bounce/Suppression State Machine & HMAC Retry Playbook) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   or `@/lib/resend-transition` runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Responsive stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`) for `0px` horizontal overflow at `375px` and `1280px`.
 * @module app/docs/deliverability/page
 */

import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Globe,
  Info,
  KeyRound,
  Layers,
  Send,
  ShieldCheck,
} from "lucide-react";
import { OutboundDeliverabilitySimulator } from "@/components/marketing/outbound-deliverability-simulator";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";
import {
  DELIVERABILITY_ANCHOR_LINKS,
  DELIVERABILITY_BOTTOM_PRIMARY_CTAS,
  DELIVERABILITY_BOTTOM_SECONDARY_LINKS,
  DELIVERABILITY_FAQS,
  DELIVERABILITY_HERO_CTAS,
  DELIVERABILITY_PAGE_META,
  DELIVERABILITY_SIMULATOR_ANCHOR_ID,
  FAILURE_AND_BOUNCE_MATRIX,
  HMAC_TOKEN_SPECS,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  QUEUE_RUNTIME_LIMITS,
  RESEND_STATUS_MATRIX,
  RESEND_SYNC_STAGES,
  RETRY_SAFETY_GUARDS,
  RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER,
  RUNTIME_MAX_SCHEDULED_RESEND_RETRIES,
  RUNTIME_RESEND_SYNC_COOLDOWN_MS,
  SENDER_TRANSITION_CARDS,
} from "@/lib/deliverability-playbook";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: DELIVERABILITY_PAGE_META.title,
  description: DELIVERABILITY_PAGE_META.description,
  path: DELIVERABILITY_PAGE_META.path,
  ...createRouteOgImages("docs/deliverability", DELIVERABILITY_PAGE_META.alt),
});

const DELIVERABILITY_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "Deliverability", path: "/docs/deliverability" },
];

export default function DocsDeliverabilityPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: DELIVERABILITY_PAGE_META.headline,
    description: DELIVERABILITY_PAGE_META.description,
    path: DELIVERABILITY_PAGE_META.path,
    imagePath: DELIVERABILITY_PAGE_META.ogImagePath,
    breadcrumbs: DELIVERABILITY_BREADCRUMBS,
    faqs: DELIVERABILITY_FAQS,
    proficiencyLevel: "Beginner",
    dependencies:
      "Resend Domains API, 2048-bit RSA DKIM & DNS Verification, Svix Delivery Webhooks, WebCrypto HMAC-SHA256, Convex Outbound Queue",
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
                  Deliverability
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Outbound Deliverability &amp; Resend Retry Playbook
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Outbound Deliverability Playbook
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Verify Resend custom domains, transition safely from fallback
              sending, classify bounces, and audit HMAC-signed idempotent
              retries.
            </p>

            {/* Primary conversion CTAs (2 focused buttons) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {DELIVERABILITY_HERO_CTAS.map((cta, index) => (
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
              aria-label="Outbound deliverability playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {DELIVERABILITY_ANCHOR_LINKS.map((anchor) => (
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

        {/* Pure-Client Interactive Outbound Deliverability Simulator */}
        <OutboundDeliverabilitySimulator
          id={DELIVERABILITY_SIMULATOR_ANCHOR_ID}
          headingLevel="h2"
        />

        {/* Section 1: Resend Custom-Domain Sync Lifecycle & DNS Readiness */}
        <section
          id="resend-sync"
          aria-labelledby="resend-sync-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              Resend Custom-Domain Sync &amp; DNS Verification
            </div>
            <h2
              id="resend-sync-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Resend Custom-Domain Sync Lifecycle &amp; Readiness Gates
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Pro workspaces sync custom domains via{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                POST /api/domains/resend
              </code>{" "}
              (accepting Clerk Pro plan or{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                managed_outbound
              </code>
              ) backed by{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/resend_domains.ts
              </code>{" "}
              with{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                {RUNTIME_RESEND_SYNC_COOLDOWN_MS / 1000}s
              </code>{" "}
              cooldowns, a{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                {RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER}/UTC-day
              </code>{" "}
              owner cap, and up to{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                {RUNTIME_MAX_SCHEDULED_RESEND_RETRIES}
              </code>{" "}
              stepped verification checks (~48h).
            </p>
          </div>

          {/* 4-Stage Sync Lifecycle Grid */}
          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {RESEND_SYNC_STAGES.map((stage) => (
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

          {/* Fail-Closed Status Normalization Matrix: Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {RESEND_STATUS_MATRIX.map((row) => (
              <div
                key={row.canonicalStatus}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Canonical Status
                  </span>
                  <code className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-bold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {row.canonicalStatus}
                  </code>
                </div>
                <p className="min-w-0">
                  <strong className="text-xs text-white">Raw Resend:</strong>{" "}
                  <code className="font-mono text-xs text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.rawStatuses}
                  </code>
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-white">Sender Behavior:</strong>{" "}
                  {row.senderBehavior}
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed break-words">
                  <strong className="text-emerald-300">Next Step:</strong>{" "}
                  {row.operatorAction}
                </p>
              </div>
            ))}
          </div>

          {/* Fail-Closed Status Normalization Matrix: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Resend raw status to canonical fail-closed status matrix"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Raw Resend Status
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[14%]">
                      Canonical
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[30%]">
                      Sender Behavior
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[30%]">
                      Operator Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {RESEND_STATUS_MATRIX.map((row) => (
                    <tr key={row.canonicalStatus}>
                      <td className="p-4 font-mono text-xs text-zinc-200 break-words">
                        {row.rawStatuses}
                      </td>
                      <th
                        scope="row"
                        className="p-4 font-mono text-xs font-bold text-accent-200 whitespace-nowrap"
                      >
                        {row.canonicalStatus}
                      </th>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.senderBehavior}
                      </td>
                      <td className="p-4 text-zinc-200 leading-relaxed">
                        {row.operatorAction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cross-link to DNS Playbook & Pre-Flight Checklist */}
          <aside className="rounded-2xl border border-accent-400/70 bg-accent-950/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <Info
                className="w-5 h-5 text-accent-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed min-w-0">
                Core DNS readiness (
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  isDomainSendReady
                </code>
                ) requires active status + verified MX, SPF, and 2048-bit RSA
                DKIM before any outbound send—and preserves readiness during
                in-flight re-checks so healthy domains suffer zero outage.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
              <a
                href="/docs/dns#formatter"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                DNS &amp; DKIM Formatter
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/security#security-architecture-inspector"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Security &amp; Svix Inspector
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </aside>
        </section>

        {/* Section 2: Fallback Sender Transition & Verified Custom-Domain Promotion */}
        <section
          id="sender-transition"
          aria-labelledby="sender-transition-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              Anti-Spoofing Sender Promotion &amp; Test Email
            </div>
            <h2
              id="sender-transition-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Fallback Sender Transition Without Silent Spoofing
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every outbound send passes strict server-side sender derivation in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                apps/web/lib/api/send.ts
              </code>{" "}
              and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/outbound.ts
              </code>
              —preventing unverified custom{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                From
              </code>{" "}
              headers while keeping{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                Reply-To
              </code>{" "}
              locked to your custom mailbox on every message.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 min-w-0">
            {SENDER_TRANSITION_CARDS.map((card) => (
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
        </section>

        {/* Section 3: Bounce, Complaint, Suppression & Outbound Queue Lifecycle */}
        <section
          id="queue-and-bounces"
          aria-labelledby="queue-and-bounces-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
              Outbound Queue Worker &amp; Delivery Webhook State Machine
            </div>
            <h2
              id="queue-and-bounces-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Bounces, Complaints, Suppressions &amp; Queue Lifecycle
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Isolated per-message workers in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/outbound_worker.ts
              </code>{" "}
              and webhook state transitions in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/delivery.ts
              </code>{" "}
              separate transient delays from permanent failures, compute
              worst-case severity ranks (
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                complained &gt; hard &gt; soft &gt; delayed &gt; delivered &gt;
                sent
              </code>
              ), and protect BCC privacy end-to-end.
            </p>
          </div>

          {/* Failure & Bounce Classification Matrix: Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {FAILURE_AND_BOUNCE_MATRIX.map((row) => (
              <div
                key={row.signal}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <h3 className="text-sm font-bold text-white break-words">
                  {row.signal}
                </h3>
                <p className="min-w-0">
                  <code className="font-mono text-xs text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.classification}
                  </code>
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed break-words">
                  <strong className="text-white">State / Suppression:</strong>{" "}
                  {row.uncertaintyAndSuppression}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-emerald-300">Runtime Action:</strong>{" "}
                  {row.runtimeHandling}
                </p>
              </div>
            ))}
          </div>

          {/* Failure & Bounce Classification Matrix: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Provider failure, bounce classification, and suppression matrix"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[25%]">
                      Provider / Webhook Signal
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[19%]">
                      Classification
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[22%]">
                      Uncertainty &amp; Suppression
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[34%]">
                      Live Runtime Handling
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {FAILURE_AND_BOUNCE_MATRIX.map((row) => (
                    <tr key={row.signal}>
                      <th
                        scope="row"
                        className="p-4 font-semibold text-white leading-relaxed"
                      >
                        {row.signal}
                      </th>
                      <td className="p-4 font-mono text-xs text-accent-200 break-words">
                        {row.classification}
                      </td>
                      <td className="p-4 text-zinc-200 text-xs leading-relaxed">
                        {row.uncertaintyAndSuppression}
                      </td>
                      <td className="p-4 text-zinc-300 text-xs leading-relaxed">
                        {row.runtimeHandling}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Runtime Queue & Webhook Hardening Cards */}
          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {QUEUE_RUNTIME_LIMITS.map((card) => (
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
        </section>

        {/* Section 4: HMAC Tokens, Idempotency & 23-Hour Retry Safety */}
        <section
          id="hmac-retries"
          aria-labelledby="hmac-retries-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Domain-Separated WebCrypto HMAC-SHA256 &amp; Exactly-Once Guards
            </div>
            <h2
              id="hmac-retries-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Retry Safety, Idempotency &amp; Cryptographic Receipt Verification
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Server-to-server authorization between Next.js API routes and
              Convex mutations uses four domain-separated WebCrypto HMAC-SHA256
              subkeys (
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                v1.&lt;expMs&gt;.&lt;base64Sig&gt;
              </code>
              ) with constant-time comparison, strict expiry enforcement (zero
              past-expiry grace; +60s future skew bound), and a 23-hour retry
              safety fence inside Resend&apos;s 24-hour key retention.
            </p>
          </div>

          {/* 4 HMAC Domain-Separated Tokens: Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {HMAC_TOKEN_SPECS.map((spec) => (
              <div
                key={spec.domainLabel}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <p className="min-w-0">
                  <code className="font-mono text-xs font-bold text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {spec.domainLabel}
                  </code>
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  <strong className="text-white">Window:</strong>{" "}
                  {spec.ttlAndSkew}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-all [overflow-wrap:anywhere]">
                  <strong className="text-zinc-100">Bound Payload:</strong>{" "}
                  <code className="font-mono text-zinc-200 bg-transparent p-0">
                    {spec.boundPayload}
                  </code>
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-emerald-300">Purpose:</strong>{" "}
                  {spec.enforcementPurpose}
                </p>
              </div>
            ))}
          </div>

          {/* 4 HMAC Domain-Separated Tokens: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Domain-separated HMAC-SHA256 token specifications"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[25%]">
                      HMAC Domain Label
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[20%]">
                      TTL &amp; Skew Rule
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[27%]">
                      Canonical Bound Fields
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[28%]">
                      Security Role
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {HMAC_TOKEN_SPECS.map((spec) => (
                    <tr key={spec.domainLabel}>
                      <th
                        scope="row"
                        className="p-4 font-mono text-xs font-bold text-accent-200 break-all"
                      >
                        {spec.domainLabel}
                      </th>
                      <td className="p-4 text-xs text-zinc-200 leading-relaxed">
                        {spec.ttlAndSkew}
                      </td>
                      <td className="p-4 font-mono text-xs text-zinc-300 break-words">
                        {spec.boundPayload}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {spec.enforcementPurpose}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4 Retry Safety Guards */}
          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {RETRY_SAFETY_GUARDS.map((guard) => (
              <div
                key={guard.title}
                className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    {guard.title}
                  </h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {guard.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {guard.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 5: Free vs Pro Outbound Tiers (derived strictly from PRICING_TIERS) */}
        <section
          id="tiers"
          aria-labelledby="tiers-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              Canonical Plan &amp; Outbound Infrastructure Boundaries
            </div>
            <h2
              id="tiers-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              {FREE_TIER.name} ({FREE_TIER.price} BYO) vs {PRO_TIER.name} (
              {PRO_TIER.price}
              {PRO_TIER.period}) Outbound Sending
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every plan includes unlimited mailboxes, routes, and rules. Choose
              hosted {PRO_TIER.name} ({PRO_TIER.price}
              {PRO_TIER.period} for {PRO_TIER.includedManagedDomains} managed
              domain) for managed Resend outbound, custom-domain sync,
              test-email verification, and queued HMAC retries—or bring your own
              Resend API key on {FREE_TIER.name} ({FREE_TIER.price}).
            </p>
          </div>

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
                      ? "bg-accent-600 hover:bg-accent-700 text-white"
                      : "bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100"
                  }`}
                >
                  {tier.cta}
                </a>
              </div>
            ))}
          </div>

          {/* Honest Shared-IP Pool & Roadmap Boundary Note */}
          <aside className="rounded-xl border border-zinc-500 bg-white/[0.02] p-4 sm:p-5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <strong className="text-white">
              † Outbound delivery transparency:
            </strong>{" "}
            {OUTBOUND_DELIVERY_NOTE_FULL}
          </aside>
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
            Outbound Deliverability FAQ
          </h2>
          <div className="space-y-4">
            {DELIVERABILITY_FAQS.map((faq) => (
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
                Send verified custom-domain mail with resilient retries today
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Launch {PRO_TIER.includedManagedDomains} managed domain with
                unlimited mailboxes, Resend custom-domain sync, bounce
                suppression, and HMAC-signed retries for {PRO_TIER.price}
                {PRO_TIER.period}, start free forever with BYO keys (
                {FREE_TIER.price}), or choose {MANAGED_TIER.name} (
                {MANAGED_TIER.price}
                {MANAGED_TIER.period}).
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {DELIVERABILITY_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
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
            {DELIVERABILITY_BOTTOM_SECONDARY_LINKS.map((link) => (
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
