/**
 * Shared Server Component template for `/compare/[slug]` and `/use-cases/[slug]` detail pages.
 *
 * Security, Accessibility & SEO invariants:
 * - Zero `@clerk/*` or `convex/*` imports; plain `<a>` tags only.
 * - Breadcrumb `<nav aria-label="Breadcrumb">` with `aria-current="page"` and `>=44px` links.
 * - Mobile stacked comparison cards (`md:hidden`) + keyboard-scrollable desktop table (`hidden md:block`,
 *   `min-w-0`, `role="region"`, `tabIndex={0}`, `<th scope="col|row">`) for `0px` mobile overflow.
 * - Always-visible FAQ cards guaranteeing 1:1 parity with emitted `FAQPage` JSON-LD and zero CLS.
 * @module components/marketing/acquisition-article
 */

import { ArrowRight, CheckCircle2, ChevronRight, Code2 } from "lucide-react";
import { MailboxEstimator } from "@/components/marketing/mailbox-estimator";
import { JsonLd } from "@/components/seo/json-ld";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import type { AcquisitionPageContent } from "@/lib/acquisition-pages";
import { buildWebPageJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import {
  FREE_SIGNUP_HREF,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

export interface AcquisitionArticleProps {
  readonly page: AcquisitionPageContent;
}

export function AcquisitionArticle({ page }: AcquisitionArticleProps) {
  const isCompare = page.kind === "compare";
  const hubPath = isCompare ? "/compare" : "/use-cases";
  const hubLabel = isCompare ? "Compare" : "Use Cases";
  const pagePath = `${hubPath}/${page.slug}`;

  const breadcrumbs: readonly BreadcrumbItem[] = [
    { name: "Home", path: "/" },
    { name: hubLabel, path: hubPath },
    { name: page.metaTitle, path: pagePath },
  ];

  const jsonLd = buildWebPageJsonLd({
    name: page.title,
    description: page.metaDescription,
    path: pagePath,
    breadcrumbs,
    faqs: page.faqs,
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection={isCompare ? "compare" : "use-cases"} />

      <main
        id="main-content"
        className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-14 space-y-12 min-w-0"
      >
        {/* Breadcrumbs */}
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
              <a
                href={hubPath}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                {hubLabel}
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
                {page.metaTitle}
              </span>
            </li>
          </ol>
        </nav>

        {/* Hero */}
        <header className="space-y-5">
          <p className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
            {page.eyebrow}
          </p>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
            {page.title}
          </h1>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-3xl">
            {page.summary}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href={page.primaryCta.href}
              {...(page.primaryCta.external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className="min-h-[48px] px-6 py-3 rounded-xl border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              {page.primaryCta.label}
              {page.primaryCta.external && (
                <span className="sr-only"> (opens in a new tab)</span>
              )}
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={page.secondaryCta.href}
              {...(page.secondaryCta.external
                ? { target: "_blank", rel: "noopener noreferrer" }
                : {})}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              {page.secondaryCta.label}
              {page.secondaryCta.external && (
                <span className="sr-only"> (opens in a new tab)</span>
              )}
            </a>
          </div>
        </header>

        {/* Comparison matrix: stacked cards on mobile, keyboard-scrollable table on desktop */}
        <section className="space-y-5 min-w-0" aria-labelledby="comparison-heading">
          <h2
            id="comparison-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            {page.comparisonHeading}
          </h2>

          {/* Mobile stacked cards (< md) */}
          <div className="md:hidden space-y-4 min-w-0">
            {page.comparisonRows.map((row) => (
              <div
                key={row.dimension}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-4 space-y-3 min-w-0"
              >
                <h3 className="text-base font-semibold text-white break-words">
                  {row.dimension}
                </h3>
                <div className="space-y-2 text-sm min-w-0">
                  <div className="rounded-xl bg-accent-950/30 border border-accent-400/70 p-3 min-w-0">
                    <div className="text-xs font-semibold uppercase tracking-wider text-accent-300 mb-1">
                      {page.leftColumnTitle}
                    </div>
                    <p className="text-zinc-200 leading-relaxed break-words">
                      {row.leftLabel}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-zinc-500 p-3 min-w-0">
                    <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                      {page.rightColumnTitle}
                    </div>
                    <p className="text-zinc-300 leading-relaxed break-words">
                      {row.rightLabel}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop comparison table (md+) */}
          <div className="hidden md:block min-w-0">
            <div
              role="region"
              aria-label={page.comparisonHeading}
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-white/[0.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-500 bg-white/[0.03]">
                    <th
                      scope="col"
                      className="p-4 text-xs font-semibold uppercase tracking-wider text-zinc-400 w-1/4"
                    >
                      Dimension
                    </th>
                    <th
                      scope="col"
                      className="p-4 text-xs font-semibold uppercase tracking-wider text-accent-300 w-[37.5%]"
                    >
                      {page.leftColumnTitle}
                    </th>
                    <th
                      scope="col"
                      className="p-4 text-xs font-semibold uppercase tracking-wider text-zinc-300 w-[37.5%]"
                    >
                      {page.rightColumnTitle}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-500 text-sm">
                  {page.comparisonRows.map((row) => (
                    <tr key={row.dimension} className="align-top">
                      <th
                        scope="row"
                        className="p-4 font-semibold text-white"
                      >
                        {row.dimension}
                      </th>
                      <td className="p-4 text-zinc-200 leading-relaxed bg-accent-950/15">
                        {row.leftLabel}
                      </td>
                      <td className="p-4 text-zinc-300 leading-relaxed">
                        {row.rightLabel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Verified capabilities */}
        <section className="space-y-5" aria-labelledby="capabilities-heading">
          <h2
            id="capabilities-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            {page.capabilitiesHeading}
          </h2>
          <div className="grid sm:grid-cols-2 gap-4 min-w-0">
            {page.capabilities.map((cap) => (
              <div
                key={cap.title}
                className="rounded-2xl border border-zinc-500 bg-white/[0.02] p-5 space-y-2 min-w-0"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <CheckCircle2
                    className="w-5 h-5 text-accent-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <h3 className="text-base font-semibold text-white break-words">
                    {cap.title}
                  </h3>
                </div>
                <p className="text-sm text-zinc-300 leading-relaxed pl-7 break-words">
                  {cap.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Optional repo-grounded code snippet */}
        {page.codeBlock && (
          <section className="space-y-3 min-w-0" aria-labelledby="code-heading">
            <div className="flex items-center gap-2 text-sm font-semibold text-accent-300">
              <Code2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <h2 id="code-heading">{page.codeBlock.filename}</h2>
            </div>
            <div
              role="region"
              aria-label={page.codeBlock.filename}
              tabIndex={0}
              className="overflow-x-auto [color-scheme:dark] rounded-2xl border border-zinc-500 bg-black/70 p-4 sm:p-5 min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <pre className="text-xs sm:text-sm font-mono text-zinc-200 leading-relaxed">
                <code>{page.codeBlock.code}</code>
              </pre>
            </div>
            <p className="text-xs text-zinc-400 break-words">
              {page.codeBlock.caption}
            </p>
          </section>
        )}

        {/* Transparent infrastructure / roadmap note */}
        {page.disclaimerNote && (
          <aside className="rounded-xl border border-zinc-500 bg-white/[0.02] p-4 text-xs sm:text-sm text-zinc-300 leading-relaxed break-words">
            {page.disclaimerNote}
          </aside>
        )}

        {/* Always-visible FAQ cards (1:1 parity with FAQPage JSON-LD, zero CLS) */}
        <section className="space-y-5 min-w-0" aria-labelledby="faq-heading">
          <h2
            id="faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Frequently asked questions
          </h2>
          <div className="space-y-4 min-w-0">
            {page.faqs.map((faq) => (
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

        {/* Related cross-links */}
        <section className="space-y-4 min-w-0" aria-labelledby="related-heading">
          <h2
            id="related-heading"
            className="text-xl font-bold text-white tracking-tight"
          >
            Related HustleMail guides
          </h2>
          <div
            className={
              page.relatedLinks.length === 5
                ? "grid sm:grid-cols-2 lg:grid-cols-6 gap-4 min-w-0"
                : page.relatedLinks.length === 4
                  ? "grid sm:grid-cols-2 lg:grid-cols-4 gap-4 min-w-0"
                  : "grid sm:grid-cols-3 gap-4 min-w-0"
            }
          >
            {page.relatedLinks.map((link, index) => (
              <a
                key={link.href}
                href={link.href}
                className={`group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  page.relatedLinks.length === 5
                    ? index < 3
                      ? "lg:col-span-2"
                      : index === 3
                        ? "lg:col-span-3"
                        : "sm:col-span-2 lg:col-span-3"
                    : ""
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                    {link.title}
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed break-words">
                    {link.description}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                  Read guide
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* Preset-matched interactive cost & plan estimator (pure-client, zero CLS) */}
        <MailboxEstimator
          id="estimator"
          headingLevel="h2"
          defaultPresetId={page.defaultEstimatorPreset}
          sharePath={pagePath}
        />

        {/* Bottom conversion CTA */}
        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-bold text-white">
              Ready for unlimited custom-domain mailboxes?
            </h2>
            <p className="text-sm sm:text-base text-zinc-300">
              Start at {FREE_TIER.price}/mo on {FREE_TIER.name} (BYO keys), or
              launch {PRO_TIER.includedManagedDomains} managed domain with{" "}
              {PRO_TIER.name} for {PRO_TIER.price}
              {PRO_TIER.period} flat.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 shrink-0">
            <a
              href={PRO_SIGNUP_HREF}
              className="min-h-[48px] px-5 py-3 rounded-xl border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start {PRO_TIER.name} ({PRO_TIER.price}/mo)
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href={FREE_SIGNUP_HREF}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Start {FREE_TIER.name}
            </a>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
