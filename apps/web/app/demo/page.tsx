/**
 * Public demo inbox route (force-static, outside Clerk middleware).
 * No auth required; seeded read-only data for sales/demo motion.
 * @module app/demo/page
 */

import { ArrowRight, ClipboardCheck } from "lucide-react";
import { DomainReadinessChecklist } from "@/components/marketing/domain-readiness-checklist";
import { PublicFooter, PublicHeader } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { buildWebPageJsonLd } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: "Live Demo",
  description:
    "Explore a public, read-only HustleMail founder inbox with realistic threads, spam samples, and DNS setup records.",
  path: "/demo",
  ...createRouteOgImages(
    "demo",
    "HustleMail Live Demo — Read-Only Founder Inbox & DNS Setup Preview"
  ),
});

type DemoMessage = {
  id: string;
  from: string;
  subject: string;
  snippet: string;
  when: string;
  tag?: "support" | "newsletter" | "spam";
};

const demoMessages: DemoMessage[] = [
  {
    id: "1",
    from: "Stripe Atlas <hello@stripe.com>",
    subject: "Your company formation docs are ready",
    snippet:
      "Congrats — your Delaware C-Corp documents are attached. Next: wire setup + EIN activation.",
    when: "8:02 AM",
    tag: "newsletter",
  },
  {
    id: "2",
    from: "Ava @ GreenField Tractor <ava@greenfieldtractor.com>",
    subject: "Re: Bulk quote for 3 compact tractors",
    snippet:
      "We can do $66,500 delivered for all three units. Lead time is 11 days from deposit.",
    when: "7:41 AM",
    tag: "support",
  },
  {
    id: "3",
    from: "GrowthHacker Pro <noreply@totally-legit-mail.biz>",
    subject: "🔥 10,000 B2B leads in 30 minutes (no opt-in needed)",
    snippet:
      "Limited offer! Send us your domain admin login and we'll supercharge your pipeline overnight.",
    when: "7:05 AM",
    tag: "spam",
  },
  {
    id: "4",
    from: "ShipStation <updates@shipstation.com>",
    subject: "Weekly logistics summary",
    snippet:
      "12 shipments delivered, avg transit 2.4 days, carrier spend down 8.1% week over week.",
    when: "Yesterday",
    tag: "newsletter",
  },
  {
    id: "5",
    from: "Jordan @ ACME Ventures <jordan@acme.vc>",
    subject: "Follow-up after your pitch",
    snippet:
      "Can you share activation + retention by cohort? We liked the product direction a lot.",
    when: "Yesterday",
    tag: "support",
  },
];

const dnsRows = [
  ["MX", "@", "mail.demo.hustlemail.dev", "10"],
  ["TXT", "@", "v=spf1 include:_spf.resend.com ~all", "-"],
  ["TXT", "hustlemail._domainkey", "v=DKIM1; k=rsa; p=<public-key>", "-"],
  ["TXT", "_dmarc", "v=DMARC1; p=none; rua=mailto:dmarc@demo.hustlemail.dev", "-"],
  ["CNAME", "app", "mail.hustlelaunch.com", "-"],
];

export default function DemoPage() {
  const jsonLd = buildWebPageJsonLd({
    name: "HustleMail Live Demo",
    description:
      "Explore a public, read-only HustleMail founder inbox with realistic threads, spam samples, DNS setup records, and an interactive DNS pre-flight checklist.",
    path: "/demo",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Live Demo", path: "/demo" },
    ],
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <PublicHeader activeSection="demo" maxWidthClass="max-w-6xl" />

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-6xl px-4 py-8 md:px-6 min-w-0"
      >
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              HustleMail Live Demo
            </h1>
            <p className="text-sm text-muted-foreground">
              Public, no-login, read-only mailbox preview. This simulates a real
              founder inbox with support, newsletter, and spam traffic.
            </p>
          </div>
          <a
            href="#dns-checklist"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-4 py-2 rounded-full border border-accent-400/70 bg-accent-500/15 hover:bg-accent-500/25 hover:border-accent-400 text-xs sm:text-sm font-medium text-accent-200 transition-colors shrink-0 self-start sm:self-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            DNS Pre-Flight Checklist
          </a>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] min-w-0">
          <section className="rounded-xl border border-zinc-500 bg-card min-w-0">
            <div className="border-b border-zinc-500 px-4 py-3">
              <h2 className="font-medium break-all sm:break-normal">
                demo@demo.hustlemail.dev — Inbox (read-only)
              </h2>
              <p className="text-xs text-muted-foreground">
                5 seeded threads • mobile responsive • no auth wall
              </p>
            </div>
            <ul className="divide-y divide-zinc-500">
              {demoMessages.map((m) => (
                <li key={m.id} className="p-4 hover:bg-muted/40">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium">{m.subject}</p>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {m.when}
                    </span>
                  </div>
                  <p className="mb-1 truncate text-xs text-muted-foreground">
                    {m.from}
                  </p>
                  <p className="text-sm text-foreground/90">{m.snippet}</p>
                </li>
              ))}
            </ul>
          </section>

          <div className="space-y-6 min-w-0">
            <section className="rounded-xl border border-zinc-500 bg-card p-4 min-w-0">
              <h2 className="mb-2 text-sm font-semibold">What this demo proves</h2>
              <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                <li>Inbox UX without login friction</li>
                <li>Realistic threaded business email samples</li>
                <li>Spam sample visible in-context</li>
                <li>Public DNS setup example for prospects</li>
              </ul>
            </section>

            <section className="rounded-xl border border-zinc-500 bg-card p-4 min-w-0">
              <h2 className="mb-2 text-sm font-semibold">Demo DNS records</h2>
              <div
                role="region"
                aria-label="Demo DNS records"
                tabIndex={0}
                className="overflow-x-auto rounded-lg border border-zinc-500 bg-zinc-950/60 px-3 py-2 [color-scheme:dark] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <table className="w-full text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-1 pr-3">
                        Type
                      </th>
                      <th scope="col" className="py-1 pr-3">
                        Host
                      </th>
                      <th scope="col" className="py-1 pr-3">
                        Value
                      </th>
                      <th scope="col" className="py-1">
                        Priority
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {dnsRows.map((r) => (
                      <tr
                        key={`${r[0]}-${r[1]}`}
                        className="border-t border-zinc-500 align-top"
                      >
                        <th scope="row" className="py-2 pr-3 font-mono font-normal">
                          {r[0]}
                        </th>
                        <td className="py-2 pr-3 font-mono">{r[1]}</td>
                        <td className="py-2 pr-3 font-mono">{r[2]}</td>
                        <td className="py-2 font-mono">{r[3]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-accent-400/70 bg-accent-950/20 p-4 space-y-3 min-w-0">
              <h2 className="text-sm font-semibold text-white">
                Explore pricing &amp; architecture
              </h2>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Model your domains and mailbox aliases ({FREE_TIER.price} BYO,{" "}
                {PRO_TIER.price}/mo {PRO_TIER.name}, or {MANAGED_TIER.price}
                {MANAGED_TIER.period} {MANAGED_TIER.name}) in the interactive
                estimator, or compare HustleMail&apos;s flat-rate and
                config-as-code workflows.
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/pricing#estimator"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-accent-600 hover:bg-accent-700 text-xs font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Cost Estimator
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <a
                  href="/docs#playground"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Config Playground
                </a>
                <a
                  href="/docs/dns"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  DNS Playbook
                </a>
                <a
                  href="/docs/security#security-architecture-inspector"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Security Inspector
                </a>
                <a
                  href="/docs/self-hosting#self-hosting-readiness-planner"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Self-Hosting
                </a>
                <a
                  href="/docs/api#api-webhook-reference-builder"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  API &amp; Webhooks
                </a>
                <a
                  href="/docs/cli#cli-command-builder"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  CLI Reference
                </a>
                <a
                  href="/docs"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Docs
                </a>
                <a
                  href="/compare"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Compare
                </a>
                <a
                  href="/use-cases"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-zinc-500 hover:border-accent-400/70 text-xs font-medium text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
                >
                  Use Cases
                </a>
              </div>
            </section>
          </div>
        </div>

        <DomainReadinessChecklist id="dns-checklist" headingLevel="h2" />

        <div className="mt-6 rounded-xl border border-zinc-500 bg-white/[0.02] p-4 flex flex-col gap-3 min-w-0">
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Need provider-specific Cloudflare, Route 53, Namecheap, or Vercel
            DNS formatting, RFC 1035 255-char DKIM splits, or a live{" "}
            <code className="font-mono text-zinc-100">@hustlemail/config</code>{" "}
            validator?
          </p>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <a
              href="/docs/dns#formatter"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-700 text-xs sm:text-sm font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Open 255-Char DKIM Formatter
              <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
            <a
              href="/docs#playground"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              mail.config.ts Playground
            </a>
            <a
              href="/docs/security#security-architecture-inspector"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Security Inspector
            </a>
            <a
              href="/docs/self-hosting#self-hosting-readiness-planner"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              Self-Hosting Planner
            </a>
            <a
              href="/docs/api#api-webhook-reference-builder"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              API &amp; Webhook Docs
            </a>
            <a
              href="/docs/cli#cli-command-builder"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-zinc-500 hover:border-accent-400/70 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-zinc-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              CLI &amp; Config Docs
            </a>
          </div>
        </div>
      </main>

      <PublicFooter maxWidthClass="max-w-6xl" />
    </div>
  );
}
