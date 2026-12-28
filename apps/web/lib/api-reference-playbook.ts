/**
 * Canonical, repo-grounded content, SEO metadata, OG card data, auth-boundary overview,
 * section groupings, CTAs, and FAQs for the public `/docs/api` API & Webhook Reference Playbook.
 * Re-exports the pure zero-import endpoint engine from `./api-reference-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, `@/lib/convex-api`, or `next/*` runtime imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * - ZERO fabricated REST API keys, ZERO unshipped routes (`/api/inbound`, `/api/v1/*`),
 *   ZERO invented compliance certifications, and ZERO dollar literals outside `$0`, `$8`, `$80`.
 * @module lib/api-reference-playbook
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";
import {
  API_REFERENCE_ENDPOINTS,
  type ApiEndpointSpec,
  type ApiSectionGroupId,
} from "./api-reference-engine";

export * from "./api-reference-engine";

export const API_DOCS_CANONICAL_PATH = "/docs/api" as const;
export const API_DOCS_BUILDER_ANCHOR_ID =
  "api-webhook-reference-builder" as const;

export {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_FULL,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
};

/* -------------------------------------------------------------------------- */
/*  Canonical SEO Metadata, OG Card, CTAs & 7-to-7 Section Anchors            */
/* -------------------------------------------------------------------------- */

export const API_DOCS_OG_ALT =
  "HustleMail API & Webhook Reference — 10 Web API Routes, 3 Convex HTTP Actions & cURL Builder" as const;

export const API_DOCS_PAGE_META = Object.freeze({
  title: "API & Webhook Reference & cURL Builder",
  headline: "HustleMail API & Webhook Reference Playbook and cURL Builder",
  description:
    "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with Clerk auth boundaries, Svix webhook verification, and a zero-PII cURL builder.",
  path: API_DOCS_CANONICAL_PATH,
  ogImagePath: "/docs/api/opengraph-image",
  alt: API_DOCS_OG_ALT,
});

export const API_DOCS_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "API & Webhook Docs",
  title: "API & Webhook Reference + cURL Builder.",
  subtitle:
    "Explore all 10 Next.js API handlers and 3 Convex HTTP actions with Clerk session boundaries, Svix HMAC verification, and zero-PII cURL exports.",
  badges: Object.freeze([
    "10 Web API Routes",
    "3 Convex HTTP Actions",
    "Zero-PII cURL Builder",
  ]),
  footerPath: API_DOCS_CANONICAL_PATH,
});

export interface ApiDocsCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const API_DOCS_HERO_CTAS: readonly ApiDocsCtaLink[] = Object.freeze([
  Object.freeze({
    label: "Start Pro ($8/mo)",
    href: PRO_SIGNUP_HREF,
    external: false,
  }),
  Object.freeze({
    label: "Start Free Forever",
    href: FREE_SIGNUP_HREF,
    external: false,
  }),
]);

export const API_DOCS_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({
    label: "cURL Builder",
    href: `#${API_DOCS_BUILDER_ANCHOR_ID}`,
  }),
  Object.freeze({ label: "Auth Boundaries", href: "#auth-boundaries" }),
  Object.freeze({ label: "Mail & Rules", href: "#mail-routes" }),
  Object.freeze({
    label: "Domains & Billing",
    href: "#domains-billing-routes",
  }),
  Object.freeze({ label: "Webhooks & Convex", href: "#webhooks-convex" }),
  Object.freeze({ label: "Tiers", href: "#tiers" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const API_DOCS_BOTTOM_PRIMARY_CTAS: readonly ApiDocsCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Start Pro ($8/mo)",
      href: PRO_SIGNUP_HREF,
      external: false,
    }),
    Object.freeze({
      label: "Start Free Forever",
      href: FREE_SIGNUP_HREF,
      external: false,
    }),
  ]);

export const API_DOCS_BOTTOM_SECONDARY_LINKS: readonly ApiDocsCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Compare Pricing & Estimator",
      href: "/pricing",
      external: false,
    }),
    Object.freeze({
      label: "mail.config.ts Playground",
      href: "/docs#playground",
      external: false,
    }),
    Object.freeze({
      label: "Security Architecture & Webhook Inspector",
      href: "/docs/security#security-architecture-inspector",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability Simulator",
      href: "/docs/deliverability#outbound-deliverability-simulator",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli#cli-command-builder",
      external: false,
    }),
    Object.freeze({
      label: "DNS Playbook & DKIM Formatter",
      href: "/docs/dns#formatter",
      external: false,
    }),
    Object.freeze({
      label: "Spam, Routing & Rules Simulator",
      href: "/docs/spam-and-routing#simulator",
      external: false,
    }),
    Object.freeze({
      label: "Explore Live Demo",
      href: "/demo",
      external: false,
    }),
    Object.freeze({
      label: "Audit MIT Source on GitHub",
      href: GITHUB_REPO_URL,
      external: true,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 1: Auth Boundaries & Truthfulness Matrix                          */
/* -------------------------------------------------------------------------- */

export interface AuthBoundaryCardDoc {
  readonly badge: string;
  readonly title: string;
  readonly routes: string;
  readonly mechanism: string;
  readonly note: string;
}

export const API_DOCS_AUTH_BOUNDARY_CARDS: readonly AuthBoundaryCardDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "Browser Session Cookie",
      title: "Authenticated Web App Routes (Free & Pro)",
      routes:
        "GET /api/dns/[domain] · GET /api/billing/entitlement · GET /api/attachments/[messageId]/[index]",
      mechanism:
        "Clerk session cookie verified via auth() on Next.js; attachment downloads also mint a short-lived Clerk convex JWT server-side.",
      note: "Available to signed-in Free Forever ($0 BYO) and Pro ($8/mo) workspaces. No static REST API keys exist today.",
    }),
    Object.freeze({
      badge: "Clerk Pro + Server-Only HMAC",
      title: "Pro-Gated Mail, Rules & Custom-Domain Routes",
      routes:
        "POST /api/send · /api/send/retry · /api/mail/labels · /api/mail/rules · /api/domains/resend · /api/domains/test-email",
      mechanism:
        "Clerk session + JWT plan: pro or feature: managed_outbound claim; Next.js mints 5-minute domain-separated HMAC tokens server-to-server for Convex (never exposed to browsers; only direct /api/send returns a 10m deliveryReceipt).",
      note: "Unlocked on HustleMail Pro ($8/mo, 1 managed domain, unlimited mailboxes) or Managed ($80/domain/mo); fails closed with 403 + upgradeUrl: /dashboard/billing on Free.",
    }),
    Object.freeze({
      badge: "Svix HMAC-SHA256",
      title: "Server-to-Server Signed Webhooks",
      routes:
        "POST /api/webhooks/clerk (Next.js) · POST /webhooks/resend (Convex .convex.site)",
      mechanism:
        "Verifies svix-id, svix-timestamp, and svix-signature against CLERK_WEBHOOK_SIGNING_SECRET or RESEND_WEBHOOK_SECRET. Convex enforces WebCrypto constant-time checks, ±300s tolerance, and streaming 512 KiB caps.",
      note: "Zero Clerk session cookies required; excluded from proxy.ts HTML redirects. Inbound email arrives at Convex POST /webhooks/resend (no /api/inbound route exists).",
    }),
    Object.freeze({
      badge: "Clerk Convex Bearer JWT",
      title: "Convex Attachment Storage HTTP Actions",
      routes:
        "GET /attachments/download · GET /attachments/pending (Convex .convex.site)",
      mechanism:
        "Authorization: Bearer <CLERK_CONVEX_JWT> validated via ctx.auth.getUserIdentity() plus Convex mailbox RBAC and storedAttachments ownership/binding checks.",
      note: "Invoked server-to-server by Next.js /api/attachments and /api/send with redirect: error. Zero public ctx.storage.getUrl links exist.",
    }),
  ]);

export interface UnshippedTruthRow {
  readonly item: string;
  readonly status: "Not Shipped Today";
  readonly reality: string;
}

export const API_DOCS_TRUTHFULNESS_NOTES: readonly UnshippedTruthRow[] =
  Object.freeze([
    Object.freeze({
      item: "Static REST API keys (e.g. X-API-Key / public Bearer tokens)",
      status: "Not Shipped Today" as const,
      reality:
        "HustleMail does not issue user-mintable static API keys. All 9 authenticated Next.js endpoints require a live Clerk session cookie, and the 2 Convex attachment actions require a Clerk convex-template JWT.",
    }),
    Object.freeze({
      item: "POST /api/inbound or /api/v1/* REST endpoints",
      status: "Not Shipped Today" as const,
      reality:
        "Neither route exists in apps/web/app/api/. Shipped inbound mail arrives at Convex POST https://<your-deployment>.convex.site/webhooks/resend (event email.received).",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Grouped Endpoint Reference Sections (5 Clean Functional Surfaces)         */
/* -------------------------------------------------------------------------- */

export interface EndpointSectionGroupDoc {
  readonly groupId: ApiSectionGroupId;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly endpoints: readonly ApiEndpointSpec[];
}

function endpointsForGroup(
  groupId: ApiSectionGroupId
): readonly ApiEndpointSpec[] {
  return Object.freeze(
    API_REFERENCE_ENDPOINTS.filter((ep) => ep.sectionGroup === groupId)
  );
}

export const API_DOCS_MAIL_GROUPS: readonly EndpointSectionGroupDoc[] =
  Object.freeze([
    Object.freeze({
      groupId: "mail-send" as const,
      badge: "2 Next.js Routes · Pro managed_outbound",
      title: "Mail Send & Idempotent Retry",
      subtitle:
        "Server-locked From/Reply-To outbound delivery via Resend in direct (200 + 10m HMAC deliveryReceipt) or durable queued (202) mode plus single-use 5m HMAC manual retries.",
      endpoints: endpointsForGroup("mail-send"),
    }),
    Object.freeze({
      groupId: "labels-rules" as const,
      badge: "2 Next.js Routes · Pro Plan",
      title: "Custom Labels & Inbox Automation Rules",
      subtitle:
        "Pro-gated server-to-server mutations for WCAG-AA mailbox labels (50/mailbox, 20/message, 15/batch) and zero-ReDoS substring inbox rules (25/mailbox).",
      endpoints: endpointsForGroup("labels-rules"),
    }),
  ]);

export const API_DOCS_DOMAINS_BILLING_GROUPS: readonly EndpointSectionGroupDoc[] =
  Object.freeze([
    Object.freeze({
      groupId: "domains-dns" as const,
      badge: "3 Next.js Routes · DNS, Resend Sync & Self-Test",
      title: "Domains & DNS Verification",
      subtitle:
        "Live RFC 1035 / RFC 6376 RSA-2048 DNS inspection (Free & Pro), Resend custom-domain sync with anti-hijack ownership gates, and strict self-only diagnostic test email sending.",
      endpoints: endpointsForGroup("domains-dns"),
    }),
    Object.freeze({
      groupId: "billing-attachments" as const,
      badge: "2 Next.js Routes · Entitlement & Hardened Stream",
      title: "Billing Entitlement & Streaming Attachments",
      subtitle:
        "Authoritative Clerk JWT entitlement snapshot (?fresh=1 display probe) and zero-buffer, zero-public-URL attachment streaming proxy.",
      endpoints: endpointsForGroup("billing-attachments"),
    }),
  ]);

export const API_DOCS_WEBHOOK_CONVEX_GROUP: EndpointSectionGroupDoc =
  Object.freeze({
    groupId: "webhooks-convex" as const,
    badge: "1 Next.js Webhook + 3 Convex HTTP Actions",
    title: "Webhooks & Convex HTTP Ingress",
    subtitle:
      "Svix-verified Clerk billing/user webhooks on apps/web plus all 3 Convex .convex.site HTTP Actions for Resend inbound/delivery events and auth-scoped attachment blob streaming.",
    endpoints: endpointsForGroup("webhooks-convex"),
  });

/* -------------------------------------------------------------------------- */
/*  Always-Visible Developer FAQ (1:1 Parity With FAQPage JSON-LD)            */
/* -------------------------------------------------------------------------- */

export const API_DOCS_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "Does HustleMail provide static REST API keys or public bearer token endpoints?",
    answer:
      "No. HustleMail does not ship user-mintable static API keys today. All 9 authenticated Next.js routes under apps/web/app/api/ require a Clerk browser session cookie (plus Pro plan or managed_outbound claims where gated), the 2 webhook routes verify Svix HMAC-SHA256 signatures, and the 2 Convex attachment actions require a Clerk convex-template Bearer JWT.",
  }),
  Object.freeze({
    question:
      "Which endpoints are Next.js Web API routes versus Convex HTTP Actions?",
    answer:
      "apps/web ships 10 Next.js App Router handlers (/api/send, /api/send/retry, /api/mail/labels, /api/mail/rules, /api/dns/[domain], /api/domains/resend, /api/domains/test-email, /api/billing/entitlement, /api/attachments/[messageId]/[index], and /api/webhooks/clerk). convex/http.ts ships 3 Convex HTTP Actions on https://<your-deployment>.convex.site: POST /webhooks/resend, GET /attachments/download, and GET /attachments/pending.",
  }),
  Object.freeze({
    question:
      "How does POST /api/send choose between custom-domain From and the platform fallback sender?",
    answer:
      "POST /api/send rejects any client-supplied from or replyTo field with HTTP 400. Server-side Convex RBAC locks Reply-To to your authorized mailbox address and sets From to that custom mailbox address ONLY when your domain is active, 2048-bit RSA DKIM-verified, and Resend-verified; otherwise it sends via HustleMail <noreply@<HUSTLEMAIL_DOMAIN>> until Resend verification passes.",
  }),
  Object.freeze({
    question:
      "How do POST /api/webhooks/clerk and Convex POST /webhooks/resend verify webhook authenticity?",
    answer:
      "Both endpoints require Svix headers (svix-id, svix-timestamp, svix-signature). Next.js POST /api/webhooks/clerk verifies via the svix SDK against CLERK_WEBHOOK_SIGNING_SECRET (returning 500 if unset, 400 on bad signature) and logs zero PII. Convex POST /webhooks/resend uses fail-closed WebCrypto HMAC-SHA256 against RESEND_WEBHOOK_SECRET (503 if unset, 413 over 512 KiB streamed, uniform 401 on expired ±300s timestamp or signature mismatch).",
  }),
  Object.freeze({
    question:
      "Which API endpoints require HustleMail Pro ($8/month) versus Free Forever ($0)?",
    answer:
      "GET /api/dns/[domain], GET /api/billing/entitlement, and GET /api/attachments/[messageId]/[index] work for all signed-in Free Forever ($0 BYO) and Pro ($8/month) accounts. POST /api/send, POST /api/send/retry, and POST /api/domains/test-email require the managed_outbound feature; POST /api/mail/labels and POST /api/mail/rules require plan: pro; and POST /api/domains/resend accepts either plan: pro or managed_outbound.",
  }),
  Object.freeze({
    question:
      "Does the interactive API & Webhook cURL Builder make network requests or accept real credentials?",
    answer:
      "No. The builder runs 100% client-side in your browser with zero network calls, zero browser storage, and zero editable free-text inputs. Every generated cURL snippet, JSON payload, and Markdown spec uses strictly RFC-2606 example domains (example.com, mail.example.com) and angle-bracket placeholders such as <CLERK_SESSION_COOKIE>, <CLERK_CONVEX_JWT>, and <SVIX_SIGNATURE>.",
  }),
]);
