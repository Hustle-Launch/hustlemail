/**
 * Public pricing overview page (static, outside Clerk middleware).
 * Zero @clerk/nextjs/server imports; uses plain <a> links for auth/billing routes.
 * @module app/pricing/page
 */

import { ArrowRight, Check, Mail } from "lucide-react";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Pricing",
  description:
    "Simple, honest HustleMail pricing: Free Forever with BYO keys, $8/month Pro managed infrastructure, $80/domain/month Managed, or Free OSS Self-Hosted.",
  path: "/pricing",
});

const TIERS = [
  {
    name: "Free Forever",
    price: "$0",
    period: "/mo — forever",
    description: "Bring your own API keys",
    highlighted: false,
    cta: "Start Free",
    href: "/sign-up",
    external: false,
    features: [
      "Unlimited mailboxes",
      "Unlimited domains",
      "Unlimited routes & rules",
      "BYO Resend (outbound)",
      "BYO OpenRouter (spam AI)",
      "BYO Convex (backend)",
      "BYO Uploadthing (files)",
      "Community support",
    ],
  },
  {
    name: "Pro",
    price: "$8",
    period: "/month",
    description: "Managed infrastructure (1 managed domain)",
    highlighted: true,
    cta: "Upgrade to Pro",
    href: "/sign-up?plan=pro",
    external: false,
    features: [
      "1 managed domain included",
      "Unlimited mailboxes, routes & rules",
      "Managed Convex instance",
      "Managed SMTP ingress & Web Mail",
      "Managed spam AI",
      "Managed Resend (outbound)",
      "Shared Resend IP pool †",
      "Email support",
    ],
  },
  {
    name: "Managed",
    price: "$80",
    period: "/domain/month",
    description: "White glove service",
    highlighted: false,
    cta: "Contact Us",
    href: "mailto:support@hustlelaunch.com?subject=HustleMail%20Managed%20Tier",
    external: false,
    features: [
      "Everything in Pro",
      "Dedicated SMTP (IMAP Phase 2 roadmap)",
      "Dedicated IP warming † (roadmap)",
      "1TB file bandwidth/mo",
      "Migration & DNS assistance",
      "mail.config.ts review",
      "Priority Slack support",
    ],
  },
  {
    name: "Self-Hosted",
    price: "Free",
    period: "OSS",
    description: "Run it yourself",
    highlighted: false,
    cta: "View on GitHub",
    href: "https://github.com/Hustle-Launch/hustlemail",
    external: true,
    features: [
      "Full source code (MIT)",
      "SMTP ingress server",
      "IMAP proxy (Phase 2 roadmap)",
      "Web mail client",
      "Spam eval pipeline",
      "CLI tooling",
      "Deploy anywhere",
      "Community support",
    ],
  },
];

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      <header className="border-b border-white/10 bg-black/60 backdrop-blur-xl">
        <nav
          aria-label="Primary"
          className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between"
        >
          <a href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-600 to-purple-600 flex items-center justify-center">
              <Mail className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <span className="text-xl font-bold text-white">HustleMail</span>
          </a>
          <div className="flex items-center gap-4">
            <a
              href="/sign-in"
              className="text-sm text-zinc-300 hover:text-white transition-colors"
            >
              Sign In
            </a>
            <a
              href="/sign-up?plan=pro"
              className="px-4 py-2 bg-accent-600 hover:bg-accent-700 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Get Pro ($8/mo)
            </a>
          </div>
        </nav>
      </header>

      <main id="main-content" className="flex-1 max-w-7xl mx-auto w-full px-6 py-16">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
            Simple, honest pricing
          </h1>
          <p className="text-lg text-zinc-400">
            No per-seat taxes. Start free with your own keys, or unlock managed
            HustleMail infrastructure with Pro for $8/month.
          </p>
          <p className="mt-4 text-sm text-zinc-400">
            Already have an account?{" "}
            <a
              href="/dashboard/billing"
              className="text-accent-300 underline underline-offset-4 hover:text-white"
            >
              Manage your plan &amp; billing
            </a>
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-6xl mx-auto">
          {TIERS.map((tier) => (
            <section
              key={tier.name}
              aria-label={`${tier.name} plan`}
              className={`relative p-8 rounded-2xl flex flex-col ${
                tier.highlighted
                  ? "border-2 border-accent-500/60 bg-accent-950/20"
                  : "border border-white/10 bg-white/[0.02]"
              }`}
            >
              {tier.highlighted && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-accent-600 rounded-full text-xs font-medium text-white">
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
                className={`inline-flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl font-medium transition-colors text-center ${
                  tier.highlighted
                    ? "bg-accent-600 text-white hover:bg-accent-700"
                    : "bg-white/5 text-white hover:bg-white/10 border border-white/10"
                }`}
              >
                {tier.cta}
                {tier.external && (
                  <span className="sr-only"> (opens in a new tab)</span>
                )}
                {tier.highlighted && (
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                )}
              </a>
            </section>
          ))}
        </div>

        <p className="mt-10 max-w-3xl mx-auto text-center text-xs text-zinc-400 leading-relaxed">
          † <strong className="text-zinc-200">Outbound delivery note:</strong>{" "}
          Pro tier outbound is routed through Resend&apos;s shared IP
          infrastructure. Need additional managed domains or dedicated IP
          warming (roadmap)? Email{" "}
          <a
            href="mailto:support@hustlelaunch.com"
            className="text-accent-300 underline hover:text-white"
          >
            support@hustlelaunch.com
          </a>
          .
        </p>
      </main>

      <footer className="border-t border-white/10 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-zinc-400">
          <span>© {new Date().getFullYear()} HustleMail</span>
          <div className="flex items-center gap-6">
            <a href="/" className="hover:text-white transition-colors">
              Home
            </a>
            <a href="/privacy" className="hover:text-white transition-colors">
              Privacy
            </a>
            <a href="/terms" className="hover:text-white transition-colors">
              Terms
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
