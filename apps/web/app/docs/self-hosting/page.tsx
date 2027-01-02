/**
 * Public static `/docs/self-hosting` (Self-Hosting Operator Playbook &
 * Interactive Zero-PII Readiness / Managed-Pro TCO Planner) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, or `@/lib/convex-api` runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Exact 7-to-7 anchor pill parity (`#self-hosting-readiness-planner`, `#stack-truth`,
 *   `#env-vars`, `#setup-steps`, `#dkim-and-config`, `#self-host-vs-pro`, `#faq`).
 * - Mobile stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`) with `break-all [overflow-wrap:anywhere]` and `min-w-0`
 *   for `0px` horizontal overflow at `375px` and `1280px`.
 * @module app/docs/self-hosting/page
 */

import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  Layers,
  Server,
  ShieldCheck,
  Terminal,
  Wrench,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { SelfHostingReadinessPlanner } from "@/components/marketing/self-hosting-readiness-planner";
import { JsonLd } from "@/components/seo/json-ld";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";
import {
  ARCHITECTURE_TRUTH_NOTES,
  DKIM_AND_CONFIG_CARDS,
  DKIM_ROTATION_SNIPPET,
  MAIL_CONFIG_VALIDATE_SNIPPET,
  OPERATOR_RUNBOOK_STEPS,
  OUTBOUND_DELIVERY_NOTE_FULL,
  OWNERSHIP_COMPARISON_MATRIX,
  PRICING_TIERS,
  SELF_HOSTING_ANCHOR_LINKS,
  SELF_HOSTING_BOTTOM_PRIMARY_CTAS,
  SELF_HOSTING_BOTTOM_SECONDARY_LINKS,
  SELF_HOSTING_CLI_ENV_VARS,
  SELF_HOSTING_CONVEX_ENV_VARS,
  SELF_HOSTING_FAQS,
  SELF_HOSTING_HERO_CTAS,
  SELF_HOSTING_PAGE_META,
  SELF_HOSTING_PLANNER_ANCHOR_ID,
  SELF_HOSTING_WEB_ENV_VARS,
  SHIPPED_STACK_COMPONENTS,
  buildSelfHostingTelemetryAttributes,
  type VerifiedEnvVarDoc,
} from "@/lib/self-hosting-playbook";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: SELF_HOSTING_PAGE_META.title,
  description: SELF_HOSTING_PAGE_META.description,
  path: SELF_HOSTING_PAGE_META.path,
  ...createRouteOgImages("docs/self-hosting", SELF_HOSTING_PAGE_META.alt),
});

const SELF_HOSTING_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "Self-Hosting", path: "/docs/self-hosting" },
];

function EnvVarTableSection({
  title,
  caption,
  rows,
}: {
  readonly title: string;
  readonly caption: string;
  readonly rows: readonly VerifiedEnvVarDoc[];
}) {
  return (
    <div className="space-y-3 min-w-0">
      <div className="space-y-1 min-w-0">
        <h3 className="text-lg sm:text-xl font-bold text-white">{title}</h3>
        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
          {caption}
        </p>
      </div>

      {/* Mobile stacked cards (< md) */}
      <div className="md:hidden space-y-3 min-w-0">
        {rows.map((row) => (
          <div
            key={`${row.plane}-${row.name}`}
            className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <code className="font-mono text-xs font-bold text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                {row.name}
              </code>
              <span className="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                {row.requirement}
              </span>
            </div>
            {row.aliases.length > 0 && (
              <p className="text-xs text-zinc-300 min-w-0">
                <strong className="text-white">Alias:</strong>{" "}
                <code className="font-mono text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  {row.aliases.join(", ")}
                </code>
              </p>
            )}
            <p className="text-xs text-zinc-300 min-w-0">
              <strong className="text-white">Placeholder:</strong>{" "}
              <code className="font-mono text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                {row.placeholder}
              </code>
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed break-words">
              {row.purpose}
            </p>
            <p className="text-[11px] font-mono text-zinc-400 break-all [overflow-wrap:anywhere]">
              {row.sourceFiles}
            </p>
          </div>
        ))}
      </div>

      {/* Desktop keyboard-scrollable table (md+) */}
      <div className="hidden md:block min-w-0">
        <div
          role="region"
          aria-label={title}
          tabIndex={0}
          className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
        >
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                <th scope="col" className="p-4 font-semibold w-[26%]">
                  Variable &amp; Aliases
                </th>
                <th scope="col" className="p-4 font-semibold w-[14%]">
                  Scope
                </th>
                <th scope="col" className="p-4 font-semibold w-[20%]">
                  Safe Placeholder
                </th>
                <th scope="col" className="p-4 font-semibold w-[40%]">
                  Verified Usage &amp; Source Files
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-500 align-top">
              {rows.map((row) => (
                <tr key={`${row.plane}-${row.name}`}>
                  <th scope="row" className="p-4 font-mono text-xs text-left">
                    <span className="font-bold text-accent-200 break-all [overflow-wrap:anywhere]">
                      {row.name}
                    </span>
                    {row.aliases.length > 0 && (
                      <span className="block text-[11px] font-normal text-zinc-400 mt-1 break-all [overflow-wrap:anywhere]">
                        Alias: {row.aliases.join(", ")}
                      </span>
                    )}
                  </th>
                  <td className="p-4 text-xs font-semibold text-zinc-200 whitespace-nowrap">
                    {row.requirement}
                  </td>
                  <td className="p-4 font-mono text-xs text-zinc-200 break-all [overflow-wrap:anywhere]">
                    {row.placeholder}
                  </td>
                  <td className="p-4 text-xs text-zinc-300 leading-relaxed space-y-1">
                    <p>{row.purpose}</p>
                    <p className="font-mono text-[11px] text-zinc-400 break-all [overflow-wrap:anywhere]">
                      {row.sourceFiles}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function DocsSelfHostingPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: SELF_HOSTING_PAGE_META.headline,
    description: SELF_HOSTING_PAGE_META.description,
    path: SELF_HOSTING_PAGE_META.path,
    imagePath: SELF_HOSTING_PAGE_META.ogImagePath,
    breadcrumbs: SELF_HOSTING_BREADCRUMBS,
    faqs: SELF_HOSTING_FAQS,
    proficiencyLevel: "Expert",
    dependencies:
      "Next.js 16 (apps/web on Vercel or Node/Bun), Convex Backend & File Storage, Clerk JWT & Svix Webhooks, Resend Inbound/Outbound Webhooks, Node RSA-2048 DKIM (HKDF-SHA256 + AES-256-GCM), @hustlemail/config, @hustlemail/cli",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Compact Hero (both primary CTAs cleanly above y=600 on 375x667) */}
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
                  Self-Hosting
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <Server className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Verified Operator Playbook
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Self-Hosting Operator Guide
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Deploy Next.js, Convex, Clerk, Resend, and RSA-2048 DKIM from the
              real MIT repo—or compare against Managed {PRO_TIER.name} (
              {PRO_TIER.price}/mo).
            </p>

            {/* Primary conversion CTAs (2 focused buttons above y=600 on 375x667) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {SELF_HOSTING_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildSelfHostingTelemetryAttributes({
                    event: "self_hosting_cta_clicked",
                    surface: "docs_self_hosting_page",
                  })}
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

            {/* 7-to-7 Quick-jump section pills (WCAG 1.4.11 border-zinc-500, >=44px targets) */}
            <nav
              aria-label="Self-hosting playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {SELF_HOSTING_ANCHOR_LINKS.map((anchor) => (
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

        {/* Section 0 (Interactive Planner): #self-hosting-readiness-planner */}
        <SelfHostingReadinessPlanner
          id={SELF_HOSTING_PLANNER_ANCHOR_ID}
          headingLevel="h2"
        />

        {/* Section 1: Shipped Stack vs Historical/Roadmap Truth (#stack-truth) */}
        <section
          id="stack-truth"
          aria-labelledby="stack-truth-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              Verified Monorepo Architecture
            </div>
            <h2
              id="stack-truth-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              What Ships in This Repository Today
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every package, route, and environment variable in this playbook is
              verified against live code in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                apps/web
              </code>
              ,{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/
              </code>
              ,{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                packages/config
              </code>
              , and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                packages/cli
              </code>
              —explicitly separating shipped code from historical notes.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 min-w-0">
            {SHIPPED_STACK_COMPONENTS.map((comp) => (
              <article
                key={comp.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-3 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {comp.badge}
                  </span>
                  <code className="font-mono text-xs text-zinc-300 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {comp.path}
                  </code>
                </div>
                <h3 className="text-base font-bold text-white">{comp.title}</h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {comp.summary}
                </p>
                <ul className="space-y-2 pt-1">
                  {comp.bullets.map((bullet) => (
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

          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {ARCHITECTURE_TRUTH_NOTES.map((note) => (
              <div
                key={note.topic}
                className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white break-words">
                    {note.topic}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                      note.status === "Shipped Today"
                        ? "bg-emerald-950/60 border border-emerald-400/70 text-emerald-200"
                        : note.status === "Phase 2 Roadmap"
                          ? "bg-accent-950/60 border border-accent-400/70 text-accent-200"
                          : "bg-amber-950/60 border border-amber-400/70 text-amber-200"
                    }`}
                  >
                    {note.status}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {note.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 2: Verified Environment Variable Matrix (#env-vars) */}
        <section
          id="env-vars"
          aria-labelledby="env-vars-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Terminal className="w-4 h-4 shrink-0" aria-hidden="true" />
              1:1 Verified Against Live Source Code
            </div>
            <h2
              id="env-vars-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Environment Variable Reference (Web, Convex &amp; CLI)
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Keep Next.js and Convex planes strictly separated. Never prefix
              server secrets with{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                NEXT_PUBLIC_
              </code>
              , never copy{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                DKIM_ENCRYPTION_KEY
              </code>{" "}
              onto Vercel, and leave{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                ALLOW_TEST_BILLING_SEND
              </code>{" "}
              unset in production.
            </p>
          </div>

          <EnvVarTableSection
            title="Web App Environment Variables (apps/web — Vercel or Node/Bun)"
            caption="13 live runtime keys referenced in apps/web/** (10 primary entries plus 3 fallback/platform aliases). Supply placeholder values in your secret manager only."
            rows={SELF_HOSTING_WEB_ENV_VARS}
          />

          <EnvVarTableSection
            title="Convex Backend Environment Variables (convex/)"
            caption="10 live runtime keys referenced in convex/** (8 primary entries plus 2 fallback aliases), configured via bunx convex env set."
            rows={SELF_HOSTING_CONVEX_ENV_VARS}
          />

          <EnvVarTableSection
            title="Optional Operator CLI Environment Variables (packages/cli)"
            caption="14 local/CI keys read across packages/cli/src/** (9 primary entries plus 5 fallback aliases) for non-interactive setup, scoped Cloudflare DNS automation, and Resend CLI checks."
            rows={SELF_HOSTING_CLI_ENV_VARS}
          />
        </section>

        {/* Section 3: Step-by-Step Self-Hosting Operator Runbook (#setup-steps) */}
        <section
          id="setup-steps"
          aria-labelledby="setup-steps-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
              Deployment Sequence
            </div>
            <h2
              id="setup-steps-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Step-by-Step Self-Hosting Setup
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Follow this exact order so Convex HTTP endpoints and Clerk JWT
              issuers exist before wiring webhooks and deploying{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                apps/web
              </code>
              .
            </p>
          </div>

          <div className="space-y-4 min-w-0">
            {OPERATOR_RUNBOOK_STEPS.map((step) => (
              <article
                key={step.order}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-4 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-accent-600/20 border border-accent-400/70 font-mono text-xs font-bold text-accent-200 shrink-0">
                      {step.order}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-white">
                      {step.title}
                    </h3>
                  </div>
                  <code className="font-mono text-xs text-zinc-300 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {step.target}
                  </code>
                </div>

                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  {step.summary}
                </p>

                <div
                  role="region"
                  aria-label={`Step ${step.order} commands for ${step.title}`}
                  tabIndex={0}
                  className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-black/80 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
                >
                  <pre className="m-0 text-xs font-mono text-zinc-200 leading-relaxed whitespace-pre">
                    <code>{step.command}</code>
                  </pre>
                </div>

                <ul className="space-y-2">
                  {step.guardrails.map((guardrail) => (
                    <li
                      key={guardrail}
                      className="flex items-start gap-2 text-xs sm:text-sm text-zinc-300 leading-relaxed min-w-0"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 break-words">{guardrail}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* Section 4: DKIM Key Custody & Declarative mail.config.ts (#dkim-and-config) */}
        <section
          id="dkim-and-config"
          aria-labelledby="dkim-and-config-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              RSA-2048 Key Custody &amp; Config-as-Code Validation
            </div>
            <h2
              id="dkim-and-config-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              DKIM Master-Key Custody &amp; mail.config.ts Validation
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Combine Convex-only RSA-2048 DKIM encryption (
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                docs/dkim-key-rotation.md
              </code>
              ) with strict pre-deploy Zod validation via{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                bun run config:validate
              </code>
              .
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-4 min-w-0">
            {DKIM_AND_CONFIG_CARDS.map((card) => (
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

          <div className="grid lg:grid-cols-2 gap-4 min-w-0">
            <div className="rounded-2xl border border-accent-400/70 bg-zinc-900/70 p-4 space-y-2.5 min-w-0">
              <h3 className="text-sm font-semibold text-accent-200">
                Convex-Only DKIM Master Key &amp; Rollover
              </h3>
              <div
                role="region"
                aria-label="DKIM encryption key rotation commands"
                tabIndex={0}
                className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-black/80 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
              >
                <pre className="m-0 text-xs font-mono text-zinc-200 leading-relaxed whitespace-pre">
                  <code>{DKIM_ROTATION_SNIPPET}</code>
                </pre>
              </div>
            </div>

            <div className="rounded-2xl border border-accent-400/70 bg-zinc-900/70 p-4 space-y-2.5 min-w-0">
              <h3 className="text-sm font-semibold text-accent-200">
                Validate mail.config.ts &amp; DNS Locally
              </h3>
              <div
                role="region"
                aria-label="mail.config.ts validation and CLI commands"
                tabIndex={0}
                className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-black/80 p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 min-w-0"
              >
                <pre className="m-0 text-xs font-mono text-zinc-200 leading-relaxed whitespace-pre">
                  <code>{MAIL_CONFIG_VALIDATE_SNIPPET}</code>
                </pre>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/docs/security#security-architecture-inspector"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Audit Svix &amp; DKIM Vault
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs/dns#formatter"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              255-Char DKIM Formatter
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs#playground"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              mail.config.ts Playground
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs/cli#cli-command-builder"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              CLI Command &amp; Runbook Builder
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </section>

        {/* Section 5: Self-Hosted Stack vs Managed HustleMail Tiers (#self-host-vs-pro) */}
        <section
          id="self-host-vs-pro"
          aria-labelledby="self-host-vs-pro-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              Engineering Ownership Comparison
            </div>
            <h2
              id="self-host-vs-pro-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              {SELF_HOSTED_TIER.name} Stack vs. Managed HustleMail (
              {FREE_TIER.price} Free / {PRO_TIER.price}/mo {PRO_TIER.name})
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              The exact same MIT codebase powers every deployment path. Compare
              what your team operates when self-hosting versus letting
              HustleMail run {PRO_TIER.name} ({PRO_TIER.price}
              {PRO_TIER.period}) or {MANAGED_TIER.name} ({MANAGED_TIER.price}
              {MANAGED_TIER.period}).
            </p>
          </div>

          {/* Ownership Matrix: Mobile Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {OWNERSHIP_COMPARISON_MATRIX.map((row) => (
              <div
                key={row.responsibility}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <h3 className="text-sm font-bold text-white">
                  {row.responsibility}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  <strong className="text-zinc-100">
                    {SELF_HOSTED_TIER.name} (MIT):
                  </strong>{" "}
                  {row.selfHosted}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  <strong className="text-zinc-100">
                    {FREE_TIER.name} ({FREE_TIER.price}):
                  </strong>{" "}
                  {row.freeByo}
                </p>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  <strong className="text-accent-200">
                    {PRO_TIER.name} ({PRO_TIER.price}/mo):
                  </strong>{" "}
                  {row.managedPro}
                </p>
              </div>
            ))}
          </div>

          {/* Ownership Matrix: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Engineering ownership comparison between Self-Hosted, Free Forever, and Managed Pro"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[22%]">
                      Operational Layer
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      {SELF_HOSTED_TIER.name} (MIT {SELF_HOSTED_TIER.period})
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[25%]">
                      {FREE_TIER.name} ({FREE_TIER.price} BYO)
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[27%]">
                      {PRO_TIER.name} ({PRO_TIER.price}/mo) &amp;{" "}
                      {MANAGED_TIER.name} ({MANAGED_TIER.price}/dom/mo)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {OWNERSHIP_COMPARISON_MATRIX.map((row) => (
                    <tr key={row.responsibility}>
                      <th
                        scope="row"
                        className="p-4 text-xs font-semibold text-white"
                      >
                        {row.responsibility}
                      </th>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.selfHosted}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.freeByo}
                      </td>
                      <td className="p-4 text-xs text-zinc-200 leading-relaxed">
                        {row.managedPro}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Canonical PRICING_TIERS Grid */}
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
                  aria-label={
                    tier.external
                      ? `${tier.cta} — ${tier.name} plan (opens in a new tab)`
                      : tier.href.startsWith("mailto:")
                        ? `${tier.cta} — ${tier.name} plan — email HustleMail support`
                        : `${tier.cta} — ${tier.name} plan`
                  }
                  {...buildSelfHostingTelemetryAttributes({
                    event: "self_hosting_cta_clicked",
                    surface: "docs_self_hosting_page",
                  })}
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

          <aside className="rounded-xl border border-zinc-500 bg-white/[0.02] p-4 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            <strong className="text-white">† Outbound delivery note:</strong>{" "}
            {OUTBOUND_DELIVERY_NOTE_FULL}
          </aside>
        </section>

        {/* Section 6: Always-Visible Operator FAQ (#faq, 1:1 Parity With FAQPage JSON-LD) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Self-Hosting Operator FAQ
          </h2>
          <div className="space-y-4">
            {SELF_HOSTING_FAQS.map((faq) => (
              <div
                key={faq.question}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2"
              >
                <h3 className="text-base font-semibold text-white">
                  {faq.question}
                </h3>
                <p className="text-sm text-zinc-300 leading-relaxed">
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
                Self-host full MIT source or launch {PRO_TIER.name} for{" "}
                {PRO_TIER.price}
                {PRO_TIER.period}
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Skip maintaining four separate services on your primary domain
                with {PRO_TIER.name} ({PRO_TIER.price}
                {PRO_TIER.period}, unlimited mailboxes), start free with BYO
                keys ({FREE_TIER.price}/month), or self-host directly from
                GitHub.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {SELF_HOSTING_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildSelfHostingTelemetryAttributes({
                    event: "self_hosting_cta_clicked",
                    surface: "docs_self_hosting_page",
                  })}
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
            {SELF_HOSTING_BOTTOM_SECONDARY_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                aria-label={
                  link.external
                    ? `${link.label} (opens in a new tab)`
                    : link.href.startsWith("mailto:")
                      ? `${link.label} — email HustleMail support`
                      : undefined
                }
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
