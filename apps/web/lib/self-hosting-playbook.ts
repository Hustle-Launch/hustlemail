/**
 * Canonical, repo-grounded content, metadata, OG card data, runbook sections,
 * CTAs, and FAQs for the public `/docs/self-hosting` Operator Playbook.
 * Re-exports the pure zero-import planner engine from `./self-hosting-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, `@/lib/convex-api`, or `next/*` runtime imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * - ZERO fabricated packages/binaries (`packages/smtp`, `Dockerfile`, `docker-compose.yml`),
 *   ZERO invented compliance certifications, ZERO competitor pricing, and ZERO static dollar
 *   literals outside canonical `$0`, `$8`, and `$80`.
 * @module lib/self-hosting-playbook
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
  SELF_HOSTING_CANONICAL_PATH,
  SELF_HOSTING_PLANNER_ANCHOR_ID,
} from "./self-hosting-engine";

export * from "./self-hosting-engine";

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

export const SELF_HOSTING_OG_ALT =
  "HustleMail Self-Hosting Guide — Verified Stack, Env Matrix & Readiness Planner" as const;

export const SELF_HOSTING_PAGE_META = Object.freeze({
  title: "Self-Hosting Guide & Readiness Planner",
  headline: "HustleMail Self-Hosting Operator Playbook & Readiness Planner",
  description:
    "Deploy HustleMail on Vercel or Node/Bun, Convex, Clerk, and Resend with verified env vars, RSA-2048 DKIM custody, mail.config.ts, and a zero-PII TCO planner.",
  path: SELF_HOSTING_CANONICAL_PATH,
  ogImagePath: "/docs/self-hosting/opengraph-image",
  alt: SELF_HOSTING_OG_ALT,
});

export const SELF_HOSTING_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "Self-Hosting Playbook",
  title: "Self-Host HustleMail Step by Step.",
  subtitle:
    "Deploy apps/web, Convex, Clerk JWT/webhooks, Resend inbound/outbound, and RSA-2048 DKIM with a verified env matrix and readiness TCO planner.",
  badges: Object.freeze([
    "Next.js · Convex",
    "Clerk · Resend · DKIM",
    "Readiness & TCO Planner",
  ]),
  footerPath: SELF_HOSTING_CANONICAL_PATH,
});

export interface SelfHostingCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const SELF_HOSTING_HERO_CTAS: readonly SelfHostingCtaLink[] =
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

export const SELF_HOSTING_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({
    label: "Planner",
    href: `#${SELF_HOSTING_PLANNER_ANCHOR_ID}`,
  }),
  Object.freeze({ label: "Stack Truth", href: "#stack-truth" }),
  Object.freeze({ label: "Env Vars", href: "#env-vars" }),
  Object.freeze({ label: "Setup Steps", href: "#setup-steps" }),
  Object.freeze({ label: "DKIM & Config", href: "#dkim-and-config" }),
  Object.freeze({ label: "Self-Host vs Pro", href: "#self-host-vs-pro" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const SELF_HOSTING_BOTTOM_PRIMARY_CTAS: readonly SelfHostingCtaLink[] =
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

export const SELF_HOSTING_BOTTOM_SECONDARY_LINKS: readonly SelfHostingCtaLink[] =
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
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api#api-webhook-reference-builder",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli#cli-command-builder",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability Simulator",
      href: "/docs/deliverability#outbound-deliverability-simulator",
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
/*  Section 1: Shipped Repository Architecture vs Historical/Roadmap Notes    */
/* -------------------------------------------------------------------------- */

export interface ShippedComponentDoc {
  readonly badge: string;
  readonly title: string;
  readonly path: string;
  readonly summary: string;
  readonly bullets: readonly string[];
}

export const SHIPPED_STACK_COMPONENTS: readonly ShippedComponentDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "Shipped · Next.js 16 + React 19",
      title: "Web App & API Surface",
      path: "apps/web",
      summary:
        "Deploys to Vercel (Root Directory apps/web) or any self-hosted Node.js/Bun host. Public pages remain strictly outside apps/web/proxy.ts.",
      bullets: Object.freeze([
        "Private webmail & dashboard (/mail/*, /dashboard/*) protected by Clerk via proxy.ts.",
        "Shipped JSON & webhook routes: /api/webhooks/clerk, /api/send, /api/send/retry, /api/attachments/[messageId]/[index], /api/domains/resend, /api/domains/test-email, /api/mail/labels, /api/mail/rules, /api/dns/[domain], and /api/billing/entitlement.",
      ]),
    }),
    Object.freeze({
      badge: "Shipped · Real-Time DB + HTTP",
      title: "Convex Backend & Storage",
      path: "convex/",
      summary:
        "Single source of truth for domains, mailboxes, messages, suppressions, encrypted RSA-2048 DKIM keys, and File Storage.",
      bullets: Object.freeze([
        "Exposes 3 HTTP routes in convex/http.ts: POST /webhooks/resend (fail-closed Svix HMAC inbound + delivery events), GET /attachments/download (RBAC-scoped streaming), and GET /attachments/pending (+30m outbound claim read for POST /api/send).",
        "Never uses ctx.storage.getUrl; Node-only internal actions in convex/dkimActions.ts handle RSA-2048 keygen and signing.",
      ]),
    }),
    Object.freeze({
      badge: "Shipped · Zod Schema + Workspace CLI",
      title: "Config & CLI Packages",
      path: "packages/config · packages/cli",
      summary:
        "Declarative mail.config.ts validation via @hustlemail/config (bun run config:validate) plus workspace CLI commands in @hustlemail/cli.",
      bullets: Object.freeze([
        "Real working CLI commands: setup, deploy (execFileSync Resend CLI & native fetch Cloudflare API with scoped CLOUDFLARE_API_TOKEN preferred), status, dns, and test <domain>.",
        "MVP placeholder stubs in packages/cli/src/index.ts: logs and users list|add print demo text only—use bunx convex logs and the Web Dashboard for live logs and mailbox access.",
      ]),
    }),
  ]);

export interface ArchitectureTruthNote {
  readonly topic: string;
  readonly status: "Shipped Today" | "Not Shipped / Stale" | "Phase 2 Roadmap";
  readonly detail: string;
}

export const ARCHITECTURE_TRUTH_NOTES: readonly ArchitectureTruthNote[] =
  Object.freeze([
    Object.freeze({
      topic: "Inbound mail delivery path",
      status: "Shipped Today" as const,
      detail:
        "Live inbound email arrives via Resend Inbound webhooks delivered to Convex POST https://<your-deployment>.convex.site/webhooks/resend (email.received), verified by RESEND_WEBHOOK_SECRET and hydrated via RESEND_API_KEY.",
    }),
    Object.freeze({
      topic: "packages/smtp, Dockerfile, docker-compose.yml & /api/inbound",
      status: "Not Shipped / Stale" as const,
      detail:
        "packages/ contains only cli and config today. Historical DEPLOY.md and README.md mentions of packages/smtp, Dockerfiles, /api/inbound, and env vars CONVEX_API_KEY, WEBHOOK_URL, WEBHOOK_SECRET, and OPENROUTER_API_KEY are not wired in apps/web or convex.",
    }),
    Object.freeze({
      topic: "scripts/setup.sh & .github/ workflows",
      status: "Not Shipped / Stale" as const,
      detail:
        "Do not run scripts/setup.sh (it tries to write packages/smtp/.env and legacy CODEMAIL_* keys). No .github/ workflows ship in the repo—run bun run config:validate locally or in your own CI.",
    }),
    Object.freeze({
      topic: "Direct port-25 TCP SMTP ingress & IMAP proxy",
      status: "Phase 2 Roadmap" as const,
      detail:
        "Optional standalone port-25 TCP SMTP ingress requires a persistent VM/VPS with a static IP and configurable PTR record (never serverless HTTP platforms like AWS Lambda, Cloudflare Workers, or Vercel Edge). IMAP proxy and dedicated IP warming remain roadmap items.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 3: Step-by-Step Self-Hosting Operator Runbook                     */
/* -------------------------------------------------------------------------- */

export interface OperatorRunbookStep {
  readonly order: string;
  readonly title: string;
  readonly target: string;
  readonly summary: string;
  readonly command: string;
  readonly guardrails: readonly string[];
}

export const OPERATOR_RUNBOOK_STEPS: readonly OperatorRunbookStep[] =
  Object.freeze([
    Object.freeze({
      order: "01",
      title: "Deploy Convex Backend & Set Backend Secrets",
      target: "convex/",
      summary:
        "Provision your Convex deployment first so you have both the .convex.cloud API URL and the .convex.site HTTP router URL.",
      command: [
        "bun install",
        "bunx convex deploy",
        "bunx convex env set CLERK_FRONTEND_API_URL https://<your-clerk-frontend-api>",
        "bunx convex env set RESEND_API_KEY <resend-api-key>",
        "bunx convex env set RESEND_WEBHOOK_SECRET <resend-svix-signing-secret>",
        "bunx convex env set HUSTLEMAIL_DOMAIN mail.example.com",
      ].join("\n"),
      guardrails: Object.freeze([
        "Keep dev and prod Clerk issuer URLs strictly isolated—never cross-wire a development Clerk instance into a production Convex deployment.",
        "If you set SENT_RECEIPT_SECRET instead of relying on the RESEND_API_KEY fallback, set the exact same value on both Convex and apps/web.",
      ]),
    }),
    Object.freeze({
      order: "02",
      title: "Configure Clerk JWT Template, Claims & Svix Webhook",
      target: "Clerk Dashboard + /api/webhooks/clerk",
      summary:
        "Wire Clerk authentication so Convex verifies JWT identities and Next.js API routes enforce plan/feature claims cleanly.",
      command: [
        "# Clerk JWT template name: convex",
        '# Claims: aud="convex", email, email_verified, name',
        "# Webhook endpoint: https://<your-web-host>/api/webhooks/clerk",
        "# Subscribe: user.*, subscription.*, subscriptionItem.*, paymentAttempt.*",
      ].join("\n"),
      guardrails: Object.freeze([
        "POST /api/webhooks/clerk is a Svix-verified non-PII event logger (returns HTTP 500 if CLERK_WEBHOOK_SIGNING_SECRET is unset); Convex users rows are lazily created by ensureCurrentUser.",
        "Outbound routes (/api/send, /api/send/retry, /api/domains/test-email) check feature: managed_outbound; /api/domains/resend, /api/mail/labels, and /api/mail/rules check plan: pro (or managed_outbound on domains/resend).",
      ]),
    }),
    Object.freeze({
      order: "03",
      title: "Deploy apps/web (Vercel or Self-Hosted Node/Bun)",
      target: "apps/web",
      summary:
        "Build and deploy the Next.js 16 web app with Root Directory apps/web (or run bun run build && bun run start on your own Node/Bun host).",
      command: [
        "# Build & verify locally before production deploy:",
        "bun run typecheck && bun run test && bun run build",
        "# Vercel production deploy from repository root:",
        "vercel --prod",
        "# Verify public static routes return HTTP 200 outside Clerk handshake:",
        "curl -I https://<your-web-host>/ && curl -I https://<your-web-host>/pricing",
      ].join("\n"),
      guardrails: Object.freeze([
        "Redeploy apps/web after adding CLERK_WEBHOOK_SIGNING_SECRET so webhook verification picks up the live signing key.",
        "Leave ALLOW_TEST_BILLING_SEND unset in production. Note: normalizeConvexSiteUrl() requires a .convex.site hostname for non-localhost attachment streaming.",
      ]),
    }),
    Object.freeze({
      order: "04",
      title: "Wire Resend Custom Domains & Convex Inbound/Delivery Webhook",
      target: "Resend Dashboard -> .convex.site/webhooks/resend",
      summary:
        "Verify your sending/receiving domain in Resend and point inbound plus delivery webhooks directly at Convex's Svix-verified HTTP router.",
      command: [
        "# Resend Webhook URL:",
        "https://<your-deployment>.convex.site/webhooks/resend",
        "# Events: email.received, email.sent, email.delivered,",
        "#         email.delivery_delayed, email.bounced, email.complained",
      ].join("\n"),
      guardrails: Object.freeze([
        "convex/http.ts fails closed with HTTP 503 if RESEND_WEBHOOK_SECRET is missing, rejects >512 KiB bodies (HTTP 413), and enforces a ±300s Svix replay window.",
        "Do not point Resend at /api/inbound on Next.js—that route does not exist in apps/web.",
      ]),
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 4: DKIM Key Custody & Declarative mail.config.ts Validation       */
/* -------------------------------------------------------------------------- */

export const DKIM_ROTATION_SNIPPET = `# Generate a fresh 256-bit master key silently on Convex (never in Vercel/Next.js):
NEW_KEY="$(openssl rand -hex 32)"
bunx convex env set DKIM_ENCRYPTION_KEY "$NEW_KEY"
unset NEW_KEY

# Optional zero-downtime master-key rollover (see docs/dkim-key-rotation.md):
# 1. Copy current key into DKIM_ENCRYPTION_KEY_PREVIOUS on Convex
# 2. Set new DKIM_ENCRYPTION_KEY on Convex
# 3. Rotate each domain's RSA-2048 selector (hm<YYYYMM><8-hex>) in Dashboard Settings
# 4. Keep retired <selector>._domainkey TXT record 24-48h (or set v=DKIM1; k=rsa; p= on compromise)
# 5. Remove DKIM_ENCRYPTION_KEY_PREVIOUS once every domain has rotated` as const;

export const MAIL_CONFIG_VALIDATE_SNIPPET = `# Validate repo-root mail.config.ts with @hustlemail/config (scripts/validate-mail-config.ts):
bun run config:validate
# Output on success:
# mail.config.ts valid
# domain=example.com
# boxes=3
# config_sha256=<sha256-digest>

# Optional workspace CLI DNS check (never commit API keys into mail.config.ts):
hustlemail dns
hustlemail test example.com` as const;

export interface DkimConfigCardDoc {
  readonly badge: string;
  readonly title: string;
  readonly bullets: readonly string[];
}

export const DKIM_AND_CONFIG_CARDS: readonly DkimConfigCardDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "docs/dkim-key-rotation.md",
      title: "Convex-Only RSA-2048 DKIM Key Custody",
      bullets: Object.freeze([
        "DKIM_ENCRYPTION_KEY lives exclusively in Convex env and encrypts PKCS#8 private keys in internal table domainDkimKeys with HKDF-SHA256 (16-byte salt) + AES-256-GCM (12-byte IV, 16-byte tag, domainId:selector:v1 AAD).",
        "Two-step zero-downtime rotation stages a new hm<YYYYMM><8-hex> selector, verifies live single-RRset DNS TXT equality (supporting 255-char split TXT for Route 53/BIND), and atomically promotes while keeping old DNS for 24-48h.",
        "On suspected compromise, stage and promote a replacement key first, then immediately publish v=DKIM1; k=rsa; p= on the compromised selector (RFC 6376 §3.6.1) and rotate DKIM_ENCRYPTION_KEY via DKIM_ENCRYPTION_KEY_PREVIOUS.",
      ]),
    }),
    Object.freeze({
      badge: "@hustlemail/config · @hustlemail/cli",
      title: "Declarative mail.config.ts & Workspace CLI",
      bullets: Object.freeze([
        "scripts/validate-mail-config.ts loads export default ?? config ?? mail from mail.config.ts, validates via parseMailConfig() from packages/config/src/index.ts, and exits 1 on any Zod schema error.",
        "Omit outbound.apiKey in committed mail.config.ts files—supply RESEND_API_KEY exclusively via runtime environment variables.",
        "In packages/cli/src/index.ts, setup, deploy, status, dns, and test <domain> are active workflows, while logs and users list|add are MVP placeholder stubs (use bunx convex logs and the Web Dashboard in production).",
      ]),
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 5: Engineering Ownership Matrix (Self-Hosted vs Managed Tiers)    */
/* -------------------------------------------------------------------------- */

export interface OwnershipComparisonRow {
  readonly responsibility: string;
  readonly selfHosted: string;
  readonly freeByo: string;
  readonly managedPro: string;
}

export const OWNERSHIP_COMPARISON_MATRIX: readonly OwnershipComparisonRow[] =
  Object.freeze([
    Object.freeze({
      responsibility: "HustleMail subscription",
      selfHosted: "Free (MIT OSS) — your own Vercel/Node, Convex, Clerk & Resend bills",
      freeByo: "$0/mo — BYO API keys, unlimited domains & mailboxes",
      managedPro: "$8/mo — 1 managed domain, unlimited mailboxes ($80/domain/mo Managed for multi-domain white-glove)",
    }),
    Object.freeze({
      responsibility: "Web app & Convex deploys",
      selfHosted: "You operate apps/web deploys, bunx convex deploy, upgrades & uptime",
      freeByo: "HustleMail hosts webmail UI; you bring your own provider accounts/keys",
      managedPro: "Managed Convex instance & Web Mail operated by HustleMail",
    }),
    Object.freeze({
      responsibility: "Clerk JWT, webhooks & claims",
      selfHosted: "You wire Clerk convex JWT template, /api/webhooks/clerk & pro/managed_outbound claims",
      freeByo: "Managed HustleMail Clerk auth on mail.hustlelaunch.com",
      managedPro: "Managed Clerk auth & Pro entitlement out of the box",
    }),
    Object.freeze({
      responsibility: "DKIM_ENCRYPTION_KEY custody",
      selfHosted: "You generate, store, and rotate >=256-bit master keys in your own Convex env",
      freeByo: "Per-domain RSA-2048 keys encrypted in your configured backend",
      managedPro: "Managed HKDF-SHA256 + AES-256-GCM RSA-2048 vault + dashboard key rotation",
    }),
    Object.freeze({
      responsibility: "Resend outbound & webhooks",
      selfHosted: "You own Resend domain verification, RESEND_WEBHOOK_SECRET & bounce triage",
      freeByo: "BYO Resend account and API key",
      managedPro: "Managed Resend outbound (shared Resend IP pool; no inbox-placement guarantee)",
    }),
    Object.freeze({
      responsibility: "Support & upgrades",
      selfHosted: "Community support + manual git upstream pulls",
      freeByo: "Community support",
      managedPro: "Email support on Pro ($8/mo); priority Slack + DNS/config review on Managed ($80/domain/mo)",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Always-Visible Operator FAQ (1:1 Parity With FAQPage JSON-LD)             */
/* -------------------------------------------------------------------------- */

export const SELF_HOSTING_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "Does the HustleMail repository ship a packages/smtp server or Dockerfile today?",
    answer:
      "No. Today packages/ contains only packages/cli (@hustlemail/cli) and packages/config (@hustlemail/config), and there is no Dockerfile, docker-compose.yml, or /api/inbound route in the repo. Shipped inbound email runs through Resend Inbound webhooks to Convex POST /webhooks/resend verified with RESEND_WEBHOOK_SECRET. Optional standalone port-25 TCP SMTP ingress (which requires a persistent server with a static IP and PTR, never serverless HTTP) and IMAP proxy remain roadmap items.",
  }),
  Object.freeze({
    question:
      "Which environment variables belong on Next.js/Vercel vs Convex when self-hosting?",
    answer:
      "apps/web requires NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SIGNING_SECRET (or legacy CLERK_WEBHOOK_SECRET), NEXT_PUBLIC_CONVEX_URL, and RESEND_API_KEY, plus optional HUSTLEMAIL_DOMAIN, CONVEX_SITE_URL, and SENT_RECEIPT_SECRET (keep ALLOW_TEST_BILLING_SEND unset in production). Convex requires CLERK_FRONTEND_API_URL (or CLERK_JWT_ISSUER_DOMAIN), RESEND_WEBHOOK_SECRET, RESEND_API_KEY, and Convex-only DKIM_ENCRYPTION_KEY, plus optional DKIM_ENCRYPTION_KEY_PREVIOUS, HUSTLEMAIL_DOMAIN, RESERVED_PLATFORM_DOMAINS, and SENT_RECEIPT_SECRET.",
  }),
  Object.freeze({
    question:
      "Why must DKIM_ENCRYPTION_KEY live exclusively on Convex and never on Vercel or Next.js?",
    answer:
      "Per-domain 2048-bit RSA DKIM private keys are generated, encrypted (HKDF-SHA256 + AES-256-GCM bound to domainId:selector:v1 AAD), and decrypted strictly inside Node-only Convex internalAction handlers (convex/dkimActions.ts and convex/lib/dkim_node.ts). Keeping DKIM_ENCRYPTION_KEY off Vercel ensures the web frontend tier never has access to private DKIM signing keys, while DKIM_ENCRYPTION_KEY_PREVIOUS enables zero-downtime master-key rollover.",
  }),
  Object.freeze({
    question:
      "Why do self-hosted outbound routes require Clerk pro or managed_outbound claims?",
    answer:
      "In the shipped apps/web API routes, POST /api/send, POST /api/send/retry, and POST /api/domains/test-email verify the Clerk session JWT claim feature: managed_outbound, while POST /api/domains/resend, POST /api/mail/labels, and POST /api/mail/rules check plan: pro (or managed_outbound on domains/resend). Meanwhile POST /api/webhooks/clerk is a Svix-verified non-PII logger, and Convex users rows are lazily created by ensureCurrentUser.",
  }),
  Object.freeze({
    question:
      "When does Managed Pro ($8/month) make more sense than self-hosting the full stack?",
    answer:
      "If you are running 1 custom domain with unlimited mailboxes and want to avoid maintaining separate Vercel, Convex, Clerk, and Resend accounts, webhook secrets, and DKIM key rotation, HustleMail Pro costs $8/month flat (using Resend's shared IP pool). For multiple domains with self-managed provider accounts, Free Forever ($0/mo BYO keys) or MIT self-hosting avoids per-domain platform fees, while Managed ($80/domain/month) adds white-glove onboarding and priority Slack support.",
  }),
  Object.freeze({
    question:
      "Does the Self-Hosting Readiness & TCO Planner send my checklist, domains, or secrets over the network?",
    answer:
      "No. The planner runs 100% client-side in your browser with zero network calls, zero cookies or browser storage, and zero editable free-text inputs. Optional shareable scenario links encode only bounded preset, numeric slider, and allowlisted checklist IDs (zero PII, zero custom domains, and zero secrets). Exported Markdown checklists contain only verified environment variable names with unquoted placeholder tokens, and all self-hosting cost figures are clearly labeled illustrative operator estimates based strictly on your bounded inputs.",
  }),
]);
