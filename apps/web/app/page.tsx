/**
 * Homepage route - renders the public marketing landing page.
 * Completely outside Clerk middleware for fast, indexable static SSR.
 * Emits truthful `SoftwareApplication` + `Offer` JSON-LD derived from `PRICING_TIERS`.
 * @module app/page
 */

import LandingPage from "@/components/marketing/landing-page";
import { JsonLd } from "@/components/seo/json-ld";
import { buildSoftwareApplicationJsonLd } from "@/lib/json-ld";
import { getPricingTier } from "@/lib/pricing-tiers";
import { createPageMetadata } from "@/lib/seo";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");

export const dynamic = "force-static";

export const metadata = createPageMetadata({
  title: "HustleMail - Email Infrastructure in Your Repo",
  description: `Email infrastructure that lives in your GitHub repo. Config as code with mail.config.ts, unlimited mailboxes, ${FREE_TIER.name} BYO keys or ${PRO_TIER.price}/mo ${PRO_TIER.name} managed.`,
  path: "/",
  useRawTitle: true,
});

export default function HomePage() {
  return (
    <>
      <JsonLd data={buildSoftwareApplicationJsonLd("/")} />
      <LandingPage />
    </>
  );
}
