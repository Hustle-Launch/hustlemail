/**
 * Canonical, repo-grounded content, metadata, OG card data, CTAs, and FAQs for the
 * public `/docs/spam-and-routing` playbook route. Re-exports the pure zero-import
 * simulation engine from `./spam-routing-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, or `next/*` runtime
 *   imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * @module lib/spam-routing-playbook
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export * from "./spam-routing-engine";

export const SPAM_ROUTING_CANONICAL_PATH = "/docs/spam-and-routing" as const;

/* -------------------------------------------------------------------------- */
/*  Canonical SEO Metadata, OG Card, CTAs & Section Anchors                   */
/* -------------------------------------------------------------------------- */

export const SPAM_ROUTING_OG_ALT =
  "HustleMail Spam, Routing & Pro Rules — Playbook & Interactive Simulator" as const;

export const SPAM_ROUTING_PAGE_META = Object.freeze({
  title: "Spam Filtering, Routing & Inbox Rules Guide",
  headline:
    "HustleMail Spam Filtering, Mailbox Routing & Pro Inbox Rules Playbook",
  description:
    "Configure OpenRouter spam thresholds, allowlist/blocklist precedence, shared-box routing, attachment offloading, and Pro inbox rules with a live simulator.",
  path: SPAM_ROUTING_CANONICAL_PATH,
  ogImagePath: "/docs/spam-and-routing/opengraph-image",
  alt: SPAM_ROUTING_OG_ALT,
});

export const SPAM_ROUTING_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "Spam, Routing & Rules",
  title: "Spam, Routing & Pro Inbox Rules Guide.",
  subtitle:
    "Tune OpenRouter spam thresholds, allowlist/blocklist precedence, shared-box & catch-all routing, attachment limits, and Pro rules.",
  badges: Object.freeze([
    "OpenRouter Spam AI",
    "Shared Boxes & Routes",
    "Pro Inbox Rules",
  ]),
  footerPath: SPAM_ROUTING_CANONICAL_PATH,
});

export interface SpamRoutingCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const SPAM_ROUTING_HERO_CTAS: readonly SpamRoutingCtaLink[] =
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

export const SPAM_ROUTING_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({ label: "Simulator", href: "#simulator" }),
  Object.freeze({ label: "AI Spam", href: "#spam" }),
  Object.freeze({ label: "Routing", href: "#routing" }),
  Object.freeze({ label: "Attachments", href: "#attachments" }),
  Object.freeze({ label: "Pro Rules", href: "#rules" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const SPAM_ROUTING_SIMULATOR_CTAS: readonly SpamRoutingCtaLink[] =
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
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

export const SPAM_ROUTING_BOTTOM_PRIMARY_CTAS: readonly SpamRoutingCtaLink[] =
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

export const SPAM_ROUTING_BOTTOM_SECONDARY_LINKS: readonly SpamRoutingCtaLink[] =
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
      label: "DNS Playbook & DKIM Formatter",
      href: "/docs/dns#formatter",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability Simulator",
      href: "/docs/deliverability#outbound-deliverability-simulator",
      external: false,
    }),
    Object.freeze({
      label: "Security Architecture & Webhook Inspector",
      href: "/docs/security#security-architecture-inspector",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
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
      label: "Explore Live Demo",
      href: "/demo",
      external: false,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Static Playbook Sections Content (#spam, #routing, #attachments, #rules)  */
/* -------------------------------------------------------------------------- */

export interface SpamThresholdGuidanceRow {
  readonly preset: string;
  readonly configValue: string;
  readonly bestFor: string;
  readonly tradeoff: string;
}

export const SPAM_THRESHOLD_GUIDANCE: readonly SpamThresholdGuidanceRow[] =
  Object.freeze([
    Object.freeze({
      preset: "Strict (Aggressive)",
      configValue: 'provider: "openrouter", threshold: 0.55',
      bestFor: "Catch-all triage addresses and high-noise public aliases.",
      tradeoff:
        "Catches borderline cold outreach and graymail; check Spam periodically for legitimate cold inquiries.",
    }),
    Object.freeze({
      preset: "Balanced (Default)",
      configValue: 'provider: "openrouter", threshold: 0.7',
      bestFor:
        "Default in SpamConfigSchema and domains.config.spamThreshold for founder, support, and general boxes.",
      tradeoff:
        "Practical balance between filtering obvious spam and preserving customer or vendor messages.",
    }),
    Object.freeze({
      preset: "Conservative (Relaxed)",
      configValue: 'provider: "openrouter", threshold: 0.85',
      bestFor:
        "High-stakes sales, enterprise billing, legal, and monitoring inboxes where false positives are costly.",
      tradeoff:
        "Minimizes false positives while allowing more borderline promotional mail into the Inbox.",
    }),
    Object.freeze({
      preset: "AI Scoring Disabled",
      configValue: 'provider: "none", threshold: 0.7',
      bestFor:
        "Air-gapped self-hosted setups or workspaces relying strictly on upstream MTA / list rules.",
      tradeoff:
        "Skips OpenRouter AI calls; defineMailConfig still requires model and threshold (0..1) because SpamConfigSchema is not a discriminated union.",
    }),
  ]);

export interface PrecedenceStageDoc {
  readonly order: string;
  readonly stage: string;
  readonly scope: string;
  readonly behavior: string;
}

export const SPAM_PRECEDENCE_STAGES: readonly PrecedenceStageDoc[] =
  Object.freeze([
    Object.freeze({
      order: "01",
      stage: "Trusted Allowlist Bypass",
      scope: "mail.config.ts · spam.allowlist",
      behavior:
        "Matched senders bypass AI thresholding and deliver as clean mail so critical billing or monitoring partners are never quarantined.",
    }),
    Object.freeze({
      order: "02",
      stage: "Explicit Blocklist Quarantine",
      scope: "mail.config.ts · spam.blocklist",
      behavior:
        "Matched senders are immediately classified as spam—even when AI score sits below threshold or spam.provider is set to none.",
    }),
    Object.freeze({
      order: "03",
      stage: "OpenRouter AI Score >= Threshold",
      scope: "mail.config.ts & Convex domains.config.spamThreshold",
      behavior:
        "Scores clamped to [0, 1] are quarantined whenever score >= threshold (default 0.7) or upstream flags args.isSpam = true; spam messages skip Pro inbox rules.",
    }),
  ]);

export interface BoxTypeDoc {
  readonly type: "personal" | "shared" | "alias";
  readonly badge: string;
  readonly summary: string;
  readonly capabilities: readonly string[];
}

export const BOX_TYPE_DOCS: readonly BoxTypeDoc[] = Object.freeze([
  Object.freeze({
    type: "personal" as const,
    badge: "Default Box Type",
    summary:
      'Shorthand strings like "founder" normalize via normalizeBox() to { name: "founder", type: "personal" }.',
    capabilities: Object.freeze([
      "Full writable Web Mail inbox with threading, search, drafts, attachments, and custom-domain sending.",
      "Supports Pro custom labels (<= 50/mailbox) and Pro inbox automation rules (<= 25/mailbox).",
    ]),
  }),
  Object.freeze({
    type: "shared" as const,
    badge: "Team Role Inbox",
    summary:
      'Declared with { name: "support", type: "shared" } for multi-member desks like support@, billing@, sales@, and ops@.',
    capabilities: Object.freeze([
      "Identical write, sending, label, and inbox-rule capabilities as personal boxes with consent-based team member access.",
      "Zero per-seat fee—unlimited personal and shared boxes on Free Forever ($0 BYO) and Pro ($8/month for 1 managed domain).",
    ]),
  }),
  Object.freeze({
    type: "alias" as const,
    badge: "1-Hop Forwarder Only",
    summary:
      'Declared with { name: "hello", type: "alias", forwardTo: ["founder@example.com"] } for lightweight role redirection.',
    capabilities: Object.freeze([
      "Live Convex enforces full valid email addresses in forwardTo (1–10 entries, no self-forwarding) and expands strictly 1 hop into same-domain personal/shared boxes.",
      "Receive/forward-only: aliases never store hidden messages and cannot send mail, upload attachments, or own custom labels or inbox rules.",
    ]),
  }),
]);

export interface RoutingParityRow {
  readonly dimension: string;
  readonly declarativeConfig: string;
  readonly convexRuntime: string;
}

export const ROUTING_PARITY_MATRIX: readonly RoutingParityRow[] = Object.freeze(
  [
    Object.freeze({
      dimension: "Route lookup & fan-out",
      declarativeConfig:
        'RouteSchema maps local-parts to string | string[] (e.g. support -> ["susan", "sarah", "laura"]). getRouteRecipients() checks routes[mailbox], then routes["*"], then [mailbox].',
      convexRuntime:
        "resolveInboundTargetsHandler() has no routes map; it routes deduplicated to + cc + bcc (<= 50 recipients across <= 10 active domains) sequentially with idempotency.",
    }),
    Object.freeze({
      dimension: "Catch-all behavior",
      declarativeConfig:
        'Top-level catchAll?: string is validated on MailConfigSchema, but getRouteRecipients() reads routes["*"] only—pair both when using wildcard helper resolution.',
      convexRuntime:
        "Matches exact mailbox first; only if no exact mailbox exists does it look up domains.config.catchAllMailbox (and runs 1-hop expansion if catchAllMailbox is an alias).",
    }),
    Object.freeze({
      dimension: "Exact alias with 0 valid targets",
      declarativeConfig:
        "BoxSchema accepts any string array in forwardTo without domain or hop enforcement during Zod parsing.",
      convexRuntime:
        "If an exact alias exists with 0 deliverable same-domain personal/shared targets, inbound routing executes continue and does NOT fall back to catchAllMailbox.",
    }),
    Object.freeze({
      dimension: "Unmatched / noreply addresses",
      declarativeConfig:
        'noreply: ["bounce"] is a declarative repo convention; getRouteRecipients() literally returns ["bounce"] with no built-in SMTP bounce verb.',
      convexRuntime:
        'Never SMTP-bounces unmatched addresses—returns HTTP 200 { received: true, ingested: 0, reason: "no_matching_mailbox" } with 0 Resend Receiving API calls.',
    }),
  ]
);

export interface AttachmentStrategyRow {
  readonly strategy: string;
  readonly configMeaning: string;
  readonly convexRuntimeNote: string;
}

export const ATTACHMENT_STRATEGY_ROWS: readonly AttachmentStrategyRow[] =
  Object.freeze([
    Object.freeze({
      strategy: '"bounce" (Default)',
      configMeaning:
        "Declarative SMTP/config policy to reject attachments exceeding maxSize (default 10mb via parseSize()) using optional bounceMessage.",
      convexRuntimeNote:
        "Stored in domains.config.largeFileStrategy, but live Convex webhook ingestion does not branch on it or SMTP-bounce; oversized files stay metadata-only (exceeds_size_limit).",
    }),
    Object.freeze({
      strategy: '"store"',
      configMeaning:
        "Declarative policy to offload large files into the configured storageProvider (convex, s3, or uploadthing) instead of bouncing.",
      convexRuntimeNote:
        "Live Convex File Storage clamps every single file via clampEffectiveSingleAttachmentMax to <= 5 MB (10 MB message total, 10 stored files max of 25 scanned).",
    }),
    Object.freeze({
      strategy: '"byo"',
      configMeaning:
        "Declarative bring-your-own storage offload (paired with s3 or uploadthing in mail.config.ts on Free BYO or self-hosted deployments).",
      convexRuntimeNote:
        "Live Convex workspace downloads strictly through isolated Convex File Storage blobs (zero ctx.storage.getUrl public CDN URLs); Managed includes 1TB file bandwidth/mo.",
    }),
  ]);

export interface AttachmentRuntimeLimitCard {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export const ATTACHMENT_RUNTIME_LIMITS: readonly AttachmentRuntimeLimitCard[] =
  Object.freeze([
    Object.freeze({
      label: "Per-File & Per-Message Caps",
      value: "5 MB / file · 10 MB total",
      detail:
        "domains.config.maxAttachmentSize accepts up to 50 MB (default 10 MB), clamped by clampEffectiveSingleAttachmentMax() to <= 5 MB per stored blob and 10 MB total.",
    }),
    Object.freeze({
      label: "Inbound & Outbound Counts",
      value: "10 stored · 25 scanned · 25 pending*",
      detail:
        "Stores up to 10 inbound blobs (indices >= 10 of 25 scanned items record attachment_limit) and 10 outbound files. *25 pending/mailbox cap applies to outbound compose uploads only.",
    }),
    Object.freeze({
      label: "Active-Content & SSRF Defense",
      value: "55+ blocked exts · 512B magic scan",
      detail:
        "Blocks executables/scripts/HTML/SVG by extension, MIME allowlist, and leading-byte PE/ELF/Mach-O/#!/HTML/SVG probes. Inbound downloads enforce HTTPS-443 SSRF guards & streaming byte caps.",
    }),
    Object.freeze({
      label: "Hardened Auth-Scoped Downloads",
      value: "Zero public storage URLs",
      detail:
        "Never calls ctx.storage.getUrl. Downloads stream via /api/attachments/<messageId>/<index> with Content-Disposition: attachment, nosniff, CSP default-src 'none'; sandbox, and private, no-store.",
    }),
  ]);

export interface ProRuleCapabilityCard {
  readonly title: string;
  readonly badge: string;
  readonly bullets: readonly string[];
}

export const PRO_RULE_CAPABILITY_CARDS: readonly ProRuleCapabilityCard[] =
  Object.freeze([
    Object.freeze({
      title: "Spoofing-Safe, Zero-ReDoS Matcher",
      badge: "convex/lib/rules.ts",
      bullets: Object.freeze([
        "Pure case-insensitive substring checks only (zero user-supplied RegExp -> zero ReDoS); rules with 0 active conditions are rejected on write and never match.",
        "fromContains inspects normalized from.address ONLY (never display name); toContains checks each to[] and cc[] address individually without cross-recipient concatenation.",
        "matchMode supports all (AND) or any (OR) across fromContains, toContains, subjectContains (<= 200 chars), and hasAttachment (true even for metadata-only skipped files).",
      ]),
    }),
    Object.freeze({
      title: "Bounded Execution & Actions",
      badge: "<= 25 Rules · <= 10 Labels",
      bullets: Object.freeze([
        "Runs inside createInboundMessageHandler() strictly AFTER idempotency checks and ONLY when !isSpam, over enabled rules ordered by (priority asc, createdAt asc).",
        "Actions: applyLabelId (deduplicated, <= 10/message, TOCTOU-verified against mailboxId + domainId), archive, markRead, and star; stopProcessing halts remaining rules only on match.",
        "Custom labels allow <= 50/mailbox (1–40 chars, 8 WCAG-AA colors: indigo, blue, emerald, amber, rose, purple, cyan, zinc) and <= 20/message.",
      ]),
    }),
    Object.freeze({
      title: "Pro HMAC Gate & Downgrade-Safe Cleanup",
      badge: "5-Min Token · 5 Cleanup Ops",
      bullets: Object.freeze([
        "Hosted Web Mail writes (labels:create/rename/apply/bulkApply, rules:create/update/reorder, domains:resendSync/testEmail) require Pro ($8/mo) verified via 5-minute server-to-server HMAC-SHA256 tokens.",
        "5 cleanup operations stay strictly downgrade-safe without a Pro token: rules:disable (unidirectional enabled: false), rules:remove, labels:remove (auto-disabling 0-action rules), labels:removeFromMessage, and labels:bulkRemoveFromMessages.",
        "Free Forever ($0 BYO) supports unlimited routes & rules in config-as-code/BYO deployments; hosted Pro ($8/mo) covers 1 managed domain with unlimited mailboxes.",
      ]),
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Visible FAQ (1:1 Parity with FAQPage JSON-LD)                             */
/* -------------------------------------------------------------------------- */

export const SPAM_ROUTING_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "How do allowlist, blocklist, and OpenRouter AI spam thresholds interact in mail.config.ts?",
    answer:
      'In HustleMail\'s declarative mail.config.ts SpamConfigSchema, trusted allowlist matches bypass AI scoring, explicit blocklist matches quarantine mail as spam (even when provider is "none"), and remaining mail is scored by OpenRouter (default model meta-llama/llama-3.2-3b-instruct:free) against threshold (default 0.7, inclusive score >= threshold). Live Convex inbound ingestion enforces domains.config.spamThreshold (0..1) and upstream isSpam flags.',
  }),
  Object.freeze({
    question:
      "What is the difference between mail.config.ts routes and live Convex inbound mailbox routing?",
    answer:
      'In @hustlemail/config, getRouteRecipients() looks up exact keys in config.routes, falls back to config.routes["*"], and otherwise returns [mailbox] (ignoring top-level catchAll). In the live Convex Resend webhook pipeline (convex/lib/inbound.ts), active domains route deduplicated to/cc/bcc recipients by matching exact mailboxes first, falling back to domains.config.catchAllMailbox only when no exact mailbox exists, and expanding alias mailboxes strictly 1 hop into same-domain personal or shared mailboxes.',
  }),
  Object.freeze({
    question:
      "Why does a 6 MB or 14 MB attachment show exceeds_size_limit in live Convex even when mail.config.ts sets maxSize to 10mb?",
    answer:
      "AttachmentConfigSchema validates maxSize (default 10mb), largeFileStrategy (bounce, store, or byo), bounceMessage, and storageProvider (convex, s3, or uploadthing) as declarative config policy. In the live Convex File Storage runtime, clampEffectiveSingleAttachmentMax() enforces a strict 5 MB per-file and 10 MB per-message total cap (up to 10 stored blobs) so oversized files are preserved safely as metadata-only records with skippedReason: exceeds_size_limit rather than crashing isolates or bouncing the message.",
  }),
  Object.freeze({
    question:
      "Do Pro inbox automation rules run on spam messages or alias mailboxes?",
    answer:
      "No. Server-side inbox rules in convex/lib/rules.ts run strictly after idempotency checks and only when !isSpam, so quarantined spam never triggers labels, stars, or archiving. Alias mailboxes are receive/forward-only and cannot create or manage custom labels or inbox rules; only writable personal and shared mailboxes support up to 25 rules and 50 custom WCAG-AA labels each.",
  }),
  Object.freeze({
    question:
      "Can an attacker spoof a display name or craft a malicious regex to bypass or DoS inbox rules?",
    answer:
      "No. HustleMail's rule matcher uses pure case-insensitive substring matching with zero user-supplied regular expressions (preventing ReDoS). fromContains inspects normalized from.address exclusively (never the quoted display name), and toContains evaluates each recipient in to[] and cc[] individually so spoofed display names cannot trigger VIP rules.",
  }),
  Object.freeze({
    question:
      "What happens to my custom labels and inbox rules if I downgrade from Pro ($8/month)?",
    answer:
      "Creating, editing, or reordering hosted Web Mail labels and rules requires an active Pro ($8/month) plan verified by short-lived 5-minute server-to-server HMAC tokens. Five cleanup mutations remain permanently downgrade-safe without a Pro token: disabling rules (unidirectional enabled: false), deleting rules, deleting labels (which atomically clears referencing rules), removing a label from a message, and bulk-removing labels.",
  }),
]);
