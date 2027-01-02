/**
 * Public Privacy Policy page (static, outside Clerk middleware).
 * @module app/privacy/page
 */

import { Mail } from "lucide-react";
import { PublicFooter } from "@/components/marketing/public-shell";
import { JsonLd } from "@/components/seo/json-ld";
import { buildWebPageJsonLd } from "@/lib/json-ld";
import {
  SUPPORT_EMAIL,
  SUPPORT_MAILTO_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";
import { createPageMetadata, createRouteOgImages } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: "Privacy Policy",
  description:
    "How HustleMail handles account, billing, domain configuration, and email data.",
  path: "/privacy",
  ...createRouteOgImages(
    "privacy",
    "HustleMail Privacy Policy — Account, Domain & Email Data Handling"
  ),
});

export default function PrivacyPage() {
  const jsonLd = buildWebPageJsonLd({
    name: "Privacy Policy",
    description:
      "How HustleMail handles account, billing, domain configuration, and email data.",
    path: "/privacy",
    breadcrumbs: [
      { name: "Home", path: "/" },
      { name: "Privacy Policy", path: "/privacy" },
    ],
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <JsonLd data={jsonLd} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:inline-flex focus:items-center focus:min-h-[44px] focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
      >
        Skip to main content
      </a>

      <header className="border-b border-zinc-500 bg-black/60 backdrop-blur-xl">
        <nav
          aria-label="Primary"
          className="max-w-4xl mx-auto px-6 py-2.5 flex items-center justify-between"
        >
          <a
            href="/"
            className="inline-flex items-center gap-2 min-h-[44px] min-w-[44px] rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-600 to-purple-600 flex items-center justify-center">
              <Mail className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <span className="text-xl font-bold text-white">HustleMail</span>
          </a>
          <a
            href="/pricing"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2 rounded-md text-sm text-zinc-300 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Pricing
          </a>
        </nav>
      </header>

      <main
        id="main-content"
        className="flex-1 max-w-4xl mx-auto w-full px-6 py-16 space-y-8 min-w-0"
      >
        <div>
          <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">
            Privacy Policy
          </h1>
          <p className="text-sm text-zinc-400">Effective Date: December 2026</p>
        </div>

        <section className="space-y-3 text-zinc-300 leading-relaxed">
          <h2 className="text-xl font-semibold text-white">1. Data We Process</h2>
          <p>
            HustleMail stores the account information you provide via Clerk
            authentication, the domain and mailbox configuration you create, and
            email messages processed through your configured mailboxes.
          </p>
        </section>

        <section className="space-y-3 text-zinc-300 leading-relaxed">
          <h2 className="text-xl font-semibold text-white">2. Subprocessors</h2>
          <p>
            Managed HustleMail infrastructure uses Clerk (authentication and
            billing), Convex (real-time database storage), Resend (outbound
            email delivery), and Vercel (web application hosting). On the{" "}
            {FREE_TIER.name} (BYO keys) and {SELF_HOSTED_TIER.name} tiers, you
            connect and control your own provider accounts directly.
          </p>
        </section>

        <section className="space-y-3 text-zinc-300 leading-relaxed">
          <h2 className="text-xl font-semibold text-white">3. Retention &amp; Deletion</h2>
          <p>
            We do not sell your data or use your email content for advertising.
            Deleting a domain, mailbox, or account removes associated records
            from our active database.
          </p>
        </section>

        <section className="space-y-3 text-zinc-300 leading-relaxed">
          <h2 className="text-xl font-semibold text-white">4. Contact</h2>
          <p className="flex flex-wrap items-center gap-x-1.5">
            <span>For privacy or data-deletion requests, email</span>
            <a
              href={SUPPORT_MAILTO_HREF}
              className="inline-flex items-center min-h-[44px] min-w-[44px] rounded-md text-accent-300 underline underline-offset-4 break-all hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              {SUPPORT_EMAIL}
            </a>
          </p>
        </section>
      </main>

      <PublicFooter maxWidthClass="max-w-4xl" />
    </div>
  );
}
