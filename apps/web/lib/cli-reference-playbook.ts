/**
 * Canonical, repo-grounded content, SEO metadata, OG card data, lifecycle overview,
 * truthfulness & security notes, `mail.config.ts` quick-reference, CTAs, and FAQs
 * for the public `/docs/cli` CLI & `mail.config.ts` Command Reference Playbook.
 * Re-exports the pure zero-import CLI engine from `./cli-reference-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, `@/lib/analytics`, `@/lib/convex-api`, or `next/*` runtime imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * - ZERO fabricated npm publish claims, ZERO unshipped flags/subcommands presented as live,
 *   ZERO invented compliance certifications, and ZERO dollar literals outside `$0`, `$8`, `$80`.
 * @module lib/cli-reference-playbook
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
  CLI_REFERENCE_COMMANDS,
  type CliCommandSpec,
  type CliCommandStage,
} from "./cli-reference-engine";

export * from "./cli-reference-engine";

export const CLI_DOCS_CANONICAL_PATH = "/docs/cli" as const;
export const CLI_DOCS_BUILDER_ANCHOR_ID = "cli-command-builder" as const;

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

export const CLI_DOCS_OG_ALT =
  "HustleMail CLI & mail.config.ts Reference — 8 Shipped Commands, 12 Env Vars & Runbook Builder" as const;

export const CLI_DOCS_PAGE_META = Object.freeze({
  title: "CLI & mail.config.ts Reference & Builder",
  headline:
    "HustleMail CLI & mail.config.ts Command Reference Playbook and Builder",
  description:
    "Reference all 8 @hustlemail/cli commands, 12 CLI env vars, and mail.config.ts Zod schemas with a pure-client zero-PII command & runbook builder.",
  path: CLI_DOCS_CANONICAL_PATH,
  ogImagePath: "/docs/cli/opengraph-image",
  alt: CLI_DOCS_OG_ALT,
});

export const CLI_DOCS_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "CLI & Config Docs",
  title: "CLI & mail.config.ts Reference Builder.",
  subtitle:
    "Explore all 8 shipped @hustlemail/cli commands, 12 verified env vars, working vs stub status, and zero-PII POSIX-safe CLI runbooks.",
  badges: Object.freeze([
    "8 Shipped CLI Commands",
    "12 Verified Env Vars",
    "Zero-PII Runbook Builder",
  ]),
  footerPath: CLI_DOCS_CANONICAL_PATH,
});

export interface CliDocsCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const CLI_DOCS_HERO_CTAS: readonly CliDocsCtaLink[] = Object.freeze([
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

export const CLI_DOCS_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({
    label: "CLI Builder",
    href: `#${CLI_DOCS_BUILDER_ANCHOR_ID}`,
  }),
  Object.freeze({ label: "Lifecycle", href: "#lifecycle" }),
  Object.freeze({ label: "Commands", href: "#commands" }),
  Object.freeze({ label: "Env Vars", href: "#env-vars" }),
  Object.freeze({ label: "mail.config.ts", href: "#mail-config" }),
  Object.freeze({ label: "Tiers", href: "#tiers" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const CLI_DOCS_BOTTOM_PRIMARY_CTAS: readonly CliDocsCtaLink[] =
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

export const CLI_DOCS_BOTTOM_SECONDARY_LINKS: readonly CliDocsCtaLink[] =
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
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api#api-webhook-reference-builder",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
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
/*  Section 1: Workspace Install & Workflow Lifecycle                         */
/* -------------------------------------------------------------------------- */

export const CLI_WORKSPACE_INSTALL_SNIPPET = `# @hustlemail/cli v0.1.0 ships as a monorepo workspace package (not published on public npm)
git clone https://github.com/Hustle-Launch/hustlemail.git
cd hustlemail
bun install && bun run build

# Invoke the built workspace binary directly (never \`bunx hustlemail\`, which falls back to public npm):
bun packages/cli/dist/index.js --version
# 0.1.0
node packages/cli/dist/index.js --help` as const;

export interface CliLifecycleStepDoc {
  readonly order: string;
  readonly command: string;
  readonly status: "Working" | "Root Script" | "MVP Stub";
  readonly title: string;
  readonly summary: string;
}

export const CLI_LIFECYCLE_STEPS: readonly CliLifecycleStepDoc[] =
  Object.freeze([
    Object.freeze({
      order: "01",
      command: "hustlemail setup [domain]",
      status: "Working" as const,
      title: "Scaffold mail.config.ts",
      summary:
        "Writes starter ./mail.config.ts using generateExampleConfig(domain) from @hustlemail/config and prints 4 initial DNS records.",
    }),
    Object.freeze({
      order: "02",
      command: "bun run config:validate",
      status: "Root Script" as const,
      title: "Validate Zod Schema & Hash",
      summary:
        "Runs scripts/validate-mail-config.ts via parseMailConfig(), printing domain, boxes count, and config_sha256 (exits 1 on error).",
    }),
    Object.freeze({
      order: "03",
      command: "hustlemail dns",
      status: "Working" as const,
      title: "Review Offline DNS Checklist",
      summary:
        "Reads domain from ./mail.config.ts with zero network calls and prints all 7 required DNS records (ignore unimplemented `verify` hint).",
    }),
    Object.freeze({
      order: "04",
      command: "hustlemail deploy",
      status: "Working" as const,
      title: "Provision Resend & Optional Cloudflare DNS",
      summary:
        "Creates/verifies Resend domain (--region us-east-1 --receiving), automates Cloudflare DNS (Global API Key) or prints manual records, and sends a self-test email.",
    }),
    Object.freeze({
      order: "05",
      command: "hustlemail test <domain>",
      status: "Working" as const,
      title: "Run CI-Ready DNS + Provider Gate",
      summary:
        "Verifies live MX, SPF, DKIM (resend & hustlemail selectors), DMARC, and optional Resend status with strict exit 0/1 results.",
    }),
    Object.freeze({
      order: "06",
      command: "hustlemail status · logs · users",
      status: "MVP Stub" as const,
      title: "Check Status vs. Live Dashboard Ops",
      summary:
        "status checks live DNS + optional Resend status (always exits 0 once config exists); logs and users list|add are local MVP stubs—use bunx convex logs and /dashboard in production.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 1B: Codebase Truthfulness & Security Caveats                      */
/* -------------------------------------------------------------------------- */

export interface CliTruthfulnessCardDoc {
  readonly item: string;
  readonly badge: "Not Implemented" | "MVP Stub" | "Security Caveat" | "Quirk";
  readonly reality: string;
}

export const CLI_TRUTHFULNESS_NOTES: readonly CliTruthfulnessCardDoc[] =
  Object.freeze([
    Object.freeze({
      item: "Stale printed hints (`--skip-resend` & `hustlemail verify`)",
      badge: "Not Implemented" as const,
      reality:
        "deploy prints a `--skip-resend` hint on Resend plan limits and dns prints `hustlemail verify`, but neither flag nor subcommand is registered in Commander. Run `hustlemail test <domain>` or `hustlemail status` instead.",
    }),
    Object.freeze({
      item: "`logs`, `users list`, and `users add <email>` are local stubs",
      badge: "MVP Stub" as const,
      reality:
        "All three commands print hardcoded sample output or echo locally with zero Convex, Clerk, Resend, or mail.config.ts reads/writes. Use `bunx convex logs` and the Web Dashboard for live logs and team RBAC.",
    }),
    Object.freeze({
      item: "Shell interpolation, Global API Key & credential exposure in `deploy`",
      badge: "Security Caveat" as const,
      reality:
        "packages/cli/src/index.ts interpolates env vars, regex-extracted domain from mail.config.ts (without parseMailConfig/hostname checks), HUSTLEMAIL_INITIAL_BOX, HUSTLEMAIL_WEBMAIL_SUBDOMAIN, and API IDs into execSync shell strings (`curl`/`resend`), uses Cloudflare Global API Key (X-Auth-Key, not scoped Bearer tokens), prompts with unmasked text inputs, can leak command strings in error output or `ps`, and appends RESEND_API_KEY to ./.env with default umask without checking .gitignore. Never run `deploy` on untrusted repos, do not run legacy `scripts/setup.sh`, and prefer HUSTLEMAIL_DNS_PROVIDER='manual' or Managed Pro ($8/mo).",
    }),
    Object.freeze({
      item: "No dotenv auto-loading, CI strictness & SPF/CNAME differences",
      badge: "Quirk" as const,
      reality:
        "@hustlemail/cli has no dotenv dependency—under `node packages/cli/dist/index.js` you must export env vars in your shell (while `bun packages/cli/dist/index.js` auto-loads ./.env via Bun). In CI, set CI='true' (the Resend plan-limit handler strictly checks CI === 'true' or non-TTY), pre-install `resend` CLI on PATH (Step 5 lacks a non-TTY guard), and set HUSTLEMAIL_DNS_PROVIDER. Note setup/dns print root SPF include:amazonses.com ~all while deploy adds include:_spf.resend.com, and CLI CNAME output still prints legacy hustlemail.app instead of mail.hustlelaunch.com.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 2: Grouped Command Reference (4 Workflow Stages, 8 Leaf Commands) */
/* -------------------------------------------------------------------------- */

export interface CliCommandGroupDoc {
  readonly stage: CliCommandStage;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly commands: readonly CliCommandSpec[];
}

function commandsForStage(stage: CliCommandStage): readonly CliCommandSpec[] {
  return Object.freeze(
    CLI_REFERENCE_COMMANDS.filter((cmd) => cmd.stage === stage)
  );
}

export const CLI_DOCS_COMMAND_GROUPS: readonly CliCommandGroupDoc[] =
  Object.freeze([
    Object.freeze({
      stage: "bootstrap" as const,
      badge: "1 Working Command · packages/cli",
      title: "Bootstrap & Config Scaffolding",
      subtitle:
        "Generate a starter ./mail.config.ts file from @hustlemail/config before validating with bun run config:validate.",
      commands: commandsForStage("bootstrap"),
    }),
    Object.freeze({
      stage: "deploy-dns" as const,
      badge: "2 Working Commands · Offline DNS + Resend/Cloudflare Deploy",
      title: "DNS Reference & Domain Deployment",
      subtitle:
        "Inspect required DNS records offline or provision Resend custom domains and optional Cloudflare DNS records.",
      commands: commandsForStage("deploy-dns"),
    }),
    Object.freeze({
      stage: "diagnostics" as const,
      badge: "2 Working Commands + 1 MVP Stub",
      title: "Live Diagnostics, Status & Log Stub",
      subtitle:
        "Run live Node dns.promises checks and Resend verification gates (`test`, `status`)—plus truthful documentation of the local `logs` stub.",
      commands: commandsForStage("diagnostics"),
    }),
    Object.freeze({
      stage: "mailboxes" as const,
      badge: "2 MVP Placeholder Stubs · `users` Command Group",
      title: "Mailbox User Subcommand Stubs",
      subtitle:
        "Both `users list` and `users add` print local sample/echo output today; live team access uses consent-based invitations in the Web Dashboard.",
      commands: commandsForStage("mailboxes"),
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Section 4: mail.config.ts Schema & Validation Quick-Reference             */
/* -------------------------------------------------------------------------- */

export const CLI_VALIDATE_COMMAND_SNIPPET = `# Validate ./mail.config.ts with @hustlemail/config (scripts/validate-mail-config.ts)
# Loads export default ?? mod.config ?? mod.mail and calls parseMailConfig()
bun run config:validate

# Exact stdout on success (exits 1 if missing or invalid Zod schema):
# mail.config.ts valid
# domain=example.com
# boxes=3
# config_sha256=<64-hex-sha256-digest>` as const;

export interface CliConfigFieldDoc {
  readonly field: string;
  readonly requirement: string;
  readonly defaultOrShape: string;
  readonly cliInteraction: string;
}

export const CLI_CONFIG_SCHEMA_SUMMARY: readonly CliConfigFieldDoc[] =
  Object.freeze([
    Object.freeze({
      field: "domain",
      requirement: "Required (min 1)",
      defaultOrShape: 'string (e.g. "example.com")',
      cliInteraction:
        "Regex-extracted by deploy, status, and dns (packages/cli/src/index.ts imports parseMailConfig unused); fully validated by bun run config:validate.",
    }),
    Object.freeze({
      field: "boxes (+ deprecated mailboxes)",
      requirement: "Required* (9 total keys)",
      defaultOrShape: 'Array<string | { name, displayName?, type: "personal"|"shared"|"alias", forwardTo? }>',
      cliInteraction:
        "MailConfigSchema defines 8 primary fields plus deprecated `mailboxes` alias normalized into `boxes`. Empty array `[]` passes Zod refine truthiness.",
    }),
    Object.freeze({
      field: "routes & catchAll",
      requirement: "Optional",
      defaultOrShape: 'routes: Record<string, string|string[]> · catchAll: string',
      cliInteraction:
        'getRouteRecipients() resolves routes[box], then routes["*"], then [box]. Pair catchAll with routes["*"] for wildcard helper parity.',
    }),
    Object.freeze({
      field: "spam",
      requirement: "Optional",
      defaultOrShape: 'provider: "openrouter"|"none", model: "meta-llama/llama-3.2-3b-instruct:free", threshold: 0.7',
      cliInteraction:
        "defineMailConfig() uses z.infer output types (requiring model/threshold in strict TS when spam is set), while parseMailConfig() fills defaults at runtime.",
    }),
    Object.freeze({
      field: "attachments",
      requirement: "Optional",
      defaultOrShape: 'maxSize: "10mb", largeFileStrategy: "bounce"|"store"|"byo", storageProvider: "convex"|"s3"|"uploadthing"',
      cliInteraction:
        "parseSize() converts units (b/kb/mb/gb/tb) to bytes. generateExampleConfig() omits storageProvider and relies on parseMailConfig() defaults.",
    }),
    Object.freeze({
      field: "outbound & users",
      requirement: "Optional",
      defaultOrShape: 'outbound: { provider: "resend", fromName?, replyTo? } · users: { email, name, boxes? }[]',
      cliInteraction:
        "NEVER commit outbound.apiKey in git—supply RESEND_API_KEY via runtime environment variables. users[] is validated by Zod; CLI `users` commands do not read it.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Always-Visible Developer FAQ (1:1 Parity With FAQPage JSON-LD)            */
/* -------------------------------------------------------------------------- */

export const CLI_DOCS_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "Which @hustlemail/cli commands work end-to-end today versus which are MVP stubs?",
    answer:
      "packages/cli/src/index.ts ships 8 runnable leaf commands across 7 top-level Commander entries. Five commands are active workflows: setup [domain] (writes starter mail.config.ts), dns (offline 7-record checklist), deploy (Resend CLI domain setup + optional Cloudflare Global API Key DNS), test <domain> [--provider <provider>] (live DNS + optional Resend CI check with exit 0/1), and status (live DNS + optional Resend status). Three commands—logs [-f|--follow], users list, and users add <email> [-n|--name <name>]—are local MVP placeholder stubs printing sample/echo text only.",
  }),
  Object.freeze({
    question:
      "Is @hustlemail/cli published on npm, or how should I install and run it?",
    answer:
      "@hustlemail/cli (v0.1.0) and @hustlemail/config (v0.1.0) ship as monorepo workspace packages under packages/cli and packages/config—not published on public npm. Clone the MIT repository, run bun install && bun run build, and invoke the built binary directly via bun packages/cli/dist/index.js <command> (auto-loads ./.env via Bun) or node packages/cli/dist/index.js <command> (requires shell-exported env vars). Avoid `bunx hustlemail` because no root `.bin/hustlemail` symlink exists and bunx falls back to public npm. Use bun run config:validate from the repo root to validate mail.config.ts through Zod.",
  }),
  Object.freeze({
    question:
      "What environment variables and tools does non-interactive CI `hustlemail deploy` require?",
    answer:
      "Because @hustlemail/cli has no dotenv loader, export variables explicitly in your shell or CI runner. Non-interactive deploy requires an existing ./mail.config.ts, CI='true', HUSTLEMAIL_DNS_PROVIDER (manual or cloudflare), RESEND_API_KEY, and the `resend` CLI pre-installed on PATH. When HUSTLEMAIL_DNS_PROVIDER is cloudflare, it also requires CLOUDFLARE_EMAIL (or CF_EMAIL), CLOUDFLARE_GLOBAL_API_KEY (or CLOUDFLARE_API_KEY / CF_API_KEY), and `curl` on PATH. Scoped Cloudflare Bearer API tokens are not wired today.",
  }),
  Object.freeze({
    question:
      "Why do `hustlemail dns` mention `hustlemail verify` and `deploy` mention `--skip-resend`?",
    answer:
      "Those two strings are stale console hints inside packages/cli/src/index.ts—neither `hustlemail verify` nor `--skip-resend` is registered in Commander. To verify live MX, SPF, DKIM, DMARC, and Resend status after updating DNS, run `hustlemail test example.com` (exit 0/1) or `hustlemail status`.",
  }),
  Object.freeze({
    question:
      "Does `hustlemail deploy` or `hustlemail setup` validate `mail.config.ts` with Zod?",
    answer:
      "Not directly. Although packages/cli/src/index.ts imports parseMailConfig, deploy, status, and dns extract the domain field via regex rather than executing mail.config.ts through Zod. Always run `bun run config:validate` (scripts/validate-mail-config.ts) to run full MailConfigSchema validation and emit a SHA-256 config hash before deploying.",
  }),
  Object.freeze({
    question:
      "Does the interactive CLI Command & Runbook Builder make network calls or accept real API keys?",
    answer:
      "No. The builder runs 100% client-side in your browser with zero network requests, zero cookies or browser storage, and zero editable free-text inputs. Every generated bash command, mail.config.ts snippet, and Markdown runbook uses POSIX single-quoted arguments, RFC-2606 example domains (example.com, acme-studio.example, example.org), and redaction-safe placeholders (<RESEND_API_KEY>, <CLOUDFLARE_GLOBAL_API_KEY>).",
  }),
]);
