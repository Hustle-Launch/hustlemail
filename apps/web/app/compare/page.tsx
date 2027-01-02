/**
 * Public `/compare` acquisition hub (force-static SSR, outside Clerk middleware).
 * Emits linked `CollectionPage` + `ItemList` + `BreadcrumbList` + 1:1 visible `FAQPage` JSON-LD.
 * @module app/compare/page
 */

import { ArrowRight, ChevronRight } from "lucide-react";
import { EstimatorScenarioStrip } from "@/components/marketing/estimator-scenario-strip";
import { InteractiveToolsHub } from "@/components/marketing/interactive-tools-hub";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import {
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_PAGES,
} from "@/lib/acquisition-pages";
import { buildCollectionPageJsonLd, type BreadcrumbItem } from "@/lib/json-ld";
import {
  FREE_SIGNUP_HREF,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: COMPARE_HUB_META.metaTitle,
  description: COMPARE_HUB_META.description,
  path: "/compare",
  ...createRouteOgImages(
    "compare",
    "Compare HustleMail — Flat-Rate vs Per-Seat, Config-as-Code, and BYO Keys vs Managed Pro"
  ),
});

const BREADCRUMBS: readonly BreadcrumbItem[] = [
  { name: "Home", path: "/" },
  { name: "Compare", path: "/compare" },
];

export default function CompareHubPage() {
  const jsonLd = buildCollectionPageJsonLd({
    name: COMPARE_HUB_META.title,
    description: COMPARE_HUB_META.description,
    path: "/compare",
    breadcrumbs: BREADCRUMBS,
    items: COMPARE_PAGES.map((page) => ({
      name: page.title,
      description: page.metaDescription,
      path: `/compare/${page.slug}`,
    })),
    faqs: COMPARE_HUB_FAQS,
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="compare" />

      <main
        id="main-content"
        className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-14 space-y-12 min-w-0"
      >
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
                Compare
              </span>
            </li>
          </ol>
        </nav>

        <header className="space-y-4 max-w-3xl">
          <p className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-accent-500/15 border border-accent-400/70 text-accent-300">
            {COMPARE_HUB_META.eyebrow}
          </p>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white tracking-tight leading-[1.12]">
            {COMPARE_HUB_META.title}
          </h1>
          <p className="text-base sm:text-lg text-zinc-300 leading-relaxed">
            {COMPARE_HUB_META.summary}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <a
              href="/pricing#estimator"
              className="min-h-[48px] px-6 py-3 rounded-xl border border-accent-400 bg-accent-600 hover:bg-accent-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Open Cost &amp; Plan Estimator
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/use-cases"
              className="min-h-[48px] px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-zinc-100 text-sm font-medium inline-flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Explore Use Cases
            </a>
          </div>
        </header>

        <EstimatorScenarioStrip headingId="compare-scenarios-heading" />

        <section
          aria-labelledby="compare-guides-heading"
          className="space-y-5 min-w-0"
        >
          <h2
            id="compare-guides-heading"
            className="text-2xl font-bold text-white tracking-tight"
          >
            Comparison guides
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 min-w-0">
            {COMPARE_PAGES.map((page) => (
              <a
                key={page.slug}
                href={`/compare/${page.slug}`}
                className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-6 flex flex-col justify-between gap-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <div className="space-y-3 min-w-0">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-accent-500/15 text-accent-300 border border-accent-400/70">
                    {page.cardTag}
                  </span>
                  <h3 className="text-xl font-semibold text-white group-hover:text-accent-300 transition-colors leading-snug break-words">
                    {page.title}
                  </h3>
                  <p className="text-sm text-zinc-300 leading-relaxed break-words">
                    {page.summary}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-300">
                  Read comparison
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </span>
              </a>
            ))}
          </div>
        </section>

        <InteractiveToolsHub
          id="interactive-tools"
          headingId="compare-interactive-tools-heading"
          currentPath="/compare"
        />

        {/* Always-visible FAQ cards (1:1 parity with FAQPage JSON-LD) */}
        <section aria-labelledby="compare-faq-heading" className="space-y-5">
          <h2
            id="compare-faq-heading"
            className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
          >
            Frequently asked questions
          </h2>
          <div className="space-y-4">
            {COMPARE_HUB_FAQS.map((faq) => (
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

        <section className="rounded-2xl border border-accent-400/70 bg-gradient-to-br from-accent-950/60 via-zinc-900 to-zinc-950 p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl font-bold text-white">
              Start with {FREE_TIER.price} BYO keys or {PRO_TIER.price}
              {PRO_TIER.period} {PRO_TIER.name}
            </h2>
            <p className="text-sm sm:text-base text-zinc-300">
              Every tier includes unlimited mailboxes, routes, and rules with no
              per-seat billing.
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
