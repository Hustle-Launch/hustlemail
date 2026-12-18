/**
 * Canonical read-only pricing tier data for HustleMail.
 * Single source of truth shared across `/pricing`, `/`, the interactive Unlimited-Mailbox
 * Estimator, `/compare`, `/use-cases`, and Schema.org `Offer` JSON-LD.
 *
 * ZERO `@clerk/*` or `convex/*` imports so public routes remain completely static and isolated.
 * Settled pricing MUST NOT be altered here without an explicit product decision.
 * @module lib/pricing-tiers
 */

import { SITE_URL } from "@/lib/seo";

export const FREE_SIGNUP_HREF = "/sign-up" as const;
export const PRO_SIGNUP_HREF = "/sign-up?plan=pro" as const;
export const MANAGED_CONTACT_HREF =
  "mailto:support@hustlelaunch.com?subject=HustleMail%20Managed%20Tier" as const;
export const SUPPORT_EMAIL = "support@hustlelaunch.com" as const;
export const SUPPORT_MAILTO_HREF = `mailto:${SUPPORT_EMAIL}` as const;
export const GITHUB_REPO_URL =
  "https://github.com/Hustle-Launch/hustlemail" as const;

export const OUTBOUND_DELIVERY_NOTE_SHORT =
  "Pro tier outbound is routed through Resend's shared IP infrastructure. Need additional managed domains or dedicated IP warming (roadmap)? Email support@hustlelaunch.com." as const;

export const OUTBOUND_DELIVERY_NOTE_FULL =
  "Pro tier outbound is currently routed through Resend's shared IP infrastructure. Resend is a transactional email API — shared pools mean your deliverability can be affected by other senders on the same IPs. No inbox-placement guarantee is made for the Pro tier. Managed tier dedicated IP warming (Postfix/Haraka on isolated Fly.io machines with per-domain PTR records) is on the roadmap and not yet live. We will update this page when it ships. If guaranteed deliverability is critical today, contact us before signing up." as const;

export type PricingTierId = "free" | "pro" | "managed" | "self-hosted";
export type PricingModel = "flat" | "flat_single_domain" | "per_domain" | "oss";

export interface PricingTier {
  readonly id: PricingTierId;
  readonly name: string;
  readonly price: string;
  readonly period: string;
  readonly monthlyPriceUsd: number;
  readonly pricingModel: PricingModel;
  /** Number of managed domains included in the base price (`null` when unlimited BYO/OSS or billed per domain). */
  readonly includedManagedDomains: number | null;
  readonly description: string;
  readonly highlighted: boolean;
  readonly cta: string;
  readonly href: string;
  /** Crawlable canonical `https://` URL for Schema.org `Offer.url` (never disallowed `/sign-up` or `mailto:`). */
  readonly canonicalOfferUrl: string;
  readonly external: boolean;
  readonly features: readonly string[];
}

function freezeTier(tier: PricingTier): PricingTier {
  Object.freeze(tier.features);
  return Object.freeze(tier);
}

export const PRICING_TIERS: readonly PricingTier[] = Object.freeze([
  freezeTier({
    id: "free",
    name: "Free Forever",
    price: "$0",
    period: "/mo — forever",
    monthlyPriceUsd: 0,
    pricingModel: "flat",
    includedManagedDomains: null,
    description: "Bring your own API keys",
    highlighted: false,
    cta: "Start Free",
    href: FREE_SIGNUP_HREF,
    canonicalOfferUrl: `${SITE_URL}/pricing#free`,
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
  }),
  freezeTier({
    id: "pro",
    name: "Pro",
    price: "$8",
    period: "/month",
    monthlyPriceUsd: 8,
    pricingModel: "flat_single_domain",
    includedManagedDomains: 1,
    description: "Managed infrastructure (1 managed domain)",
    highlighted: true,
    cta: "Upgrade to Pro",
    href: PRO_SIGNUP_HREF,
    canonicalOfferUrl: `${SITE_URL}/pricing#pro`,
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
  }),
  freezeTier({
    id: "managed",
    name: "Managed",
    price: "$80",
    period: "/domain/month",
    monthlyPriceUsd: 80,
    pricingModel: "per_domain",
    includedManagedDomains: null,
    description: "White glove service",
    highlighted: false,
    cta: "Contact Us",
    href: MANAGED_CONTACT_HREF,
    canonicalOfferUrl: `${SITE_URL}/pricing#managed`,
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
  }),
  freezeTier({
    id: "self-hosted",
    name: "Self-Hosted",
    price: "Free",
    period: "OSS",
    monthlyPriceUsd: 0,
    pricingModel: "oss",
    includedManagedDomains: null,
    description: "Run it yourself",
    highlighted: false,
    cta: "View on GitHub",
    href: GITHUB_REPO_URL,
    canonicalOfferUrl: GITHUB_REPO_URL,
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
  }),
]);

export const PRICING_TIER_MAP: ReadonlyMap<PricingTierId, PricingTier> = new Map(
  PRICING_TIERS.map((tier) => [tier.id, tier])
);

export function getPricingTier(id: PricingTierId): PricingTier {
  const tier = PRICING_TIER_MAP.get(id);
  if (!tier) {
    throw new Error(`Unknown pricing tier: ${String(id)}`);
  }
  return tier;
}
