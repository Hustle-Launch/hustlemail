/**
 * Canonical, repo-grounded content and structured metadata for the public `/docs`
 * (`mail.config.ts` Config-as-Code Quickstart & Reference) route.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, or `../../packages/*` runtime imports.
 * - Single source of truth shared between `app/docs/page.tsx`, `app/docs/opengraph-image.tsx`,
 *   `app/docs/twitter-image.tsx`, `TechArticle` + `FAQPage` JSON-LD, and `acquisition.test.js`.
 * - Pricing comparisons derive strictly from canonical `PRICING_TIERS` (`lib/pricing-tiers.ts`).
 * @module lib/docs-content
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export const DOCS_CANONICAL_PATH = "/docs" as const;

export const DOCS_OG_ALT =
  "HustleMail Docs — mail.config.ts Config-as-Code Reference & Interactive Playground" as const;

export const DOCS_PAGE_META = Object.freeze({
  title: "Docs — mail.config.ts Reference & Quickstart",
  headline: "HustleMail Docs: mail.config.ts Reference & Quickstart",
  description:
    "Complete mail.config.ts schema reference for @hustlemail/config, interactive Zod playground, CLI validation, DNS & DKIM setup, persistent port-25 SMTP architecture, and tier comparison.",
  path: DOCS_CANONICAL_PATH,
  ogImagePath: "/docs/opengraph-image",
  alt: DOCS_OG_ALT,
});

export const DOCS_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "Config-as-Code Docs",
  title: "mail.config.ts Reference & Playground.",
  subtitle:
    "Explore @hustlemail/config Zod schemas, test live route resolution on example.com, verify DNS & DKIM records, and compare Free BYO, $8/mo Pro, and Self-Hosted deployments.",
  badges: Object.freeze([
    "@hustlemail/config",
    "Live Zod Playground",
    "Free BYO · $8/mo Pro",
  ]),
  footerPath: DOCS_CANONICAL_PATH,
});

export interface DocsCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const DOCS_HERO_CTAS: readonly DocsCtaLink[] = Object.freeze([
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

export const DOCS_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({ label: "Interactive Playground", href: "#playground" }),
  Object.freeze({ label: "10 Interactive Tools", href: "#interactive-tools" }),
  Object.freeze({ label: "Schema Reference", href: "#schema" }),
  Object.freeze({ label: "Quickstart & DNS", href: "#quickstart" }),
  Object.freeze({ label: "Developer FAQ", href: "#faq" }),
]);

export const DOCS_BOTTOM_PRIMARY_CTAS: readonly DocsCtaLink[] = Object.freeze([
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

export const DOCS_BOTTOM_SECONDARY_LINKS: readonly DocsCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "DNS Migration Playbook & Formatter",
      href: "/docs/dns",
      external: false,
    }),
    Object.freeze({
      label: "Spam, Routing & Rules Simulator",
      href: "/docs/spam-and-routing",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability & Retry Simulator",
      href: "/docs/deliverability",
      external: false,
    }),
    Object.freeze({
      label: "Security Architecture & Webhook Inspector",
      href: "/docs/security",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting",
      external: false,
    }),
    Object.freeze({
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli",
      external: false,
    }),
    Object.freeze({
      label: "Compare Pricing & Estimator",
      href: "/pricing",
      external: false,
    }),
    Object.freeze({
      label: "DNS Pre-Flight Checklist",
      href: "/demo#dns-checklist",
      external: false,
    }),
    Object.freeze({
      label: "Contact Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

export interface SchemaFieldDoc {
  readonly field: string;
  readonly type: string;
  readonly requirement: "Required" | "Required*" | "Optional";
  readonly defaultValue: string;
  readonly notes: string;
}

export const DOCS_SCHEMA_FIELDS: readonly SchemaFieldDoc[] = Object.freeze([
  Object.freeze({
    field: "domain",
    type: "string (min length 1)",
    requirement: "Required" as const,
    defaultValue: "—",
    notes:
      "Primary custom domain for the mail.config.ts file (for example, example.com).",
  }),
  Object.freeze({
    field: "boxes",
    type: 'Array<string | { name: string; displayName?: string; type?: "personal" | "shared" | "alias"; forwardTo?: string[] }>',
    requirement: "Required*" as const,
    defaultValue: 'type: "personal"',
    notes:
      "Mailboxes to provision. Either boxes or deprecated mailboxes must be provided; parseMailConfig() normalizes deprecated mailboxes into boxes.",
  }),
  Object.freeze({
    field: "routes",
    type: "Record<string, string | string[]>",
    requirement: "Optional" as const,
    defaultValue: "—",
    notes:
      'Maps an inbound local-part to one or more recipient box names. Supports "*" as a catch-all fallback key resolved by getRouteRecipients().',
  }),
  Object.freeze({
    field: "users",
    type: "Array<{ email: string; name: string; boxes?: string[] }>",
    requirement: "Optional" as const,
    defaultValue: "—",
    notes:
      "Optional team user directory with email format validation and optional box assignments.",
  }),
  Object.freeze({
    field: "spam",
    type: '{ provider: "openrouter" | "none"; model: string; threshold: number (0..1); blocklist?: string[]; allowlist?: string[] }',
    requirement: "Optional" as const,
    defaultValue:
      'provider: "openrouter", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7',
    notes:
      "Two-stage spam pipeline combining fast blocklist/allowlist checks with optional OpenRouter AI scoring.",
  }),
  Object.freeze({
    field: "attachments",
    type: '{ maxSize: string | number; largeFileStrategy: "store" | "bounce" | "byo"; bounceMessage?: string; storageProvider: "convex" | "s3" | "uploadthing" }',
    requirement: "Optional" as const,
    defaultValue:
      'maxSize: "10mb", largeFileStrategy: "bounce", storageProvider: "convex"',
    notes:
      'Controls inbound attachment size limits (parsed to bytes via parseSize()) and storage offloading.',
  }),
  Object.freeze({
    field: "outbound",
    type: '{ provider: "resend"; apiKey?: string; fromName?: string; replyTo?: string }',
    requirement: "Optional" as const,
    defaultValue: 'provider: "resend"',
    notes:
      "Outbound Resend settings. Omit apiKey in committed files and supply RESEND_API_KEY via environment variables.",
  }),
  Object.freeze({
    field: "catchAll",
    type: "string",
    requirement: "Optional" as const,
    defaultValue: "—",
    notes:
      'Optional domain-level catch-all target box name. Pair with routes["*"] when using getRouteRecipients() for wildcard resolution.',
  }),
]);

export interface HelperApiDoc {
  readonly signature: string;
  readonly summary: string;
}

export const DOCS_HELPER_APIS: readonly HelperApiDoc[] = Object.freeze([
  Object.freeze({
    signature: "defineMailConfig(config: MailConfig): MailConfig",
    summary:
      "Typed wrapper that parses and validates a mail.config.ts object through MailConfigSchema. Because MailConfig is the schema output type, include defaulted fields inside any optional section you define.",
  }),
  Object.freeze({
    signature: "parseMailConfig(config: unknown): MailConfig",
    summary:
      "Validates an unknown config payload, applies schema defaults, normalizes deprecated mailboxes into boxes, and throws a ZodError on invalid fields.",
  }),
  Object.freeze({
    signature:
      "validateMailConfig(config: unknown): { success: boolean; data?: MailConfig; errors?: ZodError }",
    summary:
      "Non-throwing wrapper around MailConfigSchema.safeParse() for CI checks, tooling, and pre-deploy validation.",
  }),
  Object.freeze({
    signature: "getRouteRecipients(config: MailConfig, mailbox: string): string[]",
    summary:
      'Returns the resolved recipient list for routes[mailbox], falling back to routes["*"] if defined, or [mailbox] when no matching route exists.',
  }),
  Object.freeze({
    signature:
      'normalizeBox(box: Box): { name: string; displayName?: string; type: "personal" | "shared" | "alias"; forwardTo?: string[] }',
    summary:
      'Normalizes a shorthand string box (such as "founder") or box object into a consistent typed structure defaulting type to "personal".',
  }),
  Object.freeze({
    signature:
      "parseSize(size) · getBoxNames(config) · hasBox(config, name)",
    summary:
      'Companion utilities from @hustlemail/config for byte-size parsing (e.g., "10mb" -> 10485760), listing declared box names, and checking box membership.',
  }),
]);

export const DOCS_CLI_VALIDATE_SNIPPET = `$ bun run config:validate
# Executes scripts/validate-mail-config.ts
# Reads export default ?? config ?? mail from ./mail.config.ts
mail.config.ts valid
domain=example.com
boxes=3
config_sha256=<sha256-of-mail.config.ts>` as const;

export interface DnsRecordDoc {
  readonly type: string;
  readonly host: string;
  readonly value: string;
  readonly priority: string;
  readonly note: string;
}

export const DOCS_DNS_RECORDS: readonly DnsRecordDoc[] = Object.freeze([
  Object.freeze({
    type: "MX",
    host: "@",
    value: "mail.example.com",
    priority: "10",
    note: "Points inbound mail to your SMTP host. Per RFC 1034 / RFC 2181, MX targets must resolve to an A or AAAA record, never a CNAME.",
  }),
  Object.freeze({
    type: "A",
    host: "mail",
    value: "203.0.113.10",
    priority: "—",
    note: "Static IPv4 address of the persistent port-25 SMTP server (illustrative RFC 5737 TEST-NET-3 address; do not pair with a CNAME on mail).",
  }),
  Object.freeze({
    type: "TXT",
    host: "@",
    value: "v=spf1 include:_spf.resend.com ~all",
    priority: "—",
    note: "Authorizes Resend outbound relays for your domain.",
  }),
  Object.freeze({
    type: "TXT",
    host: "hustlemail._domainkey",
    value: "v=DKIM1; k=rsa; p=<2048-bit-public-key>",
    priority: "—",
    note: "2048-bit RSA DKIM public key. For DNS providers enforcing RFC 1035 §3.3.14 255-byte TXT strings (Route 53, BIND), HustleMail formats quoted <=255-char chunks.",
  }),
  Object.freeze({
    type: "TXT",
    host: "_dmarc",
    value: "v=DMARC1; p=none; rua=mailto:dmarc@example.com",
    priority: "—",
    note: "Start with p=none to monitor alignment before tightening to quarantine or reject.",
  }),
  Object.freeze({
    type: "CNAME",
    host: "app",
    value: "mail.hustlelaunch.com",
    priority: "—",
    note: "Optional subdomain CNAME for custom web-mail access without colliding with the mail A record.",
  }),
]);

export interface ArchitectureBlockDoc {
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
  readonly bullets: readonly string[];
}

export const DOCS_ARCHITECTURE_BLOCKS: readonly ArchitectureBlockDoc[] =
  Object.freeze([
    Object.freeze({
      title: "Persistent Port-25 TCP SMTP Ingress",
      badge: "Static IP Required",
      summary:
        "Inbound SMTP uses a persistent Node.js smtp-server process listening on TCP port 25 with a static IP and configurable PTR record—managed for you on Pro and Managed tiers, or self-hosted on Fly.io, a VPS, or Docker.",
      bullets: Object.freeze([
        "Serverless HTTP platforms (Cloudflare Workers, Vercel Edge Functions, AWS Lambda) cannot host port-25 TCP SMTP ingress.",
        "Validates recipients, evaluates spam (blocklist/allowlist + optional OpenRouter AI), and persists messages into Convex.",
      ]),
    }),
    Object.freeze({
      title: "Convex Real-Time Storage & Web Mail",
      badge: "Live Subscriptions",
      summary:
        "Convex stores domains, mailboxes, threads, labels, rules, and spam evaluations as a single source of truth, pushing live updates straight to the Next.js Web Mail client without polling.",
      bullets: Object.freeze([
        "Supports full-text search, keyboard shortcuts, debounced draft auto-save with sanitized offline backup (excluding BCC), custom WCAG-AA labels, and Pro inbox rules.",
        "Web Mail is live today; an IMAP proxy for desktop clients is on the Phase 2 roadmap.",
      ]),
    }),
    Object.freeze({
      title: "Resend Outbound & Fail-Closed DNS Gates",
      badge: "MX · SPF · DKIM",
      summary:
        "Outbound email sends through Resend with fail-closed core DNS/DKIM checks and explicit Resend custom-domain verification states.",
      bullets: Object.freeze([
        "Custom-domain From sending unlocks once MX, SPF, 2048-bit DKIM, and Resend domain verification pass—using a safe fallback sender (noreply@mail.hustlelaunch.com + your Reply-To) beforehand.",
        "Includes self-only test email verification, recipient suppression checks, and HMAC-signed idempotent retries.",
      ]),
    }),
  ]);

export const DOCS_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question: "How do I validate mail.config.ts locally before deploying?",
    answer:
      "Run bun run config:validate from the repository root. It runs scripts/validate-mail-config.ts, loads export default (or named config / mail), parses it with parseMailConfig() from @hustlemail/config, prints domain, box count, and a SHA-256 config hash, and exits with code 1 on any Zod schema error.",
  }),
  Object.freeze({
    question:
      "Can I run HustleMail's inbound SMTP server on Cloudflare Workers, Vercel Edge, or AWS Lambda?",
    answer:
      "No. Inbound SMTP requires a persistent TCP listener on port 25, a static IP address, and a configurable PTR record. Serverless HTTP platforms like Cloudflare Workers, Vercel Edge Functions, and AWS Lambda do not support port-25 TCP servers. Use HustleMail Pro ($8/month) or Managed ($80/domain/month) for managed ingress, or self-host SMTP on Fly.io, a VPS, or Docker.",
  }),
  Object.freeze({
    question:
      "How does getRouteRecipients() resolve explicit routes vs catch-all rules?",
    answer:
      'getRouteRecipients(config, mailbox) first checks config.routes[mailbox]. If no exact match exists, it falls back to config.routes["*"] when defined, and otherwise returns [mailbox]. Top-level catchAll is an optional string field on MailConfigSchema; pair catchAll with routes["*"] when you want wildcard resolution via getRouteRecipients().',
  }),
  Object.freeze({
    question:
      "How should I enter a 2048-bit DKIM TXT record on DNS providers with a 255-character limit?",
    answer:
      "Per RFC 1035 §3.3.14, DNS TXT strings have a 255-octet segment limit. Providers like Route 53 and BIND require splitting long 2048-bit DKIM values into adjacent quoted strings (for example, \"v=DKIM1; k=rsa; p=...\" \"...\"). HustleMail's domain settings provide both single-string and 255-char split zone-file formats.",
  }),
  Object.freeze({
    question:
      "Does the interactive playground send my domain, email addresses, or API keys over the network?",
    answer:
      "No. The playground runs 100% client-side in your browser with zero network requests, zero cookies or browser storage, zero free-text inputs, and strictly RFC 2606 example.com fixtures. Outbound API keys are never embedded in generated snippets—supply RESEND_API_KEY through environment variables.",
  }),
]);
