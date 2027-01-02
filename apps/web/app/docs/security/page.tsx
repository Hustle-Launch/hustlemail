/**
 * Public static `/docs/security` (Security Architecture, Svix Webhook Verification,
 * RSA-2048 DKIM Key Vault, Multi-Tenant RBAC & Attachment Hardening Playbook) route.
 * Strictly `force-static` and outside Clerk middleware (`apps/web/proxy.ts`).
 *
 * Security, Accessibility & SEO invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, or `@/lib/convex-api` runtime imports.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Emits XSS-safe `WebPage` + `TechArticle` + 3-level `BreadcrumbList` + `FAQPage` JSON-LD
 *   with 1:1 parity against visible `#faq` cards.
 * - Responsive stacked cards (`md:hidden`) + desktop keyboard-scrollable tables (`hidden md:block`,
 *   `role="region"`, `tabIndex={0}`) for `0px` horizontal overflow at `375px` and `1280px`.
 * @module app/docs/security/page
 */

import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  FileLock2,
  Info,
  KeyRound,
  Layers,
  Lock,
  ShieldCheck,
  Users,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { SecurityArchitectureInspector } from "@/components/marketing/security-architecture-inspector";
import { JsonLd } from "@/components/seo/json-ld";
import { buildTechArticleJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";
import {
  ATTACHMENT_SECURITY_CARDS,
  DKIM_ENVELOPE_SPEC,
  DKIM_LIFECYCLE_CARDS,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  ROUTE_BOUNDARY_MATRIX,
  RUNTIME_DKIM_KEY_BITS,
  RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES,
  RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES,
  RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS,
  SECURITY_ANCHOR_LINKS,
  SECURITY_BOTTOM_PRIMARY_CTAS,
  SECURITY_BOTTOM_SECONDARY_LINKS,
  SECURITY_FAQS,
  SECURITY_HERO_CTAS,
  SECURITY_INSPECTOR_ANCHOR_ID,
  SECURITY_PAGE_META,
  SVIX_BOUNDARY_STAGES,
  SVIX_FAILURE_CODE_MATRIX,
  TENANT_BOUNDED_LIMITS,
  TENANT_ISOLATION_CARDS,
  buildSecurityTelemetryAttributes,
} from "@/lib/security-playbook";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: SECURITY_PAGE_META.title,
  description: SECURITY_PAGE_META.description,
  path: SECURITY_PAGE_META.path,
  ...createRouteOgImages("docs/security", SECURITY_PAGE_META.alt),
});

const SECURITY_BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Docs", path: "/docs" },
  { name: "Security", path: "/docs/security" },
];

export default function DocsSecurityPage() {
  const jsonLd = buildTechArticleJsonLd({
    headline: SECURITY_PAGE_META.headline,
    description: SECURITY_PAGE_META.description,
    path: SECURITY_PAGE_META.path,
    imagePath: SECURITY_PAGE_META.ogImagePath,
    breadcrumbs: SECURITY_BREADCRUMBS,
    faqs: SECURITY_FAQS,
    proficiencyLevel: "Expert",
    dependencies:
      "WebCrypto Svix HMAC-SHA256, Node HKDF-SHA256 + AES-256-GCM RSA-2048 DKIM, Clerk JWT RBAC, Convex File Storage Hardened Downloads",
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
                  Security
                </span>
              </li>
            </ol>
          </nav>

          <header className="space-y-4 min-w-0">
            <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Security &amp; Verification Playbook
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Security Architecture Guide
            </h1>
            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
              Audit Svix HMAC webhooks, AES-256-GCM RSA-2048 DKIM keys, Clerk
              tenant RBAC, and zero-public-URL attachments grounded in live
              code.
            </p>

            {/* Primary conversion CTAs (2 focused buttons above y=600 on 375x667) */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {SECURITY_HERO_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildSecurityTelemetryAttributes({
                    event: "security_cta_clicked",
                    surface: "docs_security_page",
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

            {/* Quick-jump section pills (WCAG 1.4.11 border-zinc-500, >=44px targets) */}
            <nav
              aria-label="Security architecture playbook sections"
              className="flex flex-wrap items-center gap-2 pt-1"
            >
              {SECURITY_ANCHOR_LINKS.map((anchor) => (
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

        {/* Pure-Client Interactive Security & Webhook Verification Inspector */}
        <SecurityArchitectureInspector
          id={SECURITY_INSPECTOR_ANCHOR_ID}
          headingLevel="h2"
        />

        {/* Section 1: Svix Webhook Verification Boundary */}
        <section
          id="svix-webhooks"
          aria-labelledby="svix-webhooks-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              Fail-Closed WebCrypto HMAC-SHA256 Ingress
            </div>
            <h2
              id="svix-webhooks-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Svix Webhook Verification Boundary
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Inbound and delivery webhooks hit{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                POST /webhooks/resend
              </code>{" "}
              in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/http.ts
              </code>{" "}
              backed by{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/svix.ts
              </code>
              —enforcing a{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                {RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES / 1024} KiB
              </code>{" "}
              streaming body cap, a{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                ±{RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS}s
              </code>{" "}
              replay window, and constant-time comparison across up to{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                {RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES}
              </code>{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                v1
              </code>{" "}
              signature candidates.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {SVIX_BOUNDARY_STAGES.map((stage) => (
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

          {/* Svix Failure Code Matrix: Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {SVIX_FAILURE_CODE_MATRIX.map((row) => (
              <div
                key={`${row.httpStatus}-${row.jsonResponse}`}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    HTTP Status
                  </span>
                  <code className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-bold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {row.httpStatus}
                  </code>
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed break-words">
                  <strong className="text-white">Trigger:</strong>{" "}
                  {row.triggerCondition}
                </p>
                <p className="min-w-0">
                  <strong className="text-xs text-white">Response:</strong>{" "}
                  <code className="font-mono text-xs text-zinc-200 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                    {row.jsonResponse}
                  </code>
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-emerald-300">Guarantee:</strong>{" "}
                  {row.securityGuarantee}
                </p>
              </div>
            ))}
          </div>

          {/* Svix Failure Code Matrix: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Svix webhook verification HTTP status codes and guarantees"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[10%]">
                      Status
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[30%]">
                      Trigger Condition
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[28%]">
                      JSON Payload
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[32%]">
                      Security Guarantee
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {SVIX_FAILURE_CODE_MATRIX.map((row) => (
                    <tr key={`${row.httpStatus}-${row.jsonResponse}`}>
                      <th
                        scope="row"
                        className="p-4 font-mono text-xs font-bold text-accent-200 whitespace-nowrap"
                      >
                        HTTP {row.httpStatus}
                      </th>
                      <td className="p-4 text-xs text-zinc-200 leading-relaxed">
                        {row.triggerCondition}
                      </td>
                      <td className="p-4 font-mono text-xs text-zinc-300 break-words">
                        {row.jsonResponse}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.securityGuarantee}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className="rounded-2xl border border-accent-400/70 bg-accent-950/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <Info
                className="w-5 h-5 text-accent-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed min-w-0">
                After Svix verification passes, delivery webhooks dedupe on{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  by_svix_id
                </code>
                , classify soft vs hard bounces, and enforce domain-scoped
                suppressions alongside 23-hour HMAC retry fences.
              </p>
            </div>
            <a
              href="/docs/deliverability#outbound-deliverability-simulator"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Deliverability &amp; HMAC Retries
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </aside>
        </section>

        {/* Section 2: RSA-2048 DKIM Key Lifecycle & At-Rest Encryption */}
        <section
          id="dkim-lifecycle"
          aria-labelledby="dkim-lifecycle-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
              Node-Only RSA-{RUNTIME_DKIM_KEY_BITS} Vault &amp; RFC 6376 Signing
            </div>
            <h2
              id="dkim-lifecycle-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              RSA-2048 DKIM Key Lifecycle &amp; Encryption at Rest
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Per-domain RSA-2048 signing keys are generated, encrypted,
              rotated, and decrypted strictly inside{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/dkimActions.ts
              </code>
              ,{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/dkim_node.ts
              </code>
              , and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0 break-all [overflow-wrap:anywhere]">
                convex/lib/dkim_shared.ts
              </code>
              —keeping private key material isolated in{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                domainDkimKeys
              </code>{" "}
              and out of all public Convex APIs.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-4 min-w-0">
            {DKIM_LIFECYCLE_CARDS.map((card) => (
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

          {/* Encrypted Envelope Structure: Mobile Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {DKIM_ENVELOPE_SPEC.map((row) => (
              <div
                key={row.segment}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-1.5 min-w-0"
              >
                <p className="font-mono text-xs font-bold text-accent-200">
                  {row.segment}
                </p>
                <p className="text-xs text-zinc-200">
                  <strong className="text-white">Encoding:</strong>{" "}
                  {row.encoding}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  {row.invariant}
                </p>
              </div>
            ))}
          </div>

          {/* Encrypted Envelope Structure: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Encrypted DKIM private key v1 envelope wire format"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[22%]">
                      Envelope Segment
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[28%]">
                      Strict Format
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[50%]">
                      Cryptographic Invariant
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {DKIM_ENVELOPE_SPEC.map((row) => (
                    <tr key={row.segment}>
                      <th
                        scope="row"
                        className="p-4 font-mono text-xs font-bold text-accent-200 whitespace-nowrap"
                      >
                        {row.segment}
                      </th>
                      <td className="p-4 font-mono text-xs text-zinc-200">
                        {row.encoding}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.invariant}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className="rounded-2xl border border-accent-400/70 bg-accent-950/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <Info
                className="w-5 h-5 text-accent-300 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed min-w-0">
                Publishing a 2048-bit RSA DKIM key on Route 53 or BIND? Format
                exact RFC 1035 §3.3.14{" "}
                <code className="font-mono text-accent-200 bg-transparent p-0">
                  &lt;= 255
                </code>
                -octet quoted TXT chunks before verifying.
              </p>
            </div>
            <a
              href="/docs/dns#formatter"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap shrink-0 self-start sm:self-auto transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              255-Char DKIM Formatter
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </aside>
        </section>

        {/* Section 3: Multi-Tenant Clerk Auth, Domain Ownership & Mailbox RBAC */}
        <section
          id="tenant-isolation"
          aria-labelledby="tenant-isolation-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
              Clerk JWT Verification, RBAC &amp; Anti-Enumeration
            </div>
            <h2
              id="tenant-isolation-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Multi-Tenant Auth, Mailbox RBAC &amp; Invitation Isolation
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Every authenticated query and mutation verifies the Clerk JWT
              issuer and enforces domain ownership, bounded{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                mailboxAccess
              </code>{" "}
              roles, consent-based invitations with uniform errors, and
              short-lived server-to-server Pro HMAC tokens.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {TENANT_ISOLATION_CARDS.map((card) => (
              <article
                key={card.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2.5 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {card.badge}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 truncate">
                    {card.sourceFile}
                  </span>
                </div>
                <h3 className="text-base font-bold text-white">{card.title}</h3>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {card.detail}
                </p>
              </article>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {TENANT_BOUNDED_LIMITS.map((row) => (
              <div
                key={row.resource}
                className="rounded-2xl border border-zinc-500 bg-zinc-900/70 p-5 space-y-2 min-w-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h3 className="text-sm font-bold text-white">
                    {row.resource}
                  </h3>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md font-mono text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-200">
                    {row.limitValue}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
                  {row.hygieneRule}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section 4: Attachment Hardening & Public vs Private Route Boundaries */}
        <section
          id="attachments-and-routes"
          aria-labelledby="attachments-and-routes-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <FileLock2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              Zero Public Storage URLs &amp; Middleware Isolation
            </div>
            <h2
              id="attachments-and-routes-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              Attachment Hardening &amp; Public vs Authenticated Routes
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Attachments never receive public CDN links (
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                ctx.storage.getUrl
              </code>{" "}
              is unused), and{" "}
              <code className="font-mono text-zinc-100 bg-transparent p-0">
                apps/web/proxy.ts
              </code>{" "}
              isolates static public routes cleanly from Clerk middleware and
              authenticated webmail workspaces.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {ATTACHMENT_SECURITY_CARDS.map((card) => (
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

          {/* Route Boundary Table: Mobile Cards (< md) */}
          <div className="md:hidden space-y-3 min-w-0">
            {ROUTE_BOUNDARY_MATRIX.map((row) => (
              <div
                key={row.routeGroup}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-2 min-w-0"
              >
                <h3 className="text-sm font-bold text-white break-words">
                  {row.routeGroup}
                </h3>
                <p className="text-xs text-zinc-200 leading-relaxed break-words">
                  <strong className="text-accent-200">Middleware:</strong>{" "}
                  {row.middlewareHandling}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-white">Auth:</strong>{" "}
                  {row.authEnforcement}
                </p>
                <p className="text-xs text-zinc-300 leading-relaxed break-words">
                  <strong className="text-emerald-300">Isolation:</strong>{" "}
                  {row.clientBundleIsolation}
                </p>
              </div>
            ))}
          </div>

          {/* Route Boundary Table: Desktop Table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label="Public versus authenticated Next.js and Convex route boundaries"
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03] text-xs uppercase tracking-wider text-zinc-300">
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Route Group
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[25%]">
                      Proxy / Middleware
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[26%]">
                      Auth Enforcement
                    </th>
                    <th scope="col" className="p-4 font-semibold w-[23%]">
                      Bundle Isolation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 align-top">
                  {ROUTE_BOUNDARY_MATRIX.map((row) => (
                    <tr key={row.routeGroup}>
                      <th
                        scope="row"
                        className="p-4 text-xs font-semibold text-white leading-relaxed"
                      >
                        {row.routeGroup}
                      </th>
                      <td className="p-4 text-xs text-zinc-200 leading-relaxed">
                        {row.middlewareHandling}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.authEnforcement}
                      </td>
                      <td className="p-4 text-xs text-zinc-300 leading-relaxed">
                        {row.clientBundleIsolation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 5: Canonical Tiers (derived strictly from PRICING_TIERS) */}
        <section
          id="tiers"
          aria-labelledby="tiers-heading"
          className="space-y-6 min-w-0 scroll-mt-32 md:scroll-mt-24"
        >
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-300">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              Same Security Architecture Across Every Plan
            </div>
            <h2
              id="tiers-heading"
              className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
            >
              {FREE_TIER.name} ({FREE_TIER.price} BYO), {PRO_TIER.name} (
              {PRO_TIER.price}
              {PRO_TIER.period}) &amp; {SELF_HOSTED_TIER.name} Security
            </h2>
            <p className="text-sm sm:text-base text-zinc-300 max-w-3xl leading-relaxed">
              Svix verification, AES-256-GCM RSA-2048 DKIM encryption,
              multi-tenant RBAC, and hardened attachment streaming live directly
              in the MIT codebase—whether you choose managed {PRO_TIER.name} (
              {PRO_TIER.price}
              {PRO_TIER.period} for {PRO_TIER.includedManagedDomains} domain),{" "}
              {FREE_TIER.name} ({FREE_TIER.price} BYO), {MANAGED_TIER.name} (
              {MANAGED_TIER.price}
              {MANAGED_TIER.period}), or {SELF_HOSTED_TIER.name}{" "}
              {SELF_HOSTED_TIER.period}.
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
                  {...buildSecurityTelemetryAttributes({
                    event: "security_cta_clicked",
                    surface: "docs_security_page",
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
            Security Architecture FAQ
          </h2>
          <div className="space-y-4">
            {SECURITY_FAQS.map((faq) => (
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
                Deploy verifiable custom-domain email without per-seat lock-in
              </h2>
              <p className="text-sm sm:text-base text-zinc-300">
                Start {PRO_TIER.name} ({PRO_TIER.price}
                {PRO_TIER.period} for {PRO_TIER.includedManagedDomains} managed
                domain with unlimited mailboxes), launch {FREE_TIER.name} (
                {FREE_TIER.price} BYO keys), or inspect the full MIT repository
                before deploying.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              {SECURITY_BOTTOM_PRIMARY_CTAS.map((cta, index) => (
                <a
                  key={cta.href}
                  href={cta.href}
                  {...buildSecurityTelemetryAttributes({
                    event: "security_cta_clicked",
                    surface: "docs_security_page",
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
            {SECURITY_BOTTOM_SECONDARY_LINKS.map((link) => (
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
