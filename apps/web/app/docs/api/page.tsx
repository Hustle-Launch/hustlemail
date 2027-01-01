/**
 * Public static `/docs/api` (API & Webhook Reference Playbook + Interactive
 * Pure-Client Zero-PII Schema / cURL Builder) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, or `@/lib/convex-api` runtime imports.
 * - Plain `<a href=...>` links everywhere (never `<Link>` to Clerk/private routes, never
 *   `<a href="/api/...">` — all API paths render strictly inside `<code>` elements).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Exact 7-to-7 anchor pill parity (`#api-webhook-reference-builder`, `#auth-boundaries`,
 *   `#mail-routes`, `#domains-billing-routes`, `#webhooks-convex`, `#tiers`, `#faq`).
 * - Mobile stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`) with `break-all [overflow-wrap:anywhere]` and `min-w-0`
 *   for `0px` horizontal overflow at `375px` and `1280px`.
 * @module app/docs/api/page
 */

import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Globe,
  KeyRound,
  Layers,
  Mail,
  Webhook,
} from "lucide-react";
import { ApiWebhookReferenceBuilder } from "@/components/marketing/api-webhook-reference-builder";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import {
  API_DOCS_ANCHOR_LINKS,
  API_DOCS_AUTH_BOUNDARY_CARDS,
  API_DOCS_BOTTOM_PRIMARY_CTAS,
  API_DOCS_BOTTOM_SECONDARY_LINKS,
  API_DOCS_BUILDER_ANCHOR_ID,
  API_DOCS_DOMAINS_BILLING_GROUPS,
  API_DOCS_FAQS,
  API_DOCS_HERO_CTAS,
  API_DOCS_MAIL_GROUPS,
  API_DOCS_PAGE_META,
  API_DOCS_TRUTHFULNESS_NOTES,
  API_DOCS_WEBHOOK_CONVEX_GROUP,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  TOTAL_CONVEX_HTTP_ENDPOINTS,
  TOTAL_DOCUMENTED_ENDPOINTS,
  TOTAL_NEXTJS_API_ENDPOINTS,
  buildApiRefTelemetryAttributes,
  type ApiEndpointSpec,
  type EndpointSectionGroupDoc,
} from "@/lib/api-reference-playbook";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: API_DOCS_PAGE_META.title,
  description: API_DOCS_PAGE_META.description,
  path: API_DOCS_PAGE_META.path,
  ...createRouteOgImages("docs/api", API_DOCS_PAGE_META.alt),
});

const API_DOCS_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "API & Webhooks", path: "/docs/api" },
];

function EndpointCard({ endpoint }: { readonly endpoint: ApiEndpointSpec }) {
  const methodBadgeClass =
    endpoint.method === "GET"
      ? "bg-zinc-950 border-emerald-400/70 text-emerald-200"
      : "bg-zinc-950 border-sky-400/70 text-sky-200";

  return (
    <article
      id={endpoint.id}
      className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 sm:p-5 space-y-4 min-w-0 scroll-mt-32 md:scroll-mt-24"
    >
      {/* Top Endpoint Identity Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-md border font-mono text-xs font-bold shrink-0 ${methodBadgeClass}`}
          >
            {endpoint.method}
          </span>
          <h4 className="font-mono text-sm sm:text-base font-bold text-white break-all [overflow-wrap:anywhere]">
            {endpoint.path}
          </h4>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200 whitespace-nowrap">
            {endpoint.runtimeLabel}
          </span>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
              endpoint.proRequired
                ? "bg-amber-950/60 border border-amber-400/70 text-amber-200"
                : "bg-emerald-950/60 border border-emerald-400/70 text-emerald-200"
            }`}
          >
            {endpoint.proRequired
              ? `${PRO_TIER.name} (${PRO_TIER.price}/mo)`
              : endpoint.authShortLabel}
          </span>
        </div>
      </div>

      <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
        {endpoint.summary}
      </p>

      {/* Metadata strip */}
      <div className="rounded-xl border border-zinc-500 bg-zinc-950/70 p-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs min-w-0">
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Auth &amp; Entitlement
          </p>
          <p className="text-zinc-200 leading-relaxed break-words">
            {endpoint.authLabel}
          </p>
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Response Headers
          </p>
          <p className="font-mono text-zinc-200 leading-relaxed break-all [overflow-wrap:anywhere]">
            {endpoint.responseHeadersSummary}
          </p>
        </div>
        <div className="space-y-0.5 min-w-0">
          <p className="font-semibold uppercase tracking-wider text-zinc-400">
            Source Files
          </p>
          <p className="font-mono text-zinc-300 leading-relaxed break-all [overflow-wrap:anywhere]">
            {endpoint.sourceFile} · {endpoint.handlerFile}
          </p>
        </div>
      </div>

      {/* Parameters: Mobile Cards (< md) + Desktop Table (md+) */}
      <div className="space-y-2 min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
          Parameters, Headers &amp; Body Fields
        </p>

        <div className="md:hidden space-y-2 min-w-0">
          {endpoint.params.map((param) => (
            <div
              key={`${endpoint.id}-param-${param.name}`}
              className="rounded-xl border border-zinc-500 bg-zinc-950/60 p-3 space-y-1 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                <code className="font-mono text-xs font-bold text-accent-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                  {param.name}
                </code>
                <span className="text-[11px] font-semibold text-zinc-300 whitespace-nowrap">
                  {param.location} · {param.required ? "required" : "optional"}
                </span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed break-words">
                {param.rule}
              </p>
            </div>
          ))}
        </div>

        <div className="hidden md:block min-w-0">
          <div
            role="region"
            aria-label={`Parameters and fields for ${endpoint.method} ${endpoint.path}`}
            tabIndex={0}
            className="overflow-x-auto [color-scheme:dark] rounded-xl border border-zinc-500 bg-zinc-950/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-500 bg-white/[0.03] uppercase tracking-wider text-zinc-300">
                  <th scope="col" className="p-3 font-semibold w-[24%]">
                    Field / Header
                  </th>
                  <th scope="col" className="p-3 font-semibold w-[14%]">
                    Location
                  </th>
                  <th scope="col" className="p-3 font-semibold w-[62%]">
                    Verified Validation Rule
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-500 align-top">
                {endpoint.params.map((param) => (
                  <tr key={`${endpoint.id}-row-${param.name}`}>
                    <th
                      scope="row"
                      className="p-3 font-mono font-bold text-accent-200 break-all [overflow-wrap:anywhere]"
                    >
                      {param.name}
                    </th>
                    <td className="p-3 text-zinc-200 whitespace-nowrap">
                      {param.location} ({param.required ? "req" : "opt"})
                    </td>
                    <td className="p-3 text-zinc-300 leading-relaxed">
                      {param.rule}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Status Codes & Guardrails */}
      <div className="grid lg:grid-cols-2 gap-4 min-w-0">
        <div className="space-y-2 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
            HTTP Status Codes
          </p>
          <ul className="space-y-1.5 min-w-0">
            {endpoint.statusCodes.map((st) => (
              <li
                key={`${endpoint.id}-status-${st.code}`}
                className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed min-w-0"
              >
                <span className="inline-flex items-center justify-center min-w-[2.5rem] px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-500 font-mono font-bold text-zinc-100 tabular-nums shrink-0">
                  {st.code}
                </span>
                <span className="min-w-0 break-words">{st.meaning}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent-300">
            Security &amp; Runtime Guardrails
          </p>
          <ul className="space-y-2 min-w-0">
            {endpoint.guardrails.map((guard) => (
              <li
                key={guard}
                className="flex items-start gap-2 text-xs text-zinc-300 leading-relaxed min-w-0"
              >
                <CheckCircle2
                  className="w-4 h-4 text-accent-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{guard}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

function EndpointGroupBlock({
  group,
}: {
  readonly group: EndpointSectionGroupDoc;
}) {
  return (
    <div className="space-y-4 min-w-0">
      <div className="space-y-1.5 min-w-0">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
          {group.badge}
        </span>
        <h3 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
          {group.title}
        </h3>
        <p className="text-xs sm:text-sm text-zinc-300 max-w-3xl leading-relaxed">
          {group.subtitle}
        </p>
      </div>

      <div className="space-y-4 min-w-0">
        {group.endpoints.map((ep) => (
          <EndpointCard key={ep.id} endpoint={ep} />
        ))}
      </div>
    </div>
  );
}

export default function DocsApiPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: API_DOCS_PAGE_META.headline,
    description: API_DOCS_PAGE_META.description,
    path: API_DOCS_PAGE_META.path,
    imagePath: API_DOCS_PAGE_META.ogImagePath,
    breadcrumbs: API_DOCS_BREADCRUMBS,
    faqs: API_DOCS_FAQS,
    proficiencyLevel: "Expert",
    dependencies:
      "Next.js 16 App Router (10 Web API handlers), Convex HTTP Router (3 HTTP Actions), Clerk Session JWT & Billing Claims, Svix HMAC-SHA256, Resend, WebCrypto",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="docs" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 space-y-12 min-w-0"
      >
        {/* Breadcrumb + Compact Hero (both primary CTAs finish cleanly above y=600 on 375x667) */}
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
                  API &amp; Webhooks
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <Code2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {TOTAL_DOCUMENTED_ENDPOINTS} Live Shipped Endpoints
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              API &amp; Webhooks Reference
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Exact schemas, auth boundaries, and status codes for all{" "}
              {TOTAL_NEXTJS_API_ENDPOINTS} Next.js API routes and{" "}
              {TOTAL_CONVEX_HTTP_ENDPOINTS} Convex HTTP actions.
            </p>

            {/* Primary conversion CTAs (2 focused buttons above y=600 on 375x667) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {API_DOCS_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_cta_clicked",
                    surface: "docs_api_page",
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
              aria-label="API reference playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {API_DOCS_ANCHOR_LINKS.map((anchor) => (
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

        {/* Section 0: Interactive Zero-PII Schema / cURL Builder (#api-webhook-reference-builder) */}
        <ApiWebhookReferenceBuilder
          id={API_DOCS_BUILDER_ANCHOR_ID}
          headingLevel="h2"
        />

        {/* Section 1: Auth Boundaries & Codebase Truth (#auth-boundaries) */}
        <section
          id="auth-boundaries"
          aria-labelledby="auth-boundaries-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Verified Auth &amp; Security Boundaries
            </div>
            <h2
              id="auth-boundaries-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Clerk Sessions, Svix Webhooks &amp; Convex JWTs
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every route below maps 1:1 to live code in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                apps/web/app/api/**
              </code>{" "}
              and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/http.ts
              </code>
              —strictly distinguishing browser Clerk sessions from
              server-to-server signed webhooks and Convex attachment actions.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            {API_DOCS_AUTH_BOUNDARY_CARDS.map((card) => (
              <article
                key={card.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-3 min-w-0"
              >
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                  {card.badge}
                </span>
                <h3 className="text-base font-bold text-white">{card.title}</h3>
                <p className="font-mono text-xs text-accent-200 leading-relaxed break-all [overflow-wrap:anywhere]">
                  {card.routes}
                </p>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {card.mechanism}
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed break-words">
                  {card.note}
                </p>
              </article>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-4 min-w-0">
            {API_DOCS_TRUTHFULNESS_NOTES.map((row) => (
              <div
                key={row.item}
                className="rounded-2xl border border-amber-400/70 bg-zinc-900/70 p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white break-words">
                    {row.item}
                  </h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-950/60 border border-amber-400/70 text-amber-200 whitespace-nowrap">
                    {row.status}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {row.reality}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 2: Mail Send, Retry, Labels & Rules (#mail-routes) */}
        <section
          id="mail-routes"
          aria-labelledby="mail-routes-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              Mail Send, Retries, Labels &amp; Rules
            </div>
            <h2
              id="mail-routes-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Outbound Mail &amp; Workspace Organization Endpoints
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Four Pro-gated Next.js routes backed by server-only 5-minute HMAC
              tokens into Convex. Explore delivery retry states and inbox rule
              matching interactively below.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="/docs/deliverability#outbound-deliverability-simulator"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Outbound Deliverability Simulator
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
              <a
                href="/docs/spam-and-routing#simulator"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Spam &amp; Routing Simulator
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="space-y-10 min-w-0">
            {API_DOCS_MAIL_GROUPS.map((group) => (
              <EndpointGroupBlock key={group.groupId} group={group} />
            ))}
          </div>
        </section>

        {/* Section 3: Domains, DNS, Billing & Attachments (#domains-billing-routes) */}
        <section
          id="domains-billing-routes"
          aria-labelledby="domains-billing-routes-heading"
          className="space-y-8 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              Domains, DNS, Billing &amp; Streaming Files
            </div>
            <h2
              id="domains-billing-routes-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Domain Verification, Entitlement &amp; Attachment Endpoints
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Five Next.js routes spanning live RFC 6376 DNS checks, Resend
              custom-domain sync, self-only diagnostic test emails, JWT billing
              entitlements, and zero-buffer attachment downloads.
            </p>
          </div>

          <div className="space-y-10 min-w-0">
            {API_DOCS_DOMAINS_BILLING_GROUPS.map((group) => (
              <EndpointGroupBlock key={group.groupId} group={group} />
            ))}
          </div>
        </section>

        {/* Section 4: Webhooks & Convex HTTP Ingress (#webhooks-convex) */}
        <section
          id="webhooks-convex"
          aria-labelledby="webhooks-convex-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Webhook className="w-4 h-4 shrink-0" aria-hidden="true" />
              Svix Webhooks &amp; Convex .convex.site Actions
            </div>
            <h2
              id="webhooks-convex-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Signed Webhook &amp; Convex HTTP Action Reference
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Inspect Clerk Svix webhook verification on{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                apps/web
              </code>{" "}
              and all {TOTAL_CONVEX_HTTP_ENDPOINTS} Convex HTTP Actions defined
              in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/http.ts
              </code>
              —and audit Svix replay limits and DKIM encryption interactively.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="/docs/security#security-architecture-inspector"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Security &amp; Webhook Inspector
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>

          <EndpointGroupBlock group={API_DOCS_WEBHOOK_CONVEX_GROUP} />
        </section>

        {/* Section 5: Plan Entitlement Mapping & Canonical Tiers (#tiers) */}
        <section
          id="tiers"
          aria-labelledby="tiers-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              Endpoint Entitlements by Plan
            </div>
            <h2
              id="tiers-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              {FREE_TIER.name} ({FREE_TIER.price} BYO) vs. Managed{" "}
              {PRO_TIER.name} ({PRO_TIER.price}/mo)
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              DNS inspection, entitlement checks, attachment streaming, and MIT
              source code are available across every plan. Managed outbound
              sends, retries, custom Resend domain sync, self-only test emails,
              and hosted Pro labels/rules unlock on {PRO_TIER.name} (
              {PRO_TIER.price}
              {PRO_TIER.period} for {PRO_TIER.includedManagedDomains} managed
              domain, unlimited mailboxes).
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
                  aria-label={
                    tier.external
                      ? `${tier.cta} — ${tier.name} plan (opens in a new tab)`
                      : tier.href.startsWith("mailto:")
                        ? `${tier.cta} — ${tier.name} plan — email HustleMail support`
                        : `${tier.cta} — ${tier.name} plan`
                  }
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_cta_clicked",
                    surface: "docs_api_page",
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

        {/* Section 6: Always-Visible Developer FAQ (#faq, 1:1 Parity With FAQPage JSON-LD) */}
        <section
          id="faq"
          aria-labelledby="faq-heading"
          className="space-y-5 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            API &amp; Webhook Developer FAQ
          </h2>
          <div className="space-y-4">
            {API_DOCS_FAQS.map((faq) => (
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
                Ship custom-domain email without maintaining plumbing
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Unlock managed outbound email, Resend custom-domain sync,
                self-only test emails, and Pro labels &amp; rules on{" "}
                {PRO_TIER.name} for {PRO_TIER.price}
                {PRO_TIER.period}—or start free forever ({FREE_TIER.price} BYO)
                with your own keys.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {API_DOCS_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildApiRefTelemetryAttributes({
                    event: "api_ref_cta_clicked",
                    surface: "docs_api_page",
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
            {API_DOCS_BOTTOM_SECONDARY_LINKS.map((link) => (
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
