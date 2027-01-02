/**
 * Public pricing overview page (force-static, outside Clerk middleware).
 * Zero `@clerk/*` or `convex/*` imports; uses plain `<a>` links for auth/billing routes.
 * Renders canonical `PRICING_TIERS`, embeds the interactive Unlimited-Mailbox Estimator,
 * and emits `SoftwareApplication` + `Offer` JSON-LD.
 * @module app/pricing/page
 */

import { ArrowRight, Calculator, Check, ClipboardCheck } from "lucide-react";
import { MailboxEstimator } from "@/components/marketing/mailbox-estimator";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { buildSoftwareApplicationJsonLd } from "@/lib/json-ld";
import {
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRICING_TIERS,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

const [OUTBOUND_NOTE_PREFIX, OUTBOUND_NOTE_SUFFIX = ""] =
  OUTBOUND_DELIVERY_NOTE_SHORT.split(SUPPORT_EMAIL);

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: "Pricing",
  description: `Simple, honest HustleMail pricing: ${FREE_TIER.name} with BYO keys, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} managed infrastructure, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} ${SELF_HOSTED_TIER.period} ${SELF_HOSTED_TIER.name}.`,
  path: "/pricing",
  ...createRouteOgImages(
    "pricing",
    `HustleMail Pricing — ${FREE_TIER.name} BYO keys, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}`
  ),
});

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={buildSoftwareApplicationJsonLd("/pricing")} />
      <PublicHeader activeSection="pricing" />

      <main
        id="main-content"
        className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-12 sm:py-16 min-w-0"
      >
        <div className="text-center max-w-2xl mx-auto mb-12 sm:mb-14 min-w-0">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
            Simple, honest pricing
          </h1>
          <p className="text-lg text-zinc-300">
            No per-seat taxes. Start free with your own keys, or unlock managed
            HustleMail infrastructure with {PRO_TIER.name} for {PRO_TIER.price}
            {PRO_TIER.period}.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <a
              href="#estimator"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full border border-accent-400/70 bg-accent-500/15 hover:bg-accent-500/25 text-sm font-medium text-accent-200 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <Calculator className="w-4 h-4 shrink-0" aria-hidden="true" />
              Estimate your mailbox cost
            </a>
            <a
              href="/demo#dns-checklist"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-full border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-sm font-medium text-zinc-200 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              DNS pre-flight checklist
            </a>
            <a
              href="/dashboard/billing"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 py-2 rounded text-sm text-accent-300 underline underline-offset-4 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Manage your plan &amp; billing
            </a>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto min-w-0">
          {PRICING_TIERS.map((tier) => (
            <section
              key={tier.id}
              id={tier.id}
              aria-label={`${tier.name} plan`}
              className={`relative p-6 sm:p-8 rounded-2xl flex flex-col scroll-mt-24 min-w-0 ${
                tier.highlighted
                  ? "border-2 border-accent-400/70 bg-accent-950/20"
                  : "border border-zinc-500 bg-white/[0.02]"
              }`}
            >
              {tier.highlighted && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 border border-accent-400 bg-accent-600 rounded-full text-xs font-medium text-white whitespace-nowrap">
                  Most Popular
                </div>
              )}
              <div className="mb-6">
                <h2 className="text-xl font-semibold text-white mb-1">
                  {tier.name}
                </h2>
                <p className="text-zinc-400 text-sm">{tier.description}</p>
              </div>
              <div className="mb-6">
                <span className="text-4xl font-bold text-white">
                  {tier.price}
                </span>
                <span className="text-zinc-400 ml-2">{tier.period}</span>
              </div>
              <ul className="space-y-3 mb-8 flex-1">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-3 text-sm">
                    <Check
                      className="w-5 h-5 text-accent-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-zinc-300">{feature}</span>
                  </li>
                ))}
              </ul>
              <a
                href={tier.href}
                {...(tier.external
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className={`inline-flex items-center justify-center gap-2 w-full min-h-[48px] py-3 px-4 rounded-xl font-medium transition-colors text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                  tier.highlighted
                    ? "border border-accent-400 bg-accent-600 text-white hover:bg-accent-700"
                    : "bg-white/5 text-white hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70"
                }`}
              >
                {tier.cta}
                {tier.external && (
                  <span className="sr-only"> (opens in a new tab)</span>
                )}
                {tier.highlighted && (
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
              </a>
            </section>
          ))}
        </div>

        <MailboxEstimator id="estimator" headingLevel="h2" sharePath="/pricing" />

        <p className="mt-10 max-w-3xl mx-auto text-center text-xs text-zinc-400 leading-relaxed">
          † <strong className="text-zinc-200">Outbound delivery note:</strong>{" "}
          {OUTBOUND_NOTE_PREFIX}
          <a
            href={SUPPORT_MAILTO_HREF}
            className="inline-flex items-center min-h-[44px] min-w-[44px] rounded-md text-accent-300 underline underline-offset-4 break-all hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            {SUPPORT_EMAIL}
          </a>
          {OUTBOUND_NOTE_SUFFIX}
        </p>

        {/* Cross-links into high-intent acquisition hubs */}
        <section
          aria-labelledby="pricing-explore-heading"
          className="mt-14 max-w-6xl mx-auto min-w-0"
        >
          <h2
            id="pricing-explore-heading"
            className="text-xl font-bold text-white mb-4"
          >
            Compare plans &amp; explore deployment guides
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
            <a
              href="/compare/flat-rate-vs-per-seat-email"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  Flat-Rate vs Per-Seat Email
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Why {PRO_TIER.price}
                  {PRO_TIER.period} {PRO_TIER.name} or {FREE_TIER.price} BYO
                  avoids mailbox-count inflation as role addresses grow.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Compare pricing models
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>

            <a
              href="/compare/byo-keys-vs-managed-pro"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  BYO Keys vs Managed Pro
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Decide between {FREE_TIER.name} ({FREE_TIER.price}),{" "}
                  {PRO_TIER.name} ({PRO_TIER.price}/mo), {MANAGED_TIER.name} (
                  {MANAGED_TIER.price}/domain/mo), and {SELF_HOSTED_TIER.name}{" "}
                  {SELF_HOSTED_TIER.period}.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Compare tiers
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>

            <a
              href="/docs/deliverability#outbound-deliverability-simulator"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  Outbound Deliverability &amp; Retries
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Inspect Resend custom-domain sync, fallback promotion, bounce
                  suppressions, and HMAC retries.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Open deliverability simulator
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>

            <a
              href="/docs/security#security-architecture-inspector"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  Security Architecture &amp; Webhooks
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Audit Svix HMAC verification, AES-256-GCM RSA-2048 DKIM keys,
                  Clerk RBAC, and hardened attachments.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Open security inspector
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>

            <a
              href="/docs#playground"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  mail.config.ts Playground &amp; Docs
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Test live Zod schemas, route resolution, and RFC 1035 DNS
                  formatting on RFC 2606 example domains.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Open config playground
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>

            <a
              href="/use-cases"
              className="group min-h-[44px] min-w-0 rounded-2xl border border-zinc-500 bg-white/[0.02] hover:bg-white/[0.05] hover:border-accent-400/70 p-5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white group-hover:text-accent-300 transition-colors break-words">
                  Founder, Developer &amp; Agency Use Cases
                </h3>
                <p className="text-sm text-zinc-400 break-words">
                  Real playbooks grounded in mail.config.ts, Resend sync, and
                  multi-domain DNS checks.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-300">
                Browse use cases
                <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </span>
            </a>
          </div>

          <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 min-w-0">
            <div className="rounded-2xl border border-accent-400/70 bg-white/[0.02] p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white break-words">
                  Evaluating Self-Hosting vs. Managed {PRO_TIER.name} (
                  {PRO_TIER.price}/mo)?
                </h3>
                <p className="text-sm text-zinc-300 break-words">
                  Walk through the verified Next.js, Convex, Clerk, Resend, and
                  RSA-2048 DKIM stack with our interactive readiness checklist
                  and illustrative TCO planner.
                </p>
              </div>
              <a
                href="/docs/self-hosting#self-hosting-readiness-planner"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap shrink-0 self-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Open Self-Hosting Planner
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="rounded-2xl border border-accent-400/70 bg-white/[0.02] p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white break-words">
                  Inspecting API Routes &amp; Webhook Contracts?
                </h3>
                <p className="text-sm text-zinc-300 break-words">
                  Explore all 10 Next.js Web API handlers and 3 Convex HTTP
                  actions, see which routes unlock on {PRO_TIER.name} (
                  {PRO_TIER.price}/mo), and copy placeholder-only cURL or
                  Markdown specs.
                </p>
              </div>
              <a
                href="/docs/api#api-webhook-reference-builder"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap shrink-0 self-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Open API &amp; Webhook Builder
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>

            <div className="rounded-2xl border border-accent-400/70 bg-white/[0.02] p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="space-y-1 min-w-0">
                <h3 className="text-base font-semibold text-white break-words">
                  Using the CLI or mail.config.ts Locally?
                </h3>
                <p className="text-sm text-zinc-300 break-words">
                  Reference all 8 shipped @hustlemail/cli commands, 14 verified
                  env vars, and config validation—or skip local setup with
                  Managed {PRO_TIER.name} ({PRO_TIER.price}/mo).
                </p>
              </div>
              <a
                href="/docs/cli#cli-command-builder"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-zinc-500 bg-white/5 hover:bg-white/10 hover:border-accent-400/70 text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap shrink-0 self-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Open CLI Runbook Builder
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
