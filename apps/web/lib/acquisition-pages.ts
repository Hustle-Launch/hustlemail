/**
 * Canonical, strictly allowlisted content catalog for `/compare`, `/compare/[slug]`,
 * `/use-cases`, and `/use-cases/[slug]`.
 *
 * Grounding invariants:
 * - 100% grounded in verified code and settled pricing in `origin/main`.
 * - Zero fabricated competitor pricing or feature tables.
 * - Zero invented testimonials, logos, or customer counts.
 * - Zero internal revenue metrics or excluded client names.
 * - Lookup helpers use `Map.get` so prototype keys (`__proto__`, `constructor`, `toString`)
 *   strictly return `undefined`.
 * @module lib/acquisition-pages
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { EstimatorPresetId } from "@/lib/mailbox-estimator";
import {
  COMPARE_SLUGS,
  USE_CASE_SLUGS,
  type CompareSlug,
  type UseCaseSlug,
} from "@/lib/acquisition-slugs";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

const FREE_TIER = getPricingTier("free");
const PRO_TIER = getPricingTier("pro");
const MANAGED_TIER = getPricingTier("managed");
const SELF_HOSTED_TIER = getPricingTier("self-hosted");

export { COMPARE_SLUGS, USE_CASE_SLUGS };
export type { CompareSlug, UseCaseSlug };

export interface ComparisonMatrixRow {
  readonly dimension: string;
  readonly leftLabel: string;
  readonly rightLabel: string;
}

export interface CapabilityHighlight {
  readonly title: string;
  readonly detail: string;
}

export interface PageActionLink {
  readonly label: string;
  readonly href: string;
  readonly external?: boolean;
}

export interface RelatedGuideLink {
  readonly title: string;
  readonly description: string;
  readonly href: string;
}

export interface AcquisitionPageContent {
  readonly kind: "compare" | "use-cases";
  readonly slug: CompareSlug | UseCaseSlug;
  readonly defaultEstimatorPreset: EstimatorPresetId;
  readonly eyebrow: string;
  readonly title: string;
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly summary: string;
  readonly cardTag: string;
  readonly ogSubtitle: string;
  readonly ogBadges: readonly [string, string, string];
  readonly primaryCta: PageActionLink;
  readonly secondaryCta: PageActionLink;
  readonly comparisonHeading: string;
  readonly leftColumnTitle: string;
  readonly rightColumnTitle: string;
  readonly comparisonRows: readonly ComparisonMatrixRow[];
  readonly capabilitiesHeading: string;
  readonly capabilities: readonly CapabilityHighlight[];
  readonly codeBlock?: {
    readonly filename: string;
    readonly caption: string;
    readonly code: string;
  };
  readonly disclaimerNote?: string;
  readonly faqs: readonly FaqEntry[];
  readonly relatedLinks: readonly RelatedGuideLink[];
}

export const COMPARE_HUB_META = {
  title: "Compare HustleMail Architectures & Pricing Models",
  metaTitle: "Compare HustleMail",
  description:
    "Compare flat-rate vs per-seat email, Zoho Mail, Fastmail, Forward Email, ImprovMX, Cloudflare Email Routing, Gmail aliases & mail.config.ts.",
  eyebrow: "Architecture & Pricing Comparisons",
  summary:
    "Objective architectural breakdowns grounded in HustleMail's open-source codebase and published pricing: Free Forever ($0 BYO keys), Pro ($8/month for 1 managed domain with unlimited mailboxes), Managed ($80/domain/month), and MIT Self-Hosted OSS.",
} as const;

export const COMPARE_HUB_FAQS: readonly FaqEntry[] = Object.freeze([
  {
    question: "Why does HustleMail price by domain instead of per mailbox seat?",
    answer:
      "Role addresses like support@, billing@, hello@, and security@ are basic operational hygiene, not extra human seats. HustleMail includes unlimited mailboxes, routes, and rules on Free Forever ($0 BYO keys) and Pro ($8/month for 1 managed domain) so teams never ration addresses.",
  },
  {
    question:
      "Can I start on Free Forever with my own API keys and upgrade to Pro later?",
    answer:
      "Yes. Free Forever ($0/mo) supports unlimited mailboxes, domains, routes, and rules using your own Resend, OpenRouter, Convex, and Uploadthing accounts. Whenever you want managed Convex, managed SMTP ingress, Web Mail, spam AI, and Resend outbound for 1 domain, you can upgrade to Pro ($8/month).",
  },
  {
    question: "How is HustleMail's mail configuration managed in code?",
    answer:
      "HustleMail models domains, mailboxes (boxes), routing patterns, spam thresholds, attachment rules, and outbound settings in mail.config.ts validated by @hustlemail/config Zod schemas and scripts/validate-mail-config.ts.",
  },
]);

export const USE_CASES_HUB_META = {
  title: "HustleMail Use Cases for Founders, Developers & Agencies",
  metaTitle: "Use Cases",
  description:
    "See how founders, AI agents, micro-acquisitions, OSS maintainers, e-commerce, consultants, developers, SaaS teams, support & agencies run email.",
  eyebrow: "Buyer-Intent Guides",
  summary:
    "Practical deployment patterns built on verified HustleMail capabilities—from Day 1 founder role inboxes and multi-client advisory practices to unified SaaS domains, support/ops routing, multi-brand portfolios, and white-glove agency operations.",
} as const;

export const USE_CASES_HUB_FAQS: readonly FaqEntry[] = Object.freeze([
  {
    question: "How many mailboxes can a founder or team create on one domain?",
    answer:
      "Unlimited. Both Free Forever ($0 BYO keys) and Pro ($8/month for 1 managed domain) include unlimited mailboxes, routes, and rules so you can spin up personal seats and shared role addresses without per-seat fees.",
  },
  {
    question: "Does HustleMail include a webmail client today, and what about IMAP?",
    answer:
      "Yes—HustleMail ships a real-time Convex-backed webmail client with keyboard shortcuts, custom labels, inbox rules (Pro), draft auto-save, and outbound retry controls. IMAP proxy support for desktop clients is planned for Phase 2.",
  },
  {
    question: "Which tier fits an agency running multiple client domains?",
    answer:
      "Agencies wanting white-glove migration, DNS configuration assistance, mail.config.ts review, 1TB monthly file bandwidth, and priority Slack support choose Managed ($80/domain/month). Teams operating their own provider keys can also run unlimited domains on Free Forever ($0/mo) or MIT Self-Hosted OSS.",
  },
]);

export const COMPARE_PAGES: readonly AcquisitionPageContent[] = Object.freeze([
  {
    kind: "compare",
    slug: "flat-rate-vs-per-seat-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Pricing Model Comparison",
    title: "Flat-Rate Per-Domain Email vs Per-Seat Mailbox Pricing",
    metaTitle: "Flat-Rate vs Per-Seat Email Pricing",
    metaDescription:
      "See why HustleMail's flat $8/month Pro plan (1 managed domain, unlimited mailboxes) or $0 BYO Free Forever eliminates per-seat mailbox inflation.",
    summary:
      "Per-seat email billing turns routine operational addresses—support@, billing@, security@, sales@, and contractor seats—into recurring monthly line items. HustleMail decouples inbox count from your bill with unlimited mailboxes, routes, and rules on every tier.",
    cardTag: "Pricing Model",
    ogSubtitle:
      "Flat $8/mo Pro (1 managed domain, unlimited mailboxes) or $0 BYO Free Forever eliminates per-seat mailbox inflation.",
    ogBadges: ["$0 BYO · $8/mo Pro", "Unlimited Mailboxes", "Zero Seat Fees"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading: "Flat-rate domain model vs per-seat mailbox billing",
    leftColumnTitle: "HustleMail Flat-Rate Model",
    rightColumnTitle: "Traditional Per-Seat Billing",
    comparisonRows: [
      {
        dimension: "Adding role inboxes (support@, billing@, hello@)",
        leftLabel:
          "$0 incremental cost — unlimited mailboxes, routes, and rules included on Free Forever ($0 BYO) and Pro ($8/month for 1 managed domain).",
        rightLabel:
          "Each dedicated mailbox seat adds another recurring monthly fee, pushing teams into brittle forwarding workarounds.",
      },
      {
        dimension: "Team growth on a single custom domain",
        leftLabel:
          "Predictable $8/month flat on Pro regardless of whether your domain has 5 mailboxes or 50.",
        rightLabel:
          "Monthly invoice scales linearly with headcount, contractors, and seasonal support hires.",
      },
      {
        dimension: "Testing a new product or side project",
        leftLabel:
          "Start at $0/mo on Free Forever (BYO Resend, OpenRouter, Convex, Uploadthing) with unlimited domains and mailboxes.",
        rightLabel:
          "Requires paid seat commitments from day one just to look like a real company.",
      },
      {
        dimension: "Multi-domain white-glove operations",
        leftLabel:
          "Managed tier ($80/domain/month) includes unlimited mailboxes per domain, 1TB file bandwidth/mo, migration & DNS help, and priority Slack support.",
        rightLabel:
          "Combines per-seat fees across every tenant with separate admin consoles and support add-ons.",
      },
    ],
    capabilitiesHeading: "What is included without per-mailbox upcharges",
    capabilities: [
      {
        title: "Unlimited personal, shared, and alias boxes",
        detail:
          "Define personal, shared, and forwarding alias boxes in mail.config.ts or the dashboard without hitting a seat meter.",
      },
      {
        title: "Real-time Convex webmail with keyboard triage",
        detail:
          "Built-in webmail client with single-key shortcuts (j/k, e, l, s, r, u, #, c), two-key go-to chords (g i, g s, g l), full-text search (/), and command menu (⌘K).",
      },
      {
        title: "Custom labels, inbox rules & draft recovery",
        detail:
          "Organize mail with up to 50 custom WCAG-AA labels per mailbox, up to 25 Pro inbox automation rules per mailbox, and debounced draft auto-save with offline local recovery (strictly excluding BCC from browser storage).",
      },
      {
        title: "Transparent outbound & roadmap boundaries",
        detail:
          "Pro routes outbound through Resend's shared IP pool; Managed ($80/domain/month) adds white-glove migration/DNS assistance while IMAP proxy and dedicated IP warming are clearly tracked on the Phase 2 roadmap.",
      },
    ],
    disclaimerNote:
      "Pro tier ($8/month) includes 1 managed domain and routes outbound via Resend's shared IP pool. Need multiple managed domains? Compare Managed ($80/domain/month) or Free Forever ($0 BYO keys) in the interactive estimator.",
    faqs: [
      {
        question: "Does HustleMail Pro really allow unlimited mailboxes for $8/month?",
        answer:
          "Yes. HustleMail Pro is $8/month for 1 managed domain and includes unlimited mailboxes, routes, and rules alongside managed Convex, managed SMTP ingress, Web Mail, managed spam AI, and managed Resend outbound.",
      },
      {
        question: "What happens if I need more than one managed domain?",
        answer:
          "Pro includes 1 managed domain. For multiple managed domains with white-glove onboarding, migration and DNS assistance, 1TB monthly file bandwidth, and priority Slack support, choose Managed ($80/domain/month)—or run unlimited domains at $0 platform cost on Free Forever with your own API keys.",
      },
      {
        question: "How can I compare HustleMail against what I pay per mailbox today?",
        answer:
          "Use the interactive Unlimited-Mailbox Estimator on /pricing to enter your domain count, total mailboxes and role aliases, and your own current per-mailbox rate for an instant side-by-side calculation.",
      },
    ],
    relatedLinks: [
      {
        title: "Interactive Cost & Plan Estimator",
        description:
          "Plug in your domains, mailboxes, and current per-mailbox rate to model Free Forever, Pro, and Managed.",
        href: "/pricing#estimator",
      },
      {
        title: "BYO Keys vs Managed Pro",
        description:
          "Compare Free Forever ($0 BYO) vs Pro ($8/month) vs Managed ($80/domain/month) vs MIT Self-Hosted.",
        href: "/compare/byo-keys-vs-managed-pro",
      },
      {
        title: "Founder & Indie Team Mailboxes",
        description:
          "How small teams run founder@, support@, and billing@ under one custom domain without per-seat taxes.",
        href: "/use-cases/founder-and-indie-team-mailboxes",
      },
    ],
  },
  {
    kind: "compare",
    slug: "config-as-code-vs-admin-console-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Workflow Comparison",
    title: "Config-as-Code Email vs Click-Driven Admin Consoles",
    metaTitle: "Config-as-Code vs Admin Console Email",
    metaDescription:
      "Compare version-controlled mail.config.ts validated by Zod and git history against click-driven email admin consoles.",
    summary:
      "Traditional mail administration lives behind nested web forms with no pull-request review, no schema validation, and no rollback history. HustleMail treats mailboxes and routing as typed TypeScript configuration checked right alongside your application code.",
    cardTag: "Developer Workflow",
    ogSubtitle:
      "Version-controlled mail.config.ts validated by @hustlemail/config Zod schemas and git diffs vs manual admin clicks.",
    ogBadges: ["mail.config.ts + Zod", "SHA-256 Validation", "MIT Open Source"],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: { label: "Inspect Live Demo", href: "/demo" },
    comparisonHeading: "Version-controlled mail.config.ts vs manual admin clicks",
    leftColumnTitle: "HustleMail Config-as-Code",
    rightColumnTitle: "Click-Driven Admin Consoles",
    comparisonRows: [
      {
        dimension: "Mailbox & route definitions",
        leftLabel:
          "Declared in mail.config.ts using defineMailConfig() from @hustlemail/config with Zod validation for boxes, routes, catch-all, spam thresholds, attachments, and outbound settings.",
        rightLabel:
          "Scattered across tenant menus, alias modals, and forwarding panels with easy drift between environments.",
      },
      {
        dimension: "Pre-deploy validation & change review",
        leftLabel:
          "Validate locally or in your workflow via bun run config:validate (scripts/validate-mail-config.ts), printing verified domain, box count, and SHA-256 config hash.",
        rightLabel:
          "Edits apply immediately in production dashboards without diff review or deterministic rollback.",
      },
      {
        dimension: "DNS & custom-domain sending safeguards",
        leftLabel:
          "Explicit per-domain MX, SPF, DKIM selector/key, DMARC guidance, and Resend custom-domain sync with fail-closed sending gates and safe fallback (noreply@mail.hustlelaunch.com + Reply-To) until verified.",
        rightLabel:
          "Silent delivery failures or partial DNS states that are hard to diagnose until customers report bounces.",
      },
      {
        dimension: "Verification & operational visibility",
        leftLabel:
          "Self-only test email delivery check, one-time Resend-verified transition banner, outbound queue with HMAC-signed idempotent retry, and owner-only 4-stage activation funnel on /dashboard/analytics.",
        rightLabel:
          "Manual test emails across external accounts and opaque relay status logs.",
      },
    ],
    capabilitiesHeading: "Verified engineering safeguards built into HustleMail",
    capabilities: [
      {
        title: "Strict Zod schema via @hustlemail/config",
        detail:
          "parseMailConfig() and validateMailConfig() validate domains, personal/shared/alias boxes, catch-all routes, OpenRouter spam thresholds, attachment size/storage rules, and Resend outbound config before deployment.",
      },
      {
        title: "Fail-closed Resend & DNS readiness checks",
        detail:
          "Custom-domain From sending unlocks only when core MX/SPF/DKIM pass AND Resend verifies the domain—preventing misconfigured sends while surfacing exact next actions in Compose and Settings.",
      },
      {
        title: "Reliable draft auto-save & outbound retry",
        detail:
          "Compose auto-saves drafts to Convex with sanitized localStorage backup/conflict reconciliation (excluding BCC) and pairs outbound delivery with HMAC-signed retry tokens plus suppression-list protection.",
      },
      {
        title: "MIT open-source transparency",
        detail:
          "Inspect the web app, @hustlemail/config schema package, CLI tooling, and validation scripts directly on GitHub—and self-host anytime without lock-in.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts",
      caption:
        "Validated by `bun run config:validate` (`scripts/validate-mail-config.ts`) using `@hustlemail/config`.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "yourcompany.com",
  boxes: ["founder", "support", "billing", "noreply"],
  routes: {
    support: ["founder"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    threshold: 0.7,
  },
  outbound: {
    provider: "resend",
  },
});`,
    },
    faqs: [
      {
        question: "How do I validate mail.config.ts before pushing changes?",
        answer:
          "Run `bun run config:validate`, which executes scripts/validate-mail-config.ts against @hustlemail/config's Zod schema (MailConfigSchema) and outputs the validated domain, box count, and SHA-256 config hash.",
      },
      {
        question: "Do I still get a web UI for day-to-day inbox work and DNS checks?",
        answer:
          "Yes. HustleMail combines config-as-code with a real-time Web Mail client (threading, labels, Pro inbox rules, keyboard shortcuts, draft auto-save) and a dashboard for DNS/DKIM checks, Resend sync, self-only test emails, and activation funnel tracking.",
      },
      {
        question: "What prevents broken outbound sends while DNS is still propagating?",
        answer:
          "HustleMail enforces fail-closed domain checks in Compose and the outbound relay: sending stays blocked until core MX/SPF/DKIM verify, and uses a clear platform fallback sender (with your custom Reply-To) until Resend confirms custom-domain verification.",
      },
    ],
    relatedLinks: [
      {
        title: "Developer Email Infrastructure as Code",
        description:
          "Deep dive into @hustlemail/config schemas, validation hashes, Resend sync, and open-source self-hosting.",
        href: "/use-cases/developer-email-infrastructure-as-code",
      },
      {
        title: "mail.config.ts Docs & Interactive Playground",
        description:
          "Read the full @hustlemail/config Zod schema reference and test live route resolution on example.com.",
        href: "/docs#playground",
      },
      {
        title: "BYO Keys vs Managed Pro",
        description:
          "Choose between Free Forever ($0 BYO), Pro ($8/month), Managed ($80/domain/month), or Self-Hosted OSS.",
        href: "/compare/byo-keys-vs-managed-pro",
      },
    ],
  },
  {
    kind: "compare",
    slug: "byo-keys-vs-managed-pro",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Tier Decision Guide",
    title: "Free Forever (BYO Keys) vs Pro ($8/mo) vs Managed ($80/domain/mo)",
    metaTitle: "BYO Keys vs Managed Pro & White-Glove Tiers",
    metaDescription:
      "Compare HustleMail Free Forever ($0 BYO keys), Pro ($8/month managed domain), Managed ($80/domain/month), and Free Self-Hosted OSS.",
    summary:
      "Every HustleMail tier gives you unlimited mailboxes, routes, and rules. The difference is strictly who owns and operates the underlying infrastructure keys, hosting, and onboarding support.",
    cardTag: "Tier Breakdown",
    ogSubtitle:
      "Compare Free Forever ($0 BYO keys), Pro ($8/mo managed domain), Managed ($80/domain/mo), and MIT Self-Hosted OSS.",
    ogBadges: ["$0 Free BYO", "$8/mo Pro (1 Domain)", "$80/domain Managed"],
    primaryCta: { label: "Upgrade to Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    comparisonHeading: "Free Forever (BYO Keys) vs Pro Managed Infrastructure",
    leftColumnTitle: "Free Forever ($0/mo — BYO Keys)",
    rightColumnTitle: "Pro ($8/month — 1 Managed Domain)",
    comparisonRows: [
      {
        dimension: "HustleMail platform price",
        leftLabel: "$0/mo — forever (pay your own API providers directly).",
        rightLabel: "$8/month flat for 1 managed domain.",
      },
      {
        dimension: "Mailboxes, domains, routes & rules",
        leftLabel: "Unlimited mailboxes, unlimited domains, unlimited routes & rules.",
        rightLabel: "1 managed domain included; unlimited mailboxes, routes & rules.",
      },
      {
        dimension: "Infrastructure dependencies",
        leftLabel:
          "You supply API keys for Resend (outbound), OpenRouter (spam AI), Convex (backend), and Uploadthing (files).",
        rightLabel:
          "Managed Convex instance, managed SMTP ingress & Web Mail, managed spam AI, and managed Resend outbound (shared IP pool †).",
      },
      {
        dimension: "Support & operational upgrade path",
        leftLabel:
          "Community support—or fork/self-host full MIT source code anywhere on the Free Self-Hosted tier.",
        rightLabel:
          "Email support—plus Managed ($80/domain/month) when you want white-glove migration, DNS assistance, mail.config.ts review, 1TB file bandwidth/mo, and priority Slack support.",
      },
    ],
    capabilitiesHeading: "How to pick the right HustleMail tier today",
    capabilities: [
      {
        title: "Choose Free Forever ($0/mo) if you already hold provider accounts",
        detail:
          "Ideal for developers running multiple side projects who want $0 HustleMail fees and direct billing control over Resend, OpenRouter, Convex, and Uploadthing.",
      },
      {
        title: "Choose Pro ($8/month) for fastest single-domain launch",
        detail:
          "Skip wiring four external vendor accounts—get 1 managed domain with unlimited mailboxes, managed outbound, managed spam AI, Pro inbox rules, and email support for one flat $8/month bill.",
      },
      {
        title: "Choose Managed ($80/domain/month) for white-glove client operations",
        detail:
          "Built for agencies and teams that want migration & DNS configuration assistance, mail.config.ts reviews, 1TB file bandwidth/month, and priority Slack support (dedicated SMTP/IMAP and dedicated IP warming are on the roadmap).",
      },
      {
        title: "Choose Self-Hosted (Free OSS) for full infrastructure sovereignty",
        detail:
          "Clone the MIT-licensed repository and deploy Convex, SMTP ingress on a persistent host, and the Next.js Web Mail app on your own cloud.",
      },
    ],
    disclaimerNote:
      "† Pro tier outbound uses Resend's shared IP pool with no inbox-placement guarantee. Managed tier dedicated IP warming and IMAP proxy support are on the Phase 2 roadmap.",
    faqs: [
      {
        question: "What API keys do I need for Free Forever ($0/mo)?",
        answer:
          "Free Forever uses your own keys for Resend (outbound email sending), OpenRouter (AI spam filtering), Convex (real-time backend), and Uploadthing (large file storage). HustleMail charges $0/mo.",
      },
      {
        question: "What does Pro ($8/month) manage for me automatically?",
        answer:
          "Pro includes 1 managed domain with unlimited mailboxes, routes, and rules, plus a managed Convex instance, managed SMTP ingress and Web Mail, managed spam AI, managed Resend outbound (shared IP pool), and email support.",
      },
      {
        question: "When should I contact HustleMail for the Managed ($80/domain/month) tier?",
        answer:
          "Reach out for Managed when you operate multiple business-critical or client domains and want white-glove migration and DNS assistance, mail.config.ts reviews, 1TB monthly file bandwidth, and priority Slack support.",
      },
    ],
    relatedLinks: [
      {
        title: "Model Your Scenario in the Estimator",
        description:
          "Toggle between Managed hosting and Free Forever (BYO Keys) across 1–20 domains and 1–100 mailboxes.",
        href: "/pricing#estimator",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Provider playbooks for Cloudflare, Route 53, Namecheap, and Vercel DNS plus RFC 1035 255-char DKIM splitting.",
        href: "/docs/dns",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Compare OpenRouter spam thresholds, allowlist/blocklist precedence, attachment limits, and Pro automation rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "unlimited-mailboxes-vs-shared-aliases",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Mailbox Architecture",
    title: "Unlimited Mailboxes vs Shared Forwarding Aliases",
    metaTitle: "Unlimited Mailboxes vs Shared Aliases",
    metaDescription:
      "Compare dedicated personal and shared mailboxes in HustleMail against forwarding aliases used to work around per-seat mailbox billing.",
    summary:
      "Per-seat billing pushes teams into forwarding aliases for support@, billing@, and sales@—stripping away dedicated threads, custom-domain replies, drafts, labels, and rules. HustleMail lets you define personal, shared, and alias boxes freely in mail.config.ts without paying per seat.",
    cardTag: "Mailbox Model",
    ogSubtitle:
      "Real personal and shared mailboxes with drafts, labels, and verified sending vs forwarding-only aliases.",
    ogBadges: ["Personal & Shared", "Unlimited Boxes", "$0 BYO · $8/mo Pro"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Try DNS Pre-Flight", href: "/demo#dns-checklist" },
    comparisonHeading: "Dedicated unlimited mailboxes vs forwarding-only aliases",
    leftColumnTitle: "HustleMail Unlimited Mailboxes",
    rightColumnTitle: "Forwarding-Only Alias Workarounds",
    comparisonRows: [
      {
        dimension: "Box types in mail.config.ts",
        leftLabel:
          "Explicitly declare personal, shared, and forwarding alias boxes in @hustlemail/config—use real writable mailboxes whenever a role needs full inbox workflows.",
        rightLabel:
          "Relies on receive-only forwarding rules into personal inboxes to avoid adding another paid mailbox seat.",
      },
      {
        dimension: "Sending, drafts & attachments",
        leftLabel:
          "Personal and shared mailboxes can compose, reply from verified @customdomain (Resend), save drafts with sanitized offline backup (excluding BCC), and upload attachments; alias boxes stay strictly receive/forward-only.",
        rightLabel:
          "Forwarding aliases cannot maintain independent drafts, sent history, or clean team replies without manual From-address hacks.",
      },
      {
        dimension: "Organization, labels & automation",
        leftLabel:
          "Each personal or shared mailbox supports real-time Convex Web Mail, keyboard triage, up to 50 Pro WCAG-AA custom labels, and up to 25 Pro inbox automation rules.",
        rightLabel:
          "Forwarded messages collide with personal mail, forcing every teammate to duplicate fragile client filters.",
      },
      {
        dimension: "Cost as role addresses expand",
        leftLabel:
          "Flat $0/mo (Free Forever BYO) or $8/month on Pro (1 managed domain) regardless of how many personal, shared, or alias boxes you add.",
        rightLabel:
          "Upgrading aliases to real team mailboxes multiplies monthly per-seat invoices immediately.",
      },
    ],
    capabilitiesHeading: "Why real mailboxes beat alias workarounds in HustleMail",
    capabilities: [
      {
        title: "Clean RBAC across personal, shared & alias boxes",
        detail:
          "HustleMail enforces strict role boundaries: personal and shared mailboxes support full sending, attachments, drafts, and Pro labels/rules, while forwarding aliases remain lightweight receive-only forwarders.",
      },
      {
        title: "Unified real-time Web Mail per mailbox",
        detail:
          "Switch cleanly between founder@, support@, and billing@ inside the Convex-backed Web Mail client with live updates, threading, search (/), and keyboard triage.",
      },
      {
        title: "Verified custom-domain replies with fail-closed checks",
        detail:
          "Compose surfaces exact sender status—blocking sends while MX/SPF/DKIM are pending and using safe platform fallback (with custom Reply-To) until Resend verifies your domain.",
      },
      {
        title: "Zero seat penalty for separating concerns",
        detail:
          "Create dedicated shared mailboxes for support, billing, security, and partnerships under Pro ($8/month for 1 managed domain) or Free Forever ($0 BYO keys).",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Personal, Shared & Alias Boxes",
      caption:
        "Validated by `@hustlemail/config` (`BoxSchema` supports string shorthand or typed `personal`, `shared`, and `alias` objects).",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["founder", "support"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Forwarding alias boxes are receive/forward-only by design; create a personal or shared mailbox when you need outbound sending, drafts, attachments, or Pro custom labels and inbox rules.",
    faqs: [
      {
        question: "What is the difference between a shared mailbox and an alias box in HustleMail?",
        answer:
          "A shared mailbox is a full writable inbox that supports real-time Web Mail, drafts, attachments, Pro custom labels and rules, and verified outbound sending. An alias box is strictly receive/forward-only and forwards incoming mail to target addresses.",
      },
      {
        question: "Do extra shared mailboxes cost more on HustleMail Pro?",
        answer:
          "No. HustleMail Pro is $8/month flat for 1 managed domain with unlimited personal, shared, and alias boxes—and Free Forever ($0/mo BYO keys) includes unlimited domains and boxes.",
      },
      {
        question: "Can I mix personal, shared, and alias boxes in one mail.config.ts file?",
        answer:
          "Yes. @hustlemail/config's BoxSchema accepts simple string box names (defaulting to personal) alongside typed objects with type: 'personal' | 'shared' | 'alias' and optional forwardTo recipients.",
      },
    ],
    relatedLinks: [
      {
        title: "Flat-Rate vs Per-Seat Email Pricing",
        description:
          "See why domain-level pricing eliminates the pressure to rely on forwarding workarounds.",
        href: "/compare/flat-rate-vs-per-seat-email",
      },
      {
        title: "Support & Ops Inbox Routing",
        description:
          "How teams route support@, billing@, and security@ with shared boxes, labels, and Pro rules.",
        href: "/use-cases/support-and-ops-inbox-routing",
      },
      {
        title: "Interactive Cost & Plan Estimator",
        description:
          "Model your exact domain and mailbox count across Free Forever, Pro, and Managed.",
        href: "/pricing#estimator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "custom-domain-catch-all-vs-routed-inboxes",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Inbound Routing Model",
    title: "Custom-Domain Catch-All vs Typed Routed Inboxes",
    metaTitle: "Catch-All vs Typed Routed Inboxes",
    metaDescription:
      "Compare single-bucket catch-all email forwarding against HustleMail's typed mail.config.ts routes, explicit '*' fallback, OpenRouter spam AI, and Resend outbound.",
    summary:
      "A bare catch-all dumps every typo, bot probe, billing alert, and customer reply into one noisy personal inbox. HustleMail pairs explicit per-address routes in mail.config.ts with a controlled '*' catch-all fallback, persistent SMTP ingress, OpenRouter spam filtering, and Convex real-time storage.",
    cardTag: "Inbound Routing",
    ogSubtitle:
      "Typed mail.config.ts routes + explicit '*' fallback, persistent SMTP ingress, OpenRouter spam AI & Resend outbound.",
    ogBadges: ["Typed Routes + '*'", "OpenRouter Spam AI", "Persistent SMTP"],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: { label: "Inspect Live Demo", href: "/demo" },
    comparisonHeading: "Typed mail.config.ts routing vs unmanaged catch-all",
    leftColumnTitle: "HustleMail Routed Inboxes + Controlled '*'",
    rightColumnTitle: "Bare Single-Bucket Catch-All",
    comparisonRows: [
      {
        dimension: "Address routing precision",
        leftLabel:
          "Define exact mailbox keys in mail.config.ts routes (for example support@, billing@, sales@) resolved deterministically by getRouteRecipients(), with an explicit '*' catch-all fallback only for unmatched addresses.",
        rightLabel:
          "Sends every incoming address—customers, automated notifications, and random dictionary guesses—into one unsegregated stream.",
      },
      {
        dimension: "Inbound transport & storage pipeline",
        leftLabel:
          "Persistent Node.js TCP SMTP ingress (deployed on Fly.io, VPS, or Docker—never serverless/edge functions) validates recipients, runs spam evaluation, and writes directly to Convex real-time storage.",
        rightLabel:
          "External forwarding hops can break SPF/DMARC alignment and bury delivery diagnostics across multiple mail providers.",
      },
      {
        dimension: "Spam defense on catch-all traffic",
        leftLabel:
          "Two-stage spam pipeline combines fast blocklist/allowlist checks with configurable OpenRouter AI spam scoring (provider: 'openrouter' | 'none', threshold 0–1).",
        rightLabel:
          "Exposes your primary inbox directly to catch-all spam spikes with little per-domain threshold control.",
      },
      {
        dimension: "Outbound reply continuity",
        leftLabel:
          "Reply natively from verified custom-domain mailboxes via Resend with DNS/DKIM checks, suppression protection, and HMAC-signed outbound retries.",
        rightLabel:
          "Replying from a forwarded catch-all often leaks a personal email address or fails SPF/DKIM alignment.",
      },
    ],
    capabilitiesHeading: "How HustleMail keeps catch-all useful without inbox chaos",
    capabilities: [
      {
        title: "Deterministic route lookup with '*' fallback",
        detail:
          "@hustlemail/config's getRouteRecipients() resolves exact mailbox keys first and falls back to routes['*'] (or catchAllMailbox in domain settings) only when no explicit route matches.",
      },
      {
        title: "Persistent TCP SMTP ingress + real-time Convex sync",
        detail:
          "Inbound port-25 SMTP runs on persistent hosts (managed on Pro/Managed, or Fly.io/VPS/Docker when self-hosted—not Cloudflare Workers or Lambda) and syncs instantly into Web Mail via Convex.",
      },
      {
        title: "Configurable AI spam scoring & allowlist/blocklist",
        detail:
          "Tune spam.threshold, allowlist, and blocklist per domain in mail.config.ts using OpenRouter (or disable with provider: 'none') so catch-all traffic stays clean.",
      },
      {
        title: "DNS provider flexibility & fail-closed sending",
        detail:
          "Configure MX, SPF, DKIM, and DMARC in Cloudflare DNS, Namecheap, Vercel DNS, Route 53, DNSimple, or GoDaddy, then verify live in Dashboard Settings before sending.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Explicit Routes + Catch-All Fallback",
      caption:
        "Exact routes match first via `getRouteRecipients()`; unmatched local parts fall back cleanly to `routes['*']`.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "triage", type: "shared" },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing"],
    "*": ["triage"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Inbound SMTP requires a persistent TCP server with port 25 and static IP (included on Pro $8/mo and Managed $80/domain/mo, or self-hosted on Fly.io/VPS/Docker; serverless platforms like Cloudflare Workers or AWS Lambda cannot run port-25 SMTP).",
    faqs: [
      {
        question: "How does HustleMail resolve explicit routes versus a catch-all?",
        answer:
          "In @hustlemail/config, getRouteRecipients() looks up the exact mailbox key in routes first; if no explicit key matches, it checks routes['*'] as the catch-all fallback, and otherwise delivers directly to the named mailbox.",
      },
      {
        question: "Can I use Cloudflare DNS with HustleMail?",
        answer:
          "Yes. Cloudflare DNS, Namecheap, Vercel DNS, Route 53, DNSimple, and GoDaddy all work for publishing HustleMail's MX, SPF, DKIM, DMARC, and optional app CNAME records. Inbound SMTP itself runs on persistent TCP hosts (not Cloudflare Workers).",
      },
      {
        question: "How does HustleMail prevent catch-all spam from flooding my inbox?",
        answer:
          "Incoming mail passes through a two-stage spam evaluation pipeline combining blocklist/allowlist matching with configurable OpenRouter AI spam scoring (threshold 0–1) before messages land in Web Mail.",
      },
    ],
    relatedLinks: [
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Review mail.config.ts schema validation, SHA-256 hashes, and git-tracked routing changes.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through MX, SPF, DKIM, DMARC, and Resend setup steps with an illustrative example.com config.",
        href: "/demo#dns-checklist",
      },
      {
        title: "Support & Ops Inbox Routing",
        description:
          "See how operations teams pair routed inboxes with Pro custom labels and inbox rules.",
        href: "/use-cases/support-and-ops-inbox-routing",
      },
    ],
  },
  {
    kind: "compare",
    slug: "self-hosted-oss-vs-managed-pro-email",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Self-Hosted vs Managed",
    title: "Self-Hosted MIT OSS vs Managed Pro ($8/mo) Email",
    metaTitle: "Self-Hosted OSS vs Managed Pro Email",
    metaDescription:
      "Compare Self-Hosted MIT OSS, Free Forever ($0 BYO), Pro ($8/mo managed domain), and Managed ($80/domain/mo) across ops TCO, DKIM custody, CLI, and security.",
    summary:
      "HustleMail publishes its full MIT-licensed codebase so engineering teams never face lock-in. Compare running your own Next.js, Convex, Clerk, Resend, and RSA-2048 DKIM stack against Free Forever ($0 BYO), Pro ($8/month for 1 managed domain), and Managed ($80/domain/month).",
    cardTag: "Self-Hosted vs Pro",
    ogSubtitle:
      "Compare MIT Self-Hosted ops TCO, Free Forever ($0 BYO), Pro ($8/mo), and Managed ($80/domain/mo).",
    ogBadges: ["MIT Self-Hosted", "$0 BYO · $8/mo Pro", "$80/domain Managed"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Compare All Plans", href: "/pricing" },
    comparisonHeading:
      "Self-Hosted MIT OSS vs Free BYO, Pro ($8/mo) & Managed ($80/domain/mo)",
    leftColumnTitle: "Self-Hosted MIT OSS / Free Forever ($0 BYO)",
    rightColumnTitle: "Pro ($8/mo) & Managed ($80/domain/mo)",
    comparisonRows: [
      {
        dimension: "Hosting & runtime operations",
        leftLabel:
          "Self-Hosted OSS runs your own apps/web (Vercel or Node/Bun), Convex backend + HTTP webhooks (POST /webhooks/resend), Clerk JWT/Svix webhooks, and Resend account. Free Forever ($0 BYO) hosts the app UI while you bring your own provider keys.",
        rightLabel:
          "Pro ($8/month for 1 managed domain) includes managed Convex, managed Web Mail, managed spam AI, and managed Resend outbound (shared IP pool). Managed ($80/domain/month) adds white-glove migration, DNS setup, and mail.config.ts review.",
      },
      {
        dimension: "DKIM custody, webhook & RBAC boundary",
        leftLabel:
          "You own Convex env secrets (including DKIM_ENCRYPTION_KEY for Node-only RSA-2048 keys encrypted with HKDF-SHA256 + AES-256-GCM), Svix webhook secrets, and Clerk JWT templates directly.",
        rightLabel:
          "Same verified Svix HMAC-SHA256 webhook verification (300s replay tolerance, 512 KiB streaming cap), Convex-only encrypted RSA-2048 DKIM keys, Clerk RBAC, and zero-public-URL attachments operated for you.",
      },
      {
        dimension: "CLI & mail.config.ts workflow",
        leftLabel:
          "Use @hustlemail/cli (8 commands, 14 verified env vars, fail-closed zero-exec parseMailConfig() validation, scoped CLOUDFLARE_API_TOKEN auth) and bun run config:validate across your repos.",
        rightLabel:
          "Keep the same Git-tracked mail.config.ts workflow while skipping manual Convex/Clerk/Resend provisioning on Pro ($8/month) or delegating DNS and config reviews on Managed ($80/domain/month).",
      },
      {
        dimension: "Total cost of ownership (TCO) & scale",
        leftLabel:
          "$0 HustleMail platform fee plus your direct provider usage and engineering hours for upgrades, secret rotation, and webhook maintenance across unlimited domains and mailboxes.",
        rightLabel:
          "Flat $8/month on Pro for 1 managed domain with unlimited mailboxes, or $80/domain/month on Managed with 1TB monthly file bandwidth and priority Slack support—predictable spend without per-seat fees.",
      },
    ],
    capabilitiesHeading:
      "Truthful stack & TCO factors verified in the HustleMail repository",
    capabilities: [
      {
        title: "Verified shipped self-hosting footprint",
        detail:
          "The MIT repository ships apps/web (Next.js), convex/ (database + 3 HTTP actions: POST /webhooks/resend, GET /attachments/download, GET /attachments/pending), @hustlemail/config, and @hustlemail/cli.",
      },
      {
        title: "Zero-code-execution CLI & config validation",
        detail:
          "Run bun run config:validate or @hustlemail/cli deploy/status/dns with fail-closed static parseMailConfig() validation, canonical DNS defaults, masked prompts, and 0600 local .env permissions.",
      },
      {
        title: "Hardened security boundary on every tier",
        detail:
          "Both self-hosted and managed deployments enforce fail-closed Svix HMAC-SHA256 webhooks, per-domain AAD AES-256-GCM RSA-2048 DKIM encryption in Convex, and auth-scoped attachment streaming.",
      },
      {
        title: "Honest Phase 2 roadmap boundaries",
        detail:
          "Shipped inbound arrives via Resend Inbound webhooks today. Standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are clearly tracked as Phase 2 roadmap items.",
      },
    ],
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) routes outbound via Resend's shared IP pool with no inbox-placement guarantee. Standalone port-25 SMTP (packages/smtp), IMAP proxy, and Managed ($80/domain/month) dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "When does Managed Pro ($8/month) beat self-hosting HustleMail OSS?",
        answer:
          "For most teams operating 1 domain, Pro ($8/month) costs less than even a small fraction of one engineering hour spent provisioning and maintaining separate Convex, Clerk, Resend, and OpenRouter accounts, while keeping unlimited mailboxes and full MIT exit portability.",
      },
      {
        question:
          "What is the difference between Self-Hosted MIT OSS and Free Forever ($0 BYO)?",
        answer:
          "Self-Hosted MIT OSS means deploying the full repository (apps/web, convex/, and your own Clerk, Resend, and OpenRouter accounts) on your own infrastructure. Free Forever ($0/mo) lets you use HustleMail's hosted app with your own Resend, OpenRouter, Convex, and Uploadthing API keys across unlimited domains.",
      },
      {
        question:
          "Does self-hosting require a custom port-25 SMTP server today?",
        answer:
          "No. Shipped inbound delivery in the MIT repository uses Resend Inbound webhooks delivered to Convex (POST /webhooks/resend with fail-closed Svix HMAC verification). Standalone port-25 TCP SMTP ingress (packages/smtp) and IMAP proxy are Phase 2 roadmap items.",
      },
    ],
    relatedLinks: [
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Walk through the verified Next.js, Convex, Clerk, Resend, and DKIM stack plus an interactive TCO planner.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Inspect all 8 @hustlemail/cli commands, 14 verified env vars, and zero-exec parseMailConfig() validation.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Audit Svix HMAC verification, AES-256-GCM RSA-2048 DKIM custody, Clerk RBAC, and attachment streaming.",
        href: "/docs/security#security-architecture-inspector",
      },
    ],
  },
  {
    kind: "compare",
    slug: "custom-domain-email-vs-gmail-aliases",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Custom Domain vs Gmail Aliases",
    title: "Custom-Domain Email vs Gmail Send-As Aliases",
    metaTitle: "Custom-Domain Email vs Gmail Aliases",
    metaDescription:
      "Compare dedicated custom-domain mailboxes on HustleMail ($0 BYO or $8/mo Pro) vs Gmail Send-As aliases on SPF/DKIM alignment, replies, and flat-rate cost.",
    summary:
      "Personal Gmail \"Send mail as\" aliases and domain-forwarding chains look free at first, but leak underlying addresses, break SPF/DMARC alignment on hops, and collide personal and customer threads. HustleMail gives your domain dedicated real-time mailboxes, Resend-verified custom-domain outbound, and flat-rate pricing.",
    cardTag: "Domain vs Gmail",
    ogSubtitle:
      "Dedicated custom-domain mailboxes with verified SPF/DKIM/DMARC & flat $0 BYO / $8/mo Pro vs Gmail Send-As hacks.",
    ogBadges: ["Verified SPF & DKIM", "No Reply-From Leaks", "$0 BYO · $8/mo Pro"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "Dedicated HustleMail custom-domain mailboxes vs Gmail Send-As forwarding hacks",
    leftColumnTitle: "HustleMail Dedicated Custom-Domain Mailboxes",
    rightColumnTitle: "Personal Gmail Send-As & Forwarding Hacks",
    comparisonRows: [
      {
        dimension: "Reply-from identity & sender headers",
        leftLabel:
          "Compose and reply directly from verified custom-domain mailboxes (founder@, support@, billing@) via Resend once MX/SPF/DKIM pass, with clear fallback transparency (noreply@mail.hustlelaunch.com + Reply-To) before verification completes.",
        rightLabel:
          "Forgotten From-dropdown switches leak your personal mailbox address, and third-party SMTP relays or Gmail-handled Send-As frequently display \"via\" / \"on behalf of\" headers to recipients.",
      },
      {
        dimension: "SPF, DKIM & DMARC alignment",
        leftLabel:
          "First-party MX, merged root SPF, RFC 1035 255-char split RSA-2048 DKIM TXT records, and progressive DMARC stay aligned on both Resend Inbound webhooks (POST /webhooks/resend) and Resend custom-domain outbound.",
        rightLabel:
          "External forwarding hops invalidate original sender SPF checks and frequently trigger DMARC quarantine or reject policies when upstream senders enforce strict p=reject rules.",
      },
      {
        dimension: "Shared role inboxes, labels & automation",
        leftLabel:
          "Declare unlimited personal, shared, and alias boxes in mail.config.ts with real-time Convex Web Mail, debounced draft recovery (excluding BCC), up to 50 Pro WCAG-AA custom labels, and up to 25 Pro inbox automation rules per mailbox.",
        rightLabel:
          "All forwarded founder@, support@, and billing@ traffic piles into one personal inbox, forcing fragile client filters and breaking cleanly when a second teammate needs access.",
      },
      {
        dimension: "Flat-rate cost as addresses & teammates grow",
        leftLabel:
          "Free Forever ($0/mo BYO keys, unlimited domains and mailboxes), Pro ($8/month flat for 1 managed domain with unlimited mailboxes), or Managed ($80/domain/month) for white-glove multi-domain ops.",
        rightLabel:
          "Forwarding workarounds break down as soon as you need real team mailboxes, forcing a sudden migration to per-seat suites that bill every role address and teammate separately.",
      },
    ],
    capabilitiesHeading:
      "What upgrading from Gmail Send-As to HustleMail unlocks",
    capabilities: [
      {
        title: "Fail-closed DNS & Resend sender verification",
        detail:
          "HustleMail verifies MX, SPF, and DKIM alongside Resend custom-domain status before promoting Compose to native @yourdomain sending—preventing unaligned sends and silent bounces.",
      },
      {
        title: "Verified inbound webhooks & real-time Web Mail",
        detail:
          "Shipped inbound email arrives via Svix-verified Resend Inbound webhooks to Convex (POST /webhooks/resend) and streams live into dedicated per-mailbox Web Mail views with keyboard triage.",
      },
      {
        title: "Configurable OpenRouter spam AI & Pro rules",
        detail:
          "Filter catch-all and role-box noise with allowlists, blocklists, and OpenRouter AI thresholds in mail.config.ts, then organize threads with Pro custom WCAG-AA labels (50/box) and Pro inbox rules (25/box).",
      },
      {
        title: "Domain-scoped suppressions & HMAC-signed retries",
        detail:
          "Hard bounces and complaints update domain-scoped suppression lists automatically, while failed sends support 23-hour idempotent retries authorized by server-minted 5-minute HMAC tokens.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Replacing Gmail Send-As Hacks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) giving founder@, support@, and billing@ real dedicated mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) includes unlimited mailboxes, Pro custom labels, and Pro inbox rules, and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Real-time Web Mail is live today; desktop IMAP proxy and Managed ($80/domain/month) dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Why do Gmail \"Send mail as\" aliases and forwarding rules break email deliverability?",
        answer:
          "Forwarding hops change the connecting IP so SPF fails for many senders, while personal Gmail Send-As configurations often lack clean custom-domain DKIM/DMARC alignment or expose \"via\" / \"on behalf of\" headers and personal addresses when replying.",
      },
      {
        question:
          "How does HustleMail keep custom-domain replies aligned without per-seat fees?",
        answer:
          "HustleMail verifies your domain's MX, SPF, and 255-char split RSA-2048 DKIM records alongside Resend custom-domain sync, unlocking native custom-domain sending across unlimited mailboxes for $0/mo on Free Forever (BYO keys) or $8/month flat on Pro (1 managed domain).",
      },
      {
        question:
          "Do I get separate inboxes for founder@, support@, and billing@ instead of one crowded inbox?",
        answer:
          "Yes. Define personal and shared mailboxes in mail.config.ts and triage each box in real-time Convex Web Mail, with up to 50 custom WCAG-AA labels and up to 25 automated inbox rules per mailbox on Pro ($8/month).",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Publish merged SPF, RFC 1035 255-char split DKIM, and DMARC records cleanly across major DNS providers.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Outbound Deliverability & Resend Sync Playbook",
        description:
          "Trace fail-closed DNS gates, fallback-to-custom sender promotion, bounce suppressions, and HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Test OpenRouter spam thresholds, explicit routes, catch-all fallback, and Pro inbox automation live.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-cloudflare-email-routing",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Full Mailboxes vs Forward-Only Routing",
    title: "HustleMail vs Cloudflare Email Routing",
    metaTitle: "HustleMail vs Cloudflare Email Routing",
    metaDescription:
      "Compare HustleMail custom-domain mailboxes ($0 BYO or $8/mo Pro) vs Cloudflare Email Routing: inbound forwarding vs Web Mail, outbound sending, CLI & API.",
    summary:
      "Cloudflare Email Routing forwards inbound custom-domain mail to an existing destination inbox, but provides no hosted mailbox UI, no native outbound sending layer, and no shared team inbox. HustleMail pairs cleanly with Cloudflare DNS to deliver real-time custom-domain mailboxes, verified Resend outbound, a CLI, REST API, and Git-tracked mail.config.ts.",
    cardTag: "vs Cloudflare Routing",
    ogSubtitle:
      "Dedicated inbound + outbound mailboxes, Web Mail, CLI, REST API & mail.config.ts vs forward-only Cloudflare Email Routing.",
    ogBadges: ["Full Inbox + Outbound", "CLI · REST API · Git", "$0 BYO · $8/mo Pro"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "Dedicated HustleMail custom-domain mailboxes vs Cloudflare Email Routing",
    leftColumnTitle: "HustleMail Dedicated Mailboxes (Inbound + Outbound)",
    rightColumnTitle: "Cloudflare Email Routing (Forward-Only Inbound)",
    comparisonRows: [
      {
        dimension: "Inbound storage & unified Web Mail UI",
        leftLabel:
          "Shipped Resend Inbound webhooks (Svix-verified POST /webhooks/resend) deliver directly into real-time Convex Web Mail with per-box threads, full-text search, keyboard shortcuts, draft recovery (excluding BCC), up to 50 Pro WCAG-AA labels, and up to 25 Pro inbox rules per mailbox.",
        rightLabel:
          "Forward-only inbound routing passes messages to an external destination mailbox with no native hosted mailbox storage, unified team inbox UI, shared labels, or multi-member RBAC.",
      },
      {
        dimension: "Outbound sending & SPF/DKIM/DMARC alignment",
        leftLabel:
          "Native custom-domain outbound through Resend with fail-closed MX/SPF/2048-bit RSA DKIM checks, fallback-to-custom sender promotion, self-only test emails, domain-scoped suppressions, and 23-hour HMAC idempotent retries.",
        rightLabel:
          "No built-in outbound SMTP or custom-domain reply layer—sending as @yourdomain requires bolting on a separate outbound provider, custom reply-from config, and independent bounce tracking.",
      },
      {
        dimension: "Config-as-code, CLI & REST API workflows",
        leftLabel:
          "Declare unlimited boxes, fan-out routes, OpenRouter spam thresholds, and attachment policies in Zod-validated mail.config.ts; deploy via @hustlemail/cli (including scoped CLOUDFLARE_API_TOKEN DNS automation) and integrate 10 Next.js API routes + 3 Convex HTTP actions.",
        rightLabel:
          "Managed through Cloudflare routing rules and optional custom Workers scripts focused on inbound forwarding, without a typed mailbox/rule schema or full send/retry REST API.",
      },
      {
        dimension: "Cloudflare DNS compatibility & flat-rate tiers",
        leftLabel:
          "Keep Cloudflare as your authoritative DNS provider while replacing forward-only apex MX records with HustleMail MX/SPF/DKIM/DMARC—at $0/mo Free Forever (BYO keys, unlimited domains), $8/month Pro (1 managed domain, unlimited mailboxes), or $80/domain/month Managed.",
        rightLabel:
          "Suited to lightweight personal forwarding on Cloudflare zones, but graduating to writable team boxes, clean custom replies, and shared ops desks requires adding a dedicated mailbox host.",
      },
    ],
    capabilitiesHeading:
      "What HustleMail adds on top of your existing Cloudflare DNS zone",
    capabilities: [
      {
        title: "Keep Cloudflare DNS with scoped token CLI automation",
        detail:
          "Run @hustlemail/cli deploy with a scoped CLOUDFLARE_API_TOKEN (Zone:Read + DNS:Edit) over native fetch to publish unified MX, SPF, 255-char split DKIM, DMARC, and mail.hustlelaunch.com CNAME records without leaving Cloudflare DNS.",
      },
      {
        title: "End-to-end inbound + outbound under one domain",
        detail:
          "Receive mail through Svix-verified Resend Inbound webhooks into dedicated real-time Web Mail boxes and reply directly from verified @yourdomain addresses without forwarding-hop SPF breaks.",
      },
      {
        title: "Two-stage spam AI, shared boxes & Pro inbox rules",
        detail:
          "Combine allowlists, blocklists, and OpenRouter AI spam scoring with explicit mail.config.ts routes, controlled '*' catch-all fallback, up to 50 custom labels, and up to 25 automated rules per box on Pro ($8/month).",
      },
      {
        title: "Predictable domain pricing & MIT self-host exit",
        detail:
          "Start at $0/mo on Free Forever (BYO Resend, OpenRouter, Convex, Uploadthing), run 1 managed domain with unlimited mailboxes on Pro ($8/month), or scale white-glove ops on Managed ($80/domain/month)—with full MIT source code portability.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Upgrading From Forward-Only Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) replacing forward-only rules with writable personal/shared mailboxes and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) includes unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Shipped inbound uses Resend Inbound webhooks delivered to Convex (POST /webhooks/resend) with real-time Web Mail; standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed ($80/domain/month) dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Can I keep Cloudflare DNS when switching from Cloudflare Email Routing to HustleMail?",
        answer:
          "Yes. You keep Cloudflare as your authoritative DNS host and simply replace Cloudflare Email Routing's forward-only apex MX records with HustleMail's verified MX, SPF, 255-char split DKIM, and DMARC records—which @hustlemail/cli deploy can publish automatically using a scoped CLOUDFLARE_API_TOKEN.",
      },
      {
        question:
          "What can HustleMail do that Cloudflare Email Routing does not provide?",
        answer:
          "Cloudflare Email Routing is forward-only for inbound mail and has no hosted mailbox UI or native outbound sending. HustleMail provides real-time Convex Web Mail, writable personal and shared mailboxes, Resend custom-domain outbound with bounce suppression and 23-hour HMAC retries, OpenRouter spam AI, Pro custom labels and rules, a CLI, REST API, and Zod-validated mail.config.ts.",
      },
      {
        question:
          "What does HustleMail cost compared to stitching together forwarding and an outbound relay?",
        answer:
          "HustleMail offers Free Forever ($0/mo with your own Resend, OpenRouter, Convex, and Uploadthing keys across unlimited domains), Pro ($8/month flat for 1 managed domain with unlimited mailboxes), Managed ($80/domain/month for white-glove migration and DNS assistance), and MIT Self-Hosted OSS.",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Step-by-step Cloudflare DNS cutover, merged SPF limits, and RFC 1035 255-char split DKIM formatting.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Simulate Resend domain sync, fallback-to-custom sender promotion, bounce suppressions, and HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Build POSIX-safe @hustlemail/cli commands including scoped CLOUDFLARE_API_TOKEN DNS automation.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace OpenRouter spam thresholds, shared-box routing, catch-all fallback, and Pro inbox rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-improvmx-forwarding",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Dedicated Mailboxes vs Forwarding Aliases",
    title: "HustleMail vs ImprovMX Email Forwarding",
    metaTitle: "HustleMail vs ImprovMX Email Forwarding",
    metaDescription:
      "Compare HustleMail dedicated custom-domain mailboxes ($0 BYO or $8/mo Pro) vs ImprovMX forwarding: native Web Mail, outbound, CLI, API & webhooks.",
    summary:
      "ImprovMX focuses on forwarding inbound custom-domain aliases to an external personal inbox without providing a native multi-mailbox hosted UI or unified config-as-code workspace. HustleMail gives you dedicated custom-domain mailboxes with real-time Web Mail, verified Resend outbound sending, CLI automation, Next.js and Convex HTTP routes, signed webhooks, and Git-tracked mail.config.ts.",
    cardTag: "vs ImprovMX",
    ogSubtitle:
      "Dedicated inbound + outbound mailboxes, unified Web Mail, CLI, API, webhooks & mail.config.ts vs ImprovMX forwarding aliases.",
    ogBadges: [
      "Full Inbox + Outbound",
      "Unified Web Mail & Git",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "Dedicated HustleMail custom-domain mailboxes vs ImprovMX forwarding-only aliases",
    leftColumnTitle: "HustleMail Dedicated Mailboxes (Full Stack)",
    rightColumnTitle: "ImprovMX Forwarding-Only Email Aliases",
    comparisonRows: [
      {
        dimension: "Hosted mailbox UI & shared team workspaces",
        leftLabel:
          "Real-time Convex Web Mail with dedicated personal and shared mailboxes, per-box threading, full-text search, keyboard triage, offline draft recovery (excluding BCC), up to 50 Pro WCAG-AA labels, up to 25 Pro inbox rules, and Clerk consent-based mailbox RBAC.",
        rightLabel:
          "Forwarding aliases route inbound mail to an external destination inbox with no native multi-mailbox hosted UI, shared draft history, or unified role-based team inbox.",
      },
      {
        dimension: "Custom-domain outbound sending & bounce hygiene",
        leftLabel:
          "Native outbound sending via Resend with fail-closed MX/SPF/2048-bit RSA DKIM checks, fallback-to-custom sender promotion, self-only test emails, domain-scoped hard-bounce suppressions, and 23-hour HMAC idempotent retries.",
        rightLabel:
          "Forwarding-first workflows depend on separate destination-inbox SMTP relays or manual alias reply configurations instead of an integrated mailbox-locked outbound and bounce-suppression pipeline.",
      },
      {
        dimension: "Config-as-code, CLI, API routes & webhooks",
        leftLabel:
          "Version-controlled mail.config.ts validated by @hustlemail/config Zod schemas, @hustlemail/cli deployment and DNS tooling, 10 Next.js Web API handlers + 3 Convex HTTP Actions, and fail-closed Svix HMAC-SHA256 webhook verification (POST /webhooks/resend).",
        rightLabel:
          "Alias forwarding rules live outside a unified typed mailbox, spam-threshold, and attachment-policy repository, without a full self-hostable MIT webmail and Convex backend stack.",
      },
      {
        dimension: "Flat-rate domain pricing & MIT ownership",
        leftLabel:
          "Free Forever ($0/mo BYO keys for unlimited domains and mailboxes), Pro ($8/month flat for 1 managed domain with unlimited mailboxes), Managed ($80/domain/month white-glove), or Self-Hosted MIT OSS.",
        rightLabel:
          "Lightweight alias forwarding works for simple redirects, but graduating to shared team inboxes, audited custom-domain replies, and open-source ownership requires a dedicated mailbox platform.",
      },
    ],
    capabilitiesHeading:
      "What dedicated HustleMail mailboxes unlock beyond forwarding aliases",
    capabilities: [
      {
        title: "Real personal & shared boxes without personal-inbox mixing",
        detail:
          "Separate founder@, support@, billing@, and hello@ inside HustleMail's real-time Convex Web Mail instead of piling forwarded custom-domain threads into a personal consumer inbox.",
      },
      {
        title: "Fail-closed DNS, 255-char split DKIM & Resend sync",
        detail:
          "Verify MX, merged SPF, 2048-bit RSA DKIM (with RFC 1035 255-char chunk formatting), and Resend domain sync before sending from @yourdomain, backed by self-only test emails and suppression lists.",
      },
      {
        title: "Two-stage spam AI & Pro inbox automation",
        detail:
          "Combine allowlist/blocklist precedence with configurable OpenRouter AI spam scoring and automate triage with up to 50 custom WCAG-AA labels and 25 Pro inbox rules per writable mailbox.",
      },
      {
        title: "Verified API routes, Svix webhooks & MIT source",
        detail:
          "Inspect all 10 Next.js API routes (Clerk session / Pro HMAC) and 3 Convex HTTP Actions (including Svix-verified POST /webhooks/resend and zero-public-URL attachment streaming) in an auditable MIT codebase.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Replacing Forwarding Aliases With Real Boxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) giving support@ and billing@ real writable mailboxes while keeping hello@ as a clean alias.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) includes unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Free Forever ($0/mo BYO keys) supports unlimited domains; Managed is $80/domain/month; Self-Hosted MIT OSS is Free. Shipped inbound uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Web Mail; standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How is HustleMail different from ImprovMX email forwarding?",
        answer:
          "ImprovMX forwards incoming custom-domain aliases to an external inbox, whereas HustleMail provides dedicated hosted custom-domain mailboxes with a real-time Convex Web Mail UI, verified Resend outbound sending, bounce suppression, 23-hour HMAC retries, OpenRouter spam AI, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, and Git-tracked mail.config.ts.",
      },
      {
        question:
          "Can I keep simple forwarding aliases alongside real writable mailboxes in HustleMail?",
        answer:
          "Yes. @hustlemail/config's BoxSchema lets you mix personal mailboxes, shared team mailboxes, and receive-only forwarding alias boxes in the same mail.config.ts file—so addresses like hello@ can forward cleanly while support@ and billing@ stay full writable boxes.",
      },
      {
        question:
          "What does HustleMail cost if I outgrow forwarding-only aliases on 1 or more domains?",
        answer:
          "Start at $0/mo on Free Forever (BYO Resend, OpenRouter, Convex, and Uploadthing keys across unlimited domains), choose Pro at $8/month flat for 1 managed domain with unlimited mailboxes, or use Managed at $80/domain/month for white-glove migration and DNS assistance.",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Switch apex MX records cleanly without downtime and format RFC 1035 255-char split DKIM TXT chunks.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Simulate Resend domain sync, custom-domain sender promotion, bounce suppressions, and HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Test shared-box fan-out, catch-all fallback, OpenRouter spam thresholds, and Pro inbox rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js Web API handlers and 3 Convex HTTP Actions with zero-PII cURL and JSON specs.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-forwardemail",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Unified Workspace vs Forwarding & IMAP/SMTP",
    title: "HustleMail vs Forward Email",
    metaTitle: "HustleMail vs Forward Email",
    metaDescription:
      "Compare HustleMail custom-domain mailboxes ($0 BYO or $8/mo Pro) vs Forward Email: unified Web Mail UI, CLI, API, webhooks & mail.config.ts.",
    summary:
      "Forward Email focuses on privacy-oriented email forwarding, IMAP, and SMTP access. HustleMail delivers a unified multi-mailbox real-time Convex Web Mail UI, typed Git-tracked mail.config.ts, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, Svix-verified webhooks, and Resend/SES-backed outbound under BYO ($0) or managed ($8/mo Pro, $80/domain/mo Managed) hosting.",
    cardTag: "vs Forward Email",
    ogSubtitle:
      "Unified multi-mailbox Web Mail UI, CLI, API, webhooks & mail.config.ts vs Forward Email forwarding, IMAP & SMTP.",
    ogBadges: [
      "Unified Web Mail UI",
      "CLI, API & Webhooks",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "Unified HustleMail config-as-code workspace vs Forward Email forwarding, IMAP & SMTP",
    leftColumnTitle: "HustleMail Unified Workspace (Web + Git)",
    rightColumnTitle: "Forward Email (Forwarding / IMAP / SMTP)",
    comparisonRows: [
      {
        dimension: "Hosted multi-mailbox web inbox & team RBAC",
        leftLabel:
          "Ships a unified real-time Convex Web Mail UI with dedicated personal and shared mailboxes, threading, full-text search, keyboard shortcuts, offline draft recovery (excluding BCC), up to 50 Pro WCAG-AA labels, up to 25 Pro inbox rules, and Clerk consent-based mailbox RBAC.",
        rightLabel:
          "Centers on forwarding, IMAP, and SMTP endpoints designed to pair with third-party desktop/mobile clients rather than a single Git-tracked real-time team webmail workspace.",
      },
      {
        dimension: "Config-as-code, CLI & verified HTTP / webhook stack",
        leftLabel:
          "Version-controlled mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, @hustlemail/cli (with scoped Cloudflare DNS automation and canonical amazonses.com + _spf.resend.com SPF defaults), 10 Next.js Web API routes + 3 Convex HTTP actions, and fail-closed Svix HMAC-SHA256 webhooks.",
        rightLabel:
          "Focuses on forwarding rules, DNS TXT configuration, and traditional IMAP/SMTP protocols rather than a typed TypeScript mail.config.ts repository paired with a Next.js + Convex web stack.",
      },
      {
        dimension: "Security architecture & attachment isolation",
        leftLabel:
          "Fail-closed Svix webhook signature checks (300s replay window, 512 KiB streaming cap), Node-only RSA-2048 DKIM private keys encrypted at rest with HKDF-SHA256 + AES-256-GCM bound to per-domain AAD, and auth-scoped attachment streaming with sandbox CSP and zero public storage URLs.",
        rightLabel:
          "Built around privacy-focused forwarding and traditional mail protocols; teams wanting unified browser-based team access, anti-enumeration consent invites, and sandboxed web attachment streaming need an integrated web workspace.",
      },
      {
        dimension: "BYO flexibility, managed tiers & MIT source",
        leftLabel:
          "Free Forever ($0/mo BYO keys for unlimited domains using your own Resend/SES-backed outbound, OpenRouter, Convex, and Uploadthing accounts), Pro ($8/month flat for 1 managed domain with unlimited mailboxes), Managed ($80/domain/month white-glove), or Free Self-Hosted MIT OSS.",
        rightLabel:
          "Well-suited when desktop IMAP/SMTP client compatibility is your primary requirement today, while HustleMail prioritizes a modern web inbox, Git workflow, and flat-rate team collaboration.",
      },
    ],
    capabilitiesHeading:
      "Where HustleMail fits best alongside or instead of forwarding/IMAP tools",
    capabilities: [
      {
        title: "One real-time web inbox across all role addresses",
        detail:
          "Operate founder@, support@, billing@, and security@ as first-class writable mailboxes in Convex-backed Web Mail without configuring external IMAP clients per teammate.",
      },
      {
        title: "Git-tracked mail.config.ts + @hustlemail/cli DNS automation",
        detail:
          "Declare boxes, fan-out routes, OpenRouter spam thresholds, and attachment policies in TypeScript, validate with Zod, and publish unified SPF (amazonses.com + _spf.resend.com), MX, 255-char DKIM, and DMARC records cleanly.",
      },
      {
        title: "Fail-closed Svix webhooks & encrypted RSA-2048 DKIM vault",
        detail:
          "Audit every inbound webhook boundary (POST /webhooks/resend), HKDF-SHA256 + AES-256-GCM DKIM key custody, uniform anti-enumeration RBAC, and zero-public-URL attachment downloads in MIT source.",
      },
      {
        title: "Predictable flat tiers with zero lock-in",
        detail:
          "Run unlimited domains at $0/mo on Free Forever (BYO keys), upgrade 1 flagship domain to Pro ($8/month) with unlimited mailboxes, choose Managed ($80/domain/month) for hands-on DNS migration, or self-host the MIT stack.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Unified Team Inbox & Typed Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining personal, shared, and alias boxes with OpenRouter spam AI and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing"],
    security: ["security"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) includes unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Free Forever ($0/mo BYO keys) supports unlimited domains; Managed is $80/domain/month; MIT Self-Hosted OSS is Free. Shipped inbound uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Web Mail and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today); desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How does HustleMail compare to Forward Email for custom-domain teams?",
        answer:
          "Forward Email specializes in privacy-focused forwarding, IMAP, and SMTP access for external mail clients, while HustleMail provides a unified real-time Convex Web Mail UI, Git-tracked mail.config.ts validated by Zod, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, Svix-verified webhooks, OpenRouter spam AI, and Pro inbox rules under flat-rate domain tiers.",
      },
      {
        question:
          "Does HustleMail support desktop IMAP clients today, or is Web Mail the shipped client?",
        answer:
          "HustleMail's real-time Convex Web Mail client is live today with full keyboard shortcuts, threading, search, drafts, custom labels, and Pro inbox rules. Desktop IMAP proxy support and standalone port-25 SMTP (packages/smtp) are tracked on the Phase 2 roadmap.",
      },
      {
        question:
          "What are HustleMail's exact published tiers for BYO and managed hosting?",
        answer:
          "Free Forever is $0/mo using your own Resend, OpenRouter, Convex, and Uploadthing keys across unlimited domains and mailboxes; Pro is $8/month flat for 1 managed domain with unlimited mailboxes; Managed is $80/domain/month for white-glove migration, DNS assistance, 1TB file bandwidth/mo, and priority Slack support; Self-Hosted MIT OSS is Free.",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Format RFC 1035 255-char split DKIM keys, merged SPF records, and zero-downtime provider cutovers.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Simulate OpenRouter spam thresholds, shared-box routing, attachment limits, and Pro inbox rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Inspect Svix HMAC webhook guards, HKDF + AES-256-GCM RSA-2048 DKIM encryption, RBAC, and sandbox headers.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Compare deploying the MIT stack yourself vs Free Forever ($0 BYO) and Pro ($8/month) managed hosting.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-fastmail-for-teams",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Flat-Rate Config-as-Code vs Per-User Hosted Mail",
    title: "HustleMail vs Fastmail for Teams",
    metaTitle: "HustleMail vs Fastmail for Teams",
    metaDescription:
      "Compare HustleMail flat-rate team mailboxes ($0 BYO or $8/mo Pro) vs Fastmail per-user email: mail.config.ts, CLI, API & signed webhooks.",
    summary:
      "Fastmail is a mature per-user hosted email provider with webmail, custom-domain aliases, IMAP/SMTP, and JMAP. HustleMail takes a flat-rate, config-as-code approach for teams: unlimited custom-domain mailboxes in Git-tracked mail.config.ts, @hustlemail/cli, Next.js and Convex HTTP routes, Svix-verified webhooks, and Resend (AWS SES-backed) outbound on $0 BYO, $8/month Pro, $80/domain/month Managed, or Free MIT Self-Hosted OSS.",
    cardTag: "vs Fastmail",
    ogSubtitle:
      "Flat-rate unlimited team mailboxes, Git mail.config.ts, CLI, API & signed webhooks vs Fastmail per-user hosted email.",
    ogBadges: [
      "Flat Per-Domain Cost",
      "Git mail.config.ts",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code team email vs Fastmail per-user hosted email",
    leftColumnTitle: "HustleMail Team Stack (Flat-Rate + Git)",
    rightColumnTitle: "Fastmail (Per-User Hosted Email)",
    comparisonRows: [
      {
        dimension: "Pricing structure as team & role boxes grow",
        leftLabel:
          "Flat domain-level tiers with unlimited personal, shared, and alias mailboxes: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month white-glove), or Free MIT Self-Hosted OSS.",
        rightLabel:
          "Traditional per-user subscription billing where adding full team member accounts increases recurring monthly seat spend, while shared desks rely on aliases and folders inside paid user accounts.",
      },
      {
        dimension: "Configuration workflow & developer tooling",
        leftLabel:
          "Version-controlled mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli (scoped Cloudflare token DNS deploys and canonical SPF/DMARC defaults), 10 Next.js API routes + 3 Convex HTTP actions, and Svix-verified inbound webhooks.",
        rightLabel:
          "Managed through a proprietary web admin console and JMAP/IMAP/SMTP standards rather than a Git-tracked TypeScript repository or self-hostable Next.js + Convex open-source stack.",
      },
      {
        dimension: "Client experience, RBAC & protocol boundaries",
        leftLabel:
          "Real-time Convex Web Mail with shared boxes, keyboard triage, offline draft recovery (excluding BCC), up to 50 Pro WCAG-AA labels, up to 25 Pro inbox rules, and Clerk consent-based mailbox RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.",
        rightLabel:
          "Ships mature webmail, mobile apps, custom-domain aliases, and native IMAP/SMTP/JMAP protocol access for desktop mail clients today inside a closed-source hosted platform.",
      },
      {
        dimension: "Outbound deliverability & infrastructure ownership",
        leftLabel:
          "Resend (AWS SES-backed) outbound with fail-closed MX/SPF/2048-bit RSA DKIM checks, RFC 1035 255-char split DKIM formatting, self-only test emails, domain-scoped bounce suppressions, 23-hour HMAC retries, and full MIT self-hosting portability.",
        rightLabel:
          "Operates integrated hosted mail relays with strong consumer and prosumer UX, without a BYO Resend/Convex/OpenRouter mode or MIT source code to self-host.",
      },
    ],
    capabilitiesHeading:
      "Why engineering and operations teams choose HustleMail",
    capabilities: [
      {
        title: "Unlimited team & role boxes on a single flat domain plan",
        detail:
          "Provision founder@, support@, billing@, security@, ops@, and contractor boxes for $0/mo (Free BYO) or $8/month flat (Pro for 1 managed domain) without renegotiating seat counts.",
      },
      {
        title: "Git pull-request reviews for every mailbox and route change",
        detail:
          "Keep boxes, fan-out routes, catch-all rules, OpenRouter spam thresholds, and attachment policies in mail.config.ts validated deterministically by @hustlemail/config before deploy.",
      },
      {
        title: "Real-time shared inbox triage with Pro labels & rules",
        detail:
          "Collaborate across shared role mailboxes in Convex-backed Web Mail with keyboard shortcuts, up to 50 WCAG-AA labels and 25 automated inbox rules per writable box on Pro, and revocable Clerk RBAC.",
      },
      {
        title: "Auditable MIT stack with fail-closed DNS & webhook boundaries",
        detail:
          "Verify Svix HMAC-SHA256 webhooks (POST /webhooks/resend), HKDF-SHA256 + AES-256-GCM encrypted RSA-2048 DKIM keys, sandboxed attachment streaming, and zero vendor lock-in.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Engineering & Ops Team",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) giving a growing team dedicated personal, shared, and alias boxes without per-user seat fees.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys, unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Fastmail offers native desktop IMAP/SMTP/JMAP today; HustleMail ships real-time Web Mail, Resend Inbound webhooks (POST /webhooks/resend), and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today), with desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming on the Phase 2 roadmap.",
    faqs: [
      {
        question:
          "How does HustleMail differ from Fastmail for growing teams on a custom domain?",
        answer:
          "Fastmail bills per user in a proprietary hosted email suite with webmail, aliases, IMAP/SMTP, and JMAP. HustleMail prices by domain with unlimited mailboxes ($0/mo Free BYO, $8/month Pro for 1 managed domain, $80/domain/month Managed, or Free MIT Self-Hosted), manages boxes and routes in Git-tracked mail.config.ts validated by Zod, and ships @hustlemail/cli plus an open-source Next.js and Convex stack.",
      },
      {
        question:
          "Does HustleMail support desktop IMAP/SMTP clients like Fastmail does?",
        answer:
          "Not today—if native desktop IMAP/SMTP or JMAP client sync is a hard requirement right now, Fastmail ships that out of the box. HustleMail's real-time Convex Web Mail client is live today with keyboard triage, shared boxes, custom labels, and Pro inbox rules, while desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.",
      },
      {
        question:
          "Can a team migrate a custom domain cleanly without dropping inbound or outbound mail?",
        answer:
          "Yes. Validate your team's boxes and routes in the interactive mail.config.ts playground, walk through the DNS Readiness Pre-Flight Checklist, and follow the zero-downtime DNS migration playbook (300s TTL pre-stage, RFC 1035 255-char split RSA-2048 DKIM, merged SPF, progressive DMARC, and self-only test emails).",
      },
    ],
    relatedLinks: [
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Build, validate, and share team mailbox and routing schemas live in your browser with @hustlemail/config parity.",
        href: "/docs#playground",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through Pro, Free BYO, or Self-Hosted DNS cutover steps and share your pre-flight checklist link.",
        href: "/demo#dns-checklist",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Zero-downtime MX cutover guide and provider-ready RFC 1035 255-char DKIM splits for Cloudflare, Route 53, Namecheap, and Vercel.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Test shared team routing, catch-all fallback, OpenRouter spam thresholds, and Pro inbox automation rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-zoho-mail-for-teams",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Flat-Rate Config-as-Code vs Per-User Email Suite",
    title: "HustleMail vs Zoho Mail for Teams",
    metaTitle: "HustleMail vs Zoho Mail for Teams",
    metaDescription:
      "Compare HustleMail flat-rate team mailboxes ($0 BYO or $8/mo Pro) vs Zoho Mail per-user suite: Git mail.config.ts, CLI, API & webhooks.",
    summary:
      "Zoho Mail is a traditional per-user hosted email suite managed through a web admin console alongside a broader SaaS productivity bundle. HustleMail takes a developer-first, flat-rate config-as-code approach: unlimited custom-domain mailboxes declared in Git-tracked mail.config.ts, @hustlemail/cli, Next.js and Convex HTTP routes, Svix-verified inbound webhooks, and Resend (AWS SES-backed) outbound on Free Forever ($0 BYO), Pro ($8/month), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
    cardTag: "vs Zoho Mail",
    ogSubtitle:
      "Flat-rate unlimited team mailboxes, Git mail.config.ts, CLI & webhooks vs Zoho Mail per-user admin-console suite.",
    ogBadges: [
      "Flat Per-Domain Cost",
      "Git mail.config.ts",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code team email vs Zoho Mail per-user admin console",
    leftColumnTitle: "HustleMail Team Stack (Flat-Rate + Git)",
    rightColumnTitle: "Zoho Mail (Per-User Admin-Console Suite)",
    comparisonRows: [
      {
        dimension: "Pricing model as team & role boxes expand",
        leftLabel:
          "Flat domain-level tiers with unlimited personal, shared, and alias mailboxes: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month white-glove), or Free MIT Self-Hosted OSS.",
        rightLabel:
          "Traditional per-user seat licensing managed per account, where adding dedicated employee or functional mailboxes scales recurring seat billing inside a suite.",
      },
      {
        dimension: "Configuration workflow & developer automation",
        leftLabel:
          "Git-versioned typed mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli (scoped Cloudflare API token DNS deploys and canonical SPF/DMARC defaults), 10 Next.js API routes + 3 Convex HTTP Actions, and Svix-verified inbound webhooks.",
        rightLabel:
          "Configured point-and-click inside a hosted web admin control panel designed for general business IT administration rather than pull-request-reviewed TypeScript config or an open-source Next.js + Convex codebase.",
      },
      {
        dimension: "Inbox experience, shared boxes & protocol scope",
        leftLabel:
          "Focused real-time Convex Web Mail built for shared role boxes, keyboard triage, offline draft backup (excluding BCC), up to 50 Pro WCAG-AA labels, up to 25 Pro inbox automation rules per box, and verified Clerk consent RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.",
        rightLabel:
          "Bundles webmail with broader office/collaboration apps inside a closed-source hosted suite, adding control-panel surface area when a team only wants clean, code-managed custom-domain email.",
      },
      {
        dimension: "Deliverability safeguards & infrastructure portability",
        leftLabel:
          "Resend (AWS SES-backed) outbound with fail-closed MX/SPF/2048-bit RSA DKIM gates, RFC 1035 255-char split DKIM formatting, self-only test emails, domain-scoped bounce suppressions, 23-hour HMAC idempotent retries, and full MIT self-hosting portability.",
        rightLabel:
          "Operates strictly on vendor-hosted closed infrastructure with no BYO Resend/Convex/OpenRouter mode and no MIT source repository to self-host or audit.",
      },
    ],
    capabilitiesHeading:
      "Why developer and operations teams switch to HustleMail",
    capabilities: [
      {
        title: "Zero seat inflation across every team and role box",
        detail:
          "Run founder@, support@, billing@, security@, ops@, and teammate mailboxes on one domain at $0/mo (Free BYO) or $8/month flat (Pro for 1 managed domain) without per-user license tracking.",
      },
      {
        title: "Pull-request-reviewed mail.config.ts instead of admin sprawl",
        detail:
          "Declare boxes, fan-out routes, catch-all rules, OpenRouter spam thresholds, and attachment policies in TypeScript validated deterministically by @hustlemail/config before shipping.",
      },
      {
        title: "Real-time shared mailboxes with Pro labels & inbox rules",
        detail:
          "Triage shared operational inboxes in Convex-backed Web Mail with keyboard shortcuts, up to 50 WCAG-AA labels and 25 automated inbox rules per writable box on Pro, and revocable Clerk RBAC.",
      },
      {
        title: "Auditable MIT stack with fail-closed DNS & webhook security",
        detail:
          "Inspect Svix HMAC-SHA256 webhook verification (POST /webhooks/resend), HKDF-SHA256 + AES-256-GCM encrypted RSA-2048 DKIM keys, sandboxed attachment downloads, and full self-hosting freedom.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Team & Role Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) replacing per-user admin-console setup with Git-tracked team boxes and explicit routing.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys, unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Architectural scope note: HustleMail ships real-time Web Mail, Resend Inbound webhooks (POST /webhooks/resend), and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today), with desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming on the Phase 2 roadmap. Zoho Mail suits teams seeking a bundled office productivity suite with a traditional admin console.",
    faqs: [
      {
        question:
          "How does HustleMail differ from Zoho Mail for growing teams?",
        answer:
          "Zoho Mail is a traditional per-user hosted email suite configured in a web admin console. HustleMail prices per domain with unlimited mailboxes ($0/mo Free BYO, $8/month Pro for 1 managed domain, $80/domain/month Managed, or Free MIT Self-Hosted), versions all boxes and routes in Git-tracked mail.config.ts validated by Zod, and ships @hustlemail/cli plus an auditable MIT Next.js and Convex codebase.",
      },
      {
        question:
          "Can our team migrate a custom domain from Zoho Mail without dropping email?",
        answer:
          "Yes. Prototype your boxes and routing in the interactive mail.config.ts playground, walk through the DNS Readiness Pre-Flight Checklist, and follow our zero-downtime DNS migration playbook—lowering TTL to 300s first, publishing merged SPF and RFC 1035 255-char split RSA-2048 DKIM records, syncing Resend, and running a self-only test send before switching MX.",
      },
      {
        question:
          "Does HustleMail include desktop IMAP/SMTP or an office suite today?",
        answer:
          "No—HustleMail intentionally focuses on clean, developer-controlled custom-domain email rather than an office suite. Real-time Convex Web Mail with shared boxes, keyboard shortcuts, Pro custom labels, and Pro inbox rules is live today, while desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.",
      },
    ],
    relatedLinks: [
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Build, validate, and export team mailbox and routing specs as Markdown or shareable links.",
        href: "/docs#playground",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Step through Pro, Free BYO, or Self-Hosted DNS checks and export a GitHub-flavored Markdown checklist.",
        href: "/demo#dns-checklist",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Zero-downtime MX cutover steps and provider-ready RFC 1035 255-char DKIM splits for Cloudflare, Route 53, Namecheap, and Vercel.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared team routing, catch-all fallback, OpenRouter spam thresholds, and Pro inbox rules interactively.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-migadu-for-domains",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Git Config-as-Code vs Volume-Tiered Hosted Mail",
    title: "HustleMail vs Migadu for Custom Domains",
    metaTitle: "HustleMail vs Migadu for Domains",
    metaDescription:
      "Compare HustleMail flat-rate domain email ($0 BYO, $8/mo Pro, $80 Managed) vs Migadu multi-domain tiers: Git mail.config.ts, CLI & webhooks.",
    summary:
      "Migadu offers volume-tiered multi-domain hosted email with traditional IMAP, SMTP, and webmail managed through an admin panel. HustleMail takes a developer-native, config-as-code approach: unlimited custom-domain mailboxes declared in Git-versioned mail.config.ts, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, Svix-verified inbound webhooks, and Resend (AWS SES-backed) outbound on Free Forever ($0 BYO unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
    cardTag: "vs Migadu",
    ogSubtitle:
      "Flat-rate unlimited domain mailboxes, Git mail.config.ts, CLI & webhooks vs Migadu volume-tiered hosted email.",
    ogBadges: [
      "Git mail.config.ts",
      "Unlimited Mailboxes",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-versioned custom-domain email vs Migadu volume-tiered hosted email",
    leftColumnTitle: "HustleMail (Config-as-Code + MIT Stack)",
    rightColumnTitle: "Migadu (Volume-Tiered Multi-Domain Mail)",
    comparisonRows: [
      {
        dimension: "Domain & mailbox pricing architecture",
        leftLabel:
          "Unlimited personal, shared, and alias mailboxes per domain across every tier: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain), Managed ($80/domain/month white-glove for multi-domain ops), or Free MIT Self-Hosted OSS.",
        rightLabel:
          "Volume-tiered multi-domain hosted plans priced by daily inbound/outbound message volume and storage quotas across multiple domains inside a closed-source hosted platform.",
      },
      {
        dimension: "Configuration workflow & developer tooling",
        leftLabel:
          "Version-controlled typed mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli (scoped Cloudflare API token DNS deploys and canonical SPF/DMARC defaults), 10 Next.js API routes + 3 Convex HTTP actions, and Svix-verified inbound webhooks.",
        rightLabel:
          "Administered primarily through a web control panel and account-scoped management tools rather than a pull-request-reviewed TypeScript schema or self-hostable Next.js + Convex open-source repository.",
      },
      {
        dimension: "Inbox experience, shared boxes & protocol boundaries",
        leftLabel:
          "Real-time Convex Web Mail engineered for shared team boxes (support@, billing@, ops@, security@), keyboard triage, BCC-free offline draft recovery, up to 50 Pro WCAG-AA labels, up to 25 Pro inbox automation rules per box, and Clerk consent RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.",
        rightLabel:
          "Ships traditional IMAP/POP/SMTP protocol access for desktop mail clients alongside hosted webmail out of the box, without a real-time Convex shared-box collaboration workspace or MIT codebase.",
      },
      {
        dimension: "Outbound deliverability, DNS gates & portability",
        leftLabel:
          "Resend (AWS SES-backed) outbound with fail-closed MX/SPF/2048-bit RSA DKIM checks, RFC 1035 255-char split DKIM formatting, self-only test emails, domain-scoped bounce suppressions, 23-hour HMAC idempotent retries, and full MIT self-hosting portability.",
        rightLabel:
          "Operates integrated vendor-managed relays with daily sending limits per plan tier, without a BYO Resend/Convex/OpenRouter mode or MIT source code to audit and self-host.",
      },
    ],
    capabilitiesHeading:
      "Why engineering teams pick HustleMail for custom-domain email",
    capabilities: [
      {
        title: "Git pull-request workflow for boxes, routes & spam rules",
        detail:
          "Declare founder@, support@, billing@, ops@, and security@ in typed mail.config.ts validated deterministically by @hustlemail/config and bun run config:validate before touching DNS.",
      },
      {
        title: "Clear tier path for single-domain Pro or multi-domain BYO/OSS",
        detail:
          "Run 1 flagship managed domain on Pro ($8/month flat, unlimited mailboxes), run unlimited domains at $0/mo on Free Forever (BYO Resend/Convex/OpenRouter/Uploadthing keys) or Free MIT Self-Hosted OSS, or choose Managed ($80/domain/month) for white-glove multi-domain ops.",
      },
      {
        title: "CLI DNS automation, Svix webhooks & Convex HTTP boundaries",
        detail:
          "Preview RFC 1035 255-char DKIM splits, automate Cloudflare DNS with scoped tokens via @hustlemail/cli, and inspect fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) plus HKDF + AES-256-GCM RSA-2048 DKIM encryption.",
      },
      {
        title: "Real-time shared inbox triage with Pro labels & automation rules",
        detail:
          "Work shared role desks in real-time Convex Web Mail with OpenRouter spam thresholds, up to 50 Pro WCAG-AA custom labels, up to 25 zero-ReDoS Pro inbox rules per writable box, and revocable Clerk RBAC.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Custom-Domain Developer Stack",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining personal, shared, and alias boxes with explicit fan-out routes and catch-all triage.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Multi-domain deployments use Free Forever ($0 BYO), MIT Self-Hosted OSS, or Managed ($80/domain/month)—Pro covers 1 managed domain. Architectural scope note: Migadu ships traditional desktop IMAP/POP/SMTP access across volume-tiered multi-domain plans today; HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend), @hustlemail/cli, and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today), with desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming on the Phase 2 roadmap.",
    faqs: [
      {
        question:
          "How does HustleMail differ from Migadu when hosting multiple custom domains?",
        answer:
          "Migadu bundles multiple domains onto volume-tiered closed-source hosted plans with traditional IMAP/SMTP and webmail. HustleMail focuses on Git-versioned mail.config.ts, @hustlemail/cli, real-time Convex Web Mail, Svix-verified inbound webhooks, and MIT self-hosting: Pro ($8/month) covers strictly 1 managed domain with unlimited mailboxes, while multi-domain operators run unlimited domains on Free Forever ($0/mo BYO keys), Free MIT Self-Hosted OSS, or Managed ($80/domain/month).",
      },
      {
        question:
          "Does HustleMail support desktop IMAP and SMTP mail clients like Migadu does?",
        answer:
          "Not yet—if native desktop IMAP/POP/SMTP client sync is mandatory right now, Migadu ships that out of the box. HustleMail ships real-time Convex Web Mail with shared boxes, keyboard shortcuts, custom WCAG-AA labels, and Pro inbox rules today, while desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.",
      },
      {
        question:
          "Can we test DNS records, routing rules, and mail.config.ts before migrating a domain?",
        answer:
          "Yes. Use the pure-client DNS & 255-Char DKIM Formatter (/docs/dns#formatter), the Spam, Routing & Pro Rules Simulator (/docs/spam-and-routing#simulator), the mail.config.ts Playground (/docs#playground), and the DNS Pre-Flight Checklist (/demo#dns-checklist)—all export shareable zero-PII Markdown specs and deep-links without creating an account.",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Preview Cloudflare, Route 53, Namecheap, and Vercel DNS records with RFC 1035 255-char DKIM splits and export Markdown specs.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Simulate OpenRouter spam thresholds, shared-box routing, attachment limits, and Pro rules and export Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Build and validate typed mail.config.ts schemas live with @hustlemail/config parity and Markdown export.",
        href: "/docs#playground",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through Pro, Free BYO, or Self-Hosted DNS cutover checks and export a GFM Markdown checklist.",
        href: "/demo#dns-checklist",
      },
      {
        title: "CLI & mail.config.ts Reference Builder",
        description:
          "Generate @hustlemail/cli DNS automation commands, scoped Cloudflare token deploys, and local config validation runbooks.",
        href: "/docs/cli#cli-command-builder",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-mxroute-for-domains",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Git Config-as-Code vs Storage-Tiered SMTP/IMAP",
    title: "HustleMail vs MXroute for Custom Domains",
    metaTitle: "HustleMail vs MXroute for Domains",
    metaDescription:
      "Compare HustleMail flat-rate domain email ($0 BYO, $8/mo Pro, $80 Managed) vs MXroute storage-tiered SMTP/IMAP hosting: mail.config.ts, CLI & webhooks.",
    summary:
      "MXroute offers storage-tiered multi-domain SMTP and IMAP hosting managed through traditional mail control panels and classic webmail clients. HustleMail takes a developer-native, config-as-code approach: unlimited custom-domain mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, Svix-verified inbound webhooks, and Resend (AWS SES-backed) outbound on Free Forever ($0 BYO unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
    cardTag: "vs MXroute",
    ogSubtitle:
      "Flat-rate unlimited domain mailboxes, Git mail.config.ts, Web Mail, CLI & webhooks vs MXroute SMTP/IMAP hosting.",
    ogBadges: [
      "Git mail.config.ts",
      "Unlimited Mailboxes",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-versioned custom-domain email vs MXroute storage-tiered SMTP/IMAP hosting",
    leftColumnTitle: "HustleMail (Config-as-Code + MIT Stack)",
    rightColumnTitle: "MXroute (Storage-Tiered Multi-Domain Hosting)",
    comparisonRows: [
      {
        dimension: "Domain & mailbox pricing architecture",
        leftLabel:
          "Unlimited personal, shared, and alias mailboxes per domain across every tier: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain), Managed ($80/domain/month white-glove), or Free MIT Self-Hosted OSS.",
        rightLabel:
          "Storage-tiered multi-domain SMTP/IMAP hosting accounts priced by aggregate disk quota and outbound hourly rate limits inside a closed-source shared mail-hosting infrastructure.",
      },
      {
        dimension: "Configuration workflow & developer tooling",
        leftLabel:
          "Version-controlled typed mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli (scoped Cloudflare API token DNS deploys and canonical SPF/DMARC defaults), 10 Next.js API routes + 3 Convex HTTP actions, and Svix-verified inbound webhooks.",
        rightLabel:
          "Managed through classic hosting control panels (such as DirectAdmin-style web forms) without a pull-request-reviewed TypeScript schema, inbound webhook pipeline, or MIT-licensed Next.js + Convex repository.",
      },
      {
        dimension: "Inbox experience, shared boxes & protocol boundaries",
        leftLabel:
          "Real-time Convex Web Mail built for shared team role desks (support@, billing@, ops@, security@), keyboard triage, BCC-free offline draft recovery, up to 50 Pro WCAG-AA labels, up to 25 Pro inbox automation rules per box, and Clerk consent RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.",
        rightLabel:
          "Ships traditional IMAP, POP3, and SMTP protocol access for desktop and mobile mail clients alongside standard webmail interfaces out of the box, without a real-time collaborative Convex workspace.",
      },
      {
        dimension: "Outbound deliverability, security gates & portability",
        leftLabel:
          "Resend (AWS SES-backed) outbound with fail-closed MX/SPF/2048-bit RSA DKIM checks, RFC 1035 255-char split DKIM formatting, self-only test emails, domain-scoped bounce suppressions, 23-hour HMAC idempotent retries, AES-256-GCM encrypted DKIM keys, and full MIT self-hosting portability.",
        rightLabel:
          "Routes outbound mail over proprietary shared SMTP clusters with strict anti-spam operational rules, without a BYO Resend/Convex/OpenRouter mode or auditable open-source codebase to self-host.",
      },
    ],
    capabilitiesHeading:
      "Why developer teams choose HustleMail for custom-domain email",
    capabilities: [
      {
        title: "Git pull-request change control for mailboxes & routes",
        detail:
          "Declare founder@, support@, billing@, ops@, and security@ in typed mail.config.ts validated deterministically by @hustlemail/config and bun run config:validate before changing DNS.",
      },
      {
        title: "Transparent tier path across single-domain & multi-domain ops",
        detail:
          "Run 1 flagship managed domain on Pro ($8/month flat, unlimited mailboxes), run unlimited domains at $0/mo on Free Forever (BYO Resend/Convex/OpenRouter/Uploadthing keys) or Free MIT Self-Hosted OSS, or choose Managed ($80/domain/month) for white-glove multi-domain operations.",
      },
      {
        title: "Fail-closed deliverability, bounce suppression & HMAC retries",
        detail:
          "Audit Resend custom-domain sync, fallback-to-custom sender promotion, soft vs hard bounce classification, 23-hour HMAC retry safety, Svix webhook verification, and AES-256-GCM RSA-2048 DKIM keys directly in live interactive tools.",
      },
      {
        title: "Real-time shared Web Mail with Pro labels & inbox rules",
        detail:
          "Triage shared team inboxes in real-time Convex Web Mail with OpenRouter spam thresholds, up to 50 Pro WCAG-AA labels, up to 25 zero-ReDoS Pro inbox rules per writable box, and revocable Clerk RBAC.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Developer Multi-Box Workspace",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring personal, shared, and alias boxes with explicit fan-out routes and catch-all triage.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Multi-domain deployments use Free Forever ($0 BYO), MIT Self-Hosted OSS, or Managed ($80/domain/month)—Pro covers 1 managed domain. Architectural scope note: MXroute ships traditional multi-domain desktop IMAP/POP3/SMTP hosting today; HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend), @hustlemail/cli, and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today), with desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming on the Phase 2 roadmap.",
    faqs: [
      {
        question:
          "How does HustleMail compare to MXroute for custom-domain email workflows?",
        answer:
          "MXroute provides storage-tiered multi-domain SMTP/IMAP hosting managed via traditional hosting panels. HustleMail provides Git-versioned mail.config.ts, real-time Convex Web Mail for shared team desks, @hustlemail/cli, Svix-verified inbound webhooks, and Resend outbound across Free Forever ($0/mo BYO unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
      },
      {
        question:
          "Should teams pick MXroute if they require native desktop IMAP/SMTP clients today?",
        answer:
          "Yes—if native desktop IMAP/POP3/SMTP client sync is mandatory right now, MXroute ships traditional IMAP/SMTP out of the box. HustleMail ships real-time Convex Web Mail with shared boxes, keyboard shortcuts, custom WCAG-AA labels, and Pro inbox rules today, while desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.",
      },
      {
        question:
          "Can we inspect HustleMail's deliverability, security, and DNS formatting before signing up?",
        answer:
          "Yes. Test all 80 outbound retry and bounce states in /docs/deliverability#outbound-deliverability-simulator, all 90 webhook and DKIM vault probes in /docs/security#security-architecture-inspector, RFC 1035 255-char DKIM splits in /docs/dns#formatter, and cutover checks in /demo#dns-checklist—all export shareable zero-PII Markdown specs locally in your browser.",
      },
    ],
    relatedLinks: [
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Simulate Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries with Markdown export.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Inspect fail-closed Svix HMAC-SHA256 webhooks, AES-256-GCM RSA-2048 DKIM vault encryption, tenant RBAC, and Markdown security briefs.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Preview Cloudflare, Route 53, Namecheap, and Vercel DNS records with RFC 1035 255-char DKIM splits and export Markdown specs.",
        href: "/docs/dns#formatter",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through Pro, Free BYO, or Self-Hosted DNS cutover steps and export a GitHub-flavored Markdown checklist.",
        href: "/demo#dns-checklist",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Simulate OpenRouter spam thresholds, shared-box routing, attachment limits, and Pro rules and export Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-purelymail-for-domains",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Git Config-as-Code vs Minimalist Hosted Mail",
    title: "HustleMail vs Purelymail for Custom Domains",
    metaTitle: "HustleMail vs Purelymail for Domains",
    metaDescription:
      "Compare HustleMail flat-rate domain email ($0 BYO, $8/mo Pro, $80 Managed) vs Purelymail hosted SMTP/IMAP: Git mail.config.ts, CLI & webhooks.",
    summary:
      "Purelymail provides minimalist multi-domain hosted SMTP and IMAP email managed through a web control panel and traditional desktop mail clients. HustleMail takes a developer-native, config-as-code approach: unlimited custom-domain mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, Svix HMAC-SHA256 webhooks, and Resend (AWS SES-backed) outbound on Free Forever ($0 BYO unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
    cardTag: "vs Purelymail",
    ogSubtitle:
      "Flat-rate unlimited domain mailboxes, Git mail.config.ts, Web Mail, CLI & webhooks vs Purelymail SMTP/IMAP.",
    ogBadges: [
      "Git mail.config.ts",
      "Unlimited Mailboxes",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-versioned custom-domain email vs Purelymail minimalist hosted SMTP/IMAP",
    leftColumnTitle: "HustleMail (Config-as-Code + MIT Stack)",
    rightColumnTitle: "Purelymail (Minimalist Multi-Domain Hosting)",
    comparisonRows: [
      {
        dimension: "Domain & mailbox pricing architecture",
        leftLabel:
          "Unlimited personal, shared, and alias mailboxes per domain across every tier: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain), Managed ($80/domain/month white-glove), or Free MIT Self-Hosted OSS.",
        rightLabel:
          "Minimalist multi-domain hosted email accounts billed through a closed-source hosted service model without a BYO Resend/Convex/OpenRouter mode or MIT self-hostable stack.",
      },
      {
        dimension: "Configuration workflow & developer tooling",
        leftLabel:
          "Version-controlled typed mail.config.ts validated by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli (scoped Cloudflare API token DNS deploys and canonical SPF/DMARC defaults), 10 Next.js API routes + 3 Convex HTTP actions, and Svix HMAC-SHA256 inbound webhooks.",
        rightLabel:
          "Managed through a streamlined hosted admin panel and classic mail account settings rather than pull-request-reviewed TypeScript schemas or an open-source Next.js + Convex repository.",
      },
      {
        dimension: "Inbox experience, shared boxes & protocol boundaries",
        leftLabel:
          "Real-time Convex Web Mail engineered for shared team role desks (support@, billing@, ops@, security@), keyboard triage, BCC-free offline draft recovery, up to 50 Pro WCAG-AA labels, up to 25 Pro inbox automation rules per writable box, and Clerk consent RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.",
        rightLabel:
          "Ships traditional IMAP, POP3, and SMTP protocol access for desktop and mobile mail clients alongside hosted webmail out of the box, without a real-time collaborative Convex shared-inbox workspace.",
      },
      {
        dimension: "Outbound deliverability, security gates & portability",
        leftLabel:
          "Resend (AWS SES-backed) outbound with fail-closed MX/SPF/2048-bit RSA DKIM checks, RFC 1035 255-char split DKIM formatting, self-only test emails, domain-scoped bounce suppressions, 23-hour HMAC idempotent retries, AES-256-GCM encrypted DKIM keys, and full MIT self-hosting portability.",
        rightLabel:
          "Routes outbound mail through proprietary hosted SMTP infrastructure managed by the provider without auditable open-source server code or BYO outbound provider portability.",
      },
    ],
    capabilitiesHeading:
      "Why developer teams choose HustleMail for custom-domain email",
    capabilities: [
      {
        title: "Git pull-request workflow for boxes, routes & spam policy",
        detail:
          "Declare founder@, support@, billing@, ops@, and security@ in typed mail.config.ts validated deterministically by @hustlemail/config and bun run config:validate before changing DNS.",
      },
      {
        title: "Clear tier path across single-domain Pro & multi-domain BYO/OSS",
        detail:
          "Run 1 flagship managed domain on Pro ($8/month flat, unlimited mailboxes), run unlimited domains at $0/mo on Free Forever (BYO Resend/Convex/OpenRouter/Uploadthing keys) or Free MIT Self-Hosted OSS, or choose Managed ($80/domain/month) for white-glove multi-domain operations.",
      },
      {
        title: "Fail-closed deliverability, DNS splits & Svix webhook boundary",
        detail:
          "Preview RFC 1035 255-char DKIM splits, inspect Resend custom-domain sync, bounce suppressions, 23-hour HMAC retries, fail-closed Svix HMAC-SHA256 webhooks, and HKDF + AES-256-GCM RSA-2048 DKIM encryption locally in interactive tools.",
      },
      {
        title: "Real-time shared Web Mail with Pro labels & inbox rules",
        detail:
          "Triage shared role inboxes in real-time Convex Web Mail with OpenRouter spam thresholds, up to 50 Pro WCAG-AA labels, up to 25 zero-ReDoS Pro inbox rules per writable box, and revocable Clerk RBAC.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Custom-Domain Developer Stack",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring personal, shared, and alias boxes with explicit fan-out routes and catch-all triage.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "security", displayName: "Security", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Multi-domain deployments use Free Forever ($0 BYO), MIT Self-Hosted OSS, or Managed ($80/domain/month)—Pro covers 1 managed domain. Architectural scope note: Purelymail ships traditional multi-domain desktop IMAP/POP3/SMTP hosting today; HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend), @hustlemail/cli, and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today), with desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming on the Phase 2 roadmap.",
    faqs: [
      {
        question:
          "How does HustleMail compare to Purelymail for custom-domain email?",
        answer:
          "Purelymail offers minimalist multi-domain hosted IMAP and SMTP accounts managed through a closed-source web panel. HustleMail focuses on Git-versioned typed mail.config.ts, real-time Convex Web Mail for shared team desks, @hustlemail/cli, Svix HMAC-SHA256 inbound webhooks, and Resend outbound across Free Forever ($0/mo BYO unlimited domains), Pro ($8/month for 1 managed domain), Managed ($80/domain/month), or Free MIT Self-Hosted OSS.",
      },
      {
        question:
          "Should I choose Purelymail if I need native desktop IMAP and SMTP clients today?",
        answer:
          "Yes—if native desktop IMAP/POP3/SMTP client access is a strict requirement right now, Purelymail ships traditional IMAP/SMTP out of the box. HustleMail ships real-time Convex Web Mail with shared boxes, keyboard shortcuts, custom WCAG-AA labels, and Pro inbox rules today, while desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.",
      },
      {
        question:
          "Can we model domain costs, validate mail.config.ts, and test DNS/deliverability before switching?",
        answer:
          "Yes. Model domain and mailbox totals in /pricing#estimator, validate schemas in /docs#playground, format 255-char DKIM splits in /docs/dns#formatter, trace Resend sync and HMAC retries in /docs/deliverability#outbound-deliverability-simulator, and plan self-hosting vs Pro in /docs/self-hosting#self-hosting-readiness-planner—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description:
          "Compare Free Forever ($0 BYO), Pro ($8/month), and Managed ($80/domain/month) across custom domains and mailboxes.",
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure boxes, routes, spam thresholds, and attachments with live @hustlemail/config validation and Markdown export.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Preview Cloudflare, Route 53, Namecheap, and Vercel DNS records with RFC 1035 255-char DKIM splits and Markdown specs.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Simulate Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Compare running MIT Self-Hosted OSS against Pro ($8/month) with .env.example-safe Markdown readiness checklists.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-mailgun-routes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Git Config-as-Code vs Inbound Route API",
    title: "HustleMail vs Mailgun Routes for Custom Domains",
    metaTitle: "HustleMail vs Mailgun Routes",
    metaDescription: `Compare HustleMail flat-rate domain mailboxes (${FREE_TIER.price} BYO, ${PRO_TIER.price}/mo ${PRO_TIER.name}, ${MANAGED_TIER.price} ${MANAGED_TIER.name}) vs Mailgun Routes: Git mail.config.ts, Web Mail & CLI.`,
    summary: `Mailgun Routes evaluates inbound route expressions to forward messages or POST parsed MIME payloads to developer webhooks, without providing a first-class hosted team mailbox UI or a Git-versioned domain repository. HustleMail delivers flat-rate unlimited custom-domain mailboxes declared in typed mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend (AWS SES-backed) outbound on ${FREE_TIER.name} (${FREE_TIER.price} BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "vs Mailgun Routes",
    ogSubtitle:
      "Flat-rate domain mailboxes, Git mail.config.ts, Web Mail, CLI & Svix webhooks vs Mailgun Routes.",
    ogBadges: [
      "Git mail.config.ts",
      "Unlimited Mailboxes",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-versioned team mailboxes vs Mailgun Routes inbound webhook engine",
    leftColumnTitle: "HustleMail (Mailboxes + Config-as-Code)",
    rightColumnTitle: "Mailgun Routes (Inbound Routing API)",
    comparisonRows: [
      {
        dimension: "Hosted team mailbox UI & shared role desks",
        leftLabel: `Ships real-time Convex Web Mail for unlimited personal, shared, and alias mailboxes (support@, billing@, ops@, security@) with keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.`,
        rightLabel:
          "Focuses on inbound route expressions that forward messages or store/POST payloads to developer HTTP endpoints rather than offering a built-in collaborative multi-mailbox web client for operators.",
      },
      {
        dimension: "Configuration workflow & version control",
        leftLabel:
          "Declares domains, boxes, fan-out routes, OpenRouter spam thresholds, attachment policies, and Resend outbound in typed Git-versioned mail.config.ts validated deterministically by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli.",
        rightLabel:
          "Manages inbound route priority expressions via a proprietary hosted API or web control panel rather than a repo-native TypeScript mailbox schema with an MIT self-hostable Next.js + Convex stack.",
      },
      {
        dimension: "Webhooks, API auth & extensibility boundaries",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) plus 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs and 3 Convex HTTP actions. No user-mintable static REST API keys or built-in arbitrary HTTP route forwarding webhooks ship today—teams extend the MIT convex/ handlers directly.",
        rightLabel:
          "Ships arbitrary user-configured inbound HTTP webhook forwarding rules, MIME parsing, SMTP relay credentials, and static API keys out of the box for headless programmatic mail pipelines.",
      },
      {
        dimension: "Pricing structure & outbound deliverability model",
        leftLabel: `Flat-rate domain pricing with unlimited mailboxes across every tier: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain on Resend's shared IP pool), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with fail-closed MX/SPF/255-char split DKIM checks, bounce suppressions, and 23-hour HMAC retries.`,
        rightLabel:
          "Commercial email API platform oriented around usage-based sending and inbound routing tiers without a BYO Resend/Convex/OpenRouter mode or MIT open-source team mailbox deployment.",
      },
    ],
    capabilitiesHeading:
      "Why developer teams pair config-as-code routing with HustleMail mailboxes",
    capabilities: [
      {
        title: "Full team inbox workspace—not just raw forwarding rules",
        detail:
          "Give founders, engineering, support, and billing operators dedicated shared mailboxes with real-time Convex subscriptions, verified custom-domain replies, and draft recovery instead of building a custom webmail UI on top of inbound webhooks.",
      },
      {
        title: "Pull-request-reviewed routing in typed mail.config.ts",
        detail:
          "Model exact mailbox fan-out, catch-all fallbacks, OpenRouter spam thresholds, and attachment storage in mail.config.ts validated by @hustlemail/config and bun run config:validate before touching production DNS.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex code",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (503 unset secret, 413 >512 KiB, 401 bad signature/timestamp), and engineering teams can inspect or extend the MIT convex/ handlers without vendor lock-in.",
      },
      {
        title: "Predictable domain-level tiers from BYO to Managed",
        detail: `Start at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO Resend, Convex, OpenRouter, and Uploadthing keys across unlimited domains), upgrade ${PRO_TIER.includedManagedDomains} flagship domain to ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), self-host the MIT stack, or choose ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}).`,
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Repo-Native Routing & Team Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining explicit fan-out routes, shared role mailboxes, alias forwarding, and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "ops", displayName: "Platform Ops", type: "shared" },
    { name: "webhooks", displayName: "Inbound Triage", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    webhooks: ["webhooks", "ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: Mailgun Routes ships arbitrary user-configured inbound HTTP webhook forwarding rules, MIME parsing, SMTP relay credentials, and static API keys out of the box. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured outbound webhook push fan-out today—teams can extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How does HustleMail differ from Mailgun Routes for custom-domain email?",
        answer: `Mailgun Routes is an inbound routing and webhook API engine that forwards or POSTs parsed inbound messages to your own endpoints without shipping a hosted team mailbox UI or a Git-versioned domain config repo. HustleMail combines Git-tracked mail.config.ts, real-time Convex Web Mail with unlimited shared mailboxes, @hustlemail/cli, Svix-verified inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should an engineering team pick Mailgun Routes instead of HustleMail?",
        answer:
          "Choose Mailgun Routes if you strictly want headless, user-configured arbitrary HTTP webhook forwarding rules, raw MIME parsing, static API keys, and SMTP relay credentials with zero hosted team inbox UI. Choose HustleMail when you want real-time collaborative Web Mail for custom-domain role desks backed by Git-reviewed mail.config.ts—and remember you can extend HustleMail's MIT convex/ handlers directly for custom webhook workflows, while standalone port-25 SMTP (packages/smtp) and desktop IMAP proxy are Phase 2 roadmap items.",
      },
      {
        question:
          "Can developers test routing traces, API schemas, and domain costs before switching?",
        answer:
          "Yes. Model domain and mailbox totals in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder, and simulate shared-box fan-out and Pro inbox rules in /docs/spam-and-routing#simulator—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across domains and mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure boxes, routes, spam thresholds, and attachment policies with live @hustlemail/config validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Developer Email Infrastructure as Code",
        description:
          "See how engineering teams manage boxes, routes, spam AI, and Resend outbound inside a Git-tracked repository.",
        href: "/use-cases/developer-email-infrastructure-as-code",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-postmark-inbound",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Git Config-as-Code vs Inbound Webhook Parser",
    title: "HustleMail vs Postmark Inbound for Domains",
    metaTitle: "HustleMail vs Postmark Inbound",
    metaDescription: `Compare HustleMail flat-rate domain mailboxes (${FREE_TIER.price} BYO, ${PRO_TIER.price}/mo ${PRO_TIER.name}, ${MANAGED_TIER.price} ${MANAGED_TIER.name}) vs Postmark Inbound: Git mail.config.ts, Web Mail & CLI.`,
    summary: `Postmark Inbound parses incoming transactional messages into JSON payloads posted to a developer webhook URL, without shipping a hosted shared team mailbox UI, a custom-domain mailbox catalog, or a Git-versioned config-as-code domain repository. HustleMail delivers flat-rate unlimited custom-domain mailboxes declared in typed mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend (AWS SES-backed) outbound on ${FREE_TIER.name} (${FREE_TIER.price} BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "vs Postmark Inbound",
    ogSubtitle:
      "Flat-rate domain mailboxes, Git mail.config.ts, Web Mail, CLI & Svix webhooks vs Postmark Inbound.",
    ogBadges: [
      "Git mail.config.ts",
      "Unlimited Mailboxes",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-versioned team mailboxes vs Postmark Inbound webhook JSON parser",
    leftColumnTitle: "HustleMail (Mailboxes + Config-as-Code)",
    rightColumnTitle: "Postmark Inbound (Webhook JSON Parser)",
    comparisonRows: [
      {
        dimension: "Hosted shared team mailbox UI & role catalog",
        leftLabel: `Ships real-time Convex Web Mail for unlimited personal, shared, and alias mailboxes (support@, billing@, ops@, inbound@) with keyboard triage, BCC-free offline draft backup, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC. Desktop IMAP proxy is on the Phase 2 roadmap.`,
        rightLabel:
          "Focuses on converting inbound MIME messages into structured JSON webhook POST requests for your application server rather than providing a hosted collaborative team inbox UI or custom-domain mailbox catalog.",
      },
      {
        dimension: "Config-as-code domain repo & CLI workflow",
        leftLabel:
          "Models domains, boxes, fan-out routes, OpenRouter spam thresholds, attachment policies, and Resend outbound in Git-versioned mail.config.ts validated deterministically by @hustlemail/config Zod schemas and bun run config:validate, paired with @hustlemail/cli.",
        rightLabel:
          "Configures inbound forwarding addresses and webhook URLs inside a hosted transactional dashboard or provider API without a repo-native TypeScript mailbox schema or MIT self-hostable Next.js + Convex mail workspace.",
      },
      {
        dimension: "Webhooks, API auth & extensibility boundaries",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) plus 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs and 3 Convex HTTP actions. No user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out ship today—teams extend the MIT convex/ handlers directly.",
        rightLabel:
          "Ships direct inbound MIME-to-JSON webhook delivery to user-supplied HTTP endpoints, stripped reply parsing, and static server API tokens out of the box for headless application ingestion.",
      },
      {
        dimension: "Pricing structure & outbound deliverability model",
        leftLabel: `Flat-rate domain pricing with unlimited mailboxes across every tier: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain on Resend's shared IP pool), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with fail-closed MX/SPF/255-char split DKIM checks, bounce suppressions, and 23-hour HMAC retries.`,
        rightLabel:
          "Commercial transactional email API platform priced around message-volume tiers without a BYO Resend/Convex/OpenRouter mode or MIT open-source shared team mailbox deployment.",
      },
    ],
    capabilitiesHeading:
      "Why engineering teams choose HustleMail over rolling a custom inbox on webhook parsers",
    capabilities: [
      {
        title: "Production shared Web Mail instead of hand-built inbox UIs",
        detail:
          "Skip building threading, search, drafts, labels, RBAC, and verified reply composition on top of raw inbound JSON payloads—HustleMail ships a real-time Convex Web Mail workspace ready for founders and ops teams on day one.",
      },
      {
        title: "Git-versioned mailbox catalog & routing in mail.config.ts",
        detail:
          "Declare every personal, shared, and alias box alongside fan-out routes, OpenRouter spam thresholds, and attachment storage in typed mail.config.ts verified by @hustlemail/config and bun run config:validate.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex extensibility",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (503 unset secret, 413 >512 KiB, 401 bad signature/timestamp), and developers can extend the MIT convex/ handlers directly for downstream app pipelines.",
      },
      {
        title: "Flat-rate domain tiers from BYO keys to Managed white-glove",
        detail: `Start at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO Resend, Convex, OpenRouter, and Uploadthing keys across unlimited domains), run ${PRO_TIER.includedManagedDomains} managed domain on ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), self-host the MIT stack, or choose ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}).`,
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Domain Mailboxes & Inbound Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining shared team boxes, inbound triage routing, alias forwarding, and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "inbound", displayName: "Inbound Triage", type: "shared" },
    { name: "ops", displayName: "Engineering Ops", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    inbound: ["inbound", "ops"],
    "*": ["inbound"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: Postmark Inbound delivers direct inbound MIME-to-JSON webhook POSTs to user-supplied HTTP endpoints and ships static server tokens out of the box for headless transactional apps. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—teams can extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How does HustleMail differ from Postmark Inbound for custom-domain email?",
        answer: `Postmark Inbound is a transactional inbound JSON webhook parser that turns incoming emails into HTTP POST payloads for your app without shipping a hosted shared team mailbox UI, custom-domain mailbox catalog, or Git-versioned config-as-code domain repo. HustleMail combines typed Git-tracked mail.config.ts, real-time Convex Web Mail with unlimited shared mailboxes, @hustlemail/cli, Svix-verified inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should a developer team pick Postmark Inbound instead of HustleMail?",
        answer:
          "Choose Postmark Inbound if you strictly want a headless transactional MIME-to-JSON webhook endpoint with static server API tokens and no hosted human team inbox UI. Choose HustleMail when your team needs real-time collaborative Web Mail for custom-domain role desks backed by Git-reviewed mail.config.ts—and note you can extend HustleMail's MIT convex/ handlers directly for custom internal webhooks, while standalone port-25 SMTP (packages/smtp) and desktop IMAP proxy are Phase 2 roadmap items.",
      },
      {
        question:
          "Can developers inspect API routes, simulate routing, and estimate domain costs before adopting?",
        answer:
          "Yes. Model domain and mailbox totals in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder, and trace shared-box fan-out and Pro inbox rules in /docs/spam-and-routing#simulator—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across domains and mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure boxes, routes, spam thresholds, and attachment policies with live @hustlemail/config validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod validation against manual web admin dashboards.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-sendgrid-inbound-parse",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Developer Comparison",
    title: "HustleMail vs SendGrid Inbound Parse",
    metaTitle: "HustleMail vs SendGrid Inbound Parse",
    metaDescription: `Compare HustleMail's Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs SendGrid Inbound Parse multipart webhook POSTs.`,
    summary: `SendGrid Inbound Parse routes incoming messages for a parse hostname into raw multipart/form-data HTTP POST webhooks—giving developers raw ingestion payloads without a hosted team mailbox UI, custom-domain mailbox catalog, or config-as-code domain repository. HustleMail ships unlimited custom-domain mailboxes, Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 webhooks, and Resend (AWS SES-backed) outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Developer Compare",
    ogSubtitle:
      "Git mail.config.ts, Convex Web Mail & unlimited mailboxes vs raw multipart/form-data inbound webhook parsing.",
    ogBadges: [
      "Git mail.config.ts",
      "Shared Web Mail UI",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail developer mail workspace vs SendGrid Inbound Parse webhooks",
    leftColumnTitle: "HustleMail (Mailboxes + Config + Web Mail)",
    rightColumnTitle: "SendGrid Inbound Parse (Webhook Parser)",
    comparisonRows: [
      {
        dimension: "Hosted team mailboxes & shared Web Mail UI",
        leftLabel: `Real-time Convex Web Mail for unlimited personal, shared, and alias mailboxes with threading, full-text search, keyboard shortcuts, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC.`,
        rightLabel:
          "Delivers raw multipart/form-data webhook POST payloads to your HTTP endpoint; ships no hosted team mailbox catalog, shared inbox UI, draft editor, or human reply workspace.",
      },
      {
        dimension: "Config-as-code domain repo & CLI workflow",
        leftLabel:
          "Every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, attachment policy, and Resend outbound setting lives in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Maps parse hostnames and destination webhook URLs inside a hosted dashboard or provider API without a repo-native TypeScript mailbox schema or MIT self-hostable Next.js + Convex mail workspace.",
      },
      {
        dimension: "Webhook verification, API auth & extensibility",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) plus 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs and 3 Convex HTTP actions. No user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out ship today—teams extend the MIT convex/ handlers directly.",
        rightLabel:
          "Posts parsed form fields or raw MIME streams directly to user-supplied HTTP endpoints for headless ingestion pipelines, requiring developers to implement their own storage, replay defense, threading, and outbound reply UI.",
      },
      {
        dimension: "Pricing structure & outbound deliverability model",
        leftLabel: `Flat-rate domain pricing with unlimited mailboxes across every tier: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain on Resend's shared IP pool), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with fail-closed MX/SPF/255-char split DKIM checks, bounce suppressions, and 23-hour HMAC retries.`,
        rightLabel:
          "Commercial cloud email API platform structured around hosted API plans and message volume without a BYO Resend/Convex/OpenRouter mode or MIT open-source shared team mailbox deployment.",
      },
    ],
    capabilitiesHeading:
      "Why developer teams choose HustleMail over wiring a team inbox onto multipart webhook parsers",
    capabilities: [
      {
        title: "Real-time shared Web Mail instead of maintaining custom inbox plumbing",
        detail:
          "Skip parsing multipart/form-data attachments, reconciling MIME thread headers, and building draft editors from scratch—HustleMail ships a live Convex Web Mail client ready for engineering and ops desks on day one.",
      },
      {
        title: "Git-versioned mailbox catalog & routing in mail.config.ts",
        detail:
          "Commit every personal, shared, and alias box alongside fan-out routes, OpenRouter spam thresholds, and attachment storage policies in typed mail.config.ts validated by @hustlemail/config and @hustlemail/cli.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex extensibility",
        detail:
          "Inbound Resend webhooks pass constant-time Svix HMAC-SHA256 checks (503 unset secret, 413 >512 KiB, 401 invalid signature/timestamp), and engineers can extend the MIT convex/ codebase directly for internal downstream pipelines.",
      },
      {
        title: "Flat-rate domain tiers from BYO keys to Managed white-glove",
        detail: `Start at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO Resend, Convex, OpenRouter, and Uploadthing keys across unlimited domains), run ${PRO_TIER.includedManagedDomains} managed domain on ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), self-host the MIT stack, or choose ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}).`,
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Domain Mailboxes & Inbound Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining shared ops boxes, inbound webhook triage routing, alias forwarding, and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "parse", displayName: "Inbound Triage", type: "shared" },
    { name: "ops", displayName: "Platform Ops", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    parse: ["parse", "ops"],
    "*": ["parse"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: SendGrid Inbound Parse streams raw multipart/form-data (or raw MIME) webhook POSTs directly to user-supplied HTTP endpoints for headless ingestion pipelines. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—teams can extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How does HustleMail differ from SendGrid Inbound Parse for custom-domain email?",
        answer: `SendGrid Inbound Parse converts incoming email for a parse hostname into raw multipart/form-data HTTP POST payloads for your backend without shipping a hosted shared team mailbox UI, custom-domain mailbox catalog, or Git-versioned config-as-code domain repo. HustleMail unifies typed Git-tracked mail.config.ts, real-time Convex Web Mail with unlimited shared mailboxes, @hustlemail/cli, Svix-verified inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should an engineering team pick SendGrid Inbound Parse instead of HustleMail?",
        answer:
          "Choose SendGrid Inbound Parse when you strictly need headless multipart/form-data or raw MIME webhook POST ingestion into an existing custom backend with zero hosted human team mailbox UI. Choose HustleMail when your team wants collaborative real-time Web Mail for custom-domain role desks backed by Git-reviewed mail.config.ts—and note teams can extend HustleMail's MIT convex/ handlers directly for internal pipelines, while standalone port-25 SMTP (packages/smtp) and desktop IMAP proxy are Phase 2 roadmap items.",
      },
      {
        question:
          "Can developers inspect API routes, simulate routing, and estimate domain costs before adopting?",
        answer:
          "Yes. Model domain and mailbox totals in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder, and trace shared-box fan-out and Pro inbox rules in /docs/spam-and-routing#simulator—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across domains and mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure boxes, routes, spam thresholds, and attachment policies with live @hustlemail/config validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod validation against manual web admin dashboards.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-aws-ses-inbound",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Developer Comparison",
    title: "HustleMail vs AWS SES Inbound",
    metaTitle: "HustleMail vs AWS SES Inbound",
    metaDescription: `Compare HustleMail's Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs DIY AWS SES Inbound receipt rules, S3 buckets & Lambda.`,
    summary: `DIY AWS SES Inbound pipes incoming domain mail through SES Receipt Rules into raw MIME objects in S3 buckets, SNS topics, IAM policies, and custom AWS Lambda parsers—leaving engineering teams to build storage, threading, drafts, RBAC, and human reply tooling from scratch. HustleMail ships unlimited custom-domain mailboxes, Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Developer Compare",
    ogSubtitle:
      "Git mail.config.ts, Convex Web Mail & unlimited mailboxes vs DIY AWS SES receipt rules, S3 buckets & Lambda parsers.",
    ogBadges: [
      "Git mail.config.ts",
      "Shared Web Mail UI",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail turnkey developer mail workspace vs DIY AWS SES Inbound pipelines",
    leftColumnTitle: "HustleMail (Mailboxes + Config + Web Mail)",
    rightColumnTitle: "DIY AWS SES Inbound (Receipt Rules + S3 + Lambda)",
    comparisonRows: [
      {
        dimension: "Hosted team mailboxes & shared Web Mail UI",
        leftLabel: `Real-time Convex Web Mail for unlimited personal, shared, and alias mailboxes with threading, full-text search, keyboard shortcuts, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC.`,
        rightLabel:
          "Writes raw MIME messages to S3 buckets or triggers SNS/Lambda functions; ships no hosted team mailbox catalog, shared inbox UI, draft editor, or human reply workspace.",
      },
      {
        dimension: "Declarative config-as-code domain repo & CLI",
        leftLabel:
          "Every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, attachment policy, and Resend outbound setting lives in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Requires maintaining SES Receipt Rule Sets, S3 bucket policies, SNS subscriptions, IAM roles, and custom MIME parser code across cloud templates without a repo-native mailbox schema.",
      },
      {
        dimension: "Webhooks, API boundaries & MIT extensibility",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) plus 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs and 3 Convex HTTP actions. No user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out ship today—teams extend the MIT convex/ handlers directly.",
        rightLabel:
          "Gives low-level control over raw S3 object triggers, SNS notifications, and custom AWS Lambda runtimes, while leaving MIME parsing, attachment virus/extension guards, reply threading, and user auth entirely to your team.",
      },
      {
        dimension: "Pricing model & outbound deliverability workflow",
        leftLabel: `Flat-rate domain pricing with unlimited mailboxes across every tier: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain on Resend's shared IP pool), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with fail-closed MX/SPF/255-char split DKIM checks, bounce suppressions, and 23-hour HMAC retries.`,
        rightLabel:
          "Metered cloud primitives billed separately across SES inbound receipt rules, S3 object storage/requests, SNS fan-out, and Lambda execution, plus ongoing engineering maintenance for a human reply stack.",
      },
    ],
    capabilitiesHeading:
      "Why engineering teams pick HustleMail over hand-rolling S3 + SNS + Lambda inbox glue",
    capabilities: [
      {
        title: "Real-time shared Web Mail ready on day one—no custom MIME parsers",
        detail:
          "Skip writing AWS Lambda MIME decoders, reconciling In-Reply-To headers from raw S3 blobs, and securing presigned attachment URLs—HustleMail ships live Convex Web Mail with auth-scoped attachment downloads and zero public storage URLs.",
      },
      {
        title: "Git-versioned mailbox & routing schema in mail.config.ts",
        detail:
          "Commit personal, shared, and alias boxes, fan-out routes, OpenRouter spam scoring thresholds, and attachment policies in typed mail.config.ts validated locally by @hustlemail/config and @hustlemail/cli.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex extensibility",
        detail:
          "Shipped Resend Inbound webhooks verify Svix HMAC-SHA256 signatures fail-closed into Convex (503 unset secret, 413 >512 KiB, 401 invalid signature/timestamp), and teams can extend the MIT convex/ handlers directly without maintaining IAM/SNS boilerplate.",
      },
      {
        title: "Flat-rate predictable tiers from BYO keys to MIT Self-Hosted",
        detail: `Start at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO Resend, Convex, OpenRouter, and Uploadthing keys across unlimited domains), run ${PRO_TIER.includedManagedDomains} managed domain on ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), self-host the MIT stack, or choose ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}).`,
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Declarative Domain Mailboxes & Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) replacing manual receipt rules and S3/Lambda glue with typed mailboxes, fan-out routing, and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "inbound", displayName: "Inbound Triage", type: "shared" },
    { name: "ops", displayName: "Platform Ops", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    inbound: ["inbound", "ops"],
    "*": ["inbound"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: DIY AWS SES Inbound writes raw MIME emails to S3 buckets or dispatches SNS/Lambda actions for headless AWS-native ingestion pipelines. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers can extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How does HustleMail differ from DIY AWS SES Inbound with S3, SNS, and Lambda?",
        answer: `DIY AWS SES Inbound uses SES Receipt Rules to deposit raw MIME objects into S3 buckets or invoke SNS/Lambda parsers—giving you low-level AWS plumbing without a hosted shared team mailbox UI, draft editor, Clerk RBAC, or declarative Git mail.config.ts repo. HustleMail unifies typed mail.config.ts, real-time Convex Web Mail with unlimited shared mailboxes, @hustlemail/cli, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should an engineering team build on AWS SES Inbound instead of HustleMail?",
        answer:
          "Choose DIY AWS SES Inbound when you strictly need headless raw-MIME archival directly into private AWS S3 buckets or internal AWS Lambda event pipelines with zero human shared mailbox UI. Choose HustleMail when your team needs collaborative real-time Web Mail for custom-domain role desks backed by Git-reviewed mail.config.ts—and note teams can extend HustleMail's MIT convex/ codebase directly for internal workflows, while standalone port-25 SMTP (packages/smtp) and desktop IMAP proxy are Phase 2 roadmap items.",
      },
      {
        question:
          "Can engineers compare self-hosting effort, inspect APIs, and model flat-rate domain costs before migrating?",
        answer:
          "Yes. Model domain and mailbox spend in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, evaluate self-hosting readiness and TCO vs Pro in /docs/self-hosting#self-hosting-readiness-planner, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across domains and mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure boxes, routes, spam thresholds, and attachment policies with live @hustlemail/config validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Self-Hosting Readiness & TCO Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Developer Email Infrastructure as Code",
        description:
          "See how engineering teams manage domains, routes, spam scoring, and Resend outbound inside Git-tracked mail.config.ts.",
        href: "/use-cases/developer-email-infrastructure-as-code",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-amazon-workmail",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Suite Comparison",
    title: "HustleMail vs Amazon WorkMail",
    metaTitle: "HustleMail vs Amazon WorkMail",
    metaDescription: `Compare HustleMail's flat-rate Git mail.config.ts & Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs per-seat Amazon WorkMail corporate mailboxes.`,
    summary: `Amazon WorkMail provides an AWS-hosted corporate mailbox suite billed per user seat with AWS console, directory, and organization administration plus separate cloud serverless wiring when teams need programmatic inbound workflows. HustleMail takes a domain-level, config-as-code approach—delivering unlimited custom-domain mailboxes in Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Suite Compare",
    ogSubtitle:
      "Flat-rate unlimited mailboxes, Git mail.config.ts & Convex Web Mail vs per-seat Amazon WorkMail corporate mail.",
    ogBadges: [
      "Flat-Rate Mailboxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code workspace vs per-seat Amazon WorkMail",
    leftColumnTitle: "HustleMail (Flat-Rate Mailboxes + Git Config)",
    rightColumnTitle: "Amazon WorkMail (Per-Seat AWS Corporate Suite)",
    comparisonRows: [
      {
        dimension: "Pricing model for role & team mailboxes",
        leftLabel: `Flat-rate domain pricing with unlimited personal, shared, and alias mailboxes: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
        rightLabel:
          "Billed per enabled user mailbox seat under an AWS organization, increasing monthly recurring costs as teams add individual staff and dedicated role inboxes.",
      },
      {
        dimension: "Configuration, provisioning & change review",
        leftLabel:
          "Every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, attachment policy, and Resend outbound setting lives in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Managed through the AWS console, directory services, and organization administration panels without a repo-native typed mail.config.ts pull-request workflow.",
      },
      {
        dimension: "Shared Web Mail UX & desktop protocol trade-off",
        leftLabel: `Real-time Convex Web Mail with threading, full-text search, keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC. Desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.`,
        rightLabel:
          "Targets traditional corporate desktop mail clients (IMAP/ActiveSync/EWS) and calendar workflows inside an AWS-managed directory, rather than a Git-versioned shared team Web Mail workspace.",
      },
      {
        dimension: "Programmatic inbound workflows & MIT extensibility",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) plus 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs and 3 Convex HTTP actions. Teams extend the MIT convex/ handlers directly without extra cloud glue.",
        rightLabel:
          "Requires wiring separate cloud serverless functions and message-flow rules outside the corporate mailbox UI whenever teams need custom programmatic inbound pipelines.",
      },
    ],
    capabilitiesHeading:
      "Why founders, ops teams & developers choose HustleMail over per-seat corporate suites",
    capabilities: [
      {
        title: "Zero per-mailbox seat tax for support@, billing@, ops@ & team boxes",
        detail: `Create unlimited personal, shared, and alias boxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} or across unlimited domains at ${FREE_TIER.price}/mo with BYO keys—never rationing role addresses to avoid per-user fees.`,
      },
      {
        title: "Git-tracked mail.config.ts & @hustlemail/cli instead of console click-ops",
        detail:
          "Review routing changes, catch-all fallbacks, OpenRouter spam thresholds, and attachment policies in pull requests validated locally by @hustlemail/config and bun run config:validate.",
      },
      {
        title: "Real-time shared Convex Web Mail with RBAC & auth-scoped attachments",
        detail: `Triage shared desks together in Convex Web Mail with owner/member/readonly Clerk RBAC, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and zero-public-URL attachment downloads.`,
      },
      {
        title: "Svix HMAC-SHA256 inbound webhooks & MIT-extensible backend",
        detail:
          "Verify Resend Inbound payloads fail-closed in Convex (POST /webhooks/resend) alongside 10 Next.js API routes and 3 Convex HTTP actions—with full MIT source code to self-host or extend directly.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Team & Role Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring unlimited founder, shared department, and alias mailboxes without per-seat directory administration.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    "ops",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "security", displayName: "Security Desk", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder", "support"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    security: ["security", "ops"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: Amazon WorkMail is an AWS-hosted corporate email and calendaring service billed per user seat with native desktop protocol support; check current AWS documentation for up-to-date WorkMail pricing and regional availability. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items; HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations.`,
    faqs: [
      {
        question:
          "How does HustleMail differ from Amazon WorkMail for custom-domain teams?",
        answer: `Amazon WorkMail bills per enabled corporate user seat under AWS directory and organization management, whereas HustleMail prices by domain with unlimited mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should an organization choose Amazon WorkMail instead of HustleMail?",
        answer:
          "Choose Amazon WorkMail if your organization specifically requires AWS-directory-managed corporate calendaring and native desktop IMAP or ActiveSync clients today. Choose HustleMail when you want flat-rate unlimited role and team mailboxes, Git-reviewed mail.config.ts routing, real-time shared Convex Web Mail, and MIT-extensible inbound webhook workflows—noting desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.",
      },
      {
        question:
          "Can teams model domain cost savings and verify DNS and API specs before migrating?",
        answer:
          "Yes. Compare flat-rate domain pricing against per-seat spend in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, prepare MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) against per-seat mailbox billing.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure personal, shared, and alias mailboxes with live @hustlemail/config Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Plan zero-downtime MX, SPF, 2048-bit DKIM, and DMARC cutovers across Route 53, Cloudflare, Namecheap, or Vercel DNS.",
        href: "/docs/dns",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Flat-Rate vs Per-Seat Email Pricing",
        description:
          "See why domain-level flat pricing avoids rationing support@, billing@, and team role addresses as teams grow.",
        href: "/compare/flat-rate-vs-per-seat-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-rackspace-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Hosted Mail Comparison",
    title: "HustleMail vs Rackspace Email",
    metaTitle: "HustleMail vs Rackspace Email",
    metaDescription: `Compare HustleMail's flat-rate Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs per-mailbox Rackspace Email business hosting.`,
    summary: `Rackspace Email delivers per-mailbox hosted business email administered through a web control panel, where adding staff or dedicated department addresses expands per-seat licensing and programmatic inbound workflows require separate infrastructure. HustleMail uses domain-level flat pricing and config-as-code—giving teams unlimited custom-domain mailboxes declared in Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Hosted Compare",
    ogSubtitle:
      "Flat-rate unlimited mailboxes, Git mail.config.ts & Convex Web Mail vs per-mailbox Rackspace Email hosting.",
    ogBadges: [
      "Flat-Rate Mailboxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code workspace vs per-mailbox Rackspace Email",
    leftColumnTitle: "HustleMail (Flat-Rate Mailboxes + Git Config)",
    rightColumnTitle: "Rackspace Email (Per-Mailbox Control Panel Hosting)",
    comparisonRows: [
      {
        dimension: "Pricing model for team & department addresses",
        leftLabel: `Flat-rate domain pricing with unlimited personal, shared, and alias mailboxes: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
        rightLabel:
          "Per-mailbox business email licensing where every individual account and dedicated department inbox adds recurring seat charges.",
      },
      {
        dimension: "Provisioning, routing rules & change control",
        leftLabel:
          "Every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, attachment policy, and Resend outbound setting lives in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Configured manually inside a hosted administrative control panel without a repo-native typed mail.config.ts schema or pull-request review history.",
      },
      {
        dimension: "Shared Web Mail triage & desktop protocol trade-off",
        leftLabel: `Real-time Convex Web Mail with threading, full-text search, keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC. Desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.`,
        rightLabel:
          "Built around classic individual webmail and desktop IMAP/POP/SMTP client hosting rather than a Git-versioned shared team Web Mail workspace.",
      },
      {
        dimension: "Programmatic inbound pipelines & MIT source ownership",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap), 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs, and 3 Convex HTTP actions—with MIT-licensed convex/ handlers ready to extend.",
        rightLabel:
          "Adding event-driven inbound webhooks, custom routing code, or application queue ingestion requires standing up separate email-parsing infrastructure outside the hosted mailbox panel.",
      },
    ],
    capabilitiesHeading:
      "Why growing teams & developers pick HustleMail over per-mailbox business hosting",
    capabilities: [
      {
        title: "Unlimited role & team mailboxes without per-mailbox license creep",
        detail: `Create dedicated founder@, support@, billing@, ops@, and department boxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} or across unlimited domains at ${FREE_TIER.price}/mo with BYO keys—instead of paying per mailbox as headcount and workflows grow.`,
      },
      {
        title: "Pull-request-reviewed mail.config.ts & @hustlemail/cli automation",
        detail:
          "Keep boxes, fan-out routes, catch-all policies, OpenRouter spam thresholds, and attachment rules inside Git, validated locally via @hustlemail/config and bun run config:validate before deployment.",
      },
      {
        title: "Real-time shared Convex Web Mail with Clerk RBAC & safe attachments",
        detail: `Collaborate across shared desks in Convex Web Mail with owner/member/readonly Clerk RBAC, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, BCC-free draft backup, and zero-public-URL attachment downloads.`,
      },
      {
        title: "Fail-closed Svix webhooks & MIT-extensible Next.js + Convex stack",
        detail:
          "Ingest inbound mail directly through constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend) alongside 10 Next.js API routes and 3 Convex HTTP actions—or self-host the entire MIT codebase.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Department & Team Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring unlimited team, shared department, and alias mailboxes without per-mailbox control-panel click-ops.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    "ops",
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Accounts", type: "shared" },
    { name: "sales", displayName: "Inbound Sales", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder", "support"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    sales: ["sales", "founder"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: Rackspace Email is a per-mailbox hosted business email platform managed through an administrative control panel with traditional desktop protocol access; check current provider documentation for up-to-date plans and features. HustleMail ships real-time Convex Web Mail, Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items; HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations.`,
    faqs: [
      {
        question:
          "How does HustleMail compare to Rackspace Email for teams with multiple role mailboxes?",
        answer: `Rackspace Email licenses hosted business email per mailbox seat through an administrative control panel, while HustleMail charges a flat rate per domain with unlimited mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When is Rackspace Email a better fit than HustleMail today?",
        answer:
          "Choose Rackspace Email if your team specifically needs traditional desktop IMAP/POP/SMTP mailbox hosting managed via a hosted web control panel today. Choose HustleMail when you want flat-rate unlimited role and department mailboxes, Git-reviewed mail.config.ts routing, shared real-time Convex Web Mail, and MIT-extensible Svix webhook ingestion—noting desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.",
      },
      {
        question:
          "Can we estimate flat-rate savings and validate DNS and API workflows before switching domains?",
        answer:
          "Yes. Compare flat-rate domain pricing against per-mailbox bills in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, plan zero-downtime MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) against per-mailbox hosting costs.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure team, shared department, and alias mailboxes with live @hustlemail/config Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Execute zero-downtime MX, SPF, 2048-bit DKIM, and DMARC cutovers across Cloudflare, Route 53, Namecheap, or Vercel DNS.",
        href: "/docs/dns",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod schema validation against manual control-panel email administration.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-namecheap-private-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Hosted Mail Comparison",
    title: "HustleMail vs Namecheap Private Email",
    metaTitle: "HustleMail vs Namecheap Private Email",
    metaDescription: `Compare HustleMail's flat-rate Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs per-mailbox Namecheap Private Email hosting.`,
    summary: `Namecheap Private Email is a domain-registrar add-on hosted email service billed per mailbox through a web admin panel, where adding team members or dedicated role addresses expands per-seat licensing and programmatic inbound workflows require separate infrastructure. HustleMail pairs cleanly with Namecheap DNS while replacing per-mailbox admin click-ops with flat-rate unlimited custom-domain mailboxes in Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Registrar Compare",
    ogSubtitle:
      "Flat-rate unlimited mailboxes, Git mail.config.ts & Convex Web Mail vs per-mailbox Namecheap Private Email.",
    ogBadges: [
      "Flat-Rate Mailboxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code workspace vs per-mailbox Namecheap Private Email",
    leftColumnTitle: "HustleMail (Flat-Rate Mailboxes + Git Config)",
    rightColumnTitle: "Namecheap Private Email (Per-Mailbox Registrar Add-On)",
    comparisonRows: [
      {
        dimension: "Pricing model for role & team mailboxes",
        leftLabel: `Flat-rate domain pricing with unlimited personal, shared, and alias mailboxes: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
        rightLabel:
          "Registrar-bundled email add-on billed per mailbox, so creating dedicated founder@, support@, billing@, ops@, and staff addresses scales recurring per-seat licensing.",
      },
      {
        dimension: "Configuration, DNS control & change review",
        leftLabel:
          "Keep your existing Namecheap DNS (or Cloudflare, Route 53, or Vercel DNS) while versioning every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, and attachment policy in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Managed manually inside a registrar web admin panel without a repo-native typed mail.config.ts schema, pull-request diff review, or local CI validation.",
      },
      {
        dimension: "Shared Web Mail triage & desktop protocol trade-off",
        leftLabel: `Real-time Convex Web Mail with threading, full-text search, keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC. Desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.`,
        rightLabel:
          "Focuses on classic individual registrar webmail, basic calendar/contacts, and desktop IMAP/POP/SMTP client hosting rather than a Git-versioned shared team Web Mail workspace.",
      },
      {
        dimension: "Programmatic inbound workflows & MIT self-hosting",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks into Convex (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap), 10 Next.js API routes authenticated via Clerk sessions or Convex JWTs, and 3 Convex HTTP actions—with MIT-licensed convex/ handlers ready to extend or self-host.",
        rightLabel:
          "Requires bolting on separate inbound-parsing services or custom polling scripts outside the registrar email panel whenever teams want event-driven webhook automation.",
      },
    ],
    capabilitiesHeading:
      "Why founders, agencies & developers upgrade beyond registrar add-on mailboxes",
    capabilities: [
      {
        title: "Keep Namecheap DNS while eliminating per-mailbox seat fees",
        detail: `Publish standard MX, SPF, 255-char split RSA-2048 DKIM, and DMARC records on your existing Namecheap DNS zone and run unlimited mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} or unlimited domains at ${FREE_TIER.price}/mo BYO.`,
      },
      {
        title: "Pull-request-reviewed mail.config.ts & @hustlemail/cli validation",
        detail:
          "Replace manual registrar click-ops with typed mail.config.ts checked locally by @hustlemail/config and bun run config:validate before deploying routing or spam threshold changes.",
      },
      {
        title: "Real-time shared Convex Web Mail with Clerk RBAC & safe attachments",
        detail: `Triage support@, billing@, and ops@ together in Convex Web Mail with owner/member/readonly Clerk RBAC, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, BCC-free draft backup, and zero-public-URL attachment downloads.`,
      },
      {
        title: "Fail-closed Svix webhooks & MIT-extensible Next.js + Convex stack",
        detail:
          "Receive Resend Inbound webhooks verified fail-closed via Svix HMAC-SHA256 (POST /webhooks/resend) alongside 10 Next.js API routes and 3 Convex HTTP actions—or self-host the entire MIT codebase.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Registrar-Domain Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring unlimited team, shared department, and alias mailboxes cleanly decoupled from registrar per-mailbox admin panels.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    "ops",
    { name: "support", displayName: "Support Desk", type: "shared" },
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "partners", displayName: "Partner Inquiries", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder", "support"] },
  ],
  routes: {
    support: ["support", "ops"],
    billing: ["billing", "founder"],
    partners: ["partners", "founder"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects HustleMail's published tiers in lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Architectural scope disclosure: Namecheap DNS is a supported DNS host for HustleMail (see /docs/dns), whereas Namecheap Private Email is a separate per-mailbox hosted email add-on managed via a registrar admin panel with traditional desktop protocol access and calendar/contacts; check current provider documentation for up-to-date plans and features. HustleMail focuses on custom-domain email routing and real-time Convex Web Mail (no bundled CalDAV/CardDAV suite), shipping Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items; HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations.`,
    faqs: [
      {
        question:
          "How does HustleMail compare to Namecheap Private Email for custom-domain teams?",
        answer: `Namecheap Private Email is a registrar add-on email service licensed per mailbox through a web admin panel, whereas HustleMail charges flat domain-level pricing with unlimited mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "Can I keep my domain and DNS at Namecheap while moving email to HustleMail?",
        answer:
          "Yes. Domain registration and DNS hosting stay right where they are—simply publish HustleMail's MX, merged SPF, 255-char split RSA-2048 DKIM, and DMARC records using our /docs/dns Namecheap playbook. Choose Namecheap Private Email if you specifically require traditional desktop IMAP/POP/SMTP hosting and registrar-bundled calendar/contacts today; note HustleMail's desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.",
      },
      {
        question:
          "Can we estimate flat-rate savings and validate DNS and self-hosting options before switching?",
        answer:
          "Yes. Compare flat-rate domain pricing against per-mailbox add-ons in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, generate provider-ready Namecheap DNS records in /docs/dns, and evaluate self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) against per-mailbox registrar email plans.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure team, shared department, and alias mailboxes with live @hustlemail/config Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Follow provider-exact MX, SPF, 2048-bit split DKIM, and DMARC steps for Namecheap DNS, Cloudflare, Route 53, or Vercel DNS.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod schema validation against manual web admin panel email management.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-titan-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Hosted Mail Comparison",
    title: "HustleMail vs Titan Email",
    metaTitle: "HustleMail vs Titan Email",
    metaDescription: `Compare HustleMail's flat-rate Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs per-mailbox Titan Email partner hosting.`,
    summary: `Titan Email is a partner- and registrar-bundled hosted business email platform sold per mailbox across tiered seat plans through webmail and admin consoles, where adding department or role mailboxes scales recurring per-seat licensing and programmatic inbound webhooks require external tooling. HustleMail keeps your existing domain registrar and DNS host untouched while replacing per-seat admin click-ops with flat-rate unlimited custom-domain mailboxes in Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Partner Mail Compare",
    ogSubtitle:
      "Flat-rate unlimited mailboxes, Git mail.config.ts & Convex Web Mail vs per-mailbox Titan Email hosting.",
    ogBadges: [
      "Flat-Rate Mailboxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code workspace vs per-mailbox Titan Email hosting",
    leftColumnTitle: "HustleMail (Flat-Rate Mailboxes + Git Config)",
    rightColumnTitle: "Titan Email (Per-Mailbox Partner-Bundled Email)",
    comparisonRows: [
      {
        dimension: "Pricing model for team & department mailboxes",
        leftLabel: `Flat-rate domain pricing with unlimited personal, shared, and alias mailboxes: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
        rightLabel:
          "Sold through domain registrars and web-hosting partners on per-mailbox seat tiers, so creating dedicated founder@, support@, billing@, ops@, and staff addresses multiplies recurring license costs.",
      },
      {
        dimension: "Configuration, Git review & DNS portability",
        leftLabel:
          "Keep your existing domain registrar and DNS host while versioning every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, and attachment policy in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Administered through partner and webmail control panels without a repo-native typed mail.config.ts schema, pull-request diff history, or local CI validation.",
      },
      {
        dimension: "Shared Web Mail triage vs traditional client protocols",
        leftLabel: `Real-time Convex Web Mail with threading, full-text search, keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and revocable Clerk RBAC. Desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.`,
        rightLabel:
          "Centers on individual hosted webmail, mobile apps, bundled calendar/contacts, and desktop IMAP/SMTP client access rather than a Git-versioned shared team Web Mail architecture.",
      },
      {
        dimension: "Inbound webhooks, APIs & MIT source ownership",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) directly into MIT-licensed Convex handlers alongside 10 Next.js API routes and 3 Convex HTTP actions, plus Resend outbound checks and 23-hour HMAC retry safety.",
        rightLabel:
          "Closed-source partner email hosting without a first-class MIT Convex webhook backend or typed TypeScript config-as-code repository; programmatic inbound workflows require separate external tooling.",
      },
    ],
    capabilitiesHeading:
      "When teams pick HustleMail over partner-bundled Titan Email",
    capabilities: [
      {
        title: "Eliminate per-mailbox expansion across department & role desks",
        detail: `Create unlimited founder@, support@, billing@, ops@, and teammate mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} (or unlimited domains at ${FREE_TIER.price}/mo BYO) without paying partner seat upgrades for every shared address.`,
      },
      {
        title: "Git-versioned mail.config.ts decoupled from hosting renewals",
        detail:
          "Keep domain registration and DNS independent from your email stack while validating every mailbox, fan-out route, OpenRouter spam threshold, and attachment policy through @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
      },
      {
        title: "Real-time shared Convex Web Mail with Clerk RBAC & Pro automation",
        detail: `Triage shared department inboxes live in Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable owner/member/readonly Clerk RBAC, auth-scoped attachment downloads (5 MB per file / 10 MB per message), and BCC-free offline draft recovery.`,
      },
      {
        title: "MIT Convex webhook extensibility & verified Resend outbound",
        detail:
          "Inbound Resend webhooks pass fail-closed Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) inside MIT-extensible convex/ handlers, paired with fail-closed MX/SPF/DKIM/Resend sender verification.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Team & Role Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) replacing per-mailbox partner seat sprawl with unlimited typed mailboxes and shared routes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "founder", displayName: "Founder Desk", type: "personal" },
    { name: "hello", displayName: "General Inquiries", type: "shared" },
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Invoices", type: "shared" },
    { name: "ops", displayName: "Operations Team", type: "shared" },
  ],
  routes: {
    founder: ["founder"],
    hello: ["hello", "founder"],
    support: ["support"],
    billing: ["billing", "ops"],
    ops: ["ops"],
    "*": ["hello"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Provider comparison scope: Titan Email is sold through domain registrars and web-hosting partners on per-mailbox seat tiers with webmail, mobile apps, desktop IMAP/SMTP access, and bundled calendar/contacts; check current partner documentation for up-to-date plans and features. HustleMail focuses on custom-domain email routing and real-time Convex Web Mail (no bundled CalDAV/CardDAV calendar/contacts suite; live Convex storage enforces 5 MB per file / 10 MB per message), shipping Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli, and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items; HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations.`,
    faqs: [
      {
        question:
          "How does HustleMail compare to Titan Email for custom-domain teams?",
        answer: `Titan Email is distributed through domain registrars and web-hosting partners on per-mailbox seat tiers managed in webmail/admin consoles, whereas HustleMail offers flat domain-level pricing with unlimited mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should a team choose Titan Email vs moving custom-domain mail to HustleMail?",
        answer:
          "Choose Titan Email if you specifically need partner-bundled desktop IMAP/SMTP access, mobile apps, and an integrated calendar/contacts suite today; note HustleMail's desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items and HustleMail does not bundle CalDAV/CardDAV. Choose HustleMail when you want unlimited flat-rate role and team mailboxes, Git-reviewed mail.config.ts, real-time Convex Web Mail, and MIT-extensible Svix inbound webhooks while keeping your existing registrar and DNS provider.",
      },
      {
        question:
          "Can we model flat-rate costs, validate DNS records, and check self-hosting readiness before switching?",
        answer:
          "Yes. Compare flat-rate domain pricing against per-mailbox partner tiers in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, generate provider-ready MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and evaluate self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) against per-mailbox partner email plans.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure team, shared department, and alias mailboxes with live @hustlemail/config Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Publish provider-exact MX, merged SPF, 2048-bit split DKIM, and progressive DMARC records without touching your domain registrar.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod schema validation against manual web admin console email management.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
  {
    kind: "compare",
    slug: "hustlemail-vs-ionos-mail",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Hosted Mail Comparison",
    title: "HustleMail vs IONOS Mail",
    metaTitle: "HustleMail vs IONOS Mail",
    metaDescription: `Compare HustleMail's flat-rate Git mail.config.ts & Convex Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}) vs per-mailbox IONOS Mail hosting.`,
    summary: `IONOS Mail provides registrar-bundled per-mailbox email hosting billed per individual mailbox across Basic and Business tiers inside a web control panel, where spinning up department, role, or project mailboxes multiplies recurring per-mailbox billing and developer webhook or config-as-code workflows require external glue. HustleMail keeps your existing domain registrar and DNS host untouched while replacing per-mailbox panel click-ops with flat-rate unlimited custom-domain mailboxes in Git-versioned mail.config.ts validated by Zod, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
    cardTag: "Registrar Mail Compare",
    ogSubtitle:
      "Flat-rate unlimited mailboxes, Git mail.config.ts & Convex Web Mail vs per-mailbox IONOS Mail hosting.",
    ogBadges: [
      "Flat-Rate Mailboxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail flat-rate config-as-code workspace vs per-mailbox IONOS Mail hosting",
    leftColumnTitle: "HustleMail (Flat-Rate Mailboxes + Git Config)",
    rightColumnTitle: "IONOS Mail (Per-Mailbox Registrar-Bundled Email)",
    comparisonRows: [
      {
        dimension: "Pricing model for team, role & project mailboxes",
        leftLabel: `Flat-rate domain pricing with unlimited personal, shared, and alias mailboxes: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
        rightLabel:
          "Billed per individual mailbox across Basic and Business hosting tiers, so provisioning separate founder@, support@, billing@, ops@, and project addresses scales recurring mailbox costs.",
      },
      {
        dimension: "Configuration, Git review & registrar independence",
        leftLabel:
          "Keep your existing domain registrar and DNS host untouched while declaring every mailbox, fan-out route, catch-all fallback, OpenRouter spam threshold, and attachment policy in Git-reviewed mail.config.ts validated by @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
        rightLabel:
          "Managed through a registrar web control panel with no repo-native typed mail.config.ts schema, pull-request diff audit trail, or local CI config validation.",
      },
      {
        dimension: "Real-time shared Web Mail vs individual client suites",
        leftLabel: `Real-time Convex Web Mail with threading, full-text search, keyboard triage, BCC-free offline draft recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and revocable Clerk RBAC. Desktop IMAP proxy and standalone port-25 SMTP (packages/smtp) are Phase 2 roadmap items.`,
        rightLabel:
          "Centers on traditional per-mailbox webmail, bundled calendar/contacts add-ons, and desktop IMAP/SMTP client connectivity rather than a real-time shared team Web Mail workspace.",
      },
      {
        dimension: "Inbound webhooks, APIs & MIT source ownership",
        leftLabel:
          "Ships fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) directly into MIT-licensed Convex handlers alongside 10 Next.js API routes and 3 Convex HTTP actions, plus Resend outbound verification and 23-hour HMAC retry safety.",
        rightLabel:
          "Closed-source hosted email service without a first-class MIT Convex webhook backend or typed TypeScript config-as-code repository; programmatic inbound automation requires external polling or third-party glue.",
      },
    ],
    capabilitiesHeading:
      "When teams pick HustleMail over registrar-bundled IONOS Mail",
    capabilities: [
      {
        title: "Eliminate per-mailbox expansion across role & project desks",
        detail: `Create unlimited founder@, hello@, support@, billing@, and project mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} (or unlimited domains at ${FREE_TIER.price}/mo BYO) without paying extra mailbox fees for every shared address.`,
      },
      {
        title: "Git-reviewed mail.config.ts decoupled from registrar control panels",
        detail:
          "Keep your domain registration and DNS provider right where they are while validating every mailbox, fan-out route, OpenRouter spam threshold, and attachment policy via @hustlemail/config, bun run config:validate, and @hustlemail/cli.",
      },
      {
        title: "Real-time shared Convex Web Mail with Clerk RBAC & Pro rules",
        detail: `Coordinate shared department inboxes live in Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable owner/member/readonly Clerk RBAC, auth-scoped attachment downloads (5 MB per file / 10 MB per message), and BCC-free offline draft backup.`,
      },
      {
        title: "MIT Convex webhook extensibility & verified Resend outbound",
        detail:
          "Inbound Resend webhooks pass fail-closed Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay window, 512 KiB streaming cap) inside MIT-extensible convex/ handlers, paired with fail-closed MX/SPF/DKIM/Resend sender verification.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Flat-Rate Team & Project Mailboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) replacing per-mailbox registrar panel sprawl with unlimited typed mailboxes and shared routes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "founder", displayName: "Founder Desk", type: "personal" },
    { name: "hello", displayName: "General Inquiries", type: "shared" },
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Invoices", type: "shared" },
    { name: "projects", displayName: "Project Operations", type: "shared" },
  ],
  routes: {
    founder: ["founder"],
    hello: ["hello", "founder"],
    support: ["support"],
    billing: ["billing", "founder"],
    projects: ["projects", "support"],
    "*": ["hello"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Provider comparison scope: IONOS Mail is registrar-bundled hosted email sold per individual mailbox across Basic and Business tiers with webmail, bundled calendar/contacts options, and desktop IMAP/SMTP client access; check current provider documentation for up-to-date plans and features. HustleMail focuses on custom-domain email routing and real-time Convex Web Mail (no bundled CalDAV/CardDAV calendar/contacts suite; live Convex storage enforces 5 MB per file / 10 MB per message), shipping Resend Inbound webhooks (POST /webhooks/resend verified fail-closed via Svix HMAC-SHA256), @hustlemail/cli (automated DNS publishing targets Cloudflare API tokens; other DNS hosts publish standard MX/SPF/DKIM/DMARC records directly), and 10 Next.js API routes + 3 Convex HTTP actions authenticated via Clerk sessions or Convex JWTs (no user-mintable static REST API keys and no built-in user-configured arbitrary outbound webhook push fan-out today—engineers extend the MIT convex/ handlers directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items; HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations.`,
    faqs: [
      {
        question:
          "How does HustleMail compare to IONOS Mail for custom-domain teams?",
        answer: `IONOS Mail provides registrar-bundled hosted email billed per individual mailbox across Basic and Business tiers in a web control panel, whereas HustleMail offers flat domain-level pricing with unlimited mailboxes declared in Git-versioned mail.config.ts, real-time Convex Web Mail, @hustlemail/cli, 10 Next.js API routes + 3 Convex HTTP actions, fail-closed Svix HMAC-SHA256 inbound webhooks, and Resend outbound on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS.`,
      },
      {
        question:
          "When should a team keep IONOS Mail vs moving custom-domain mail to HustleMail?",
        answer:
          "Keep IONOS Mail if you specifically require registrar-bundled desktop IMAP/SMTP client access and an integrated calendar/contacts suite today; note HustleMail's desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items and HustleMail does not bundle CalDAV/CardDAV. Choose HustleMail when you want unlimited flat-rate department, role, and project mailboxes, Git-reviewed mail.config.ts, real-time shared Convex Web Mail, and MIT-extensible Svix inbound webhooks without leaving your current domain registrar.",
      },
      {
        question:
          "Can we model flat-rate costs, format DNS records, and evaluate self-hosting readiness before switching?",
        answer:
          "Yes. Compare flat-rate domain pricing against per-mailbox registrar tiers in /pricing#estimator, validate mail.config.ts schemas in /docs#playground, generate copy-ready MX, SPF, 255-char split DKIM, and DMARC records in /docs/dns, and compare self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) against per-mailbox registrar email plans.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure team, shared department, and project mailboxes with live @hustlemail/config Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Publish clean MX, merged SPF, 2048-bit split DKIM, and progressive DMARC records while keeping your existing registrar.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare Git-reviewed mail.config.ts pull requests and Zod schema validation against manual web control panel email administration.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
    ],
  },
]);

export const USE_CASE_PAGES: readonly AcquisitionPageContent[] = Object.freeze([
  {
    kind: "use-cases",
    slug: "founder-and-indie-team-mailboxes",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Use Case · Founders & Indie Teams",
    title: "Unlimited Role & Team Mailboxes on One Custom Domain",
    metaTitle: "Founder & Indie Team Mailboxes",
    metaDescription:
      "Run founder@, support@, billing@, sales@, and team mailboxes on one custom domain for $0 BYO keys or $8/month Pro with zero per-seat fees.",
    summary:
      "Early-stage companies need clean separation between founder@, support@, billing@, and noreply@ from day one—without paying per mailbox seat while validating the product.",
    cardTag: "Founders & Startups",
    ogSubtitle:
      "Run founder@, support@, billing@, and team boxes on one custom domain for $0 BYO or $8/mo Pro flat.",
    ogBadges: ["1 Domain · Unlimited Boxes", "$0 BYO · $8/mo Pro", "Real-Time Web Mail"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    comparisonHeading: "Day 1 setup vs growing startup operations",
    leftColumnTitle: "Day 1 Founder Launch",
    rightColumnTitle: "Growing Product Team (Same Domain)",
    comparisonRows: [
      {
        dimension: "Mailbox footprint",
        leftLabel:
          "founder@, support@, billing@, hello@, noreply@ under one custom domain.",
        rightLabel:
          "Add engineers, support reps, contractors, and shared team boxes—all unlimited.",
      },
      {
        dimension: "HustleMail monthly cost",
        leftLabel:
          "$0/mo on Free Forever (BYO keys) or $8/month flat on Pro managed infrastructure.",
        rightLabel:
          "Still $0/mo (BYO) or $8/month flat on Pro for 1 managed domain—zero per-seat surprises.",
      },
      {
        dimension: "Daily inbox velocity",
        leftLabel:
          "Real-time Convex webmail with keyboard shortcuts (j/k, e, r, c, /) and zero refresh polling.",
        rightLabel:
          "Shared mailboxes, custom color-coded labels, Pro inbox automation rules, and bulk triage.",
      },
      {
        dimension: "Outbound verification confidence",
        leftLabel:
          "Guided MX/SPF/DKIM verification, Resend domain sync, and one-click self-only test email.",
        rightLabel:
          "Compose sender indicator clearly shows custom-domain vs fallback status before anyone sends.",
      },
    ],
    capabilitiesHeading: "Built for fast-moving founder inboxes",
    capabilities: [
      {
        title: "Zero-friction role addresses",
        detail:
          "Spin up support@, billing@, investors@, and press@ in minutes without asking whether each address justifies another monthly seat.",
      },
      {
        title: "Keyboard-first Web Mail triage",
        detail:
          "Fly through customer replies with j/k navigation, e archive, l labels, s star, # trash, two-key g i / g s / g l chords, and ⌘K command search.",
      },
      {
        title: "Guided domain activation checklist",
        detail:
          "The dashboard tracks Domain Added, Mailbox Created, DNS Verified, and Test Email Sent so you know the exact moment custom-domain sending is live.",
      },
      {
        title: "Safe draft auto-save & outbound retry",
        detail:
          "Long investor updates or customer responses auto-save to Convex with sanitized local backup if your connection drops, and failed sends support safe idempotent retries.",
      },
    ],
    disclaimerNote:
      "Pro ($8/month) covers 1 managed domain with unlimited mailboxes and routes outbound through Resend's shared IP pool. Web Mail is live today; IMAP desktop client proxy is on the Phase 2 roadmap.",
    faqs: [
      {
        question: "Can a solo founder run 5–10 role addresses for $8/month total?",
        answer:
          "Yes. HustleMail Pro costs $8/month flat for 1 managed domain and includes unlimited mailboxes, routes, and rules—so founder@, support@, billing@, sales@, and noreply@ all fit inside the same $8/month plan.",
      },
      {
        question: "What if I want to launch at $0 while validating my MVP?",
        answer:
          "Start on Free Forever ($0/mo) by connecting your own Resend, OpenRouter, Convex, and Uploadthing keys. You still get unlimited mailboxes, domains, routes, and rules.",
      },
      {
        question: "How do I verify my custom domain can actually send before emailing customers?",
        answer:
          "HustleMail provides DNS & DKIM verification checks, Resend custom-domain sync, a clear sender status indicator in Compose, and a self-only test email tool right inside domain settings.",
      },
    ],
    relatedLinks: [
      {
        title: "Try the Unlimited-Mailbox Estimator",
        description:
          "Click the Solo founder or Growing product team preset to calculate your flat-rate savings.",
        href: "/pricing#estimator",
      },
      {
        title: "Flat-Rate vs Per-Seat Email Pricing",
        description:
          "See how domain-level pricing keeps startup email costs predictable as your team expands.",
        href: "/compare/flat-rate-vs-per-seat-email",
      },
      {
        title: "Browse the Read-Only Live Demo",
        description:
          "Preview a seeded founder inbox with threads, spam examples, and DNS records.",
        href: "/demo",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "developer-email-infrastructure-as-code",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Use Case · Developer Teams",
    title: "Developer Email Infrastructure as Code with mail.config.ts",
    metaTitle: "Developer Email Infrastructure as Code",
    metaDescription:
      "Manage mailboxes, routes, spam thresholds, and Resend outbound in typed mail.config.ts validated by Zod—hosted on HustleMail or MIT self-hosted.",
    summary:
      "Developers already version databases, Terraform, and deployment configs in Git. HustleMail brings the same discipline to email: define boxes and routing in TypeScript, validate with Zod schemas, inspect every line of the MIT-licensed codebase, and run managed or self-hosted.",
    cardTag: "Developers & Infra",
    ogSubtitle:
      "Typed mail.config.ts with Zod validation, SHA-256 checks, Resend sync, and MIT self-hosting.",
    ogBadges: ["mail.config.ts + Zod", "Persistent SMTP + Convex", "MIT Open Source"],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: {
      label: "View Source on GitHub",
      href: GITHUB_REPO_URL,
      external: true,
    },
    comparisonHeading: "Repo-native email workflow from commit to delivery",
    leftColumnTitle: "What You Commit in Git",
    rightColumnTitle: "What HustleMail Enforces",
    comparisonRows: [
      {
        dimension: "mail.config.ts schema",
        leftLabel:
          "Typed domain, boxes (personal, shared, alias), routes, catch-all, OpenRouter spam threshold, attachment limits, and Resend outbound config.",
        rightLabel:
          "Strict Zod parsing via @hustlemail/config (defineMailConfig, parseMailConfig, validateMailConfig) and SHA-256 verification via bun run config:validate.",
      },
      {
        dimension: "Domain authentication",
        leftLabel:
          "Domain onboarding and DNS record configuration (MX, SPF, DKIM selector/key, DMARC).",
        rightLabel:
          "Automated DNS & Resend verification states with fail-closed Compose sending guards and safe fallback routing until custom-domain sending verifies.",
      },
      {
        dimension: "Security & isolation",
        leftLabel:
          "Public marketing/docs routes stay strictly separated from authenticated mail routes.",
        rightLabel:
          "Clerk auth boundary on /mail/* and /dashboard/*, HTML sanitization on restored drafts & mail bodies, BCC excluded from localStorage, and HMAC-signed outbound retry tokens.",
      },
      {
        dimension: "Deployment flexibility",
        leftLabel:
          "Start with Free Forever ($0 BYO keys), upgrade 1 domain to Pro ($8/month), or self-host MIT OSS.",
        rightLabel:
          "Full open-source repository (Next.js web client, Convex backend, @hustlemail/config, CLI tooling, SMTP ingress).",
      },
    ],
    capabilitiesHeading: "Engineering details verified in the HustleMail repo",
    capabilities: [
      {
        title: "Deterministic config validation script",
        detail:
          "scripts/validate-mail-config.ts loads mail.config.ts, runs parseMailConfig(), and prints domain, box count, and SHA-256 hash—failing fast with exit code 1 on schema errors.",
      },
      {
        title: "Programmatic route resolution helpers",
        detail:
          "@hustlemail/config exports normalizeBox(), getBoxNames(), hasBox(), parseSize(), and getRouteRecipients() with catch-all ('*') fallback resolution.",
      },
      {
        title: "Resend outbound + suppression & retry integrity",
        detail:
          "Outbound sends verify domain readiness, honor recipient suppression lists, rotate idempotency keys on edits, and authorize manual retries through server-minted 5-minute HMAC tokens.",
      },
      {
        title: "Zero vendor lock-in (MIT License)",
        detail:
          "Run on HustleMail's managed infrastructure when speed matters, or deploy your own Convex backend, SMTP ingress server, and Next.js web client anytime.",
      },
    ],
    codeBlock: {
      filename: "Terminal · Schema Validation",
      caption:
        "Run `bun run config:validate` locally to verify `mail.config.ts` against `@hustlemail/config`.",
      code: `$ bun run config:validate
mail.config.ts valid
domain=yourcompany.com
boxes=4
config_sha256=<sha256-of-mail.config.ts>`,
    },
    faqs: [
      {
        question: "What fields does @hustlemail/config validate in mail.config.ts?",
        answer:
          "MailConfigSchema validates domain, boxes (string or typed personal/shared/alias object), routes, optional users, spam config (openrouter or none, model, threshold, allowlist/blocklist), attachment limits/storage strategy, outbound Resend config, and catchAll.",
      },
      {
        question: "Can I self-host HustleMail on my own infrastructure?",
        answer:
          "Yes. HustleMail is MIT open source. You can deploy the Convex backend, run the persistent SMTP ingress server (for example on Fly.io or a VPS with Docker), and host the Next.js Web Mail app on Vercel or your own stack.",
      },
      {
        question: "Can developers start free with their own Resend and Convex keys?",
        answer:
          "Yes. Free Forever ($0/mo) supports BYO Resend, OpenRouter, Convex, and Uploadthing keys with unlimited mailboxes, domains, routes, and rules.",
      },
    ],
    relatedLinks: [
      {
        title: "Config-as-Code vs Admin Console Email",
        description:
          "Compare typed Git-reviewed mail configuration against manual dashboard administration.",
        href: "/compare/config-as-code-vs-admin-console-email",
      },
      {
        title: "BYO Keys vs Managed Pro",
        description:
          "Decide whether to bring your own provider keys ($0) or hand operations to Pro ($8/month).",
        href: "/compare/byo-keys-vs-managed-pro",
      },
      {
        title: "mail.config.ts Reference & Playground",
        description:
          "Browse every MailConfigSchema field, helper API, DNS record, and live client-side validator.",
        href: "/docs",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "agency-multi-domain-email-ops",
    defaultEstimatorPreset: "agency-multi-domain",
    eyebrow: "Use Case · Agencies & Studios",
    title: "Multi-Domain Email Operations for Agencies & Client Portfolios",
    metaTitle: "Agency Multi-Domain Email Operations",
    metaDescription:
      "Operate multiple custom domains with DNS verification checks, sending-readiness safeguards, owner activation tracking, and Managed ($80/domain/month) support.",
    summary:
      "Agencies and venture studios launch new domains constantly—and every domain needs working role aliases, verified MX/SPF/DKIM/DMARC records, and clear deliverability safeguards without juggling per-seat licenses for every client inbox.",
    cardTag: "Agencies & Studios",
    ogSubtitle:
      "Multi-domain DNS checks, activation funnel tracking, and white-glove Managed ($80/domain/mo) support.",
    ogBadges: ["Managed · $80/domain/mo", "1TB Bandwidth/mo", "DNS & Config Review"],
    primaryCta: {
      label: "Contact for Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
    },
    secondaryCta: { label: "Estimate Multi-Domain Cost", href: "/pricing#estimator" },
    comparisonHeading: "Multi-domain operational controls in HustleMail",
    leftColumnTitle: "Managed Tier ($80/domain/month)",
    rightColumnTitle: "Free Forever BYO ($0/mo Platform Fee)",
    comparisonRows: [
      {
        dimension: "Domain isolation & mailboxes",
        leftLabel:
          "Per-domain white-glove onboarding with unlimited mailboxes, routes, and rules on every managed domain.",
        rightLabel:
          "Unlimited domains and unlimited mailboxes using your own Resend, OpenRouter, Convex, and Uploadthing accounts.",
      },
      {
        dimension: "DNS, migration & config review",
        leftLabel:
          "Hands-on migration assistance, DNS configuration assistance, and mail.config.ts review included.",
        rightLabel:
          "Self-serve setup wizard, DNS status checks, and bun run config:validate CLI checks.",
      },
      {
        dimension: "Bandwidth & support SLA channel",
        leftLabel: "1TB file bandwidth/month per domain and priority Slack support.",
        rightLabel: "Provider-direct quotas and community support.",
      },
      {
        dimension: "Deliverability & roadmap visibility",
        leftLabel:
          "Fail-closed DNS/Resend readiness safeguards today; dedicated SMTP/IMAP proxy and dedicated IP warming tracked transparently on the roadmap.",
        rightLabel:
          "Direct control over your own Resend sender reputation and domain verification.",
      },
    ],
    capabilitiesHeading: "Operational safeguards that prevent client-domain surprises",
    capabilities: [
      {
        title: "Owner activation funnel readout (/dashboard/analytics)",
        detail:
          "Track every domain through four explicit stages—Domain Added, Domain Verified, Resend Verified, and Test Email Sent—so no domain launches half-configured.",
      },
      {
        title: "Fallback-sending readiness nudges & transition banner",
        detail:
          "Domains still on platform fallback (noreply@mail.hustlelaunch.com) surface urgency-ranked DNS/Resend nudges and prompt a custom-domain verification test the moment Resend approves the domain.",
      },
      {
        title: "Fail-closed sending & suppression safeguards",
        detail:
          "Suspended or DNS-unverified domains cannot send until MX/SPF/DKIM pass, and recipient suppression checks protect domain reputation on both initial sends and manual retries.",
      },
      {
        title: "White-glove onboarding when stakes are high",
        detail:
          "The Managed tier ($80/domain/month) pairs unlimited mailboxes per domain with migration assistance, DNS setup help, mail.config.ts review, 1TB file bandwidth/mo, and priority Slack support.",
      },
    ],
    disclaimerNote:
      "Managed tier ($80/domain/month) includes migration & DNS assistance, mail.config.ts review, 1TB file bandwidth/mo, and priority Slack support. Dedicated SMTP/IMAP proxy and dedicated IP warming are on the Phase 2 roadmap—contact support@hustlelaunch.com if dedicated IP deliverability is required today.",
    faqs: [
      {
        question: "What is included in HustleMail Managed ($80/domain/month)?",
        answer:
          "Managed includes everything in Pro plus 1TB file bandwidth/month, migration and DNS assistance, mail.config.ts review, and priority Slack support, with dedicated SMTP/IMAP proxy and dedicated IP warming tracked on the roadmap.",
      },
      {
        question: "Can an agency test HustleMail across multiple domains before committing to Managed?",
        answer:
          "Yes. You can start on Free Forever ($0/mo) with your own Resend, OpenRouter, Convex, and Uploadthing keys across unlimited domains, or launch a single flagship domain on Pro ($8/month).",
      },
      {
        question: "How does HustleMail verify each domain is ready to send before client handoff?",
        answer:
          "Every domain progresses through verified MX/SPF/DKIM checks, Resend custom-domain verification, a Compose sender indicator, a self-only test email tool, and the owner-only 4-stage activation funnel readout.",
      },
    ],
    relatedLinks: [
      {
        title: "Model Multi-Domain Spend",
        description:
          "Select the Multi-domain agency preset in the estimator to compare Managed ($80/domain/mo) and Free BYO ($0).",
        href: "/pricing#estimator",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Zero-downtime MX/SPF/DKIM/DMARC cutover steps, provider gotchas, and a pure-client 255-char DKIM splitter.",
        href: "/docs/dns",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Review MX, SPF, DKIM, DMARC, and Resend readiness across Pro, BYO, and Self-Hosted modes.",
        href: "/demo#dns-checklist",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "multi-brand-portfolio-founders",
    defaultEstimatorPreset: "agency-multi-domain",
    eyebrow: "Use Case · Portfolio Founders",
    title: "Multi-Brand Email for Portfolio Founders & Indie Studios",
    metaTitle: "Multi-Brand Portfolio Founders",
    metaDescription:
      "Run custom-domain email across multiple product brands with Free Forever ($0 BYO unlimited domains), Pro ($8/mo flagship domain), or Managed ($80/domain/mo).",
    summary:
      "Founders shipping multiple products need clean brand separation—founder@, support@, and billing@ on every domain—without paying per-seat overhead across early experiments. HustleMail lets you match each brand's tier to its stage while keeping one unified config-as-code workflow.",
    cardTag: "Multi-Brand Portfolios",
    ogSubtitle:
      "Match each brand domain to Free Forever ($0 BYO unlimited domains), Pro ($8/mo flagship), or Managed ($80/domain/mo).",
    ogBadges: ["Unlimited BYO Domains", "$8/mo Flagship Pro", "$80/domain Managed"],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Portfolio Cost", href: "/pricing#estimator" },
    comparisonHeading: "Right-sizing every domain in a multi-brand portfolio",
    leftColumnTitle: "Validation & Side-Project Brands",
    rightColumnTitle: "Flagship & Revenue-Critical Brands",
    comparisonRows: [
      {
        dimension: "Recommended HustleMail tier",
        leftLabel:
          "Free Forever ($0/mo BYO keys) supports unlimited domains, unlimited mailboxes, routes, and rules using your own Resend, OpenRouter, Convex, and Uploadthing keys—or self-host the MIT OSS stack.",
        rightLabel:
          "Pro ($8/month) covers 1 managed flagship domain with unlimited mailboxes; multiple managed domains move to Managed ($80/domain/month) with white-glove onboarding and 1TB bandwidth/mo.",
      },
      {
        dimension: "Per-brand repo discipline",
        leftLabel:
          "Store a dedicated mail.config.ts per product repo and verify schemas locally with bun run config:validate before launching.",
        rightLabel:
          "Version-controlled routing plus Managed mail.config.ts review, migration & DNS assistance, and priority Slack support on the Managed tier.",
      },
      {
        dimension: "Domain readiness & sending gates",
        leftLabel:
          "Clear MX, SPF, DKIM, and DMARC guidance compatible with Cloudflare DNS, Namecheap, Vercel DNS, and Route 53.",
        rightLabel:
          "Fail-closed DNS/Resend verification, Compose sender indicators, self-only test email delivery checks, and 4-stage activation funnel tracking on /dashboard/analytics.",
      },
      {
        dimension: "Inbox organization across brands",
        leftLabel:
          "Real-time Convex Web Mail with unlimited personal, shared, and alias boxes so no brand forces per-seat compromises.",
        rightLabel:
          "Pro unlocks up to 50 WCAG-AA custom labels and up to 25 inbox automation rules per mailbox, plus debounced draft recovery (excluding BCC from localStorage).",
      },
    ],
    capabilitiesHeading: "Why portfolio founders standardize on HustleMail",
    capabilities: [
      {
        title: "Zero-dollar launch path for new experiments",
        detail:
          "Launch a new domain on Free Forever ($0/mo platform fee with your own API keys) with unlimited mailboxes—no seat commitment required while validating demand.",
      },
      {
        title: "Flat $8/mo upgrade for your flagship domain",
        detail:
          "When one product takes off, Pro ($8/month) gives that 1 managed domain managed Convex, SMTP ingress, Web Mail, spam AI, Resend outbound (shared IP pool), and Pro labels/rules.",
      },
      {
        title: "Clean escalation to white-glove Managed",
        detail:
          "Operating multiple high-volume managed domains? Managed ($80/domain/month) adds migration and DNS assistance, mail.config.ts review, 1TB file bandwidth/mo, and priority Slack support.",
      },
      {
        title: "No half-configured domain launches",
        detail:
          "Owner activation funnel readouts and Resend fallback-sending nudges surface exactly which domains still need DNS verification or a custom-domain test send.",
      },
    ],
    disclaimerNote:
      "Pro ($8/month) includes 1 managed domain and routes outbound via Resend's shared IP pool. Running multiple domains? Use Free Forever ($0 BYO keys, unlimited domains), Managed ($80/domain/month), or Free Self-Hosted MIT OSS.",
    faqs: [
      {
        question: "Can HustleMail Pro ($8/month) host multiple managed domains?",
        answer:
          "No—Pro ($8/month) includes 1 managed domain with unlimited mailboxes, routes, and rules. For multiple domains, choose Free Forever ($0/mo BYO keys for unlimited domains), Managed ($80/domain/month), or MIT Self-Hosted OSS.",
      },
      {
        question: "Can I keep each product's email config inside its own Git repository?",
        answer:
          "Yes. Each project can maintain its own mail.config.ts validated by @hustlemail/config and bun run config:validate so mailbox and routing changes follow normal pull-request review.",
      },
      {
        question: "How do I check DNS readiness before pointing a new brand domain to HustleMail?",
        answer:
          "Use the interactive Custom Domain & DNS Readiness Pre-Flight Checklist on /demo#dns-checklist to review MX, SPF, DKIM, DMARC, and Resend steps for Pro, Free BYO, or Self-Hosted deployments.",
      },
    ],
    relatedLinks: [
      {
        title: "Interactive Cost & Plan Estimator",
        description:
          "Toggle between Managed and Free Forever (BYO Keys) across 1–20 domains and 1–100 mailboxes.",
        href: "/pricing#estimator",
      },
      {
        title: "Agency Multi-Domain Email Ops",
        description:
          "Compare white-glove Managed ($80/domain/month) workflows for client and studio domains.",
        href: "/use-cases/agency-multi-domain-email-ops",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Inspect setup steps and an illustrative example.com mail.config.ts before switching DNS.",
        href: "/demo#dns-checklist",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "support-and-ops-inbox-routing",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Support & Ops",
    title: "Support, Billing & Ops Inbox Routing in mail.config.ts",
    metaTitle: "Support & Ops Inbox Routing",
    metaDescription:
      "Route support@, billing@, security@, and ops@ in mail.config.ts to shared mailboxes with real-time Web Mail, Pro custom labels, Pro inbox rules, and draft recovery.",
    summary:
      "Customer support, billing, and security emails break down when routed through undocumented forwarding chains. HustleMail puts role-address routing in mail.config.ts and gives your team shared mailboxes, real-time Convex Web Mail, Pro custom labels and inbox rules, and fail-closed custom-domain replies.",
    cardTag: "Support & Ops",
    ogSubtitle:
      "Route support@, billing@, and ops@ in mail.config.ts with shared boxes, Pro labels & rules, and verified replies.",
    ogBadges: ["Shared Role Boxes", "Pro Labels & Rules", "Draft Recovery"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Explore Live Demo", href: "/demo" },
    comparisonHeading: "Operational inbox control on HustleMail",
    leftColumnTitle: "Versioned Routing & Shared Mailboxes",
    rightColumnTitle: "Web Mail Triage & Delivery Safeguards",
    comparisonRows: [
      {
        dimension: "Role routing in code",
        leftLabel:
          "Map support@, billing@, security@, and '*' fallback explicitly in mail.config.ts routes, validated with Zod before rollout.",
        rightLabel:
          "Incoming messages sync into Convex-backed Web Mail in real time with full-text search (/) and zero refresh polling.",
      },
      {
        dimension: "Triage & automation (Pro)",
        leftLabel:
          "Separate writable shared mailboxes for support and billing without paying per-seat fees on Pro ($8/month for 1 managed domain).",
        rightLabel:
          "Pro unlocks up to 50 custom WCAG-AA color labels and up to 25 automated inbox rules per mailbox alongside keyboard triage (j/k, e, l, s, r, #).",
      },
      {
        dimension: "Safe drafting & replies",
        leftLabel:
          "Personal and shared mailboxes reply directly via verified Resend custom-domain sending once MX/SPF/DKIM and Resend pass.",
        rightLabel:
          "Debounced draft auto-save protects long customer replies with sanitized offline backup (excluding BCC from browser storage) and Compose sender-status badges.",
      },
      {
        dimension: "Delivery reliability & recovery",
        leftLabel:
          "Recipient suppression checks protect domain sender reputation across initial sends and manual retries.",
        rightLabel:
          "Outbound queue pairs idempotency-key rotation on edits with server-minted 5-minute HMAC tokens for safe manual retries.",
      },
    ],
    capabilitiesHeading: "Verified workflows for support, billing & ops desks",
    capabilities: [
      {
        title: "Git-audited routing for every operational address",
        detail:
          "Change who receives support@, billing@, or ops@ via a pull request to mail.config.ts and verify with bun run config:validate instead of editing hidden console menus.",
      },
      {
        title: "Pro custom labels & inbox automation rules",
        detail:
          "Pro-gated custom labels (up to 50 per mailbox) and ordered inbox rules (up to 25 per mailbox) keep urgent customer threads separated from receipts and alerts.",
      },
      {
        title: "Keyboard-first triage & bulk selection",
        detail:
          "Work through queues quickly with single-key shortcuts (j/k, e, l, s, r, u, #, c), go-to chords (g i, g s, g l), ⌘K command menu, and bulk label/archive actions.",
      },
      {
        title: "Transparent custom-domain vs fallback sender indicator",
        detail:
          "Operators always see whether Compose is sending from @customdomain or temporary fallback (noreply@mail.hustlelaunch.com + Reply-To) before hitting Send.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Support, Billing & Ops Routing",
      caption:
        "Validated by `@hustlemail/config` (`defineMailConfig`) with shared role boxes and explicit fan-out routes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "ops", type: "shared" },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing", "ops"],
    security: ["ops", "founder"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Custom labels, inbox automation rules, Resend custom-domain sync, and self-only test email triggers are Pro-gated features ($8/month for 1 managed domain; unlimited mailboxes included). Web Mail is live today; IMAP desktop proxy is on the Phase 2 roadmap.",
    faqs: [
      {
        question: "Are custom labels and inbox rules included on HustleMail Pro?",
        answer:
          "Yes. HustleMail Pro ($8/month for 1 managed domain) unlocks up to 50 custom WCAG-AA labels and up to 25 automated inbox rules per writable personal or shared mailbox.",
      },
      {
        question: "Can multiple teammates work from support@ and billing@ without per-seat fees?",
        answer:
          "Yes. HustleMail prices per domain—Pro ($8/month) includes unlimited personal, shared, and alias mailboxes on 1 managed domain so role desks never trigger per-mailbox seat charges.",
      },
      {
        question: "How does HustleMail protect long support drafts if a browser tab disconnects?",
        answer:
          "Compose auto-saves drafts to Convex with sanitized localStorage backup and conflict recovery—strictly excluding BCC recipients from browser storage.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited Mailboxes vs Shared Aliases",
        description:
          "Understand when to use writable shared mailboxes versus receive-only forwarding aliases.",
        href: "/compare/unlimited-mailboxes-vs-shared-aliases",
      },
      {
        title: "Catch-All vs Typed Routed Inboxes",
        description:
          "See how explicit routes plus '*' fallback and OpenRouter spam AI keep queues clean.",
        href: "/compare/custom-domain-catch-all-vs-routed-inboxes",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace OpenRouter spam thresholds, shared-box routing, attachment limits, and Pro inbox rules interactively.",
        href: "/docs/spam-and-routing#simulator",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "saas-transactional-and-team-domain-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · SaaS Product Teams",
    title: "SaaS Transactional & Team Email on One Domain",
    metaTitle: "SaaS Transactional & Team Domain Email",
    metaDescription:
      "Unify Resend outbound with founder@, support@, billing@, and security@ custom-domain mailboxes on 1 domain—$0 BYO or $8/mo Pro with zero per-seat inflation.",
    summary:
      "SaaS teams already send product notifications through Resend—yet often split team mailboxes onto separate per-seat mail suites with conflicting SPF records and brittle aliases. HustleMail unifies Resend custom-domain outbound with unlimited founder@, support@, billing@, and security@ mailboxes in one repo-versioned mail.config.ts.",
    cardTag: "SaaS & Transactional",
    ogSubtitle:
      "Unify Resend outbound + founder@, support@, billing@, and security@ on 1 domain without per-seat inflation.",
    ogBadges: ["Resend + Team Boxes", "SPF · 255-Char DKIM", "$0 BYO · $8/mo Pro"],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Compare All Plans", href: "/pricing" },
    comparisonHeading:
      "Unified SaaS domain operations on HustleMail vs fragmented mail stacks",
    leftColumnTitle: "Unified HustleMail Domain (Resend + Team Boxes)",
    rightColumnTitle: "Fragmented Transactional + Per-Seat Suite",
    comparisonRows: [
      {
        dimension: "SPF, DKIM & DMARC coexistence",
        leftLabel:
          "Publish one merged apex SPF record (e.g., include:_spf.resend.com ~all, or CLI canonical include:amazonses.com include:_spf.resend.com ~all within RFC 7208's 10-lookup limit), RFC 1035 255-char split RSA-2048 DKIM TXT records, and progressive DMARC.",
        rightLabel:
          "Separate transactional and workspace senders compete for SPF lookup budgets and diverge across disconnected DNS dashboards.",
      },
      {
        dimension: "Role & team mailboxes on 1 domain",
        leftLabel:
          "Create unlimited personal and shared boxes (founder@, support@, billing@, security@, noreply@) for $0/mo on Free Forever (BYO keys) or $8/month flat on Pro (1 managed domain).",
        rightLabel:
          "Adding dedicated billing@, security@, support@, and teammate seats compounds monthly per-seat invoices as the product grows.",
      },
      {
        dimension: "Outbound verification & bounce safety",
        leftLabel:
          "Fail-closed DNS/Resend gates, anti-spoofing fallback sender (noreply@mail.hustlelaunch.com + custom Reply-To) until verified, self-only test emails, domain-scoped suppression lists, and 23-hour idempotent HMAC retries.",
        rightLabel:
          "Manual test sends and siloed bounce logs make it easy to ship broken From addresses or retry suppressed recipients.",
      },
      {
        dimension: "API, webhook & config observability",
        leftLabel:
          "10 Next.js Web API handlers + 3 Convex HTTP actions (Svix-verified POST /webhooks/resend + auth-scoped attachment streaming) paired with Zod-validated mail.config.ts.",
        rightLabel:
          "Team inbox rules, webhook handlers, and transactional sending configs drift across separate vendor consoles.",
      },
    ],
    capabilitiesHeading:
      "Verified SaaS deliverability & team-inbox controls in HustleMail",
    capabilities: [
      {
        title: "Clean DNS coexistence & 255-char DKIM formatting",
        detail:
          "Keep a single valid root SPF record under 10 DNS lookups, publish RFC 1035 255-char split DKIM TXT strings across Cloudflare, Route 53, Namecheap, or Vercel DNS, and step DMARC cleanly from p=none to p=reject.",
      },
      {
        title: "Fail-closed Resend sync & fallback promotion",
        detail:
          "Compose blocks sends when core MX/SPF/DKIM fail and automatically falls back to noreply@mail.hustlelaunch.com with your custom Reply-To until Resend marks the domain verified.",
      },
      {
        title: "Suppression protection & 23-hour HMAC retries",
        detail:
          "Hard bounces and complaints populate domain-scoped suppression lists honored on both initial sends and manual retries authorized by server-minted 5-minute HMAC tokens.",
      },
      {
        title: "Unlimited shared team desks on flat-rate Pro ($8/mo)",
        detail:
          "Give founders, support, billing, and security teams writable shared mailboxes in real-time Convex Web Mail with up to 50 custom WCAG-AA labels and 25 Pro inbox rules per mailbox—at $8/month flat for 1 managed domain.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Unified SaaS Domain",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) combining role desks, catch-all triage, spam AI, and Resend outbound.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "support", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "security", type: "shared" },
    { name: "noreply", type: "alias", forwardTo: ["support"] },
  ],
  routes: {
    support: ["support", "founder"],
    billing: ["billing", "founder"],
    security: ["security", "founder"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month for 1 managed domain) includes unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Managed ($80/domain/month) adds white-glove migration/DNS assistance, while dedicated IP warming and desktop IMAP proxy are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Can our SaaS use Resend outbound and custom-domain team mailboxes on the same domain?",
        answer:
          "Yes. HustleMail routes outbound mail through Resend on your custom domain while hosting unlimited founder@, support@, billing@, and security@ mailboxes in real-time Web Mail—using one merged root SPF record, 255-char split DKIM TXT records, and DMARC.",
      },
      {
        question:
          "How does HustleMail protect SaaS sender reputation when customers bounce or complain?",
        answer:
          "Resend delivery webhooks feed Convex via Svix-verified POST /webhooks/resend, classifying bounces and complaints into domain-scoped suppression lists that block accidental resends on both fresh messages and HMAC-authorized manual retries.",
      },
      {
        question:
          "What does it cost to run all SaaS role boxes plus engineering team mailboxes on 1 domain?",
        answer:
          "Run at $0/mo on Free Forever with your own Resend, OpenRouter, Convex, and Uploadthing keys, or pay $8/month flat on Pro for 1 managed domain with unlimited mailboxes, Pro custom labels, Pro inbox rules, and email support.",
      },
    ],
    relatedLinks: [
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Simulate Resend sync, fallback promotion, bounce suppressions, and 23-hour HMAC idempotent retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Verify merged SPF limits, provider playbooks, and RFC 1035 255-char split DKIM records.",
        href: "/docs/dns#formatter",
      },
      {
        title: "API & Webhook Reference Playbook",
        description:
          "Inspect all 10 Next.js Web API routes and 3 Convex HTTP webhook actions with copyable cURL specs.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "consultants-and-fractional-executives",
    defaultEstimatorPreset: "agency-multi-domain",
    eyebrow: "Use Case · Consultants & Fractional CxOs",
    title: "Email for Consultants & Fractional Executives",
    metaTitle: "Consultants & Fractional Executives Email",
    metaDescription:
      "Run founder@, advisory@, and billing@ across client and practice domains without per-seat fees—$0 BYO unlimited domains, $8/mo Pro, or $80/domain Managed.",
    summary:
      "Independent consultants, boutique studios, and fractional CxOs juggle their own practice domain alongside client ventures and advisory brands—paying per-seat across every domain quickly turns role addresses into deadweight overhead. HustleMail separates each identity in Git-tracked mail.config.ts with flat-rate tiers matched to each domain.",
    cardTag: "Consultants & CxOs",
    ogSubtitle:
      "Run founder@, advisory@, and billing@ across practice and client domains without per-seat fees.",
    ogBadges: ["Multi-Domain Identities", "$0 BYO · $8/mo Pro", "$80/domain Managed"],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Multi-Domain Cost",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "Right-sizing single-practice and multi-client advisory domains on HustleMail",
    leftColumnTitle: "Flagship Practice Domain (Pro $8/mo)",
    rightColumnTitle: "Multi-Client & Advisory Domains (Free BYO $0 / Managed $80)",
    comparisonRows: [
      {
        dimension: "Role & executive identities",
        leftLabel:
          "Run founder@, advisory@, billing@, scheduling@, and assistant boxes on 1 managed practice domain for $8/month flat with unlimited mailboxes, routes, and rules.",
        rightLabel:
          "Spin up dedicated custom-domain identities per venture or client engagement without per-seat fees—unlimited domains at $0/mo on Free Forever (BYO keys) or $80/domain/month on Managed.",
      },
      {
        dimension: "Tier boundary & predictable spend",
        leftLabel:
          "Pro ($8/month) covers 1 managed domain with managed Convex, Web Mail, spam AI, Resend outbound (shared IP pool), Pro custom labels (50/box), Pro inbox rules (25/box), and email support.",
        rightLabel:
          "Free Forever ($0/mo BYO keys) supports unlimited domains using your own Resend, OpenRouter, Convex, and Uploadthing accounts; Managed ($80/domain/month) adds white-glove DNS/migration, mail.config.ts review, 1TB bandwidth/mo, and priority Slack.",
      },
      {
        dimension: "Fast domain setup & CLI discipline",
        leftLabel:
          "Store your practice's mail.config.ts in Git, validate schemas via bun run config:validate, and verify MX/SPF/DKIM plus self-only test emails before emailing clients.",
        rightLabel:
          "Repeat deterministic onboarding across client domains using @hustlemail/cli (setup, deploy, status, dns, test) with scoped CLOUDFLARE_API_TOKEN auth and RFC 1035 255-char split DKIM formatting.",
      },
      {
        dimension: "Client handoff & drafting safety",
        leftLabel:
          "Real-time Convex Web Mail with debounced draft auto-save (sanitized offline backup strictly excluding BCC) and clear Compose custom-domain vs fallback sender indicators.",
        rightLabel:
          "Keep every client engagement isolated in its own mail.config.ts repository and MIT-licensed workflow so transitioning a domain to an internal team is clean and audit-ready.",
      },
    ],
    capabilitiesHeading:
      "Verified HustleMail capabilities built for multi-brand advisors",
    capabilities: [
      {
        title: "Zero seat tax on advisory@, billing@ & executive aliases",
        detail:
          "Create personal, shared, and forwarding alias boxes freely so proposals, invoicing, board updates, and executive assistants stay cleanly separated without multiplying monthly seat counts.",
      },
      {
        title: "Flexible tier fit across practice and client domains",
        detail:
          "Put your primary consulting brand on Pro ($8/month for 1 managed domain), run additional advisory/project domains at $0 platform fee on Free Forever (BYO keys), or escalate high-touch client domains to Managed ($80/domain/month).",
      },
      {
        title: "Repeatable CLI & DNS pre-flight checks",
        detail:
          "Use @hustlemail/cli (fail-closed zero-exec parseMailConfig() validation, canonical SPF/DMARC defaults, masked prompts, and 0600 local .env permissions) alongside the interactive DNS Pre-Flight Checklist.",
      },
      {
        title: "Reliable client communication safeguards",
        detail:
          "Fail-closed MX/SPF/DKIM checks, Resend domain sync, recipient suppression lists, 23-hour idempotent HMAC retries, and BCC-free offline draft recovery protect sensitive executive threads.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Advisory & Fractional CxO Practice",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) separating founder, advisory, and billing workflows cleanly.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    "founder",
    { name: "advisory", type: "shared" },
    { name: "billing", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founder"] },
  ],
  routes: {
    advisory: ["advisory", "founder"],
    billing: ["billing"],
    "*": ["founder"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month) includes 1 managed domain with unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Multi-domain advisors use Free Forever ($0/mo BYO keys for unlimited domains) or Managed ($80/domain/month). Web Mail is live today; desktop IMAP proxy and dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Can a consultant run multiple custom domains on the $8/month Pro plan?",
        answer:
          "No—Pro ($8/month) covers 1 managed domain with unlimited mailboxes, routes, and rules. For multiple domains, use Free Forever ($0/mo BYO keys with unlimited domains), upgrade specific managed domains to Managed ($80/domain/month), or self-host MIT OSS.",
      },
      {
        question:
          "How do fractional executives separate founder@, advisory@, and billing@ without paying per seat?",
        answer:
          "Every HustleMail tier includes unlimited personal, shared, and alias boxes in mail.config.ts. You can give founder@, advisory@, and billing@ dedicated real-time Web Mail boxes at $0/mo (Free BYO) or $8/month flat (Pro for 1 managed domain).",
      },
      {
        question:
          "How quickly can an independent studio spin up and verify a new client brand domain?",
        answer:
          "Initialize and validate mail.config.ts with bun run config:validate and @hustlemail/cli (setup, deploy, dns, test), verify MX/SPF/DKIM with the RFC 1035 255-char DKIM formatter, and confirm custom-domain sending with a self-only test email.",
      },
    ],
    relatedLinks: [
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Explore all 8 @hustlemail/cli commands, scoped Cloudflare token setup, and zero-exec parseMailConfig() validation.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Zero-downtime MX/SPF/DKIM/DMARC cutover checklists and pure-client 255-char split DKIM formatting.",
        href: "/docs/dns#formatter",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Verify Pro, Free BYO, or Self-Hosted DNS steps on an illustrative example.com setup before switching records.",
        href: "/demo#dns-checklist",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "ecommerce-and-local-business-domain-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · E-Commerce & Local Businesses",
    title: "E-Commerce & Local Business Domain Email",
    metaTitle: "E-Commerce & Local Business Domain Email",
    metaDescription:
      "Run orders@, support@, returns@, wholesale@, and hello@ for e-commerce brands and local businesses without per-seat fees—$0 BYO, $8/mo Pro, or $80/domain.",
    summary:
      "E-commerce storefronts and local service businesses depend on clear customer-facing addresses—orders@, support@, returns@, wholesale@, and hello@—yet per-seat mail suites charge extra for every desk and seasonal hire. HustleMail runs unlimited role and staff mailboxes in real-time Web Mail with flat-rate domain pricing.",
    cardTag: "E-Commerce & Local",
    ogSubtitle:
      "Run orders@, support@, returns@, wholesale@, and hello@ across storefronts without per-seat mailbox inflation.",
    ogBadges: [
      "orders@ · support@ · returns@",
      "$0 BYO · $8/mo Pro",
      "Zero Per-Seat Bloat",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Storefront Cost",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "Single-storefront and multi-location domain email on HustleMail vs per-seat suites",
    leftColumnTitle: "HustleMail Storefront & Role Architecture",
    rightColumnTitle: "Traditional Per-Seat Business Mail",
    comparisonRows: [
      {
        dimension: "Department desks (orders@, support@, returns@, wholesale@)",
        leftLabel:
          "Create unlimited personal, shared, and forwarding alias boxes on 1 managed storefront domain for $8/month flat on Pro—or $0/mo on Free Forever (BYO keys)—so every department gets a real writable mailbox.",
        rightLabel:
          "Each dedicated department box or staff seat adds recurring monthly per-mailbox fees, forcing storefronts to dump orders, returns, and wholesale inquiries into one noisy inbox.",
      },
      {
        dimension: "Seasonal staff, fulfillment & local dispatch teams",
        leftLabel:
          "Add or rotate storefront associates and fulfillment teammates via verified Clerk consent invitations and mailbox RBAC without scaling your monthly seat bill.",
        rightLabel:
          "Holiday fulfillment hires, front-desk shifts, and part-time estimators trigger extra paid seat licenses every time headcount fluctuates.",
      },
      {
        dimension: "Customer reply trust & bounce hygiene",
        leftLabel:
          "Verified MX, merged SPF, 255-char split RSA-2048 DKIM, Resend custom-domain sync, self-only test emails, domain-scoped suppression lists, and 23-hour HMAC idempotent retries keep order and quote replies clean.",
        rightLabel:
          "Unaligned forwarding aliases and manually maintained distribution lists risk customer replies landing in spam or bouncing silently.",
      },
      {
        dimension: "Multi-storefront & multi-location expansion",
        leftLabel:
          "Pro ($8/month) covers 1 managed storefront domain with unlimited mailboxes; multi-brand or multi-location operators run unlimited domains at $0/mo on Free Forever (BYO keys) or $80/domain/month on Managed with white-glove DNS setup.",
        rightLabel:
          "Adding a second brand domain or regional service location multiplies per-seat subscriptions and splits admin consoles.",
      },
    ],
    capabilitiesHeading:
      "Verified HustleMail workflows built for storefront & service teams",
    capabilities: [
      {
        title: "Dedicated shared desks for orders, returns & wholesale",
        detail:
          "Route orders@, support@, returns@, wholesale@, and hello@ cleanly in mail.config.ts so customer tickets, vendor POs, and local quote requests stay organized in real-time Convex Web Mail.",
      },
      {
        title: "Two-stage spam AI & Pro inbox automation rules",
        detail:
          "Filter storefront form spam with allowlists, blocklists, and OpenRouter AI thresholds, then auto-tag urgent returns or wholesale quotes using up to 50 custom WCAG-AA labels and up to 25 Pro inbox rules per mailbox.",
      },
      {
        title: "Protected order attachments & offline draft recovery",
        detail:
          "Stream customer photos, invoices, and return labels securely via auth-scoped attachment downloads (zero public storage URLs) and protect long replies with debounced draft auto-save (excluding BCC from local storage).",
      },
      {
        title: "Fail-closed deliverability & pre-flight DNS checks",
        detail:
          "Verify core MX/SPF/DKIM and Resend domain status before sending from @yourdomain, run a self-only test email, and rely on automatic domain-scoped hard-bounce suppressions.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Storefront & Local Business Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) separating orders@, support@, returns@, wholesale@, and hello@ with zero per-seat fees.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "orders", displayName: "Order Fulfillment", type: "shared" },
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "returns", displayName: "Returns Desk", type: "shared" },
    { name: "wholesale", displayName: "Wholesale & B2B", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["support"] },
  ],
  routes: {
    orders: ["orders", "support"],
    support: ["support"],
    returns: ["returns", "support"],
    wholesale: ["wholesale"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month) covers 1 managed storefront domain with unlimited mailboxes, Pro custom labels, and Pro inbox rules, routing outbound via Resend's shared IP pool (no inbox-placement guarantee). Multi-storefront teams use Free Forever ($0/mo BYO keys for unlimited domains) or Managed ($80/domain/month for white-glove migration and DNS assistance). Real-time Web Mail is live today; desktop IMAP proxy and dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Can our storefront run orders@, support@, returns@, wholesale@, and hello@ for $8/month total?",
        answer:
          "Yes. HustleMail Pro costs $8/month flat for 1 managed domain and includes unlimited personal, shared, and alias mailboxes, routes, and rules—so every storefront desk and staff mailbox fits under one flat monthly rate.",
      },
      {
        question:
          "How should an e-commerce brand or local business with multiple domains choose a HustleMail tier?",
        answer:
          "Pro ($8/month) covers 1 managed domain with unlimited mailboxes. Operators running multiple storefronts or regional service domains use Free Forever ($0/mo BYO keys with unlimited domains) or Managed ($80/domain/month) for white-glove migration, DNS setup, mail.config.ts review, 1TB monthly file bandwidth, and priority Slack support.",
      },
      {
        question:
          "How does HustleMail keep high-volume storefront inboxes organized without losing customer replies?",
        answer:
          "Explicit mail.config.ts routes split orders@, returns@, wholesale@, and support@ into dedicated shared mailboxes, OpenRouter spam AI filters noise before it hits the queue, and Pro unlocks up to 50 custom WCAG-AA labels and 25 automated inbox rules per writable mailbox alongside bounce suppression and 23-hour HMAC outbound retries.",
      },
    ],
    relatedLinks: [
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Test shared storefront routing, catch-all fallback, OpenRouter spam thresholds, and Pro inbox automation live.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Trace Resend domain sync, custom-domain sender verification, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through MX, SPF, 255-char DKIM, and DMARC readiness steps on an illustrative example.com storefront.",
        href: "/demo#dns-checklist",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "open-source-maintainers-and-dev-communities",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Open-Source Maintainers",
    title: "Open-Source Maintainers & Dev Communities",
    metaTitle: "Open-Source Maintainers & Dev Communities",
    metaDescription:
      "Run security@, maintainers@, releases@, sponsors@, and press@ in Git mail.config.ts with CLI, webhooks & flat-rate $0 BYO, $8/mo Pro, or $80/domain.",
    summary:
      "Open-source projects and developer communities need credible role mailboxes—security@, maintainers@, releases@, sponsors@, and press@—without paying per-maintainer seat fees as contributors rotate. HustleMail manages your project's mailboxes and routing in Git-tracked mail.config.ts with @hustlemail/cli, Svix-verified webhooks, and flat-rate tiers.",
    cardTag: "OSS & Communities",
    ogSubtitle:
      "Manage security@, maintainers@, releases@, sponsors@, and press@ in Git mail.config.ts with zero per-maintainer seat fees.",
    ogBadges: [
      "security@ · maintainers@",
      "Git mail.config.ts + CLI",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Project Cost",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "Git-tracked HustleMail maintainer workspaces vs per-seat suites and fragile alias lists",
    leftColumnTitle: "HustleMail Maintainer & Community Stack",
    rightColumnTitle: "Per-Seat Suites or Unaudited Alias Lists",
    comparisonRows: [
      {
        dimension: "Project role mailboxes & maintainer rotation",
        leftLabel:
          "Define security@, maintainers@, releases@, sponsors@, and press@ as writable shared or personal boxes in mail.config.ts with zero per-maintainer seat charges, adding or revoking collaborators via Clerk consent invitations and mailbox RBAC.",
        rightLabel:
          "Per-seat suites charge every time a maintainer joins, pushing projects into unversioned personal forwarding lists that leak private addresses on reply.",
      },
      {
        dimension: "Pull-request review & CLI automation",
        leftLabel:
          "Review mailbox and routing diffs in Git PRs, validate locally with bun run config:validate (@hustlemail/config Zod schema), and inspect or deploy DNS via @hustlemail/cli (setup, deploy, status, dns, test).",
        rightLabel:
          "Mail routing changes happen silently inside opaque admin panels with no Git history, schema validation, or repeatable CLI workflow.",
      },
      {
        dimension: "Security disclosure & attachment hardening",
        leftLabel:
          "Protect security@ triage with fail-closed Svix HMAC-SHA256 webhooks (POST /webhooks/resend), Node-only RSA-2048 DKIM keys encrypted with HKDF-SHA256 + AES-256-GCM, uniform anti-enumeration RBAC, and zero-public-URL sandboxed attachment streaming.",
        rightLabel:
          "Forwarded disclosure attachments and shared logins expose maintainers to phishing payloads, cross-tenant leakage, and missing audit boundaries.",
      },
      {
        dimension: "OSS-friendly pricing & self-hosting freedom",
        leftLabel:
          "Run at $0/mo on Free Forever (BYO keys, unlimited domains), $8/month flat on Pro (1 managed project domain, unlimited mailboxes), $80/domain/month on Managed, or self-host the MIT codebase on your own infrastructure.",
        rightLabel:
          "Proprietary hosted mail locks community domains into rising per-seat renewals with no open-source exit path.",
      },
    ],
    capabilitiesHeading:
      "Verified HustleMail capabilities built for maintainer teams",
    capabilities: [
      {
        title: "Version-controlled role addresses in mail.config.ts",
        detail:
          "Keep security@, maintainers@, releases@, sponsors@, and press@ in the same Git repo as your docs and release scripts, validated deterministically by @hustlemail/config.",
      },
      {
        title: "Hardened security@ intake & sandboxed downloads",
        detail:
          "Inbound Resend webhooks pass strict Svix HMAC verification (512 KiB streaming cap, 300s replay window), while attachment downloads stream auth-scoped with CSP sandbox, nosniff, and 58 blocked extensions (zero public storage URLs).",
      },
      {
        title: "CLI & verified Web API / Convex HTTP surfaces",
        detail:
          "Automate DNS setup with @hustlemail/cli (scoped CLOUDFLARE_API_TOKEN support, masked prompts, 0600 .env writes) and audit all 10 Next.js API routes (Clerk session / Pro HMAC) + 3 Convex HTTP actions.",
      },
      {
        title: "Zero per-maintainer seat charges with clean offboarding",
        detail:
          "Grant scoped owner, member, or readonly mailbox roles through verified Clerk consent invitations and revoke departing contributors cleanly without re-pricing your project domain.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Open-Source Maintainer & Community Domain",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) separating security@, maintainers@, releases@, sponsors@, and press@ in Git.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "security", displayName: "Security Response", type: "shared" },
    { name: "maintainers", displayName: "Core Maintainers", type: "shared" },
    { name: "releases", displayName: "Release Ops", type: "shared" },
    { name: "sponsors", displayName: "Sponsorships", type: "shared" },
    { name: "press", type: "alias", forwardTo: ["maintainers"] },
  ],
  routes: {
    security: ["security"],
    maintainers: ["maintainers"],
    releases: ["releases", "maintainers"],
    sponsors: ["sponsors", "maintainers"],
    "*": ["maintainers"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month) covers 1 managed project domain with unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Free Forever ($0/mo BYO keys) supports unlimited domains; Managed is $80/domain/month; MIT Self-Hosted OSS is Free. Shipped inbound uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Web Mail and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today); standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How do open-source projects avoid per-maintainer seat charges on custom-domain email?",
        answer:
          "HustleMail bills by domain rather than per user seat: run unlimited mailboxes, routes, and rules at $0/mo on Free Forever (BYO keys), $8/month flat on Pro (1 managed domain), $80/domain/month on Managed, or self-host the MIT codebase directly.",
      },
      {
        question:
          "How does HustleMail harden a public security@ vulnerability disclosure mailbox?",
        answer:
          "Inbound Resend webhooks verify Svix HMAC-SHA256 signatures with a 300-second replay window and 512 KiB streaming body cap, DKIM private keys stay encrypted at rest with HKDF-SHA256 + AES-256-GCM, mailbox RBAC uses verified Clerk consent invitations with uniform anti-enumeration errors, and attachments never receive public storage URLs (streaming with sandbox CSP, nosniff, and magic-byte filtering).",
      },
      {
        question:
          "Can maintainers manage boxes and DNS in Git and self-host later without vendor lock-in?",
        answer:
          "Yes. Define mailboxes, routes, spam thresholds, and attachment policies in mail.config.ts validated by @hustlemail/config, automate DNS with @hustlemail/cli, and deploy either on HustleMail's hosted tiers or your own Next.js, Convex, Clerk, and Resend stack under the MIT license.",
      },
    ],
    relatedLinks: [
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Build POSIX-safe @hustlemail/cli commands, scoped Cloudflare token deploys, and Zod-validated configs.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js Web API handlers and 3 Convex HTTP Actions including Svix-verified webhooks.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Audit Svix HMAC replay guards, RSA-2048 DKIM encryption, Clerk RBAC, and sandboxed attachment headers.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Evaluate running the MIT stack on your own infra vs Free Forever ($0 BYO) or Pro ($8/month).",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "bootstrapped-saas-and-micro-acquisitions",
    defaultEstimatorPreset: "agency-multi-domain",
    eyebrow: "Use Case · Bootstrapped SaaS & Micro-Acquisitions",
    title: "Bootstrapped SaaS & Micro-Acquisition Email",
    metaTitle: "Bootstrapped SaaS & Micro-Acquisition Email",
    metaDescription:
      "Run support@, billing@, founders@, security@ & deals@ across acquired SaaS domains in Git mail.config.ts ($0 BYO, $8/mo Pro, or $80/domain).",
    summary:
      "Bootstrapped SaaS founders and micro-acquisition operators inherit multiple custom domains—each needing support@, billing@, founders@, security@, and deals@ live through DNS cutover without compounding per-seat email taxes. HustleMail consolidates acquired domains into one flat-rate workspace with Git-tracked mail.config.ts and fail-closed DNS/deliverability checks.",
    cardTag: "SaaS & Acquisitions",
    ogSubtitle:
      "Consolidate support@, billing@, founders@, security@ & deals@ across acquired SaaS domains in Git mail.config.ts.",
    ogBadges: [
      "Multi-Domain Handoffs",
      "Git mail.config.ts",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Portfolio Cost",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "HustleMail flat-rate multi-domain ops vs inherited per-seat SaaS email accounts",
    leftColumnTitle: "HustleMail Portfolio & Handoff Workspace",
    rightColumnTitle: "Fragmented Per-Seat Seller Mail Accounts",
    comparisonRows: [
      {
        dimension: "Post-acquisition role mailbox continuity",
        leftLabel:
          "Declare support@, billing@, founders@, security@, and deals@ in mail.config.ts and validate via bun run config:validate before touching MX records—preserving every legacy customer address at zero per-seat cost.",
        rightLabel:
          "Every acquired product brings separate seller admin logins, orphan employee seats, and recurring per-mailbox bills that erode portfolio margins.",
      },
      {
        dimension: "Zero-downtime DNS & Resend outbound handoff",
        leftLabel:
          "Follow the 6-step DNS cutover playbook (300s TTL pre-stage, RFC 1035 255-char split RSA-2048 DKIM, merged SPF, progressive DMARC) with fail-closed Resend sync, self-only test emails, and domain-scoped bounce suppressions.",
        rightLabel:
          "Rushed registrar transfers break SPF/DKIM alignment, silently drop customer support tickets, or bounce renewal notices right after closing.",
      },
      {
        dimension: "Operator triage across multiple products",
        leftLabel:
          "Triage every acquired domain in one real-time Convex Web Mail UI using OpenRouter spam thresholds, shared boxes, up to 50 Pro custom WCAG-AA labels, up to 25 Pro inbox rules per mailbox, and Clerk consent RBAC for contractors.",
        rightLabel:
          "Operators juggle browser profiles and brittle personal forwards while contractors share raw credentials across acquired domains.",
      },
      {
        dimension: "Portfolio-aligned flat pricing",
        leftLabel:
          "Run unlimited acquired domains at $0/mo on Free Forever (BYO keys), put your flagship SaaS domain on Pro ($8/month flat, unlimited mailboxes), or use Managed ($80/domain/month) for white-glove migration and DNS assistance.",
        rightLabel:
          "Per-seat charges multiply across every acquired product, role address, and fractional support hire.",
      },
    ],
    capabilitiesHeading:
      "Verified HustleMail capabilities for SaaS handoffs & portfolio ops",
    capabilities: [
      {
        title: "Repeatable Git-tracked acquisition cutover templates",
        detail:
          "Commit each acquired domain's boxes, routes, spam thresholds, and attachment rules in mail.config.ts validated by @hustlemail/config so every handoff and future exit has an auditable config.",
      },
      {
        title: "Fail-closed DNS, 255-char DKIM & Resend verification gates",
        detail:
          "Prevent misaligned sends during registrar transfer: HustleMail verifies core MX/SPF/DKIM and Resend sync independently, keeping safe fallback sending until custom-domain verification clears.",
      },
      {
        title: "Automated triage for support@, billing@, security@ & deals@",
        detail:
          "Combine allowlist/blocklist precedence with OpenRouter spam AI and Pro inbox rules to star urgent security@ or billing@ threads and route deals@ and support@ cleanly across operators.",
      },
      {
        title: "Clean contractor access & audited HTTP / webhook surfaces",
        detail:
          "Grant scoped owner, member, or readonly mailbox roles via Clerk consent invitations (revoking cleanly post-transition) and inspect all 10 Next.js API routes + 3 Convex HTTP actions.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Acquired SaaS Domain Handoff",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) preserving support@, billing@, founders@, security@, and deals@ cleanly through DNS cutover.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Renewals", type: "shared" },
    { name: "founders", displayName: "Founders Desk", type: "shared" },
    { name: "security", displayName: "Security Intake", type: "shared" },
    { name: "deals", type: "alias", forwardTo: ["founders"] },
  ],
  routes: {
    support: ["support"],
    billing: ["billing", "founders"],
    founders: ["founders"],
    security: ["security", "founders"],
    "*": ["support"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pro ($8/month) covers 1 managed domain with unlimited mailboxes and routes outbound via Resend's shared IP pool (no inbox-placement guarantee). Multi-domain acquisition portfolios run unlimited domains on Free Forever ($0/mo BYO keys) or choose Managed ($80/domain/month) for white-glove migration and DNS assistance; MIT Self-Hosted OSS is Free. Shipped inbound uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Web Mail and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today); standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How do micro-acquisition operators avoid dropping customer mail during a domain handoff?",
        answer:
          "Mirror every active seller address (support@, billing@, founders@, security@, deals@, plus catch-all fallback) in mail.config.ts, lower existing MX TTL to 300 seconds ahead of cutover, pre-stage merged SPF, RFC 1035 255-char split RSA-2048 DKIM, and p=none DMARC, then switch MX and confirm Resend sync with a self-only test email before tightening DMARC.",
      },
      {
        question:
          "Which HustleMail tier fits an operator running multiple acquired SaaS domains?",
        answer:
          "Use Free Forever ($0/mo BYO keys) to run unlimited acquired domains and mailboxes on your own Resend, OpenRouter, Convex, and Uploadthing accounts, Pro ($8/month flat) for 1 managed flagship domain with unlimited mailboxes, or Managed ($80/domain/month) when you want white-glove migration, DNS assistance, mail.config.ts review, 1TB monthly file bandwidth, and priority Slack support.",
      },
      {
        question:
          "Can fractional support contractors access support@ and billing@ without sharing founder logins?",
        answer:
          "Yes. HustleMail provides per-mailbox RBAC (owner, member, readonly) granted via verified Clerk consent invitations so contractors can work support@ or billing@ in real-time Web Mail and be revoked cleanly without altering domain pricing or sharing personal passwords.",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Execute zero-downtime MX cutovers and preview provider-ready 255-char DKIM splits for Cloudflare, Route 53, Namecheap, and Vercel DNS.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Verify Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Test shared-box routing, catch-all triage, OpenRouter spam thresholds, and Pro inbox automation rules live.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js Web API handlers and 3 Convex HTTP Actions including Svix-verified webhooks.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "ai-agent-and-automation-inboxes",
    defaultEstimatorPreset: "solo-founder",
    eyebrow: "Use Case · AI Agents & Workflow Automation",
    title: "AI Agent & Automation Inboxes",
    metaTitle: "AI Agent & Automation Inboxes",
    metaDescription:
      "Run agent@, triage@, webhooks@, ops@, and approvals@ without per-seat bot taxes using mail.config.ts, CLI, signed webhooks & $0 BYO or $8/mo Pro.",
    summary:
      "Modern engineering teams spin up dedicated custom-domain mailboxes—agent@, triage@, webhooks@, ops@, and approvals@—for AI workflows, automated intake, and human-in-the-loop review. Traditional per-seat mail suites charge another seat license for every bot or workflow address. HustleMail models every agent and review mailbox in Git-tracked mail.config.ts on flat-rate tiers with zero per-bot seat fees.",
    cardTag: "AI Agents & Ops",
    ogSubtitle:
      "Dedicated agent@, triage@, webhooks@, ops@ & approvals@ mailboxes with Git mail.config.ts and zero per-bot seat taxes.",
    ogBadges: [
      "agent@ · triage@ · ops@",
      "Zero Bot Seat Taxes",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Agent Cost",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "Dedicated HustleMail agent & review mailboxes vs per-seat email accounts for automations",
    leftColumnTitle: "HustleMail Agent & Review Workspace",
    rightColumnTitle: "Per-Seat Suites or Shared Personal Accounts",
    comparisonRows: [
      {
        dimension: "Dedicated agent & workflow identities",
        leftLabel:
          "Create unlimited custom-domain mailboxes (agent@, triage@, webhooks@, ops@, approvals@) in mail.config.ts at $0/mo on Free Forever (BYO keys, unlimited domains) or $8/month flat on Pro (1 managed domain)—zero per-bot seat taxes.",
        rightLabel:
          "Every new bot, ingestion inbox, or human-in-the-loop review address triggers another recurring per-seat subscription or forces teams into brittle personal alias filters.",
      },
      {
        dimension: "Git-tracked config, CLI & verified HTTP boundaries",
        leftLabel:
          "Validate mailbox and route changes via @hustlemail/config Zod schemas and bun run config:validate, manage DNS with @hustlemail/cli, and inspect all 10 Next.js API routes (Clerk session / Pro HMAC) + 3 Convex HTTP Actions including fail-closed Svix-verified POST /webhooks/resend.",
        rightLabel:
          "Bot addresses are configured by hand in admin dashboards with no versioned schema, repeatable CLI checks, or MIT-licensed backend code to audit and extend.",
      },
      {
        dimension: "Human-in-the-loop triage, spam AI & RBAC",
        leftLabel:
          "Route automated intake into shared Convex Web Mail boxes with OpenRouter spam scoring (blocklist/allowlist + threshold), up to 50 Pro custom WCAG-AA labels, up to 25 Pro inbox automation rules per box, and revocable Clerk consent RBAC (owner, member, readonly).",
        rightLabel:
          "Operators pass around raw bot credentials or sift through mixed personal inboxes without scoped per-mailbox roles or auditable spam and attachment isolation.",
      },
      {
        dimension: "Security guardrails & MIT self-hosted extensibility",
        leftLabel:
          "Fail-closed Svix HMAC-SHA256 webhook checks (300s replay tolerance, 512 KiB streaming cap), HKDF-SHA256 + AES-256-GCM RSA-2048 DKIM vault, sandboxed zero-public-URL attachment downloads, and MIT convex/ source so self-hosters can wire custom agent pipelines directly.",
        rightLabel:
          "Closed SaaS mail boxes offer no direct backend source access for extending custom ingestion triggers, attachment scanners, or isolated approval queues.",
      },
    ],
    capabilitiesHeading:
      "Verified HustleMail capabilities for agent & automation workflows",
    capabilities: [
      {
        title: "Zero seat tax across agent@, triage@, webhooks@ & approvals@",
        detail:
          "Declare isolated shared and alias mailboxes in mail.config.ts for every intake queue or approval step without scaling your monthly bill per workflow.",
      },
      {
        title: "Fail-closed inbound webhook & attachment hardening",
        detail:
          "Resend Inbound delivery hits Convex POST /webhooks/resend behind constant-time Svix HMAC-SHA256 verification and a 512 KiB streaming cap, while attachments stream auth-scoped with CSP sandbox headers and 58 blocked extensions.",
      },
      {
        title: "Human-in-the-loop review in real-time Convex Web Mail",
        detail:
          "Review agent escalations and approvals@ threads live in Web Mail with OpenRouter spam filtering, Pro labels, Pro inbox rules, BCC-free offline draft recovery, and verified Clerk RBAC.",
      },
      {
        title: "Auditable MIT Convex backend & CLI automation",
        detail:
          "Use @hustlemail/cli for DNS and config verification today, and self-host the MIT Next.js + Convex repo whenever your team wants custom Convex mutations or outbound agent dispatch hooks.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · AI Agent & Automation Inboxes",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) isolating agent@, triage@, webhooks@, ops@, and approvals@ with zero per-bot seat fees.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "agent", displayName: "AI Agent Intake", type: "shared" },
    { name: "triage", displayName: "Automated Triage", type: "shared" },
    { name: "webhooks", displayName: "Webhook Alerts", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "approvals", displayName: "Human Approvals", type: "shared" },
  ],
  routes: {
    agent: ["agent", "triage"],
    triage: ["triage"],
    webhooks: ["webhooks", "ops"],
    approvals: ["approvals", "ops"],
    "*": ["triage"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys, unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Architectural scope note: shipped Svix-verified webhooks (POST /webhooks/resend and POST /api/webhooks/clerk) are inbound provider webhooks into Convex rather than user-configured outbound webhook pushes to third-party agent URLs; all 10 Next.js API routes authenticate via Clerk session or Convex JWT (no user-mintable static REST API keys today); OpenRouter AI handles spam scoring (not autonomous agent replies). Teams needing custom outbound agent triggers can extend the MIT convex/ codebase directly; standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Do I pay extra per seat when adding agent@, triage@, webhooks@, ops@, and approvals@?",
        answer:
          "No. HustleMail includes unlimited mailboxes, routes, and rules on every tier—run unlimited domains and bot/workflow addresses at $0/mo on Free Forever (BYO keys), put 1 managed domain on Pro for $8/month flat, or choose Managed ($80/domain/month) for white-glove migration and DNS assistance.",
      },
      {
        question:
          "How do API routes, webhooks, and OpenRouter AI work in HustleMail today?",
        answer:
          "Shipped Svix-verified webhooks (POST /webhooks/resend and POST /api/webhooks/clerk) ingest inbound mail and account events into Convex with fail-closed HMAC verification. The 10 Next.js API routes use Clerk session or Convex JWT auth (no user-mintable static REST API keys today), and OpenRouter AI scores inbound spam. Self-hosters have full MIT access to convex/ to add custom agent triggers or automation handlers.",
      },
      {
        question:
          "How do teams keep human-in-the-loop review safe for automated intake mailboxes?",
        answer:
          "Route agent@ and approvals@ into dedicated shared mailboxes in mail.config.ts, filter untrusted senders with OpenRouter spam thresholds and allowlist/blocklist rules, stream attachments strictly auth-scoped with sandbox CSP headers (zero public storage URLs), and assign scoped owner, member, or readonly access via verified Clerk consent invitations.",
      },
    ],
    relatedLinks: [
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Prototype agent@, triage@, webhooks@, ops@, and approvals@ routes with live Zod validation and shareable links.",
        href: "/docs#playground",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js Web API handlers and 3 Convex HTTP Actions including Svix-verified inbound webhooks.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Automate DNS setup and zero-exec parseMailConfig() validation with @hustlemail/cli and bun run config:validate.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Audit Svix HMAC replay guards, HKDF + AES-256-GCM RSA-2048 DKIM encryption, RBAC, and sandboxed downloads.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Verify Pro, Free BYO, or Self-Hosted DNS setup steps on example.com and share your readiness link.",
        href: "/demo#dns-checklist",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "dev-agencies-and-client-handovers",
    defaultEstimatorPreset: "agency-multi-domain",
    eyebrow: "Use Case · Dev Agencies & Launch Handovers",
    title: "Dev Agencies & Client Domain Handovers",
    metaTitle: "Dev Agencies & Client Handovers",
    metaDescription:
      "Ship Git-tracked mail.config.ts per client domain (hello@, support@, billing@, ops@, alerts@) for clean handovers ($0 BYO, $8/mo Pro, $80 Managed).",
    summary:
      "Software studios and web development agencies spin up custom domains for every client launch—and dread untangling per-seat email admin consoles at handover. HustleMail lets your studio commit a clean, Zod-validated mail.config.ts (hello@, support@, billing@, ops@, alerts@) straight inside each client repository so every domain launches reproducibly under the client's own account or MIT self-hosted stack.",
    cardTag: "Dev Agencies",
    ogSubtitle:
      "Commit Git-tracked mail.config.ts per client domain (hello@, support@, billing@, ops@, alerts@) for clean launch handovers.",
    ogBadges: [
      "Per-Client Git Config",
      "Clean Launch Handover",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Free Forever", href: FREE_SIGNUP_HREF },
    secondaryCta: {
      label: "Estimate Client Tiers",
      href: "/pricing#estimator",
    },
    comparisonHeading:
      "Repo-native client email builds & handovers vs manual per-seat admin consoles",
    leftColumnTitle: "HustleMail Repo-Native Client Handover",
    rightColumnTitle: "Manual Per-Seat Admin Console Setup",
    comparisonRows: [
      {
        dimension: "Per-client mailbox & route blueprint",
        leftLabel:
          "Commit one typed mail.config.ts per client repository defining hello@, support@, billing@, ops@, and alerts@ with explicit fan-out routes, validated in CI via bun run config:validate before launch.",
        rightLabel:
          "Click through separate admin consoles for each client with undocumented forwarding chains, fragile catch-all hacks, and no version history in the project repo.",
      },
      {
        dimension: "Clean ownership & launch handover boundary",
        leftLabel:
          "Provision the client's domain directly under their own Clerk owner account (Pro $8/month for 1 managed domain or Free Forever $0 BYO keys) or deploy the MIT repo to their own Vercel + Convex stack, inviting agency engineers via revocable member/readonly consent access during launch.",
        rightLabel:
          "Agencies either hold client mailboxes inside a shared agency billing console forever or perform error-prone post-launch account migrations.",
      },
      {
        dimension: "Repeatable DNS & pre-flight verification",
        leftLabel:
          "Run @hustlemail/cli (`hustlemail dns`, `hustlemail test <domain>`, scoped Cloudflare API token deploys), export Markdown pre-flight checklists from /demo#dns-checklist, and confirm live Resend sync + self-only test emails before sign-off.",
        rightLabel:
          "Handover checklists drift across ad-hoc docs, leaving broken 255-char DKIM splits, missing SPF merges, or unverified From addresses discovered after go-live.",
      },
      {
        dimension: "Predictable client cost after handover",
        leftLabel:
          "Each client chooses Free Forever ($0/mo BYO keys, unlimited domains), Pro ($8/month flat for 1 managed domain with unlimited mailboxes), Managed ($80/domain/month white-glove), or Free MIT Self-Hosted OSS—zero per-seat surprises as their team grows.",
        rightLabel:
          "Clients inherit recurring per-seat invoices that climb every time they add a role desk, contractor, or automated alert inbox.",
      },
    ],
    capabilitiesHeading:
      "Built for repeatable studio builds and zero-drama client handovers",
    capabilities: [
      {
        title: "One reusable mail.config.ts template in every client repo",
        detail:
          "Standardize hello@, support@, billing@, ops@, and alerts@ across client projects using @hustlemail/config Zod validation and deterministic SHA-256 checks (`bun run config:validate`).",
      },
      {
        title: "Shareable Markdown config specs & DNS pre-flight checklists",
        detail:
          "Export zero-PII Markdown specs from /docs#playground and GFM pre-flight checklists from /demo#dns-checklist straight into client launch tickets and handover PRs.",
      },
      {
        title: "Client-owned Clerk accounts with revocable studio RBAC",
        detail:
          "Have the client own their domain under their own Clerk account (or self-hosted MIT stack) while agency developers collaborate through verified consent-based member or readonly mailbox access that revokes cleanly at launch.",
      },
      {
        title: "Clear tier path from $0 BYO launch to $8/mo Pro or $80 Managed",
        detail:
          "Hand off single-domain launches on Pro ($8/month flat, unlimited mailboxes) or Free BYO ($0/mo), or keep ongoing multi-domain portfolios on Managed ($80/domain/month)—see our Agency Multi-Domain Email Ops playbook for retained multi-domain management.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Client Launch & Handover Template",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) giving each client repository reproducible hello@, support@, billing@, ops@, and alerts@ boxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "hello", displayName: "General Inquiries", type: "shared" },
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Invoices", type: "shared" },
    { name: "ops", displayName: "Operations", type: "shared" },
    { name: "alerts", displayName: "System Alerts", type: "shared" },
  ],
  routes: {
    hello: ["hello", "ops"],
    support: ["support", "ops"],
    billing: ["billing", "ops"],
    alerts: ["alerts", "ops"],
    "*": ["hello"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys, unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Handover architecture note: HustleMail binds domain ownership (domain.ownerId) to the creating Clerk user and does not currently provide a 1-click in-app ownership-transfer button—for clean client handovers, commit mail.config.ts in the client's repository and provision the domain under the client's own Clerk account (using revocable agency member/readonly consent invitations during launch) or deploy the MIT codebase onto the client's own Vercel + Convex infrastructure. Standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How should a dev agency hand over domain ownership cleanly at client launch?",
        answer:
          "Commit the validated mail.config.ts inside the client's Git repository and provision the live domain under the client's own Clerk account (Free Forever $0 BYO or Pro $8/month) or their self-hosted MIT Vercel + Convex deployment. Because domain.ownerId stays bound to the creating Clerk user (with no 1-click ownership-transfer button today), agencies can join via revocable member/readonly consent invitations during launch and step away cleanly at sign-off.",
      },
      {
        question:
          "How does this workflow differ from retained Agency Multi-Domain Email Ops?",
        answer:
          "This handover playbook covers project-based dev studios committing per-client mail.config.ts repos and handing off independent ownership at launch. Agencies that operate and retain multiple client domains long-term with migration assistance, DNS help, mail.config.ts review, 1TB bandwidth/mo, and priority Slack support use our Managed ($80/domain/month) workflow on /use-cases/agency-multi-domain-email-ops.",
      },
      {
        question:
          "Can clients run hello@, support@, billing@, ops@, and alerts@ without paying per mailbox?",
        answer:
          "Yes. Every HustleMail tier includes unlimited mailboxes, routes, and rules—clients pay $0/mo on Free Forever with their own Resend, OpenRouter, Convex, and Uploadthing keys, $8/month flat on Pro for 1 managed domain, or $80/domain/month on Managed, or self-host the MIT repository.",
      },
    ],
    relatedLinks: [
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Assemble client boxes and routes, validate live against MailConfigSchema, and copy a Markdown spec for handover PRs.",
        href: "/docs#playground",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk clients through Pro, Free BYO, or Self-Hosted DNS steps and copy a GFM Markdown checklist.",
        href: "/demo#dns-checklist",
      },
      {
        title: "CLI & mail.config.ts Reference Playbook",
        description:
          "Automate client DNS checks and zero-exec parseMailConfig() validation with @hustlemail/cli.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Compare handing clients a Managed Pro ($8/mo) domain vs deploying the MIT stack into their own Vercel + Convex accounts.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Zero-downtime MX cutovers and RFC 1035 255-char split DKIM records for Cloudflare, Route 53, Namecheap, and Vercel DNS.",
        href: "/docs/dns#formatter",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "startup-domain-email-migration",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Zero-Downtime Startup Cutover",
    title: "Startup Domain Email Migration Playbook",
    metaTitle: "Startup Domain Email Migration Guide",
    metaDescription:
      "Zero-downtime startup email migration to Git-tracked mail.config.ts (founders@, hello@, support@, billing@, security@) at $0 BYO or $8/mo Pro.",
    summary:
      "Growing startups outgrow per-seat email suites fast—paying recurring license fees for every role inbox like founders@, hello@, support@, billing@, and security@. This zero-downtime migration playbook moves your custom domain onto Git-versioned mail.config.ts using dual-stage MX, merged SPF, RFC 1035 255-char split RSA-2048 DKIM, Resend custom-domain verification, and progressive DMARC without dropping a single customer email.",
    cardTag: "Zero-Downtime Migration",
    ogSubtitle:
      "Move off per-seat email suites to Git-tracked mail.config.ts with dual-stage MX, SPF, 255-char DKIM & DMARC.",
    ogBadges: [
      "Zero-Downtime Cutover",
      "Git mail.config.ts",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Savings", href: "/pricing#estimator" },
    comparisonHeading:
      "Staged zero-downtime HustleMail cutover vs unplanned per-seat email migrations",
    leftColumnTitle: "HustleMail Staged Git + DNS Cutover",
    rightColumnTitle: "Ad-Hoc Per-Seat Suite Sprawl",
    comparisonRows: [
      {
        dimension: "Mailbox inventory & zero-drop routing",
        leftLabel:
          "Mirror every active startup address (founders@, hello@, support@, billing@, security@) plus a controlled catch-all route in mail.config.ts and validate locally via bun run config:validate before touching live DNS.",
        rightLabel:
          "Undocumented aliases and personal forwards buried in legacy admin panels get missed during cutover, bouncing invoices or investor replies.",
      },
      {
        dimension: "Dual-stage MX, SPF, DKIM & DMARC rollout",
        leftLabel:
          "Lower legacy MX TTL to 300s 24–48 hours ahead, merge include:_spf.resend.com into a single apex v=spf1 record (<= 10 DNS lookups per RFC 7208 §3.2/§4.6.4), publish 255-char split RSA-2048 DKIM and p=none DMARC, confirm Resend custom-domain sync + self-only test send, then switch MX and tighten DMARC to p=quarantine and p=reject.",
        rightLabel:
          "Publishing two apex v=spf1 records (SPF PermError), truncating >255-octet DKIM keys on Route 53, or enforcing p=reject early breaks live outbound deliverability.",
      },
      {
        dimension: "Shared inbox triage & access control post-cutover",
        leftLabel:
          "Work founders@, support@, billing@, and security@ in real-time Convex Web Mail with OpenRouter spam thresholds, up to 50 Pro custom WCAG-AA labels, up to 25 Pro inbox automation rules per writable box, and revocable Clerk consent RBAC.",
        rightLabel:
          "Every new shared desk or contractor seat forces another per-user license or shared password workaround.",
      },
      {
        dimension: "Flat post-migration cost without seat taxes",
        leftLabel:
          "Run unlimited mailboxes on 1 managed startup domain for $8/month flat on Pro, run unlimited domains at $0/mo on Free Forever (BYO keys), choose Managed ($80/domain/month) for white-glove migration assistance, or self-host Free MIT OSS.",
        rightLabel:
          "Monthly email spend rises linearly with every founder alias, support desk, contractor, and automated notification address.",
      },
    ],
    capabilitiesHeading:
      "6-step zero-downtime migration checklist built into HustleMail",
    capabilities: [
      {
        title: "Step 1–2: Freeze mail.config.ts & drop legacy MX TTL to 300s",
        detail:
          "Declare founders@, hello@, support@, billing@, security@, and a catch-all triage target in mail.config.ts, run bun run config:validate, and lower existing MX TTL to 300 seconds 24–48 hours before cutover.",
      },
      {
        title: "Step 3–4: Pre-stage single merged SPF, 255-char DKIM & p=none DMARC",
        detail:
          "Use /docs/dns#formatter to generate provider-exact Cloudflare, Route 53, Namecheap, or Vercel DNS records—merging include:_spf.resend.com into one apex v=spf1 record (<= 10 DNS lookups) and starting DMARC at p=none.",
      },
      {
        title: "Step 5: Verify Layer 1 DNS + Layer 2 Resend sync before switching MX",
        detail:
          "Confirm core MX/SPF/DKIM checks alongside Resend custom-domain sync in Settings #dns-dkim (outbound stays safely protected on fallback sender until verified), then run a self-only test email to confirm @example.com From delivery.",
      },
      {
        title: "Step 6: Switch MX, verify catch-all & step DMARC to enforcement",
        detail:
          "Cut over MX and retire legacy MX entries so stale relays stop capturing inbound mail, validate routing & Pro rules in /docs/spam-and-routing#simulator, and step DMARC from p=none to p=quarantine and p=reject.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Startup Zero-Downtime Cutover",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) preserving founders@, hello@, support@, billing@, and security@ with catch-all safety during cutover.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "founders", displayName: "Founders", type: "shared" },
    { name: "hello", type: "alias", forwardTo: ["founders"] },
    { name: "support", displayName: "Customer Support", type: "shared" },
    { name: "billing", displayName: "Billing & Finance", type: "shared" },
    { name: "security", displayName: "Security Intake", type: "shared" },
  ],
  routes: {
    founders: ["founders"],
    support: ["support", "founders"],
    billing: ["billing", "founders"],
    security: ["security", "founders"],
    "*": ["founders"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.7,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month with migration & DNS assistance), and Self-Hosted (Free MIT OSS). Architectural scope note: shipped inbound mail uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Convex Web Mail and Clerk session / Convex JWT API routes (no user-mintable static REST API keys today); standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items. Always keep exactly one apex v=spf1 TXT record within RFC 7208's 10-DNS-lookup limit during dual-stage cutover.",
    faqs: [
      {
        question:
          "How do startups avoid dropping inbound emails during a custom-domain MX cutover?",
        answer:
          "Mirror every active address (founders@, hello@, support@, billing@, security@) plus a catch-all fallback in mail.config.ts, validate with bun run config:validate, lower existing MX TTL to 300 seconds 24–48 hours early, pre-stage merged SPF, 255-char split RSA-2048 DKIM, and p=none DMARC, and retire legacy MX records only after inbound traffic lands cleanly in HustleMail.",
      },
      {
        question:
          "What prevents outbound emails from failing SPF or DMARC right after migration?",
        answer:
          "Merge include:_spf.resend.com into your single existing apex v=spf1 record (never publish two v=spf1 records, and stay within RFC 7208 §4.6.4's 10-DNS-lookup cap), start _dmarc at p=none, verify both core DNS and Resend custom-domain sync in Settings #dns-dkim, confirm direct @example.com sending with a self-only test email, and then step DMARC to p=quarantine and p=reject.",
      },
      {
        question:
          "Which HustleMail tier should a startup choose when migrating off per-seat email suites?",
        answer:
          "Startups running 1 flagship custom domain typically pick Pro ($8/month flat for unlimited mailboxes, managed Convex, Web Mail, spam AI, and Resend outbound), developer teams with existing Resend/Convex/OpenRouter accounts can use Free Forever ($0/mo BYO keys across unlimited domains) or Free MIT Self-Hosted OSS, and teams wanting hands-on migration and DNS assistance can choose Managed ($80/domain/month).",
      },
    ],
    relatedLinks: [
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Generate Cloudflare, Route 53, Namecheap, and Vercel DNS records with RFC 1035 255-char DKIM splits and export Markdown specs.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Validate catch-all triage, shared-box routing, OpenRouter spam thresholds, and Pro rules and export Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Readiness Pre-Flight Checklist",
        description:
          "Walk through Pro, Free BYO, or Self-Hosted cutover steps and export a GitHub-flavored Markdown checklist.",
        href: "/demo#dns-checklist",
      },
      {
        title: "Outbound Deliverability & Retry Playbook",
        description:
          "Audit Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Compare running Pro ($8/month) vs self-hosting the MIT Next.js + Convex stack with .env.example-safe Markdown checklists.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "security-and-compliance-domain-email",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Security & Engineering Ops",
    title: "Security & Audit-Ready Custom Domain Email",
    metaTitle: "Security & Audit-Ready Domain Email",
    metaDescription:
      "Operate security@, dmarc@, abuse@, privacy@, legal@ & postmaster@ with AES-256-GCM RSA-2048 DKIM, Svix webhooks & Git mail.config.ts ($0 BYO or $8/mo).",
    summary:
      "Engineering, security, and operations teams must keep dedicated role addresses—security@, dmarc@, abuse@, privacy@, legal@, and postmaster@—reachable, isolated, and reviewable without paying per-seat license taxes. HustleMail pairs Git-reviewed mail.config.ts change control with Node-only RSA-2048 DKIM keys encrypted at rest via HKDF-SHA256 + AES-256-GCM, fail-closed Svix HMAC-SHA256 webhook verification, verified-email Clerk tenant RBAC, and zero-public-URL attachment streaming across Free Forever ($0 BYO), Pro ($8/month), Managed ($80/domain/month), or MIT Self-Hosted OSS.",
    cardTag: "Security & Ops",
    ogSubtitle:
      "Run security@, dmarc@, abuse@, privacy@, legal@ & postmaster@ with encrypted DKIM, Svix webhooks & Git review.",
    ogBadges: [
      "AES-256-GCM DKIM",
      "Svix HMAC Webhooks",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail auditable MIT controls & Git change control vs ad-hoc shared role inboxes",
    leftColumnTitle: "HustleMail Security-First Role Desks",
    rightColumnTitle: "Ad-Hoc Shared Passwords & Unreviewed Panels",
    comparisonRows: [
      {
        dimension: "Role mailbox coverage & Git change control",
        leftLabel:
          "Declare security@, dmarc@, abuse@, privacy@, legal@, and postmaster@ in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—giving every routing change a pull-request diff and commit history.",
        rightLabel:
          "Critical role boxes either bounce or forward silently to a single employee inbox through unversioned admin-console clicks with no peer-review trail.",
      },
      {
        dimension: "DKIM key custody & webhook verification boundary",
        leftLabel:
          "Node-only internalAction generates 2048-bit RSA DKIM keys stored exclusively in internal domainDkimKeys encrypted at rest with HKDF-SHA256 + AES-256-GCM bound to per-domain AAD (plus decrypt-only master key rollover); POST /webhooks/resend enforces fail-closed Svix HMAC-SHA256 within ±300s and a streaming 512 KiB body cap.",
        rightLabel:
          "Opaque closed-source hosting panels hide key lifecycle semantics, webhook replay windows, and failure modes behind undocumented vendor defaults.",
      },
      {
        dimension: "Multi-tenant RBAC, invitations & attachment defense",
        leftLabel:
          "Verified Clerk JWT email claims enforce domain ownership and bounded mailbox RBAC (owner > member > readonly) with anti-enumeration consent invitations. Attachments stream solely through auth-scoped Convex endpoints (zero ctx.storage.getUrl public URLs) with 58 blocked extensions, 33 allowed MIME types, 512-byte magic-byte scans, sandbox CSP, and HTTPS-443 SSRF guards.",
        rightLabel:
          "Shared logins, unverified auto-invites, or public attachment links expose sensitive vulnerability reports and legal notices to unauthorized access.",
      },
      {
        dimension: "Flat-rate economics & open-source auditability",
        leftLabel:
          "Run unlimited role desks on 1 managed domain for $8/month on Pro, run unlimited domains at $0/mo on Free Forever (BYO keys), choose Managed ($80/domain/month) for white-glove support, or self-host and audit the full MIT repository directly.",
        rightLabel:
          "Per-seat billing penalizes creating dedicated dmarc@, abuse@, privacy@, and postmaster@ mailboxes, encouraging teams to collapse unrelated queues together.",
      },
    ],
    capabilitiesHeading:
      "Verified technical controls backing security & governance role desks",
    capabilities: [
      {
        title: "Encrypted RSA-2048 DKIM vault with zero-downtime key rollover",
        detail:
          "Each 2048-bit RSA PKCS#8 private key is encrypted with HKDF-SHA256 (16-byte CSPRNG salt, derived key zeroed in finally) and AES-256-GCM bound to domainId:selector:v1 AAD, with staged selector rotation and decrypt-only previous master key rollover.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhook & 23h outbound retry fences",
        detail:
          "POST /webhooks/resend rejects unset secrets (503), oversized streams >512 KiB (413), and drifted/invalid signatures (401) via constant-time compare, while outbound retries use domain-separated 5m/10m HMAC tokens and a strict 23-hour uncertain-delivery safety cap.",
      },
      {
        title: "Strict tenant isolation & zero-public-URL attachment hardening",
        detail:
          "Cross-tenant probes return uniform Unauthorized errors with zero existence oracles; every attachment downloads auth-scoped with Content-Disposition: attachment, nosniff, CSP default-src 'none'; sandbox, private no-store, and X-Frame-Options: DENY.",
      },
      {
        title: "Interactive offline audit inspectors & self-hosted MIT parity",
        detail:
          "Run 90 deterministic security boundary probes in /docs/security#security-architecture-inspector and 80 deliverability/HMAC retry traces in /docs/deliverability#outbound-deliverability-simulator—exporting zero-PII Markdown briefs for internal security reviews.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Security & Role Desk Change Control",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) separating security@, dmarc@, abuse@, privacy@, legal@, and postmaster@ with explicit routing and OpenRouter spam filtering.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "security", displayName: "Security Response", type: "shared" },
    { name: "dmarc", displayName: "DMARC Reports", type: "shared" },
    { name: "abuse", displayName: "Abuse Desk", type: "shared" },
    { name: "privacy", displayName: "Privacy Requests", type: "shared" },
    { name: "legal", displayName: "Legal Notices", type: "shared" },
    { name: "postmaster", displayName: "Postmaster", type: "shared" },
  ],
  routes: {
    security: ["security"],
    dmarc: ["dmarc"],
    abuse: ["abuse", "security"],
    privacy: ["privacy", "legal"],
    legal: ["legal"],
    postmaster: ["postmaster", "security"],
    "*": ["postmaster"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.8,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Scope & audit disclosure: this guide documents concrete, open-source technical security controls implemented in the HustleMail repository and does not claim third-party compliance attestations or regulatory program certifications; engineering and security teams can inspect every boundary directly in the MIT source and /docs/security#security-architecture-inspector. Shipped inbound mail uses Resend Inbound webhooks (POST /webhooks/resend) with real-time Convex Web Mail; standalone port-25 SMTP (packages/smtp), desktop IMAP proxy, and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "Why run security@, dmarc@, abuse@, privacy@, legal@, and postmaster@ as dedicated shared boxes?",
        answer:
          "Separating operational security, DMARC aggregate reports, abuse notifications, privacy inquiries, legal notices, and postmaster bounces keeps access scoped by Clerk mailbox RBAC (owner > member > readonly) and allows Git-reviewed mail.config.ts routing—without paying per-mailbox seat fees on Free Forever ($0 BYO) or Pro ($8/month for 1 managed domain).",
      },
      {
        question:
          "How does HustleMail protect DKIM private keys, inbound webhooks, and email attachments?",
        answer:
          "DKIM RSA-2048 private keys are generated in a Node-only Convex internalAction and encrypted at rest in internal domainDkimKeys using HKDF-SHA256 + AES-256-GCM bound to per-domain AAD. Inbound webhooks enforce fail-closed Svix HMAC-SHA256 within ±300s and a streaming 512 KiB body cap, and attachments stream solely through auth-scoped Convex endpoints (zero public storage URLs) with 58 blocked extensions, 512-byte magic scans, sandbox CSP, and HTTPS-443 SSRF guards.",
      },
      {
        question:
          "Does HustleMail claim third-party regulatory attestations, or can our security team audit the stack directly?",
        answer:
          "HustleMail does not claim third-party regulatory attestations or formal external certifications. Instead, every webhook gate, DKIM encryption routine, Clerk RBAC guard, and attachment validator is open-source under the MIT license—so teams can audit the repository directly, test 90 deterministic scenarios in /docs/security#security-architecture-inspector, and export zero-PII Markdown security briefs or self-host on their own infrastructure.",
      },
    ],
    relatedLinks: [
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Run 90 offline probes across Svix HMAC webhooks, AES-256-GCM RSA-2048 DKIM vault, tenant RBAC, and attachment guards with Markdown brief export.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Trace Resend custom-domain sync, anti-spoofing fallback transitions, bounce suppressions, and 23-hour HMAC retries with Markdown export.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "DNS Migration Playbook & DKIM Formatter",
        description:
          "Generate provider-ready MX, SPF, RFC 1035 255-char split DKIM, and progressive DMARC records with Markdown spec export.",
        href: "/docs/dns#formatter",
      },
      {
        title: "Self-Hosting Guide & Readiness Planner",
        description:
          "Plan private self-hosted deployments with Convex-only DKIM key custody, Clerk JWT wiring, and .env.example-safe Markdown checklists.",
        href: "/docs/self-hosting#self-hosting-readiness-planner",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with fail-closed Svix webhook and HMAC auth headers.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "incident-response-and-oncall-alert-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · SRE, DevOps & Platform Teams",
    title: "Incident Response & On-Call Alert Inboxes",
    metaTitle: "Incident Response & On-Call Inboxes",
    metaDescription:
      "Run incidents@, oncall@, alerts@, status@, postmortem@ & ops@ in Git mail.config.ts with Web Mail, Pro rules, Svix webhooks & CLI ($0 BYO or $8/mo).",
    summary:
      "SRE, DevOps, and platform engineering teams rely on dedicated operational addresses—incidents@, oncall@, alerts@, status@, postmortem@, and ops@—to separate noisy automated alerts from active incident coordination and post-incident review. HustleMail manages every role mailbox as Git-reviewed mail.config.ts with real-time Convex Web Mail shared triage, Pro custom labels & inbox rules, fail-closed Svix HMAC-SHA256 inbound webhooks, and @hustlemail/cli checks at flat-rate pricing ($0 BYO, $8/month Pro, $80/domain/month Managed, or MIT Self-Hosted OSS).",
    cardTag: "SRE & On-Call Ops",
    ogSubtitle:
      "Operate incidents@, oncall@, alerts@, status@, postmortem@ & ops@ via Git mail.config.ts, Web Mail, Pro rules & CLI.",
    ogBadges: [
      "Git mail.config.ts",
      "Svix HMAC · Pro Rules",
      "$0 BYO · $8/mo Pro",
    ],
    primaryCta: { label: "Start Pro ($8/mo)", href: PRO_SIGNUP_HREF },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed incident & alert desks vs unversioned forwarding aliases",
    leftColumnTitle: "HustleMail Operational Incident Desks",
    rightColumnTitle: "Ad-Hoc Forwarding Lists & Per-Seat Shared Logins",
    comparisonRows: [
      {
        dimension: "Dedicated alert & response role mailboxes",
        leftLabel:
          "Declare incidents@, oncall@, alerts@, status@, postmortem@, and ops@ in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—giving every routing change pull-request review and git rollback.",
        rightLabel:
          "Operational alerts get dumped into one noisy distribution list or shared password account with no pull-request diff when on-call rotations or triage paths change.",
      },
      {
        dimension: "Real-time shared triage, labels & Pro inbox rules",
        leftLabel:
          "Convex live subscriptions power instant shared-box triage in Web Mail with keyboard shortcuts, BCC-free draft recovery, up to 50 Pro WCAG-AA labels (severity/service tags), and up to 25 zero-ReDoS Pro inbox automation rules per writable box.",
        rightLabel:
          "Forwarding aliases scatter replies across personal inboxes with no shared triage state, inconsistent labeling, and no centralized automated routing rules.",
      },
      {
        dimension: "Webhook boundary, CLI checks & MIT extensibility",
        leftLabel:
          "Fail-closed Svix HMAC-SHA256 verification (±300s replay tolerance, 512 KiB streaming cap) guards inbound Resend webhooks into Convex (POST /webhooks/resend), @hustlemail/cli runs status/dns/test checks, and MIT convex/ source lets teams extend downstream incident workflows directly.",
        rightLabel:
          "Closed-source mail panels hide webhook failure handling behind opaque settings and force brittle mailbox polling scripts for operational automation.",
      },
      {
        dimension: "Flat-rate economics & bounded access control",
        leftLabel:
          "Unlimited operational mailboxes on 1 managed domain for $8/month Pro, unlimited domains at $0/mo on Free Forever (BYO keys), Managed ($80/domain/month), or MIT Self-Hosted OSS—with Clerk RBAC (owner > member > readonly) for safe rotation onboarding.",
        rightLabel:
          "Per-seat billing taxes every operational role box and shared responder inbox, pressuring platform teams to overload a single catch-all address.",
      },
    ],
    capabilitiesHeading:
      "Verified engineering capabilities for SRE & on-call email operations",
    capabilities: [
      {
        title: "Git-reviewed routing across six operational role boxes",
        detail:
          "Separate high-signal incidents@ and oncall@ queues from automated alerts@, external status@ notices, postmortem@ writeups, and ops@ traffic in mail.config.ts validated deterministically with bun run config:validate.",
      },
      {
        title: "Real-time Convex Web Mail with Pro labels & zero-ReDoS rules",
        detail:
          "Triage live threads without refresh polling using keyboard shortcuts, up to 50 custom WCAG-AA labels per box, up to 25 deterministic Pro inbox rules per writable box, and revocable Clerk RBAC roles.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex extensibility",
        detail:
          "Inbound Resend webhooks enter Convex through constant-time Svix HMAC-SHA256 checks (503 unset secret, 413 >512 KiB, 401 bad signature/timestamp), and engineering teams can extend the MIT convex/ handlers to trigger custom internal automation.",
      },
      {
        title: "CLI operational checks & interactive pre-flight simulators",
        detail:
          "Run @hustlemail/cli status, dns, and test checks alongside pure-client simulators for security boundaries (/docs/security), routing & Pro rules (/docs/spam-and-routing), API/webhooks (/docs/api), and CLI runbooks (/docs/cli).",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Incident & On-Call Operations",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) separating incidents@, oncall@, alerts@, status@, postmortem@, and ops@ with explicit fan-out routing and OpenRouter spam filtering.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "incidents", displayName: "Incident Response", type: "shared" },
    { name: "oncall", displayName: "On-Call Rotation", type: "shared" },
    { name: "alerts", displayName: "Automated Alerts", type: "shared" },
    { name: "status", displayName: "Status Updates", type: "shared" },
    { name: "postmortem", displayName: "Postmortems", type: "shared" },
    { name: "ops", displayName: "Platform Ops", type: "shared" },
  ],
  routes: {
    incidents: ["incidents", "oncall"],
    oncall: ["oncall"],
    alerts: ["alerts", "ops"],
    status: ["status", "incidents"],
    postmortem: ["postmortem", "ops"],
    ops: ["ops"],
    "*": ["ops"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.75,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote:
      "Pricing reflects lib/pricing-tiers.ts: Free Forever ($0/mo BYO keys across unlimited domains), Pro ($8/month strictly for 1 managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), Managed ($80/domain/month white-glove), and Self-Hosted (Free MIT OSS). Operational & architecture disclosure: HustleMail makes no formal uptime SLA or paging delivery guarantee and does not claim third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) are inbound provider webhooks into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook pushes today); teams needing custom downstream alert forwarding can extend the MIT convex/ codebase directly. Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.",
    faqs: [
      {
        question:
          "How do SRE and platform teams separate noisy alerts from active incident threads in HustleMail?",
        answer:
          "Declare dedicated shared boxes (incidents@, oncall@, alerts@, status@, postmortem@, and ops@) in Git-tracked mail.config.ts, validate changes with bun run config:validate, and pair real-time Convex Web Mail with up to 50 Pro WCAG-AA labels and up to 25 zero-ReDoS Pro inbox automation rules per writable box—at flat-rate $0 BYO or $8/month Pro without per-mailbox fees.",
      },
      {
        question:
          "How do Svix HMAC-SHA256 webhooks and API routes work for incident automation today?",
        answer:
          "Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend email payloads fail-closed into Convex (±300s replay window, 512 KiB streaming cap), and the 10 Next.js API routes use Clerk session or Convex JWT auth (no user-mintable static API keys or built-in outbound webhook fan-out today). Because HustleMail is MIT open source, platform teams can extend the convex/ handlers directly for custom downstream automation.",
      },
      {
        question:
          "Can engineers test routing rules, webhook security, and CLI checks before rolling out on-call inboxes?",
        answer:
          "Yes. Simulate routing fan-out and Pro rules in /docs/spam-and-routing#simulator, audit Svix HMAC-SHA256 and RBAC boundaries in /docs/security#security-architecture-inspector, inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder, and generate @hustlemail/cli status/dns runbooks in /docs/cli#cli-command-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Audit fail-closed Svix HMAC-SHA256 webhooks, AES-256-GCM RSA-2048 DKIM custody, Clerk RBAC, and zero-PII Markdown briefs.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox automation rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specs.",
        href: "/docs/api#api-webhook-reference-builder",
      },
      {
        title: "CLI & mail.config.ts Runbook Builder",
        description:
          "Generate @hustlemail/cli status, dns, and test commands plus bun run config:validate checks as Markdown runbooks.",
        href: "/docs/cli#cli-command-builder",
      },
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description:
          "Model Free Forever ($0 BYO), Pro ($8/month), and Managed ($80/domain/month) across operational mailboxes and domains.",
        href: "/pricing#estimator",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "customer-onboarding-and-lifecycle-email-ops",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Customer Success & Lifecycle Ops",
    title: "Customer Onboarding & Lifecycle Email Ops",
    metaTitle: "Customer Onboarding & Lifecycle Email",
    metaDescription: `Run welcome@, onboarding@, success@ & renewals@ in Git mail.config.ts with shared Web Mail, Pro rules & Svix webhooks (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `SaaS, product, and agency customer-success teams lose high-intent replies when onboarding check-ins, kickoff scheduling, and renewal reminders go out from unmonitored noreply@ addresses or siloed personal rep inboxes. HustleMail powers dedicated writable custom-domain lifecycle mailboxes—welcome@, onboarding@, success@, renewals@, and handoff@—in Git-versioned mail.config.ts with real-time Convex Web Mail shared triage, ${PRO_TIER.name} custom labels & inbox rules, and fail-closed Svix HMAC-SHA256 inbound webhooks without per-seat mailbox taxes (${FREE_TIER.price} BYO, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS).`,
    cardTag: "Customer Success",
    ogSubtitle:
      "Operate welcome@, onboarding@, success@ & renewals@ via Git mail.config.ts, Web Mail & Pro rules.",
    ogBadges: [
      "Git mail.config.ts",
      "Lifecycle Role Boxes",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail shared lifecycle reply desks vs unmonitored noreply@ & per-seat silos",
    leftColumnTitle: "HustleMail Lifecycle Role Mailboxes",
    rightColumnTitle: "noreply@ Senders & Per-Seat Rep Silos",
    comparisonRows: [
      {
        dimension: "Dedicated lifecycle & renewal reply mailboxes",
        leftLabel:
          "Declare welcome@, onboarding@, success@, renewals@, and handoff@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping every routing handoff pull-request reviewed.",
        rightLabel:
          "Customer replies bounce off noreply@ or land in individual employee accounts that break continuity whenever an onboarding specialist or account manager changes territories.",
      },
      {
        dimension: "Collaborative Web Mail triage, drafts & Pro rules",
        leftLabel: `Real-time Convex Web Mail lets customer-success teammates work shared queues together with keyboard triage, debounced draft auto-save with BCC-free offline recovery for long onboarding guides, up to 50 ${PRO_TIER.name} WCAG-AA labels (stage/account tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared passwords or forwarded distribution lists lose thread state, drop long draft replies on tab disconnect, and lack consistent per-box labeling across teammates.",
      },
      {
        dimension: "Verified custom-domain replies & bounce safeguards",
        leftLabel:
          "Replies send directly from welcome@, onboarding@, success@, or renewals@ via Resend custom-domain verification with fail-closed MX/SPF/DKIM gates, transparent fallback sender indicators until verified, domain-scoped bounce suppression lists, and 23-hour HMAC idempotent retries.",
        rightLabel:
          "Unaligned reply-from aliases and unmonitored bounce lists degrade domain trust during critical kickoff and contract renewal threads.",
      },
      {
        dimension: "Flat-rate economics & honest scope boundaries",
        leftLabel: `Unlimited lifecycle mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—plus fail-closed Svix HMAC-SHA256 inbound webhooks into MIT-extensible convex/ code.`,
        rightLabel:
          "Per-seat mailbox taxes charge every role address and teammate seat separately, pushing teams to collapse welcome, onboarding, and renewal conversations into one cluttered alias.",
      },
    ],
    capabilitiesHeading:
      "Verified workflows for customer onboarding & lifecycle email ops",
    capabilities: [
      {
        title: "Clean handoffs from welcome@ to onboarding@ and renewals@",
        detail:
          "Map explicit fan-out routes in mail.config.ts so new-customer replies to welcome@ reach onboarding@, implementation threads flow to success@, and renewal notices never stall behind a single rep.",
      },
      {
        title: "Shared Convex Web Mail with stage labels & draft recovery",
        detail: `Organize customer milestones with up to 50 ${PRO_TIER.name} WCAG-AA labels and up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, while BCC-free offline draft backup protects detailed onboarding checklists.`,
      },
      {
        title: "Fail-closed Resend replies & bounce suppression hygiene",
        detail:
          "Send verified custom-domain replies once MX, SPF, 255-char split DKIM, and Resend checks pass—with domain-scoped suppression checks guarding both fresh sends and 23-hour HMAC manual retries.",
      },
      {
        title: "Svix HMAC-SHA256 inbound webhooks & MIT Convex extensibility",
        detail:
          "Inbound Resend email payloads pass fail-closed Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap), and engineering teams can extend the MIT convex/ handlers for custom internal syncs.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Customer Onboarding & Lifecycle Ops",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared lifecycle mailboxes (welcome@, onboarding@, success@, renewals@, handoff@) with explicit fan-out routing.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "welcome", displayName: "Welcome Desk", type: "shared" },
    { name: "onboarding", displayName: "Customer Onboarding", type: "shared" },
    { name: "success", displayName: "Customer Success", type: "shared" },
    { name: "renewals", displayName: "Account Renewals", type: "shared" },
    { name: "handoff", displayName: "Implementation Handoff", type: "shared" },
  ],
  routes: {
    welcome: ["welcome", "onboarding"],
    onboarding: ["onboarding", "success"],
    success: ["success"],
    renewals: ["renewals", "success"],
    handoff: ["handoff", "onboarding"],
    "*": ["success"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Product & compliance disclosure: HustleMail is not a marketing drip scheduler, bulk campaign broadcaster, open/click tracker, or CRM—it provides the human-monitored custom-domain mailboxes, Git-reviewed routing, real-time shared Web Mail, and verified replies for your lifecycle team. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) are inbound provider webhooks into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook push fan-out today—teams can extend the MIT convex/ codebase directly). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "Why run dedicated welcome@, onboarding@, success@, and renewals@ mailboxes instead of noreply@?",
        answer: `Customer replies to welcome notes, onboarding checklists, and renewal reminders carry high retention intent. Declaring welcome@, onboarding@, success@, renewals@, and handoff@ as writable shared mailboxes in Git-tracked mail.config.ts lets your entire customer-success team triage and reply from your verified custom domain in real-time Convex Web Mail at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}—without per-seat mailbox fees.`,
      },
      {
        question:
          "Is HustleMail a marketing drip tool or CRM, or does it pair with our product stack?",
        answer:
          "HustleMail is not a marketing drip scheduler, bulk campaign broadcaster, open/click tracker, or CRM. It provides the human-monitored shared custom-domain mailboxes, Pro custom labels and zero-ReDoS inbox rules, BCC-free offline draft recovery, and verified Resend replies that handle real customer conversations alongside your product's automated lifecycle emails—and teams can extend the MIT convex/ codebase directly for custom internal integrations.",
      },
      {
        question:
          "How can customer-success and engineering teams validate routing and deliverability before launch?",
        answer:
          "Model domain and mailbox costs in /pricing#estimator, test welcome@/onboarding@/success@/renewals@ schemas in /docs#playground, simulate fan-out routes and Pro rules in /docs/spam-and-routing#simulator, and trace Resend custom-domain sync, bounce suppressions, and 23-hour HMAC retries in /docs/deliverability#outbound-deliverability-simulator—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across lifecycle mailboxes and domains.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure welcome@, onboarding@, success@, and renewals@ boxes with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Simulate Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "Unlimited Mailboxes vs Shared Aliases",
        description:
          "Compare writable shared team mailboxes with verified replies against receive-only forwarding aliases.",
        href: "/compare/unlimited-mailboxes-vs-shared-aliases",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "b2b-sales-and-partner-inbox-ops",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · B2B Sales & Partner Ops",
    title: "B2B Sales & Partner Inbound Inbox Ops",
    metaTitle: "B2B Sales & Partner Inbox Ops",
    metaDescription: `Run partners@, alliances@, deals@, rfp@ & procurement@ in Git mail.config.ts with shared Web Mail, ${PRO_TIER.name} rules & Svix webhooks (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Founder-led B2B sales, channel partnerships, and revops teams lose momentum when inbound buyer inquiries, co-selling requests, RFPs, and vendor procurement packets scatter across personal accounts or per-seat enterprise suite aliases. HustleMail powers dedicated writable custom-domain inbound and reply desks—partners@, alliances@, deals@, rfp@, and procurement@—in Git-versioned mail.config.ts with real-time Convex Web Mail shared triage, ${PRO_TIER.name} custom labels & inbox rules, and fail-closed Svix HMAC-SHA256 inbound webhooks (${FREE_TIER.price} BYO, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS).`,
    cardTag: "B2B Sales & Partners",
    ogSubtitle:
      "Run partners@, alliances@, deals@, rfp@ & procurement@ via Git mail.config.ts, Web Mail & Pro rules.",
    ogBadges: [
      "Git mail.config.ts",
      "Partner & Deal Desks",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed B2B partner & deal desks vs per-seat suite silos",
    leftColumnTitle: "HustleMail Shared Partner & Deal Desks",
    rightColumnTitle: "Per-Seat Suite Taxes & Scattered Rep Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated inbound partner, RFP & deal mailboxes",
        leftLabel:
          "Declare partners@, alliances@, deals@, rfp@, and procurement@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping deal-desk fan-out pull-request reviewed.",
        rightLabel:
          "Enterprise RFP packets, channel co-selling introductions, and procurement redlines stall inside individual rep inboxes or opaque forwarding groups with no version history.",
      },
      {
        dimension: "Shared Web Mail triage, proposal drafts & Pro rules",
        leftLabel: `Real-time Convex Web Mail gives founders, account executives, and partner managers one shared workspace with keyboard triage, debounced draft auto-save with BCC-free offline recovery for detailed RFP replies, up to 50 ${PRO_TIER.name} WCAG-AA labels (stage/partner tier tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared passwords or distribution aliases break reply attribution, lose multi-paragraph RFP drafts on browser disconnects, and provide no shared per-desk labeling.",
      },
      {
        dimension: "Verified custom-domain replies & revops pipeline hooks",
        leftLabel:
          "Send verified replies directly from partners@, deals@, or rfp@ via Resend custom-domain checks (MX/SPF/255-char split DKIM, bounce suppression lists, and 23-hour HMAC retries), while fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) land in MIT-extensible convex/ code so revops engineers can wire inbound deal threads into internal CRM or ops pipelines.",
        rightLabel:
          "Unverified reply-as aliases undermine buyer trust during procurement reviews, and closed-source mail suites lock inbound event handling behind rigid per-seat add-ons.",
      },
      {
        dimension: "Flat-rate economics & strict inbound-ops focus",
        leftLabel: `Unlimited partner and deal-desk mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—built strictly for human-monitored inbound and partner reply workflows.`,
        rightLabel:
          "Per-seat enterprise suite billing charges separately for every role mailbox and revops collaborator, forcing teams to cram partner, RFP, and procurement threads into one alias.",
      },
    ],
    capabilitiesHeading:
      "Verified workflows for B2B founder-led sales, partnerships & revops desks",
    capabilities: [
      {
        title: "Clean fan-out across partners@, alliances@, deals@, rfp@ & procurement@",
        detail:
          "Declare explicit routing in mail.config.ts so inbound enterprise RFP questionnaires fan out to deals@ and rfp@, channel co-selling reaches partners@ and alliances@, and vendor onboarding packets stay isolated in procurement@.",
      },
      {
        title: "Collaborative Web Mail with BCC-free RFP draft protection",
        detail: `Coordinate high-stakes commercial replies in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, Clerk RBAC roles, and sanitized offline draft recovery (strictly excluding BCC).`,
      },
      {
        title: "Fail-closed Resend replies & domain-scoped bounce hygiene",
        detail:
          "Reply from verified custom-domain addresses once MX, SPF, 255-char split DKIM, and Resend checks pass—backed by transparent fallback sender badges, domain-scoped suppression lists, and 23-hour HMAC idempotent retries.",
      },
      {
        title: "Svix HMAC-SHA256 inbound webhooks & MIT Convex revops extensibility",
        detail:
          "Inbound Resend webhooks enter Convex through fail-closed Svix HMAC-SHA256 checks (POST /webhooks/resend, ±300s replay window, 512 KiB streaming cap), allowing engineering teams to extend the MIT convex/ handlers for internal CRM or ops syncs.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · B2B Sales & Partner Inbound Ops",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared inbound desks (partners@, alliances@, deals@, rfp@, procurement@) with explicit fan-out routing.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "partners", displayName: "Partner Desk", type: "shared" },
    { name: "alliances", displayName: "Channel Alliances", type: "shared" },
    { name: "deals", displayName: "Inbound Deal Desk", type: "shared" },
    { name: "rfp", displayName: "RFP Responses", type: "shared" },
    { name: "procurement", displayName: "Vendor Procurement", type: "shared" },
  ],
  routes: {
    partners: ["partners", "alliances"],
    alliances: ["alliances", "partners"],
    deals: ["deals", "partners"],
    rfp: ["rfp", "deals"],
    procurement: ["procurement", "deals"],
    "*": ["deals"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope, anti-spam & compliance disclosure: HustleMail is strictly built for human-monitored inbound and partner reply workflows—it is not an outbound sales sequencer, contact scraper, bulk campaign broadcaster, open/click tracker, or CRM. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) are inbound provider webhooks into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook push fan-out today—revops engineers can extend the MIT convex/ codebase directly for internal CRM/ops pipelines). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do B2B founder-led sales and partner teams organize partners@, alliances@, deals@, rfp@, and procurement@?",
        answer: `Declare partners@, alliances@, deals@, rfp@, and procurement@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and collaborate in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, Clerk RBAC, and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} with zero per-seat mailbox fees.`,
      },
      {
        question:
          "Is HustleMail an automated outbound sequencer or CRM, and how do revops teams connect inbound deal threads?",
        answer:
          "HustleMail is strictly built for human-monitored inbound and partner reply workflows—it is not an outbound sales sequencer, contact scraper, bulk campaign broadcaster, or CRM. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend email payloads fail-closed into Convex, and the 10 Next.js API routes use Clerk session or Convex JWT auth (no static API keys or built-in outbound webhook fan-out today); revops engineers can extend the MIT convex/ handlers directly to sync inbound threads into internal CRM or ops pipelines.",
      },
      {
        question:
          "Can revops and engineering teams validate routing, deliverability, and API schemas before rolling out deal desks?",
        answer:
          "Yes. Model domain and mailbox spend in /pricing#estimator, validate partners@/alliances@/deals@/rfp@/procurement@ configs in /docs#playground, simulate fan-out routes and Pro inbox rules in /docs/spam-and-routing#simulator, trace Resend custom-domain sync and 23-hour HMAC retries in /docs/deliverability#outbound-deliverability-simulator, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across deal-desk mailboxes and domains.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure partners@, alliances@, deals@, rfp@, and procurement@ boxes with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Simulate Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "recruiting-and-hiring-inbox-ops",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Recruiting & Hiring Ops",
    title: "Recruiting & Hiring Team Inbox Ops",
    metaTitle: "Recruiting & Hiring Inbox Ops",
    metaDescription: `Run careers@, jobs@, hiring@, interviews@ & talent@ in Git mail.config.ts with Web Mail, ${PRO_TIER.name} rules & Svix webhooks (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Startup founders, engineering managers, and recruiting agencies lose applicant momentum when inbound resumes, hiring-manager referrals, and interview scheduling threads scatter across personal inboxes or costly per-seat suite aliases. HustleMail powers dedicated writable custom-domain inbound and reply desks—careers@, jobs@, hiring@, interviews@, and talent@—in Git-versioned mail.config.ts with real-time Convex Web Mail shared triage, ${PRO_TIER.name} custom labels & inbox rules, and fail-closed Svix HMAC-SHA256 inbound webhooks into internal ATS or ops pipelines (${FREE_TIER.price} BYO, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS).`,
    cardTag: "Recruiting & Hiring",
    ogSubtitle:
      "Run careers@, jobs@, hiring@, interviews@ & talent@ via Git mail.config.ts, Web Mail & Pro rules.",
    ogBadges: [
      "Git mail.config.ts",
      "Hiring & Talent Desks",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed hiring desks vs per-seat mailbox silos",
    leftColumnTitle: "HustleMail Shared Hiring & Interview Desks",
    rightColumnTitle: "Per-Seat Suite Taxes & Scattered Recruiter Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated inbound applicant & interview desks",
        leftLabel:
          "Declare careers@, jobs@, hiring@, interviews@, and talent@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping role and stage fan-out pull-request reviewed.",
        rightLabel:
          "Inbound resumes, portfolio attachments, and scheduling replies disappear inside individual hiring-manager inboxes or opaque forwarding groups with no version history.",
      },
      {
        dimension: "Shared Web Mail triage, interview drafts & Pro rules",
        leftLabel: `Real-time Convex Web Mail gives recruiters, coordinators, and hiring managers one shared workspace with keyboard triage, debounced draft auto-save with BCC-free offline recovery for structured interview invites, up to 50 ${PRO_TIER.name} WCAG-AA labels (role/stage tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared credentials or distribution lists obscure who replied to an applicant, drop long interview-loop notes on disconnects, and provide no shared per-desk labeling.",
      },
      {
        dimension: "Verified custom-domain replies & internal ATS hooks",
        leftLabel:
          "Send verified replies directly from careers@, hiring@, or interviews@ via Resend custom-domain checks (MX/SPF/255-char split DKIM, bounce suppression lists, and 23-hour HMAC retries), while fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) land in MIT-extensible convex/ code so engineers can sync inbound applicant threads into internal ATS or hiring-ops pipelines.",
        rightLabel:
          "Unverified reply-as aliases hurt applicant trust on interview invites and offer coordination, while closed-source suites lock inbound event handling behind per-seat add-ons.",
      },
      {
        dimension: "Flat-rate economics & strict inbound hiring-ops focus",
        leftLabel: `Unlimited hiring and interview-coordination mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—built strictly for human-monitored inbound applicant and interview reply workflows.`,
        rightLabel:
          "Per-seat suite licensing bills separately for every role address and seasonal recruiting coordinator, pressuring teams to collapse careers@, interviews@, and talent@ into one noisy alias.",
      },
    ],
    capabilitiesHeading:
      "Verified workflows for startup & agency hiring, applicant triage & interview desks",
    capabilities: [
      {
        title: "Clean role & stage fan-out across careers@, jobs@, hiring@, interviews@ & talent@",
        detail:
          "Declare explicit routing in mail.config.ts so inbound applications to jobs@ and careers@ reach the hiring desk, loop logistics stay isolated in interviews@, and referral or recruiter threads land in talent@ and hiring@.",
      },
      {
        title: "Collaborative Web Mail with BCC-free interview-reply draft protection",
        detail: `Coordinate candidate feedback and scheduling replies in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, Clerk RBAC roles, and sanitized offline draft backup (strictly excluding BCC).`,
      },
      {
        title: "Fail-closed Resend custom-domain replies & auth-scoped resume attachments",
        detail:
          "Reply from verified custom-domain addresses once MX, SPF, 255-char split DKIM, and Resend checks pass—paired with domain-scoped bounce suppression, 23-hour HMAC retries, and auth-scoped attachment downloads with zero public storage URLs for resumes and portfolios.",
      },
      {
        title: "Svix HMAC-SHA256 inbound webhooks & MIT Convex ATS extensibility",
        detail:
          "Inbound Resend payloads enter Convex via fail-closed Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay window, 512 KiB streaming cap), allowing engineering teams to extend the MIT convex/ handlers directly for internal ATS or hiring-ops syncs.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Recruiting & Hiring Inbox Ops",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared hiring desks (careers@, jobs@, hiring@, interviews@, talent@) with explicit role and stage routing.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "careers", displayName: "Careers Intake", type: "shared" },
    { name: "jobs", displayName: "Job Applications", type: "shared" },
    { name: "hiring", displayName: "Hiring Desk", type: "shared" },
    { name: "interviews", displayName: "Interview Scheduling", type: "shared" },
    { name: "talent", displayName: "Talent Coordination", type: "shared" },
  ],
  routes: {
    careers: ["careers", "hiring"],
    jobs: ["jobs", "careers"],
    hiring: ["hiring", "talent"],
    interviews: ["interviews", "hiring"],
    talent: ["talent", "hiring"],
    "*": ["careers"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail is strictly built for human-monitored inbound applicant, hiring-manager, and interview-coordination reply workflows—it is not an applicant tracking system (ATS), candidate sourcer, automated recruiting sequencer, or bulk campaign broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory or employment-compliance attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) are inbound provider webhooks into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook push fan-out today—engineering teams can extend the MIT convex/ codebase directly for internal ATS or hiring-ops pipelines). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do startup and agency hiring teams organize careers@, jobs@, hiring@, interviews@, and talent@?",
        answer: `Declare careers@, jobs@, hiring@, interviews@, and talent@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and triage applications together in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, Clerk RBAC, auth-scoped attachment downloads, and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} with zero per-seat mailbox fees.`,
      },
      {
        question:
          "Is HustleMail an applicant tracking system or automated recruiting sequencer, and how do teams connect internal ATS pipelines?",
        answer:
          "HustleMail is strictly built for human-monitored inbound applicant and interview-coordination reply workflows—it is not an applicant tracking system (ATS), candidate sourcer, automated recruiting sequencer, or bulk campaign broadcaster. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes use Clerk session or Convex JWT auth (no static API keys or built-in outbound webhook push fan-out today); engineers can extend the MIT convex/ handlers directly to sync inbound applicant threads into internal ATS or ops pipelines.",
      },
      {
        question:
          "Can hiring-ops and engineering teams validate routing, deliverability, and API contracts before launching hiring desks?",
        answer:
          "Yes. Model domain and mailbox spend in /pricing#estimator, validate careers@/jobs@/hiring@/interviews@/talent@ configs in /docs#playground, simulate role/stage fan-out and Pro inbox rules in /docs/spam-and-routing#simulator, trace Resend custom-domain sync and 23-hour HMAC retries in /docs/deliverability#outbound-deliverability-simulator, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across hiring mailboxes and domains.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure careers@, jobs@, hiring@, interviews@, and talent@ boxes with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-box fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Outbound Deliverability & Retry Simulator",
        description:
          "Simulate Resend custom-domain sync, fallback-to-custom sender promotion, bounce suppressions, and 23-hour HMAC retries.",
        href: "/docs/deliverability#outbound-deliverability-simulator",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "legal-and-finance-ops-inbox-routing",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Legal & Finance Ops",
    title: "Legal & Finance Ops Domain Inbox Routing",
    metaTitle: "Legal & Finance Ops Inbox Routing",
    metaDescription: `Route billing@, invoices@, ap@, ar@, contracts@, legal@ & accounting@ in Git mail.config.ts with Web Mail & Svix webhooks (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Startup and SMB finance, billing, accounting, and legal-ops teams lose track of vendor bills, customer remittance notices, and contract redlines when operational addresses sit behind scattered personal accounts or costly per-seat mailbox licenses. HustleMail powers dedicated writable custom-domain inbound and reply desks—billing@, invoices@, ap@, ar@, contracts@, legal@, and accounting@—in Git-versioned mail.config.ts with real-time Convex Web Mail shared triage, ${PRO_TIER.name} custom labels & inbox rules, auth-scoped attachment downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks (${FREE_TIER.price} BYO, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS).`,
    cardTag: "Legal & Finance Ops",
    ogSubtitle:
      "Route billing@, invoices@, ap@, ar@, contracts@, legal@ & accounting@ via Git mail.config.ts, Web Mail & Svix webhooks.",
    ogBadges: [
      "Git mail.config.ts",
      "Billing & Legal Ops",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed finance & legal-ops desks vs per-seat suite sprawl",
    leftColumnTitle: "HustleMail Shared Billing, AP/AR & Contract Desks",
    rightColumnTitle: "Per-Seat Mailbox Taxes & Scattered Personal Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated role & department mailboxes",
        leftLabel:
          "Declare billing@, invoices@, ap@, ar@, contracts@, legal@, and accounting@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping finance and legal-ops fan-out pull-request reviewed.",
        rightLabel:
          "Vendor invoices, customer payment confirmations, and contract redlines bottleneck inside individual founder or controller inboxes or opaque forwarding groups with no commit history.",
      },
      {
        dimension: "Shared Web Mail visibility, Pro rules & access control",
        leftLabel: `Real-time Convex Web Mail gives controllers, finance operators, and legal coordinators shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (AP/AR/renewal status tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared mailbox logins or distribution lists blur reply ownership, drop long vendor-billing responses on disconnects, and lack clean per-desk read-only vs member access boundaries.",
      },
      {
        dimension: "Auth-scoped attachments & MIT Convex queue hooks",
        leftLabel:
          "Inbound PDF invoices, vendor forms, and contract drafts stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) land in MIT-extensible convex/ handlers so engineers can route threads into internal bookkeeping, ERP, or contract-review queues.",
        rightLabel:
          "Manual forwarding copies sensitive invoice and contract PDFs across personal accounts, while closed-source mail suites restrict custom internal queue integrations behind per-seat add-ons.",
      },
      {
        dimension: "Flat-rate domain pricing & verified custom-domain replies",
        leftLabel: `Unlimited finance and legal-ops mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified billing@, ap@, ar@, or contracts@ via Resend DNS checks and 23-hour HMAC retries.`,
        rightLabel:
          "Per-seat suite licensing bills separately for every AP/AR, invoicing, and contract address, pressuring lean finance teams to collapse all vendor and customer billing mail into one noisy inbox.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound & reply workflows for startup and SMB finance, billing & legal-ops teams",
    capabilities: [
      {
        title: "Clean department routing across billing@, invoices@, ap@, ar@, contracts@, legal@ & accounting@",
        detail:
          "Declare explicit fan-out in mail.config.ts so inbound vendor bills route cleanly through invoices@ and ap@ into accounting@, customer payment questions stay in billing@ and ar@, and MSA or NDA redlines land in contracts@ and legal@.",
      },
      {
        title: "Shared Web Mail triage with Clerk RBAC & BCC-free draft protection",
        detail: `Coordinate billing reconciliations and contract turnarounds in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, owner/member/readonly Clerk RBAC, and sanitized offline draft recovery (excluding BCC).`,
      },
      {
        title: "Zero-public-URL invoice & contract attachments + verified replies",
        detail:
          "Download attached PDF invoices and redlines via auth-scoped GET /attachments/download endpoints with zero public blob URLs (5 MB per file / 10 MB per message in live Convex storage), and reply from verified custom-domain addresses once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex queue integration",
        detail:
          "Inbound Resend payloads enter Convex through constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay window, 512 KiB streaming cap), letting engineering teams extend the MIT convex/ handlers directly to feed internal bookkeeping, ERP, or contract-review queues.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Legal & Finance Ops Routing",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared finance and legal-ops desks (billing@, invoices@, ap@, ar@, contracts@, legal@, accounting@) with explicit department routing.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "billing", displayName: "Billing Desk", type: "shared" },
    { name: "invoices", displayName: "Invoices Intake", type: "shared" },
    { name: "ap", displayName: "Accounts Payable", type: "shared" },
    { name: "ar", displayName: "Accounts Receivable", type: "shared" },
    { name: "contracts", displayName: "Contract Ops", type: "shared" },
    { name: "legal", displayName: "Legal Operations", type: "shared" },
    { name: "accounting", displayName: "Accounting Desk", type: "shared" },
  ],
  routes: {
    billing: ["billing", "ar"],
    invoices: ["invoices", "ap"],
    ap: ["ap", "accounting"],
    ar: ["ar", "accounting"],
    contracts: ["contracts", "legal"],
    legal: ["legal", "contracts"],
    accounting: ["accounting", "billing"],
    "*": ["billing"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email routing and shared team mailbox workflows only—it does not provide legal advice, tax advice, accounting or bookkeeping software, ERP/AP automation, contract lifecycle management (CLM), e-signature workflows, immutable legal-hold/WORM archival, cold-outreach sequencing, contact scraping, or bulk campaign broadcasting. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory, financial, or legal-compliance attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook push fan-out today—engineering teams extend the MIT convex/ handlers directly to connect internal bookkeeping, ERP, or contract-review queues). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do finance and legal-ops teams route billing@, invoices@, ap@, ar@, contracts@, legal@, and accounting@?",
        answer: `Declare billing@, invoices@, ap@, ar@, contracts@, legal@, and accounting@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and triage threads together in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC, auth-scoped attachment downloads, and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} without per-seat mailbox fees.`,
      },
      {
        question:
          "Does HustleMail provide legal/tax advice or ERP/CLM features, and how do teams sync internal bookkeeping or contract queues?",
        answer:
          "HustleMail provides custom-domain email routing and shared mailbox operations only—it does not offer legal or tax advice, accounting/ERP/AP software, contract lifecycle management, e-signatures, or immutable legal-hold archival, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes use Clerk session or Convex JWT auth (no static API keys or built-in outbound webhook push fan-out today); engineers extend the MIT convex/ handlers directly to feed internal bookkeeping, ERP, or contract-review queues.",
      },
      {
        question:
          "Can finance, legal-ops, and engineering teams verify routing, security boundaries, and API contracts before launch?",
        answer:
          "Yes. Model domain and mailbox spend in /pricing#estimator, validate billing@/invoices@/ap@/ar@/contracts@/legal@/accounting@ configs in /docs#playground, simulate department fan-out and Pro inbox rules in /docs/spam-and-routing#simulator, audit Svix HMAC-SHA256, Clerk RBAC, and zero-public-URL attachment guards in /docs/security#security-architecture-inspector, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across finance and legal-ops mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure billing@, invoices@, ap@, ar@, contracts@, legal@, and accounting@ boxes with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace department fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "Security Architecture & Webhook Inspector",
        description:
          "Audit Svix HMAC-SHA256 verification, AES-256-GCM RSA-2048 DKIM keys, Clerk RBAC, and zero-public-URL attachment downloads.",
        href: "/docs/security#security-architecture-inspector",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "property-management-and-real-estate-team-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Use Case · Property & Real Estate Ops",
    title: "Property Management & Real Estate Inboxes",
    metaTitle: "Property Management & Real Estate Inboxes",
    metaDescription: `Run leasing@, maintenance@, owners@, closings@, listings@, hoa@ & bookings@ in Git mail.config.ts & Web Mail (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Property management firms, real estate brokerages, and multi-property hospitality or rental operators lose response speed when tenant repairs, leasing inquiries, owner statements, and closing coordination scatter across personal agent accounts or per-seat mailbox subscriptions. HustleMail powers dedicated custom-domain role and property mailboxes—leasing@, maintenance@, owners@, closings@, listings@, hoa@, and bookings@—across one or more domains in Git-versioned mail.config.ts with real-time Convex Web Mail shared triage, ${PRO_TIER.name} custom labels & inbox rules, auth-scoped attachment downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks into internal maintenance, CRM, or ticketing queues (${FREE_TIER.price} BYO, ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, ${MANAGED_TIER.price}${MANAGED_TIER.period} ${MANAGED_TIER.name}, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS).`,
    cardTag: "Property & Real Estate",
    ogSubtitle:
      "Route leasing@, maintenance@, owners@, closings@, listings@, hoa@ & bookings@ via Git mail.config.ts & Web Mail.",
    ogBadges: [
      "Git mail.config.ts",
      "Property & Team Ops",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed property desks vs per-seat agent mailbox sprawl",
    leftColumnTitle: "HustleMail Shared Property & Brokerage Desks",
    rightColumnTitle: "Per-Seat Mailbox Taxes & Fragmented Agent Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated role & property mailboxes across domains",
        leftLabel:
          "Declare leasing@, maintenance@, owners@, closings@, listings@, hoa@, and bookings@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping property and department fan-out pull-request reviewed.",
        rightLabel:
          "Tenant repair requests, tour inquiries, closing checklists, and owner questions get buried inside individual agent inboxes or opaque forwarding groups with no version history.",
      },
      {
        dimension: "Shared Web Mail visibility, Pro rules & staff handoffs",
        leftLabel: `Real-time Convex Web Mail gives leasing coordinators, property managers, transaction coordinators, and hospitality staff shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (building/priority/stage tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared passwords or blind distribution lists obscure who replied to a tenant, guest, or owner, drop detailed closing drafts on disconnects, and make agent turnover risky.",
      },
      {
        dimension: "Auth-scoped documents & MIT Convex maintenance/CRM queues",
        leftLabel:
          "Inbound inspection photos, vendor quotes, and closing packets stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) land in MIT-extensible convex/ handlers so teams can route requests into internal maintenance, CRM, or ticketing queues.",
        rightLabel:
          "Forwarding chains copy tenant and closing attachments across personal accounts, while closed-source suites lock custom ticketing or maintenance queue hooks behind per-seat tiers.",
      },
      {
        dimension: "Flat-rate economics with zero per-agent or per-property tax",
        leftLabel: `Unlimited role and property mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) for multi-domain white-glove DNS onboarding, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified custom-domain addresses via Resend checks.`,
        rightLabel:
          "Per-seat suite licensing charges separately for every agent, seasonal coordinator, and building address, pushing operators to collapse leasing@, maintenance@, and owners@ into one noisy alias.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound operations & team routing for property managers, brokerages & rental teams",
    capabilities: [
      {
        title: "Clean operational routing across leasing@, maintenance@, owners@, closings@, listings@, hoa@ & bookings@",
        detail:
          "Declare explicit fan-out in mail.config.ts so repair notices hit maintenance@ and owners@, leasing and tour inquiries land in leasing@ and bookings@, brokerage transactions stay organized in listings@ and closings@, and association notices route cleanly to hoa@.",
      },
      {
        title: "Shared Convex Web Mail triage with Clerk RBAC & BCC-free draft backup",
        detail: `Coordinate tenant, owner, guest, and closing replies together in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, owner/member/readonly Clerk RBAC, and sanitized offline draft backup (strictly excluding BCC).`,
      },
      {
        title: "Zero-public-URL attachment downloads & verified custom-domain replies",
        detail:
          "Keep inbound inspection photos, vendor invoices, and lease packets behind auth-scoped GET /attachments/download endpoints (5 MB per file / 10 MB per message in live Convex storage), and send verified custom-domain replies once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex queue routing",
        detail:
          "Inbound Resend payloads enter Convex via constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay window, 512 KiB streaming cap), enabling operators and developers to extend the MIT convex/ handlers directly into internal maintenance, CRM, or ticketing queues.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Property Management & Real Estate Ops",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared property, leasing, maintenance, brokerage, and rental-operations mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "leasing", displayName: "Leasing Desk", type: "shared" },
    { name: "maintenance", displayName: "Maintenance Ops", type: "shared" },
    { name: "owners", displayName: "Owner Relations", type: "shared" },
    { name: "closings", displayName: "Closings & Coordination", type: "shared" },
    { name: "listings", displayName: "Listings Desk", type: "shared" },
    { name: "hoa", displayName: "HOA & Association Ops", type: "shared" },
    { name: "bookings", displayName: "Rental Bookings", type: "shared" },
  ],
  routes: {
    leasing: ["leasing", "bookings"],
    maintenance: ["maintenance", "owners"],
    owners: ["owners", "maintenance"],
    closings: ["closings", "listings"],
    listings: ["listings", "leasing"],
    hoa: ["hoa", "owners"],
    bookings: ["bookings", "leasing"],
    "*": ["leasing"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email routing and shared team mailbox workflows only—it does not provide real-estate legal, housing-regulation, brokerage, escrow, trust-accounting, or tax advice, and it is not a property management system (PMS), rent-collection ledger, maintenance work-order suite, lease e-signature tool, listing portal, unsolicited outreach sequencer, contact scraper, or bulk campaign broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory or security-compliance attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured outbound webhook push fan-out today—teams extend the MIT convex/ handlers directly to feed internal maintenance, CRM, or ticketing queues). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do property management and real estate teams organize leasing@, maintenance@, owners@, closings@, listings@, hoa@, and bookings@?",
        answer: `Declare leasing@, maintenance@, owners@, closings@, listings@, hoa@, and bookings@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and collaborate in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC, auth-scoped attachment downloads, and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} without per-seat taxes per agent or property.`,
      },
      {
        question:
          "Does HustleMail provide property-management software or real-estate legal guidance, and how do teams connect maintenance or CRM queues?",
        answer:
          "HustleMail provides custom-domain inbound email routing and shared team mailbox operations only—it does not offer real-estate legal, housing-regulation, brokerage, escrow, or tax advice, nor rent-collection ledgers, listing portals, lease e-signatures, or unsolicited outreach sequencing, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes use Clerk session or Convex JWT auth (no static API keys or built-in outbound webhook push fan-out today); developers extend the MIT convex/ handlers directly to route inbound requests into internal maintenance, CRM, or ticketing queues.",
      },
      {
        question:
          "Can multi-property operators model multi-domain costs and validate DNS and routing rules before switching domains?",
        answer:
          "Yes. Model single-domain and multi-domain portfolio spend in /pricing#estimator, validate leasing@/maintenance@/owners@/closings@/listings@/hoa@/bookings@ configs in /docs#playground, simulate fan-out routes and Pro inbox rules in /docs/spam-and-routing#simulator, prepare zero-downtime MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across property domains and role mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure leasing@, maintenance@, owners@, closings@, listings@, hoa@, and bookings@ with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-desk fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Migrate property and brokerage domains cleanly with provider-specific MX, SPF, 2048-bit DKIM, and DMARC checklists.",
        href: "/docs/dns",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "logistics-and-supply-chain-ops-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Freight & 3PL Operations",
    title: "Logistics & Supply-Chain Ops Inboxes",
    metaTitle: "Logistics & Supply-Chain Email Ops",
    metaDescription: `Run unlimited dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@ inboxes in Git mail.config.ts (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Freight brokers, regional logistics teams, 3PL warehouses, and supply-chain operations rely on high-velocity custom-domain operational mailboxes—dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@—across shifts, lanes, and facilities. HustleMail keeps every shared desk versioned in Git-tracked mail.config.ts with real-time Convex Web Mail visibility, revocable Clerk RBAC, auth-scoped document downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks into MIT-extensible convex/ ops queues on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with zero per-seat mailbox taxes per shift, lane, or facility.`,
    cardTag: "Logistics Ops",
    ogSubtitle:
      "Shared dispatch@, receiving@, customs@, claims@, carriers@, bol@ & tracking@ inboxes in Git mail.config.ts.",
    ogBadges: [
      "7 Shared Ops Boxes",
      "Svix Webhook Ingress",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed freight & warehouse desks vs per-seat shift mailbox sprawl",
    leftColumnTitle: "HustleMail Shared Logistics & 3PL Desks",
    rightColumnTitle: "Per-Seat Mailbox Taxes & Siloed Shift Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated dispatch, dock, customs & BOL mailboxes",
        leftLabel:
          "Declare dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping facility and desk fan-out pull-request reviewed.",
        rightLabel:
          "Rate confirmations, dock appointments, BOL packets, and freight-claim notices land in individual dispatcher inboxes or unversioned forwarding lists that break across shift handoffs.",
      },
      {
        dimension: "Real-time shift visibility, Pro labels & inbox rules",
        leftLabel: `Real-time Convex Web Mail gives day/night dispatchers, warehouse coordinators, and claims handlers shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (lane/facility/priority tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly).`,
        rightLabel:
          "Shared logins or blind CC chains hide who answered a carrier or shipper, drop detailed claim responses on warehouse Wi-Fi disconnects, and complicate offboarding.",
      },
      {
        dimension: "Auth-scoped shipping docs & MIT Convex TMS/WMS queues",
        leftLabel:
          "Inbound BOL PDFs, POD scans, packing lists, and claim photos stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) enter MIT-extensible convex/ handlers so engineering teams can route shipment updates into internal TMS, WMS, or ops queues.",
        rightLabel:
          "Forwarding aliases scatter sensitive shipper and carrier PDFs across personal inboxes, while proprietary suites gate programmatic inbound parsing behind expensive per-seat upgrades.",
      },
      {
        dimension: "Flat-rate economics across shifts, lanes & facilities",
        leftLabel: `Unlimited operational mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) for multi-domain white-glove DNS onboarding, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified custom-domain desks via Resend checks.`,
        rightLabel:
          "Per-seat licensing charges separately for every shift coordinator, dock terminal, and facility mailbox, pressuring operations to cram dispatch@, customs@, and claims@ into one crowded inbox.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound operations & team routing for freight brokers, 3PL warehouses & supply-chain teams",
    capabilities: [
      {
        title: "Structured operational fan-out across dispatch@, receiving@, customs@, claims@, carriers@, bol@ & tracking@",
        detail:
          "Declare explicit routing in mail.config.ts so load updates and tender responses hit dispatch@ and tracking@, dock schedules route to receiving@, carrier onboarding and rate confirmations land in carriers@ and bol@, and exception packets stay organized in customs@ and claims@.",
      },
      {
        title: "Real-time Convex Web Mail shift handoffs with Clerk RBAC & BCC-free drafts",
        detail: `Keep multi-shift dispatch and warehouse desks synchronized in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, owner/member/readonly Clerk RBAC, and sanitized offline draft recovery (strictly excluding BCC).`,
      },
      {
        title: "Zero-public-URL BOL/POD attachments & verified custom-domain replies",
        detail:
          "Protect inbound BOLs, delivery receipts, customs worksheets, and damage photos behind auth-scoped GET /attachments/download endpoints (5 MB per file / 10 MB per message in live Convex storage), and reply from verified custom-domain addresses once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex TMS/WMS queue hooks",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) inside Convex, letting internal developers extend the MIT convex/ handlers directly into internal TMS, WMS, or operations triage queues.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Logistics & Supply-Chain Ops Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared dispatch, warehouse receiving, customs, claims, carrier, BOL, and tracking mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "dispatch", displayName: "Dispatch Desk", type: "shared" },
    { name: "receiving", displayName: "Warehouse Receiving", type: "shared" },
    { name: "customs", displayName: "Customs Documentation", type: "shared" },
    { name: "claims", displayName: "Freight Claims", type: "shared" },
    { name: "carriers", displayName: "Carrier Operations", type: "shared" },
    { name: "bol", displayName: "BOL & POD Intake", type: "shared" },
    { name: "tracking", displayName: "Shipment Tracking", type: "shared" },
  ],
  routes: {
    dispatch: ["dispatch", "tracking"],
    receiving: ["receiving", "dispatch"],
    customs: ["customs", "bol"],
    claims: ["claims", "carriers"],
    carriers: ["carriers", "dispatch"],
    bol: ["bol", "receiving"],
    tracking: ["tracking", "dispatch"],
    "*": ["dispatch"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide customs-brokerage legal advice, trade-compliance determinations, freight-claim legal counsel, or carrier-vetting authority, and it is not a transportation management system (TMS), warehouse management system (WMS), EDI translator, load board, carrier-prospecting tool, unsolicited outreach sequencer, contact harvester, or bulk campaign broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory or security-compliance attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out today—teams extend the MIT convex/ handlers directly to feed internal TMS, WMS, or ops queues). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do freight brokers, 3PL warehouses, and logistics teams organize dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@?",
        answer: `Declare dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and coordinate shifts in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name} without per-seat taxes per shift, lane, or facility.`,
      },
      {
        question:
          "Does HustleMail act as a TMS/WMS or customs advisor, and how do teams route inbound emails into internal ops queues?",
        answer:
          "HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide customs-brokerage legal advice, trade-compliance guidance, TMS/WMS/EDI software, load-board harvesting, or unsolicited outreach sequencing, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no static API keys or built-in outbound webhook push fan-out today); engineering teams extend the MIT convex/ handlers directly to push parsed operational intake into internal TMS, WMS, or ticketing queues.",
      },
      {
        question:
          "Can multi-facility logistics operators model domain costs and validate DNS and routing rules before switching MX records?",
        answer:
          "Yes. Model single-domain and multi-facility domain spend in /pricing#estimator, validate dispatch@/receiving@/customs@/claims@/carriers@/bol@/tracking@ configs in /docs#playground, simulate fan-out routes and Pro inbox rules in /docs/spam-and-routing#simulator, prepare zero-downtime MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and inspect all 10 Next.js API routes and 3 Convex HTTP actions in /docs/api#api-webhook-reference-builder—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across logistics domains and shift desks.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure dispatch@, receiving@, customs@, claims@, carriers@, bol@, and tracking@ with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace shared-desk fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Migrate logistics and warehouse domains cleanly with provider-specific MX, SPF, 2048-bit DKIM, and DMARC checklists.",
        href: "/docs/dns",
      },
      {
        title: "API & Webhook Reference & cURL Builder",
        description:
          "Inspect all 10 Next.js API routes and 3 Convex HTTP actions with verified cURL, JSON, and Markdown specifications.",
        href: "/docs/api#api-webhook-reference-builder",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "nonprofit-and-community-org-domain-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Nonprofit & Community Ops",
    title: "Nonprofit & Community Org Domain Inboxes",
    metaTitle: "Nonprofit & Community Domain Inboxes",
    metaDescription: `Run unlimited board@, volunteers@, donations@, events@, grants@, press@, and membership@ boxes in Git mail.config.ts (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Nonprofits, community organizations, local chapters, alumni networks, and civic associations depend on durable custom-domain role mailboxes—board@, volunteers@, donations@, events@, grants@, press@, and membership@—even as seasonal volunteers, committee chairs, and board officers rotate every year. HustleMail keeps every shared organizational mailbox versioned in Git-tracked mail.config.ts with real-time Convex Web Mail visibility, revocable Clerk RBAC, auth-scoped document downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks into MIT-extensible convex/ volunteer, event, or grant ops trackers on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with zero per-seat mailbox fees when volunteer or board rosters change.`,
    cardTag: "Nonprofit & Civic",
    ogSubtitle:
      "Shared board@, volunteers@, donations@, events@, grants@, press@ & membership@ inboxes in Git mail.config.ts.",
    ogBadges: [
      "7 Shared Org Boxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed community desks vs per-seat volunteer mailbox churn",
    leftColumnTitle: "HustleMail Shared Nonprofit & Community Desks",
    rightColumnTitle: "Per-Seat Mailbox Fees & Personal Volunteer Inboxes",
    comparisonRows: [
      {
        dimension: "Dedicated organizational role boxes across committees",
        leftLabel:
          "Declare board@, volunteers@, donations@, events@, grants@, press@, and membership@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping committee routing transparent across board transitions.",
        rightLabel:
          "Grant correspondence, donor questions, venue confirmations, and press inquiries disappear into outgoing volunteers' personal accounts or unversioned forwarding lists.",
      },
      {
        dimension: "Seamless volunteer & board rotation with Clerk RBAC",
        leftLabel: `Real-time Convex Web Mail gives staff, committee leads, and board officers shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (program/chapter/grant tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly) without sharing passwords.`,
        rightLabel:
          "Shared passwords or blind CC chains obscure who responded to a sponsor, grantee, or member, and offboarding seasonal volunteers creates continuity gaps.",
      },
      {
        dimension: "Auth-scoped grant/event docs & MIT Convex ops trackers",
        leftLabel:
          "Inbound grant packets, event permits, sponsor logos, and volunteer forms stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) land in MIT-extensible convex/ handlers so technical volunteers can route requests into internal volunteer, event, or grant ops trackers.",
        rightLabel:
          "Forwarding aliases scatter organizational PDFs across personal inboxes, while closed-source suites lock programmatic inbound automation behind per-seat add-ons.",
      },
      {
        dimension: "Predictable flat-rate budget with zero per-volunteer tax",
        leftLabel: `Unlimited committee and role mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited chapter domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) for multi-domain white-glove DNS setup, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified custom-domain addresses via Resend checks.`,
        rightLabel:
          "Per-seat suite licenses charge separately for every rotating officer, chapter coordinator, and committee inbox, forcing small organizations to collapse all inquiries into a single crowded alias.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound operations & team routing for nonprofits, chapters, alumni & civic orgs",
    capabilities: [
      {
        title: "Clean role routing across board@, volunteers@, donations@, events@, grants@, press@ & membership@",
        detail:
          "Declare explicit fan-out in mail.config.ts so governance notices hit board@, volunteer signups and shift questions land in volunteers@ and events@, donor and grant inquiries route cleanly to donations@ and grants@, and community updates stay organized in press@ and membership@.",
      },
      {
        title: "Real-time Convex Web Mail handoffs with Clerk RBAC & BCC-free drafts",
        detail: `Coordinate board, staff, and seasonal volunteer replies together in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable owner/member/readonly Clerk RBAC, and sanitized offline draft recovery (strictly excluding BCC).`,
      },
      {
        title: "Zero-public-URL attachment downloads & verified custom-domain replies",
        detail:
          "Keep inbound grant applications, event waivers, and sponsor files behind auth-scoped GET /attachments/download endpoints (5 MB per file / 10 MB per message in live Convex storage), and send verified custom-domain replies once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex ops integration",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) inside Convex, letting community developers extend the MIT convex/ handlers directly into internal volunteer, event, or grant ops trackers.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Nonprofit & Community Org Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring writable shared board, volunteer, donation-inquiry, event, grant, press, and membership mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "board", displayName: "Board of Directors", type: "shared" },
    { name: "volunteers", displayName: "Volunteer Coordination", type: "shared" },
    { name: "donations", displayName: "Donor Inquiries", type: "shared" },
    { name: "events", displayName: "Community Events", type: "shared" },
    { name: "grants", displayName: "Grants Desk", type: "shared" },
    { name: "press", displayName: "Press & Communications", type: "shared" },
    { name: "membership", displayName: "Membership Desk", type: "shared" },
  ],
  routes: {
    board: ["board", "grants"],
    volunteers: ["volunteers", "events"],
    donations: ["donations", "board"],
    events: ["events", "volunteers"],
    grants: ["grants", "board"],
    press: ["press", "events"],
    membership: ["membership", "volunteers"],
    "*": ["membership"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide charity tax-status, charitable-solicitation, legal, or accounting advice, and it is not a donor CRM, payment processor, donation-receipt generator, event-ticketing platform, unsolicited outreach sequencer, or bulk fundraising broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party regulatory or security-compliance attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out today—organizations extend the MIT convex/ handlers directly to feed internal volunteer, event, or grant ops trackers). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do nonprofits and community organizations manage board@, volunteers@, donations@, events@, grants@, press@, and membership@ without per-seat fees?",
        answer: `Declare board@, volunteers@, donations@, events@, grants@, press@, and membership@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and collaborate in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC as volunteers or board members rotate, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}.`,
      },
      {
        question:
          "Does HustleMail provide donor-CRM tools or charity tax-status guidance, and how do teams wire volunteer or grant trackers?",
        answer:
          "HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide charity tax-status, charitable-solicitation, legal, or accounting advice, nor donor CRM, payment processing, event ticketing, or bulk fundraising broadcasting, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no static API keys or built-in outbound webhook push fan-out today); technical volunteers or engineers extend the MIT convex/ handlers directly to update internal volunteer, event, or grant ops trackers.",
      },
      {
        question:
          "Can chapters and community organizations model flat-rate costs, test routing, and check self-hosting readiness before switching domains?",
        answer:
          "Yes. Model single-domain and multi-chapter spend in /pricing#estimator, validate board@/volunteers@/donations@/events@/grants@/press@/membership@ configs in /docs#playground, simulate committee fan-out and Pro inbox rules in /docs/spam-and-routing#simulator, prepare zero-downtime MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and evaluate self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across chapter domains and committee mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure board@, volunteers@, donations@, events@, grants@, press@, and membership@ with live Zod validation and Markdown specs.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace committee fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Migrate community and chapter domains cleanly with provider-specific MX, SPF, 2048-bit DKIM, and DMARC checklists.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "events-and-hospitality-venue-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Events & Hospitality Ops",
    title: "Events & Hospitality Venue Inboxes",
    metaTitle: "Events & Hospitality Venue Inboxes",
    metaDescription: `Run unlimited events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@, and concierge@ boxes (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Event organizers, conference teams, festivals, venues, catering operations, and boutique hospitality teams coordinate dozens of external threads across dedicated role- and event-based custom-domain mailboxes—events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@, and concierge@—even as seasonal staff, contractors, and coordinators rotate each show or season. HustleMail keeps every shared desk versioned in Git-tracked mail.config.ts with real-time Convex Web Mail visibility, revocable Clerk RBAC, auth-scoped document downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks into MIT-extensible convex/ internal event, booking, or vendor ops trackers on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with zero per-seat mailbox fees as seasonal crews rotate.`,
    cardTag: "Events & Venues",
    ogSubtitle:
      "Shared events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@ & concierge@ inboxes.",
    ogBadges: [
      "9 Shared Venue Boxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed event & venue desks vs per-seat seasonal staff mailbox sprawl",
    leftColumnTitle: "HustleMail Shared Event & Hospitality Desks",
    rightColumnTitle: "Per-Seat Seasonal Licenses & Siloed Coordinator Mail",
    comparisonRows: [
      {
        dimension: "Dedicated role & event desks across one domain",
        leftLabel:
          "Declare events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@, and concierge@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping show-day and venue routing pull-request reviewed.",
        rightLabel:
          "Venue inquiries, catering menus, speaker tech riders, and sponsor assets scatter across rotating contractors' personal inboxes or unversioned forwarding lists.",
      },
      {
        dimension: "Real-time shift handoffs & revocable seasonal RBAC",
        leftLabel: `Real-time Convex Web Mail gives venue managers, event producers, and front-desk staff shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (date/room/stage/status tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly) as seasonal staff rotate.`,
        rightLabel:
          "Shared logins or blind CC chains hide who confirmed a load-in slot or dietary request, and rotating event contractors leave behind stale mailbox passwords.",
      },
      {
        dimension: "Auth-scoped rider/floorplan docs & MIT Convex ops hooks",
        leftLabel:
          "Inbound floor plans, AV tech riders, catering BEOs, insurance certificates, and press kits stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) enter MIT-extensible convex/ handlers so teams can route inquiries into internal event, booking, or vendor ops trackers.",
        rightLabel:
          "Forwarding aliases scatter sensitive vendor contracts and guest schedules across personal devices, while closed suites lock programmatic inbound routing behind per-seat add-ons.",
      },
      {
        dimension: "Flat-rate economics across shows, venues & seasonal crews",
        leftLabel: `Unlimited role and seasonal event mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited venue or festival domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) for multi-venue white-glove DNS setup, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified custom-domain desks via Resend checks.`,
        rightLabel:
          "Per-seat licensing charges separately for every seasonal coordinator, venue host, and dedicated show mailbox, forcing teams to collapse bookings@, catering@, and vendors@ into one overloaded inbox.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound operations & team routing for events, conferences, festivals, venues & hospitality ops",
    capabilities: [
      {
        title: "Clean operational fan-out across 9 venue & event role desks",
        detail:
          "Declare explicit routing in mail.config.ts so private-event and room requests land in bookings@ and events@, supplier load-in and catering BEOs reach vendors@ and catering@, conference talent hits speakers@ and sponsors@, and guest/media requests route cleanly to tickets@, press@, and concierge@.",
      },
      {
        title: "Real-time Convex Web Mail coordination with seasonal Clerk RBAC",
        detail: `Keep multi-shift venue and event crews aligned in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable owner/member/readonly Clerk RBAC for rotating contractors, and sanitized offline draft recovery (strictly excluding BCC).`,
      },
      {
        title: "Zero-public-URL floor plans, riders & verified custom-domain replies",
        detail:
          "Keep inbound BEO sheets, stage plots, vendor forms, and guest itineraries behind auth-scoped GET /attachments/download endpoints (5 MB per file / 10 MB per message in live Convex storage), and send verified custom-domain replies once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex ops trackers",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) inside Convex, letting internal developers extend the MIT convex/ handlers directly into internal event, booking, or vendor ops trackers.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Events & Hospitality Venue Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring 9 writable shared event, booking, vendor, speaker, sponsor, ticket, press, catering, and concierge mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "events", displayName: "Event Production", type: "shared" },
    { name: "bookings", displayName: "Venue Bookings", type: "shared" },
    { name: "vendors", displayName: "Vendor Coordination", type: "shared" },
    { name: "speakers", displayName: "Speaker Ops", type: "shared" },
    { name: "sponsors", displayName: "Sponsor Desk", type: "shared" },
    { name: "tickets", displayName: "Ticketing Support", type: "shared" },
    { name: "press", displayName: "Press & Media", type: "shared" },
    { name: "catering", displayName: "Catering Operations", type: "shared" },
    { name: "concierge", displayName: "Guest Concierge", type: "shared" },
  ],
  routes: {
    events: ["events", "bookings"],
    bookings: ["bookings", "concierge"],
    vendors: ["vendors", "events"],
    speakers: ["speakers", "events"],
    sponsors: ["sponsors", "events"],
    tickets: ["tickets", "concierge"],
    press: ["press", "events"],
    catering: ["catering", "bookings"],
    concierge: ["concierge"],
    "*": ["concierge"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide payment-card handling, health-code, food-safety, liquor-licensing, accessibility, venue-permitting, legal, or tax advice, and it is not a booking engine, property-management system (PMS), point-of-sale (POS) terminal, event-ticketing platform, payment processor, unsolicited attendee or sponsor outreach tool, contact harvester, or bulk promotional broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party security or regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out today—teams extend the MIT convex/ handlers directly to feed internal event, booking, or vendor ops trackers). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do event, festival, catering, and boutique hospitality teams organize 9 shared venue mailboxes without per-seat fees?",
        answer: `Declare events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@, and concierge@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and coordinate shifts in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC as seasonal staff and contractors rotate, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}.`,
      },
      {
        question:
          "Does HustleMail replace booking/ticketing/POS software or offer venue permitting guidance, and how do teams wire ops trackers?",
        answer:
          "HustleMail provides custom-domain inbound email operations and shared team routing only—it does not offer payment-card handling, health-code, food-safety, liquor-licensing, venue-permitting, legal, or tax advice, nor booking engines, PMS/POS terminals, ticketing checkout, unsolicited attendee or sponsor outreach, or bulk promotional broadcasting, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no static API keys or built-in outbound webhook push fan-out today); engineers extend the MIT convex/ handlers directly to feed internal event, booking, or vendor ops trackers.",
      },
      {
        question:
          "Can multi-venue operators and annual conferences model costs, test routing, and prepare DNS before show season?",
        answer:
          "Yes. Model single-venue and multi-event domain spend in /pricing#estimator, validate events@/bookings@/vendors@/speakers@/sponsors@/tickets@/press@/catering@/concierge@ configs in /docs#playground, simulate desk fan-out and Pro inbox rules in /docs/spam-and-routing#simulator, prepare zero-downtime MX/SPF/255-char split DKIM/DMARC records in /docs/dns, and compare self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across venue domains and seasonal role mailboxes.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure events@, bookings@, vendors@, speakers@, sponsors@, tickets@, press@, catering@, and concierge@ with live Zod validation.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace venue-desk fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Migrate event and venue domains cleanly with provider-specific MX, SPF, 2048-bit DKIM, and DMARC checklists.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
    ],
  },
  {
    kind: "use-cases",
    slug: "education-and-training-academy-domain-inboxes",
    defaultEstimatorPreset: "growing-team",
    eyebrow: "Academies & Cohort Ops",
    title: "Education & Training Academy Domain Inboxes",
    metaTitle: "Education & Training Academy Inboxes",
    metaDescription: `Run unlimited admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@ & partnerships@ in Git mail.config.ts (${FREE_TIER.price} BYO or ${PRO_TIER.price}/mo ${PRO_TIER.name}).`,
    summary: `Cohort academies, coding bootcamps, trade schools, workshop operators, and professional training providers coordinate hundreds of learner, employer, and faculty threads across dedicated role- and cohort-based custom-domain mailboxes—admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@, and partnerships@—even as seasonal instructors, teaching assistants, mentors, and cohorts rotate every term. HustleMail keeps every shared desk versioned in Git-tracked mail.config.ts with real-time Convex Web Mail visibility, revocable Clerk RBAC, auth-scoped document downloads, and fail-closed Svix HMAC-SHA256 inbound webhooks into MIT-extensible convex/ internal enrollment or LMS ops pipelines on ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} for ${PRO_TIER.includedManagedDomains} managed domain), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}), or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—with zero per-seat mailbox fees as cohorts rotate.`,
    cardTag: "Education & Training",
    ogSubtitle:
      "Shared admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@ & partnerships@ inboxes.",
    ogBadges: [
      "8 Shared Academy Boxes",
      "Git mail.config.ts",
      `${FREE_TIER.price} BYO · ${PRO_TIER.price}/mo ${PRO_TIER.name}`,
    ],
    primaryCta: {
      label: `Start ${PRO_TIER.name} (${PRO_TIER.price}/mo)`,
      href: PRO_SIGNUP_HREF,
    },
    secondaryCta: { label: "Estimate Your Cost", href: "/pricing#estimator" },
    comparisonHeading:
      "HustleMail Git-reviewed academy desks vs per-seat seasonal instructor mailbox sprawl",
    leftColumnTitle: "HustleMail Shared Academy & Cohort Desks",
    rightColumnTitle: "Per-Seat Term Licenses & Fragmented Instructor Mail",
    comparisonRows: [
      {
        dimension: "Dedicated role & cohort desks across one domain",
        leftLabel:
          "Declare admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@, and partnerships@ as writable shared mailboxes in Git-tracked mail.config.ts validated by @hustlemail/config and bun run config:validate—keeping term and program routing pull-request reviewed.",
        rightLabel:
          "Applicant questions, syllabus updates, mentor check-ins, and employer sponsorship notes scatter across rotating part-time instructors' personal inboxes or unversioned forwarding lists.",
      },
      {
        dimension: "Shared Web Mail visibility & revocable term RBAC",
        leftLabel: `Real-time Convex Web Mail gives program directors, cohort coordinators, instructors, and TAs shared visibility with keyboard triage, debounced draft auto-save with BCC-free offline recovery, up to 50 ${PRO_TIER.name} WCAG-AA labels (cohort/track/term tags), up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, and revocable Clerk RBAC (owner > member > readonly) as seasonal instructors and mentors rotate.`,
        rightLabel:
          "Shared logins or blind CC chains hide who answered an enrolled learner or applicant, and departing part-time TAs or mentors leave behind stale mailbox credentials.",
      },
      {
        dimension: "Auth-scoped syllabi & MIT Convex enrollment/LMS hooks",
        leftLabel:
          "Inbound application packets, workshop handouts, syllabi, and employer MOUs stream through auth-scoped downloads (GET /attachments/download) with zero public storage URLs (live Convex storage enforces 5 MB per file / 10 MB per message). Fail-closed Svix HMAC-SHA256 inbound webhooks (POST /webhooks/resend) enter MIT-extensible convex/ handlers so teams can route inquiries into internal enrollment or LMS ops pipelines.",
        rightLabel:
          "Forwarding chains copy learner documents across personal devices, while closed email suites gate programmatic inbound routing behind costly per-seat upgrades.",
      },
      {
        dimension: "Flat-rate economics across cohorts, instructors & terms",
        leftLabel: `Unlimited role and cohort mailboxes on ${PRO_TIER.includedManagedDomains} managed domain for ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}, unlimited campus or program domains at ${FREE_TIER.price}/mo on ${FREE_TIER.name} (BYO keys), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) for multi-domain white-glove DNS onboarding, or ${SELF_HOSTED_TIER.price} MIT ${SELF_HOSTED_TIER.name} OSS—replying from verified custom-domain desks via Resend checks.`,
        rightLabel:
          "Per-seat licensing charges separately for every seasonal instructor, mentor, TA, and cohort desk, pressuring academies to cram admissions@, support@, and billing@ into one overloaded inbox.",
      },
    ],
    capabilitiesHeading:
      "Verified inbound operations & team routing for cohort academies, bootcamps, trade schools & training providers",
    capabilities: [
      {
        title: "Clean operational fan-out across 8 academy & cohort role desks",
        detail:
          "Declare explicit routing in mail.config.ts so prospective learner questions land in admissions@, active term logistics route to cohorts@, instructors@, and mentors@, graduate and employer threads stay organized in alumni@ and partnerships@, and tuition or technical requests route cleanly to billing@ and support@.",
      },
      {
        title: "Real-time Convex Web Mail coordination with seasonal Clerk RBAC",
        detail: `Keep program staff, rotating instructors, TAs, and mentors aligned in real-time Convex Web Mail using up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable owner/member/readonly Clerk RBAC per cohort, and sanitized offline draft recovery (strictly excluding BCC).`,
      },
      {
        title: "Zero-public-URL course packets & verified custom-domain replies",
        detail:
          "Keep inbound enrollment forms, workshop syllabi, employer sponsorship packets, and tuition receipts behind auth-scoped GET /attachments/download endpoints (5 MB per file / 10 MB per message in live Convex storage), and send verified custom-domain replies once MX, SPF, 255-char split DKIM, and Resend checks pass.",
      },
      {
        title: "Fail-closed Svix HMAC-SHA256 webhooks & MIT Convex enrollment/LMS pipelines",
        detail:
          "Inbound Resend payloads pass constant-time Svix HMAC-SHA256 verification (POST /webhooks/resend, ±300s replay tolerance, 512 KiB streaming cap) inside Convex, letting internal developers extend the MIT convex/ handlers directly into internal enrollment or LMS ops trackers.",
      },
    ],
    codeBlock: {
      filename: "mail.config.ts · Education & Training Academy Desks",
      caption:
        "RFC 2606 example validated by `@hustlemail/config` (`defineMailConfig`) declaring 8 writable shared admissions, cohort, instructor, mentor, alumni, billing, support, and partnerships mailboxes.",
      code: `import { defineMailConfig } from "@hustlemail/config";

export default defineMailConfig({
  domain: "example.com",
  boxes: [
    { name: "admissions", displayName: "Admissions Desk", type: "shared" },
    { name: "cohorts", displayName: "Cohort Operations", type: "shared" },
    { name: "instructors", displayName: "Instructors Desk", type: "shared" },
    { name: "mentors", displayName: "Mentor Coordination", type: "shared" },
    { name: "alumni", displayName: "Alumni Network", type: "shared" },
    { name: "billing", displayName: "Tuition & Billing", type: "shared" },
    { name: "support", displayName: "Learner Support", type: "shared" },
    { name: "partnerships", displayName: "Employer Partnerships", type: "shared" },
  ],
  routes: {
    admissions: ["admissions", "cohorts"],
    cohorts: ["cohorts", "instructors"],
    instructors: ["instructors", "cohorts"],
    mentors: ["mentors", "cohorts"],
    alumni: ["alumni", "partnerships"],
    billing: ["billing", "admissions"],
    support: ["support", "cohorts"],
    partnerships: ["partnerships", "admissions"],
    "*": ["admissions"],
  },
  spam: {
    provider: "openrouter",
    model: "meta-llama/llama-3.2-3b-instruct:free",
    threshold: 0.72,
  },
  attachments: {
    maxSize: "10mb",
    largeFileStrategy: "store",
    storageProvider: "convex",
  },
  outbound: { provider: "resend" },
});`,
    },
    disclaimerNote: `Pricing reflects lib/pricing-tiers.ts: ${FREE_TIER.name} (${FREE_TIER.price}/mo BYO keys across unlimited domains), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period} strictly for ${PRO_TIER.includedManagedDomains} managed domain with unlimited mailboxes, outbound via Resend's shared IP pool with no inbox-placement guarantee), ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period} white-glove), and ${SELF_HOSTED_TIER.name} (${SELF_HOSTED_TIER.price} MIT OSS). Scope & disclosure: HustleMail provides custom-domain inbound email operations and shared team routing only—it does not provide student-privacy regulatory attestations, child-privacy compliance certifications, institutional credentialing, financial-aid administration, academic-records custody, legal, or tax advice, and it is not a learning management system (LMS), student information system (SIS), tuition payment processor, unsolicited student or lead outreach sequencer, contact harvester, or bulk enrollment broadcaster. HustleMail makes no formal uptime SLA guarantee and does not claim third-party security or regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend, POST /api/webhooks/clerk) verify inbound provider payloads into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no user-mintable static REST API keys or built-in user-configured arbitrary outbound webhook push fan-out today—teams extend the MIT convex/ handlers directly to feed internal enrollment or LMS ops pipelines). Desktop IMAP proxy, standalone port-25 SMTP (packages/smtp), and Managed dedicated IP warming are Phase 2 roadmap items.`,
    faqs: [
      {
        question:
          "How do cohort academies, bootcamps, and training providers organize 8 shared desks without per-seat fees?",
        answer: `Declare admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@, and partnerships@ as writable shared mailboxes in Git-tracked mail.config.ts, validate routes with bun run config:validate, and coordinate terms in real-time Convex Web Mail with up to 50 ${PRO_TIER.name} WCAG-AA labels, up to 25 zero-ReDoS ${PRO_TIER.name} inbox rules per writable box, revocable Clerk RBAC as seasonal instructors, TAs, mentors, and cohorts rotate, auth-scoped attachment downloads (5 MB per file / 10 MB per message in live Convex storage), and BCC-free offline draft backup—at flat-rate ${FREE_TIER.price} BYO or ${PRO_TIER.price}${PRO_TIER.period} ${PRO_TIER.name}.`,
      },
      {
        question:
          "Does HustleMail replace an LMS or provide student-privacy regulatory certifications, and how do teams wire enrollment ops?",
        answer:
          "HustleMail provides custom-domain inbound email operations and shared team routing only—it does not offer student-privacy regulatory attestations, institutional credentialing, financial-aid administration, legal, or tax advice, nor LMS/SIS software, unsolicited student or lead outreach, or bulk enrollment broadcasting, and makes no formal uptime SLA or third-party regulatory attestations. Shipped Svix HMAC-SHA256 webhooks (POST /webhooks/resend) verify inbound Resend payloads fail-closed into Convex, and the 10 Next.js API routes authenticate via Clerk sessions or Convex JWTs (no static API keys or built-in outbound webhook push fan-out today); engineers extend the MIT convex/ handlers directly to feed internal enrollment or LMS ops pipelines.",
      },
      {
        question:
          "Can training providers model domain costs, test cohort routing, and prepare DNS before launching a new term?",
        answer:
          "Yes. Model single-academy and multi-program domain spend in /pricing#estimator, validate admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@, and partnerships@ configs in /docs#playground, simulate desk fan-out and Pro inbox rules in /docs/spam-and-routing#simulator, prepare zero-downtime MX, SPF, 255-char split DKIM, and DMARC records in /docs/dns, and compare self-hosting readiness vs Pro in /docs/self-hosting—all pure-client with zero-PII Markdown export.",
      },
    ],
    relatedLinks: [
      {
        title: "Unlimited-Mailbox Cost & Plan Estimator",
        description: `Model ${FREE_TIER.name} (${FREE_TIER.price} BYO), ${PRO_TIER.name} (${PRO_TIER.price}${PRO_TIER.period}), and ${MANAGED_TIER.name} (${MANAGED_TIER.price}${MANAGED_TIER.period}) across academy domains and seasonal cohort desks.`,
        href: "/pricing#estimator",
      },
      {
        title: "mail.config.ts Interactive Playground",
        description:
          "Configure admissions@, cohorts@, instructors@, mentors@, alumni@, billing@, support@, and partnerships@ with live Zod validation.",
        href: "/docs#playground",
      },
      {
        title: "Spam, Routing & Pro Rules Simulator",
        description:
          "Trace academy-desk fan-out, OpenRouter spam thresholds, attachment policies, and Pro inbox rules with Markdown traces.",
        href: "/docs/spam-and-routing#simulator",
      },
      {
        title: "DNS Migration Playbook & 255-Char DKIM Formatter",
        description:
          "Migrate academy and training domains cleanly with provider-specific MX, SPF, 2048-bit DKIM, and DMARC checklists.",
        href: "/docs/dns",
      },
      {
        title: "Self-Hosting Operator Guide & Readiness Planner",
        description: `Compare operating the MIT self-hosted stack against Managed ${PRO_TIER.name} (${PRO_TIER.price}/mo) with verified env checklists and Markdown export.`,
        href: "/docs/self-hosting",
      },
    ],
  },
]);

const COMPARE_PAGE_MAP: ReadonlyMap<string, AcquisitionPageContent> = new Map(
  COMPARE_PAGES.map((page) => [page.slug, page])
);

const USE_CASE_PAGE_MAP: ReadonlyMap<string, AcquisitionPageContent> = new Map(
  USE_CASE_PAGES.map((page) => [page.slug, page])
);

export function getComparePage(
  slug: string
): AcquisitionPageContent | undefined {
  if (typeof slug !== "string") return undefined;
  return COMPARE_PAGE_MAP.get(slug);
}

export function getUseCasePage(
  slug: string
): AcquisitionPageContent | undefined {
  if (typeof slug !== "string") return undefined;
  return USE_CASE_PAGE_MAP.get(slug);
}
