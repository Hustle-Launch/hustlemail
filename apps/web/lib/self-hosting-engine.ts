/**
 * Pure, zero-import Self-Hosting Readiness & Managed-Pro TCO Planner engine,
 * verified repository env-var inventories, pre-flight checklist model,
 * prototype-safe URL scenario deep-link helpers, `.env.example`-safe Markdown
 * exporter, and closed-allowlist zero-PII telemetry helpers for
 * `/docs/self-hosting#self-hosting-readiness-planner`.
 *
 * Security & Isolation invariants:
 * - ZERO imports or `export ... from` statements of any kind (safe under Vercel
 *   Root Directory `apps/web` and cross-tested 1:1 against `lib/pricing-tiers.ts`,
 *   `lib/seo.ts`, `apps/web/**`, `convex/**`, and `packages/cli/src/**` in
 *   `acquisition.test.js`).
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals,
 *   ZERO `Date.now()` / `new Date(` / `Math.random()` / `crypto.*`.
 * - Strictly bounded numeric inputs and closed-enum IDs (zero free-text PII).
 * - Unquoted `KEY=<placeholder>` Markdown env templates (`gitleaks`-clean, zero
 *   secret prefixes, zero production deployment slugs).
 * - Prototype-key-safe `ReadonlyMap` / `ReadonlySet` lookups everywhere.
 * @module lib/self-hosting-engine
 */

/* -------------------------------------------------------------------------- */
/*  Canonical Mirrored Constants (1:1 Tested Against pricing-tiers & seo)     */
/* -------------------------------------------------------------------------- */

export const SELF_HOSTING_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const SELF_HOSTING_CANONICAL_PATH = "/docs/self-hosting" as const;
export const SELF_HOSTING_PLANNER_ANCHOR_ID =
  "self-hosting-readiness-planner" as const;

export const MAX_SELF_HOSTING_SEARCH_LENGTH = 512 as const;
export const MAX_SELF_HOSTING_CHECKS_LENGTH = 320 as const;
export const MAX_SELF_HOSTING_CHECKS_TOKENS = 24 as const;

export const SELF_HOSTING_FREE_MONTHLY_USD = 0 as const;
export const SELF_HOSTING_PRO_MONTHLY_USD = 8 as const;
export const SELF_HOSTING_PRO_INCLUDED_DOMAINS = 1 as const;
export const SELF_HOSTING_MANAGED_PER_DOMAIN_MONTHLY_USD = 80 as const;

/* -------------------------------------------------------------------------- */
/*  Bounded Numeric Controls (Zero Free-Text Inputs)                          */
/* -------------------------------------------------------------------------- */

export const SELF_HOSTING_MIN_DOMAINS = 1 as const;
export const SELF_HOSTING_MAX_DOMAINS = 25 as const;

export const SELF_HOSTING_MIN_MAILBOXES = 1 as const;
export const SELF_HOSTING_MAX_MAILBOXES = 100 as const;

export const SELF_HOSTING_MIN_INFRA_USD = 0 as const;
export const SELF_HOSTING_MAX_INFRA_USD = 250 as const;
export const SELF_HOSTING_INFRA_STEP_USD = 5 as const;

export const SELF_HOSTING_MIN_OPS_HOURS = 0 as const;
export const SELF_HOSTING_MAX_OPS_HOURS = 40 as const;

export const SELF_HOSTING_MIN_HOURLY_RATE_USD = 0 as const;
export const SELF_HOSTING_MAX_HOURLY_RATE_USD = 200 as const;
export const SELF_HOSTING_HOURLY_RATE_STEP_USD = 5 as const;

/* -------------------------------------------------------------------------- */
/*  Closed-Allowlist Zero-PII Telemetry (mirrors apps/web/lib/analytics.ts)   */
/* -------------------------------------------------------------------------- */

export const SELF_HOSTING_ANALYTICS_CUSTOM_EVENT =
  "hustlemail:analytics" as const;

export const SELF_HOSTING_TELEMETRY_SURFACES = Object.freeze([
  "docs_self_hosting_planner",
  "docs_self_hosting_page",
] as const);

export type SelfHostingTelemetrySurface =
  (typeof SELF_HOSTING_TELEMETRY_SURFACES)[number];

export const SELF_HOSTING_TELEMETRY_EVENTS = Object.freeze([
  "self_hosting_preset_selected",
  "self_hosting_checklist_toggled",
  "self_hosting_tco_adjusted",
  "self_hosting_checklist_copied",
  "self_hosting_link_copied",
  "self_hosting_planner_reset",
  "self_hosting_cta_clicked",
] as const);

export type SelfHostingTelemetryEvent =
  (typeof SELF_HOSTING_TELEMETRY_EVENTS)[number];

export const ALLOWED_SELF_HOSTING_TELEMETRY_SURFACES: ReadonlySet<string> =
  new Set(SELF_HOSTING_TELEMETRY_SURFACES);

export const ALLOWED_SELF_HOSTING_TELEMETRY_EVENTS: ReadonlySet<string> =
  new Set(SELF_HOSTING_TELEMETRY_EVENTS);

export const ALLOWED_SELF_HOSTING_SURFACE_EVENTS: Readonly<
  Record<SelfHostingTelemetrySurface, readonly SelfHostingTelemetryEvent[]>
> = Object.freeze({
  docs_self_hosting_planner: Object.freeze([
    "self_hosting_preset_selected",
    "self_hosting_checklist_toggled",
    "self_hosting_tco_adjusted",
    "self_hosting_checklist_copied",
    "self_hosting_link_copied",
    "self_hosting_planner_reset",
    "self_hosting_cta_clicked",
  ] as const),
  docs_self_hosting_page: Object.freeze(["self_hosting_cta_clicked"] as const),
});

const ALLOWED_SELF_HOSTING_PAIR_SET: ReadonlySet<string> = new Set(
  Object.entries(ALLOWED_SELF_HOSTING_SURFACE_EVENTS).flatMap(
    ([surface, events]) => events.map((event) => `${surface}:${event}`)
  )
);

const EMPTY_TELEMETRY_ATTRS: Readonly<Record<string, never>> = Object.freeze(
  {}
);

export function isAllowedSelfHostingSurfaceEvent(
  surface: unknown,
  event: unknown
): boolean {
  if (typeof surface !== "string" || typeof event !== "string") return false;
  if (
    !ALLOWED_SELF_HOSTING_TELEMETRY_SURFACES.has(surface) ||
    !ALLOWED_SELF_HOSTING_TELEMETRY_EVENTS.has(event)
  ) {
    return false;
  }
  return ALLOWED_SELF_HOSTING_PAIR_SET.has(`${surface}:${event}`);
}

export function buildSelfHostingTelemetryAttributes(params: {
  readonly event: unknown;
  readonly surface: unknown;
}):
  | Readonly<{
      readonly "data-analytics-event": SelfHostingTelemetryEvent;
      readonly "data-analytics-surface": SelfHostingTelemetrySurface;
    }>
  | Readonly<Record<string, never>> {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedSelfHostingSurfaceEvent(params.surface, params.event)
  ) {
    return EMPTY_TELEMETRY_ATTRS;
  }
  return Object.freeze({
    "data-analytics-event": params.event as SelfHostingTelemetryEvent,
    "data-analytics-surface": params.surface as SelfHostingTelemetrySurface,
  });
}

export function emitSelfHostingTelemetryEvent(params: {
  readonly event: unknown;
  readonly surface: unknown;
}): boolean {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedSelfHostingSurfaceEvent(params.surface, params.event)
  ) {
    return false;
  }
  if (
    typeof window === "undefined" ||
    typeof window.dispatchEvent !== "function" ||
    typeof CustomEvent !== "function"
  ) {
    return false;
  }
  const detail = Object.freeze({
    category: "self_hosting_planner" as const,
    event: params.event as SelfHostingTelemetryEvent,
    surface: params.surface as SelfHostingTelemetrySurface,
  });
  try {
    window.dispatchEvent(
      new CustomEvent(SELF_HOSTING_ANALYTICS_CUSTOM_EVENT, { detail })
    );
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Verified Environment Variable Inventories (1:1 Parity With Live Code)     */
/* -------------------------------------------------------------------------- */

export type EnvVarPlane = "web" | "convex" | "cli";
export type EnvVarRequirement =
  | "Required"
  | "Optional"
  | "Safety Guard"
  | "Platform Auto";

export interface VerifiedEnvVarDoc {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly plane: EnvVarPlane;
  readonly requirement: EnvVarRequirement;
  readonly placeholder: string;
  readonly includeInEnvTemplate: boolean;
  readonly sourceFiles: string;
  readonly purpose: string;
}

function freezeEnvVar(entry: VerifiedEnvVarDoc): VerifiedEnvVarDoc {
  Object.freeze(entry.aliases);
  return Object.freeze(entry);
}

/**
 * Exact 13 runtime env keys read across `apps/web/**` (10 primary rows + 3 fallback/auto aliases).
 */
export const SELF_HOSTING_WEB_ENV_VARS: readonly VerifiedEnvVarDoc[] =
  Object.freeze([
    freezeEnvVar({
      name: "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
      aliases: [],
      plane: "web",
      requirement: "Required",
      placeholder: "<clerk-publishable-key>",
      includeInEnvTemplate: true,
      sourceFiles:
        "apps/web/components/clerk-provider.tsx · apps/web/lib/billing-server.ts · apps/web/lib/api/*",
      purpose:
        "Public Clerk key for authenticated /mail, /dashboard, /sign-in, and /sign-up routes. Public docs and marketing pages stay outside Clerk middleware.",
    }),
    freezeEnvVar({
      name: "CLERK_SECRET_KEY",
      aliases: [],
      plane: "web",
      requirement: "Required",
      placeholder: "<clerk-secret-key>",
      includeInEnvTemplate: true,
      sourceFiles:
        "apps/web/lib/billing-server.ts · apps/web/lib/api/{send,send-retry,domains-resend,domains-test-email}.ts",
      purpose:
        "Server-only Clerk secret key verifying sessions and plan/feature claims (pro, managed_outbound). Never prefix with NEXT_PUBLIC_.",
    }),
    freezeEnvVar({
      name: "CLERK_WEBHOOK_SIGNING_SECRET",
      aliases: ["CLERK_WEBHOOK_SECRET"],
      plane: "web",
      requirement: "Required",
      placeholder: "<clerk-svix-signing-secret>",
      includeInEnvTemplate: true,
      sourceFiles: "apps/web/lib/api/clerk-webhook.ts",
      purpose:
        "Svix signing secret for POST /api/webhooks/clerk (returns HTTP 500 if unset). Legacy alias CLERK_WEBHOOK_SECRET is also accepted.",
    }),
    freezeEnvVar({
      name: "NEXT_PUBLIC_CONVEX_URL",
      aliases: [],
      plane: "web",
      requirement: "Required",
      placeholder: "https://<your-deployment>.convex.cloud",
      includeInEnvTemplate: true,
      sourceFiles:
        "apps/web/components/convex-provider.tsx · apps/web/lib/api/{attachments,domains-resend,domains-test-email,mail-labels,mail-rules,send,send-retry}.ts",
      purpose:
        "Target Convex Cloud deployment URL (no trailing slash). Also auto-derives the sibling .convex.site URL for attachment and webhook routes.",
    }),
    freezeEnvVar({
      name: "RESEND_API_KEY",
      aliases: [],
      plane: "web",
      requirement: "Required",
      placeholder: "<resend-api-key>",
      includeInEnvTemplate: true,
      sourceFiles:
        "apps/web/lib/api/{send,send-retry,domains-test-email}.ts · apps/web/lib/{pro-gate,sent-receipt}.ts",
      purpose:
        "Server-only Resend API key powering outbound sends, retries, self-only test emails, and the fallback HMAC secret when SENT_RECEIPT_SECRET is unset.",
    }),
    freezeEnvVar({
      name: "HUSTLEMAIL_DOMAIN",
      aliases: ["hustlemail_DOMAIN"],
      plane: "web",
      requirement: "Optional",
      placeholder: "mail.example.com",
      includeInEnvTemplate: true,
      sourceFiles: "apps/web/lib/api/{send,domains-test-email}.ts",
      purpose:
        "Fallback sender host (noreply@<domain>) used before a tenant custom domain passes Resend verification. Always configure uppercase HUSTLEMAIL_DOMAIN (legacy mixed-case alias is read only as fallback).",
    }),
    freezeEnvVar({
      name: "CONVEX_SITE_URL",
      aliases: [],
      plane: "web",
      requirement: "Optional",
      placeholder: "https://<your-deployment>.convex.site",
      includeInEnvTemplate: false,
      sourceFiles: "apps/web/lib/api/{attachments,send}.ts · apps/web/lib/convex-url.ts",
      purpose:
        "Optional override for Convex HTTP actions base URL. Note: normalizeConvexSiteUrl() enforces a .convex.site suffix on non-localhost hosts.",
    }),
    freezeEnvVar({
      name: "SENT_RECEIPT_SECRET",
      aliases: [],
      plane: "web",
      requirement: "Optional",
      placeholder: "<shared-hmac-secret-32-bytes>",
      includeInEnvTemplate: true,
      sourceFiles: "apps/web/lib/{pro-gate,sent-receipt}.ts",
      purpose:
        "Optional dedicated shared HMAC secret backing sent receipts, outbound retry tokens, and all 9 Pro feature-gate actions. Must match Convex identically if set.",
    }),
    freezeEnvVar({
      name: "ALLOW_TEST_BILLING_SEND",
      aliases: [],
      plane: "web",
      requirement: "Safety Guard",
      placeholder: "unset",
      includeInEnvTemplate: false,
      sourceFiles:
        "apps/web/lib/api/{send,send-retry,domains-resend,domains-test-email}.ts",
      purpose:
        "Keep UNSET in production. Keeps all 4 live-Resend routes fail-closed (HTTP 503) whenever Clerk test keys are active unless explicitly set to true.",
    }),
    freezeEnvVar({
      name: "VERCEL_URL",
      aliases: ["VERCEL_BRANCH_URL"],
      plane: "web",
      requirement: "Platform Auto",
      placeholder: "<vercel-auto-host>",
      includeInEnvTemplate: false,
      sourceFiles: "apps/web/lib/billing.ts",
      purpose:
        "Injected automatically by Vercel (do not set manually). Expands getAllowedOrigins() alongside default hosts for safe post-auth redirects.",
    }),
  ]);

/**
 * Exact 10 runtime env keys read across `convex/**` (8 primary rows + 2 fallback aliases).
 */
export const SELF_HOSTING_CONVEX_ENV_VARS: readonly VerifiedEnvVarDoc[] =
  Object.freeze([
    freezeEnvVar({
      name: "CLERK_FRONTEND_API_URL",
      aliases: ["CLERK_JWT_ISSUER_DOMAIN"],
      plane: "convex",
      requirement: "Required",
      placeholder: "https://<your-clerk-frontend-api>",
      includeInEnvTemplate: true,
      sourceFiles: "convex/auth.config.ts · convex/lib/auth_config.ts",
      purpose:
        "Clerk Frontend API issuer URL matching the convex JWT template (aud: convex). Keep dev and prod isolated; CLERK_JWT_ISSUER_DOMAIN is fallback-only.",
    }),
    freezeEnvVar({
      name: "RESEND_WEBHOOK_SECRET",
      aliases: [],
      plane: "convex",
      requirement: "Required",
      placeholder: "<resend-svix-signing-secret>",
      includeInEnvTemplate: true,
      sourceFiles: "convex/http.ts · convex/lib/svix.ts",
      purpose:
        "Fail-closed Svix HMAC signing secret for POST /webhooks/resend on your .convex.site endpoint (returns HTTP 503 if unset).",
    }),
    freezeEnvVar({
      name: "RESEND_API_KEY",
      aliases: [],
      plane: "convex",
      requirement: "Required",
      placeholder: "<resend-api-key>",
      includeInEnvTemplate: true,
      sourceFiles:
        "convex/{http,domainActions,outboundActions}.ts · convex/lib/{pro_gate,sent_receipt}.ts",
      purpose:
        "Resend API key for inbound body/attachment retrieval, custom-domain DNS sync, outbound delivery actions, and fallback HMAC signing.",
    }),
    freezeEnvVar({
      name: "DKIM_ENCRYPTION_KEY",
      aliases: [],
      plane: "convex",
      requirement: "Required",
      placeholder: "<256-bit-hex-or-base64-key>",
      includeInEnvTemplate: true,
      sourceFiles: "convex/lib/dkim_node.ts · convex/dkimActions.ts",
      purpose:
        "Convex-only >=256-bit master key encrypting per-domain RSA-2048 DKIM private keys via HKDF-SHA256 + AES-256-GCM. NEVER set on Vercel or Next.js.",
    }),
    freezeEnvVar({
      name: "DKIM_ENCRYPTION_KEY_PREVIOUS",
      aliases: [],
      plane: "convex",
      requirement: "Optional",
      placeholder: "<previous-256-bit-key>",
      includeInEnvTemplate: false,
      sourceFiles: "convex/lib/dkim_node.ts · docs/dkim-key-rotation.md",
      purpose:
        "Optional decrypt-only rollover key allowing zero-downtime master key rotation until every domain rotates its RSA-2048 DKIM key.",
    }),
    freezeEnvVar({
      name: "HUSTLEMAIL_DOMAIN",
      aliases: ["hustlemail_DOMAIN"],
      plane: "convex",
      requirement: "Optional",
      placeholder: "mail.example.com",
      includeInEnvTemplate: true,
      sourceFiles: "convex/lib/{outbound,resend_domains}.ts",
      purpose:
        "Identifies your platform host so tenants cannot register or adopt your operator domain as a custom tenant domain. Prefer uppercase HUSTLEMAIL_DOMAIN.",
    }),
    freezeEnvVar({
      name: "RESERVED_PLATFORM_DOMAINS",
      aliases: [],
      plane: "convex",
      requirement: "Optional",
      placeholder: "example.net,ops.example.org",
      includeInEnvTemplate: false,
      sourceFiles: "convex/lib/resend_domains.ts",
      purpose:
        "Optional comma-separated extra domains blocked from tenant adoption alongside built-in reserved platform hosts.",
    }),
    freezeEnvVar({
      name: "SENT_RECEIPT_SECRET",
      aliases: [],
      plane: "convex",
      requirement: "Optional",
      placeholder: "<shared-hmac-secret-32-bytes>",
      includeInEnvTemplate: true,
      sourceFiles: "convex/lib/{pro_gate,sent_receipt}.ts",
      purpose:
        "Optional shared HMAC secret matching apps/web identically for Pro feature-gate tokens, sent receipts, and outbound retries.",
    }),
  ]);

/**
 * Exact 14 local/CI env keys read across `packages/cli/src/**` (9 primary + 5 aliases).
 */
export const SELF_HOSTING_CLI_ENV_VARS: readonly VerifiedEnvVarDoc[] =
  Object.freeze([
    freezeEnvVar({
      name: "RESEND_API_KEY",
      aliases: [],
      plane: "cli",
      requirement: "Optional",
      placeholder: "<resend-api-key>",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/index.ts · packages/cli/src/helpers.ts",
      purpose:
        "Passed via subprocess env to Resend CLI (execFileSync) by hustlemail deploy, status, and test <domain>.",
    }),
    freezeEnvVar({
      name: "MAIL_DOMAIN",
      aliases: ["DOMAIN"],
      plane: "cli",
      requirement: "Optional",
      placeholder: "example.com",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/index.ts",
      purpose:
        "Pre-populates and validates the target domain when running interactive hustlemail deploy without an existing mail.config.ts.",
    }),
    freezeEnvVar({
      name: "HUSTLEMAIL_DNS_PROVIDER",
      aliases: [],
      plane: "cli",
      requirement: "Optional",
      placeholder: "cloudflare",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/index.ts",
      purpose:
        "Selects the DNS provider non-interactively (cloudflare, dnsimple, godaddy, vercel, or manual).",
    }),
    freezeEnvVar({
      name: "HUSTLEMAIL_WEBMAIL_SUBDOMAIN",
      aliases: [],
      plane: "cli",
      requirement: "Optional",
      placeholder: "mail.example.com",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/index.ts",
      purpose: "Overrides and validates the default mail.<domain> webmail subdomain prompt.",
    }),
    freezeEnvVar({
      name: "HUSTLEMAIL_INITIAL_BOX",
      aliases: [],
      plane: "cli",
      requirement: "Optional",
      placeholder: "hello",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/index.ts",
      purpose: "Sets and validates the initial mailbox local-part used by hustlemail deploy.",
    }),
    freezeEnvVar({
      name: "CLOUDFLARE_API_TOKEN",
      aliases: ["CF_API_TOKEN"],
      plane: "cli",
      requirement: "Optional",
      placeholder: "<cloudflare-api-token>",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/helpers.ts",
      purpose:
        "Preferred scoped Cloudflare API token (Zone:Read + DNS:Edit) used by hustlemail deploy via native fetch without Global API Keys.",
    }),
    freezeEnvVar({
      name: "CLOUDFLARE_EMAIL",
      aliases: ["CF_EMAIL"],
      plane: "cli",
      requirement: "Optional",
      placeholder: "ops@example.com",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/helpers.ts",
      purpose:
        "Legacy fallback Cloudflare account email read only when CLOUDFLARE_API_TOKEN is unset.",
    }),
    freezeEnvVar({
      name: "CLOUDFLARE_GLOBAL_API_KEY",
      aliases: ["CLOUDFLARE_API_KEY", "CF_API_KEY"],
      plane: "cli",
      requirement: "Optional",
      placeholder: "<cloudflare-api-key>",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/helpers.ts",
      purpose:
        "Legacy fallback Cloudflare Global API Key read only when CLOUDFLARE_API_TOKEN is unset; prefer scoped CLOUDFLARE_API_TOKEN.",
    }),
    freezeEnvVar({
      name: "CI",
      aliases: [],
      plane: "cli",
      requirement: "Optional",
      placeholder: "true",
      includeInEnvTemplate: false,
      sourceFiles: "packages/cli/src/helpers.ts",
      purpose:
        "Forces non-interactive mode in hustlemail setup and deploy so missing prompts fail fast instead of hanging.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Deployment Profile Presets (Closed Enum, Decoupled From Checklist)        */
/* -------------------------------------------------------------------------- */

export type SelfHostingPresetId =
  | "solo-developer-managed-eval"
  | "agency-multi-domain-self-host"
  | "high-compliance-byo-keys";

export interface SelfHostingPreset {
  readonly id: SelfHostingPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly domains: number;
  readonly mailboxes: number;
  readonly monthlyInfraUsd: number;
  readonly monthlyOpsHours: number;
  readonly hourlyOpsRateUsd: number;
}

export const SELF_HOSTING_PRESETS: readonly SelfHostingPreset[] = Object.freeze(
  [
    Object.freeze({
      id: "solo-developer-managed-eval" as const,
      label: "Solo Dev — Managed Pro Eval",
      shortLabel: "Solo Dev Eval",
      subtitle: "1 domain · 8 boxes · 3 hrs/mo",
      domains: 1,
      mailboxes: 8,
      monthlyInfraUsd: 15,
      monthlyOpsHours: 3,
      hourlyOpsRateUsd: 75,
    }),
    Object.freeze({
      id: "agency-multi-domain-self-host" as const,
      label: "Agency — Multi-Domain Self-Host",
      shortLabel: "Agency Multi-Domain",
      subtitle: "8 domains · 60 boxes · 8 hrs/mo",
      domains: 8,
      mailboxes: 60,
      monthlyInfraUsd: 45,
      monthlyOpsHours: 8,
      hourlyOpsRateUsd: 100,
    }),
    Object.freeze({
      id: "high-compliance-byo-keys" as const,
      label: "BYO Keys — Custom Key Custody",
      shortLabel: "BYO Key Custody",
      subtitle: "3 domains · 30 boxes · 10 hrs/mo",
      domains: 3,
      mailboxes: 30,
      monthlyInfraUsd: 60,
      monthlyOpsHours: 10,
      hourlyOpsRateUsd: 125,
    }),
  ]
);

const SELF_HOSTING_PRESET_MAP: ReadonlyMap<string, SelfHostingPreset> = new Map(
  SELF_HOSTING_PRESETS.map((preset) => [preset.id, preset])
);

export function getSelfHostingPreset(
  id: unknown
): SelfHostingPreset | undefined {
  if (typeof id !== "string") return undefined;
  return SELF_HOSTING_PRESET_MAP.get(id);
}

/* -------------------------------------------------------------------------- */
/*  Verified 10-Item Pre-Flight Checklist (5 Real Stack Layers)               */
/* -------------------------------------------------------------------------- */

export type SelfHostingLayerId =
  | "web"
  | "convex"
  | "clerk"
  | "resend"
  | "dkim";

export type SelfHostingChecklistItemId =
  | "web_env_wired"
  | "web_proxy_and_domain"
  | "convex_deployed_site"
  | "convex_hmac_secrets"
  | "clerk_jwt_template"
  | "clerk_webhook_and_claims"
  | "resend_webhook_and_dns"
  | "resend_config_validated"
  | "dkim_master_key_isolated"
  | "dkim_rotation_runbook";

export interface SelfHostingChecklistItem {
  readonly id: SelfHostingChecklistItemId;
  readonly layer: SelfHostingLayerId;
  readonly layerLabel: string;
  readonly title: string;
  readonly detail: string;
}

export const SELF_HOSTING_CHECKLIST_ITEMS: readonly SelfHostingChecklistItem[] =
  Object.freeze([
    Object.freeze({
      id: "web_env_wired" as const,
      layer: "web" as const,
      layerLabel: "Web / Vercel",
      title: "Configure apps/web production env vars",
      detail:
        "Set NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SIGNING_SECRET, NEXT_PUBLIC_CONVEX_URL, and RESEND_API_KEY; keep ALLOW_TEST_BILLING_SEND unset.",
    }),
    Object.freeze({
      id: "web_proxy_and_domain" as const,
      layer: "web" as const,
      layerLabel: "Web / Vercel",
      title: "Verify proxy.ts boundary & HUSTLEMAIL_DOMAIN",
      detail:
        "Keep public docs/marketing routes outside apps/web/proxy.ts and verify HUSTLEMAIL_DOMAIN matches a Resend-verified sender host.",
    }),
    Object.freeze({
      id: "convex_deployed_site" as const,
      layer: "convex" as const,
      layerLabel: "Convex",
      title: "Deploy Convex schema & confirm .convex.site origin",
      detail:
        "Run bunx convex deploy and confirm your .convex.cloud and .convex.site HTTP endpoints (/webhooks/resend, /attachments/download, /attachments/pending).",
    }),
    Object.freeze({
      id: "convex_hmac_secrets" as const,
      layer: "convex" as const,
      layerLabel: "Convex",
      title: "Align shared HMAC secrets across Web & Convex",
      detail:
        "Set RESEND_WEBHOOK_SECRET, RESEND_API_KEY, and matching SENT_RECEIPT_SECRET (if overriding fallback) on both runtimes.",
    }),
    Object.freeze({
      id: "clerk_jwt_template" as const,
      layer: "clerk" as const,
      layerLabel: "Clerk",
      title: "Create convex JWT template & wire issuer URL",
      detail:
        "Create the Clerk convex JWT template (aud: convex, email, email_verified, name) and set matching CLERK_FRONTEND_API_URL on Convex.",
    }),
    Object.freeze({
      id: "clerk_webhook_and_claims" as const,
      layer: "clerk" as const,
      layerLabel: "Clerk",
      title: "Register /api/webhooks/clerk & verify JWT claims",
      detail:
        "Point Clerk webhooks (user.*, subscription.*, subscriptionItem.*, paymentAttempt.*) to /api/webhooks/clerk and verify plan: pro / feature: managed_outbound.",
    }),
    Object.freeze({
      id: "resend_webhook_and_dns" as const,
      layer: "resend" as const,
      layerLabel: "Resend",
      title: "Verify domain DNS & wire Convex Resend webhook",
      detail:
        "Publish MX, SPF, DKIM, and DMARC records and point Resend email.received plus delivery events to https://<your-deployment>.convex.site/webhooks/resend.",
    }),
    Object.freeze({
      id: "resend_config_validated" as const,
      layer: "resend" as const,
      layerLabel: "Resend",
      title: "Validate mail.config.ts with @hustlemail/config",
      detail:
        "Run bun run config:validate cleanly with zero embedded API keys and check DNS propagation via hustlemail dns or hustlemail test <domain>.",
    }),
    Object.freeze({
      id: "dkim_master_key_isolated" as const,
      layer: "dkim" as const,
      layerLabel: "DKIM Custody",
      title: "Isolate 256-bit DKIM_ENCRYPTION_KEY on Convex only",
      detail:
        "Generate a >=256-bit key (openssl rand -hex 32) directly into Convex env; never copy DKIM_ENCRYPTION_KEY into Vercel, Next.js, or git.",
    }),
    Object.freeze({
      id: "dkim_rotation_runbook" as const,
      layer: "dkim" as const,
      layerLabel: "DKIM Custody",
      title: "Adopt zero-downtime DKIM & master-key rollover",
      detail:
        "Keep retired <selector>._domainkey TXT records 24-48h after rotation (or publish v=DKIM1; k=rsa; p= on compromise) and rotate via DKIM_ENCRYPTION_KEY_PREVIOUS.",
    }),
  ]);

export const ALLOWED_CHECKLIST_ITEM_IDS: ReadonlySet<string> = new Set(
  SELF_HOSTING_CHECKLIST_ITEMS.map((item) => item.id)
);

export const TOTAL_CHECKLIST_ITEMS = SELF_HOSTING_CHECKLIST_ITEMS.length;

/* -------------------------------------------------------------------------- */
/*  Planner Input, Evaluation & Deterministic Formatting                      */
/* -------------------------------------------------------------------------- */

export interface SelfHostingPlannerInput {
  readonly domains?: number;
  readonly mailboxes?: number;
  readonly monthlyInfraUsd?: number;
  readonly monthlyOpsHours?: number;
  readonly hourlyOpsRateUsd?: number;
  readonly completedChecklistIds?: readonly string[];
}

export interface SelfHostingPlannerState {
  readonly domains: number;
  readonly mailboxes: number;
  readonly monthlyInfraUsd: number;
  readonly monthlyOpsHours: number;
  readonly hourlyOpsRateUsd: number;
  readonly completedChecklistIds: readonly SelfHostingChecklistItemId[];
}

export const DEFAULT_SELF_HOSTING_STATE: SelfHostingPlannerState = Object.freeze(
  {
    domains: SELF_HOSTING_PRESETS[0].domains,
    mailboxes: SELF_HOSTING_PRESETS[0].mailboxes,
    monthlyInfraUsd: SELF_HOSTING_PRESETS[0].monthlyInfraUsd,
    monthlyOpsHours: SELF_HOSTING_PRESETS[0].monthlyOpsHours,
    hourlyOpsRateUsd: SELF_HOSTING_PRESETS[0].hourlyOpsRateUsd,
    completedChecklistIds: Object.freeze([] as SelfHostingChecklistItemId[]),
  }
);

export type SelfHostingReadinessStatus =
  | "Not Started"
  | "In Progress"
  | "Launch Ready";

export type SelfHostingRecommendedOptionId = "pro" | "free" | "managed";

export interface SelfHostingPlanEvaluation {
  readonly state: SelfHostingPlannerState;
  readonly matchedPresetId: SelfHostingPresetId | null;
  readonly completedCount: number;
  readonly totalChecklistItems: number;
  readonly readinessPercent: number;
  readonly readinessStatus: SelfHostingReadinessStatus;
  readonly freeByoMonthlyUsd: number;
  readonly proMonthlyUsd: number;
  readonly proCoversAllDomains: boolean;
  readonly managedMonthlyUsd: number;
  readonly hustledComparisonLabel: string;
  readonly hustledComparisonMonthlyUsd: number;
  readonly hustledComparisonAnnualUsd: number;
  readonly hustledEffectivePerMailboxUsd: number;
  readonly selfHostInfraMonthlyUsd: number;
  readonly selfHostOpsLaborMonthlyUsd: number;
  readonly selfHostTotalMonthlyUsd: number;
  readonly selfHostTotalAnnualUsd: number;
  readonly selfHostAnnualOpsHours: number;
  readonly selfHostEffectivePerMailboxUsd: number;
  /** Signed monthly difference (`selfHostTotalMonthlyUsd - hustledComparisonMonthlyUsd`). */
  readonly monthlyDeltaVsHustleMailUsd: number;
  readonly recommendedOptionId: SelfHostingRecommendedOptionId;
  readonly recommendedOptionLabel: string;
  readonly primaryFitBadge: string;
  readonly comparisonNarrative: string;
  readonly summary: {
    readonly readinessLabel: string;
    readonly primaryFitLabel: string;
    readonly hustleMailPlanLabel: string;
    readonly selfHostEstimateLabel: string;
  };
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

export function clampInt(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return min;
  return normalizeZero(Math.min(max, Math.max(min, Math.round(raw))));
}

export function clampSteppedInt(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number,
  step: number
): number {
  if (raw === undefined) return fallback;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return min;
  const clamped = Math.min(max, Math.max(min, raw));
  const snapped = Math.round(clamped / step) * step;
  return normalizeZero(Math.min(max, Math.max(min, snapped)));
}

export function sanitizeChecklistIds(
  raw: readonly string[] | undefined
): readonly SelfHostingChecklistItemId[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return Object.freeze([]);
  }
  const selected = new Set<string>();
  for (const entry of raw) {
    if (typeof entry === "string" && ALLOWED_CHECKLIST_ITEM_IDS.has(entry)) {
      selected.add(entry);
    }
  }
  const ordered: SelfHostingChecklistItemId[] = [];
  for (const item of SELF_HOSTING_CHECKLIST_ITEMS) {
    if (selected.has(item.id)) {
      ordered.push(item.id);
    }
  }
  return Object.freeze(ordered);
}

export function normalizeSelfHostingState(
  input: SelfHostingPlannerInput = {}
): SelfHostingPlannerState {
  return Object.freeze({
    domains: clampInt(
      input.domains,
      DEFAULT_SELF_HOSTING_STATE.domains,
      SELF_HOSTING_MIN_DOMAINS,
      SELF_HOSTING_MAX_DOMAINS
    ),
    mailboxes: clampInt(
      input.mailboxes,
      DEFAULT_SELF_HOSTING_STATE.mailboxes,
      SELF_HOSTING_MIN_MAILBOXES,
      SELF_HOSTING_MAX_MAILBOXES
    ),
    monthlyInfraUsd: clampSteppedInt(
      input.monthlyInfraUsd,
      DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd,
      SELF_HOSTING_MIN_INFRA_USD,
      SELF_HOSTING_MAX_INFRA_USD,
      SELF_HOSTING_INFRA_STEP_USD
    ),
    monthlyOpsHours: clampInt(
      input.monthlyOpsHours,
      DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours,
      SELF_HOSTING_MIN_OPS_HOURS,
      SELF_HOSTING_MAX_OPS_HOURS
    ),
    hourlyOpsRateUsd: clampSteppedInt(
      input.hourlyOpsRateUsd,
      DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd,
      SELF_HOSTING_MIN_HOURLY_RATE_USD,
      SELF_HOSTING_MAX_HOURLY_RATE_USD,
      SELF_HOSTING_HOURLY_RATE_STEP_USD
    ),
    completedChecklistIds: sanitizeChecklistIds(input.completedChecklistIds),
  });
}

export function matchSelfHostingPreset(
  state: Pick<
    SelfHostingPlannerState,
    | "domains"
    | "mailboxes"
    | "monthlyInfraUsd"
    | "monthlyOpsHours"
    | "hourlyOpsRateUsd"
  >
): SelfHostingPresetId | null {
  for (const preset of SELF_HOSTING_PRESETS) {
    if (
      preset.domains === state.domains &&
      preset.mailboxes === state.mailboxes &&
      preset.monthlyInfraUsd === state.monthlyInfraUsd &&
      preset.monthlyOpsHours === state.monthlyOpsHours &&
      preset.hourlyOpsRateUsd === state.hourlyOpsRateUsd
    ) {
      return preset.id;
    }
  }
  return null;
}

export function formatSelfHostingUsd(amount: number): string {
  const safe = Number.isFinite(amount) ? normalizeZero(amount) : 0;
  const abs = Math.abs(safe);
  const isWhole = Math.abs(abs - Math.round(abs)) < 0.0001;
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return safe < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatSelfHostingUsdPerMailbox(amount: number): string {
  const safe = Number.isFinite(amount) ? normalizeZero(amount) : 0;
  return `$${safe.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function evaluateSelfHostingPlan(
  input: SelfHostingPlannerInput = {}
): SelfHostingPlanEvaluation {
  const state = normalizeSelfHostingState(input);
  const matchedPresetId = matchSelfHostingPreset(state);
  const completedCount = state.completedChecklistIds.length;
  const readinessPercent = Math.round(
    (completedCount / TOTAL_CHECKLIST_ITEMS) * 100
  );

  const readinessStatus: SelfHostingReadinessStatus =
    completedCount === 0
      ? "Not Started"
      : completedCount === TOTAL_CHECKLIST_ITEMS
        ? "Launch Ready"
        : "In Progress";

  const proCoversAllDomains =
    state.domains <= SELF_HOSTING_PRO_INCLUDED_DOMAINS;
  const freeByoMonthlyUsd = SELF_HOSTING_FREE_MONTHLY_USD;
  const proMonthlyUsd = SELF_HOSTING_PRO_MONTHLY_USD;
  const managedMonthlyUsd = normalizeZero(
    state.domains * SELF_HOSTING_MANAGED_PER_DOMAIN_MONTHLY_USD
  );

  const selfHostInfraMonthlyUsd = state.monthlyInfraUsd;
  const selfHostOpsLaborMonthlyUsd = normalizeZero(
    state.monthlyOpsHours * state.hourlyOpsRateUsd
  );
  const selfHostTotalMonthlyUsd = normalizeZero(
    selfHostInfraMonthlyUsd + selfHostOpsLaborMonthlyUsd
  );
  const selfHostTotalAnnualUsd = normalizeZero(selfHostTotalMonthlyUsd * 12);
  const selfHostAnnualOpsHours = normalizeZero(state.monthlyOpsHours * 12);

  const hustledComparisonLabel = proCoversAllDomains
    ? "Pro (1 domain)"
    : `Managed (${state.domains} domains)`;
  const hustledComparisonMonthlyUsd = proCoversAllDomains
    ? proMonthlyUsd
    : managedMonthlyUsd;
  const hustledComparisonAnnualUsd = normalizeZero(
    hustledComparisonMonthlyUsd * 12
  );

  const hustledEffectivePerMailboxUsd = normalizeZero(
    Math.round((hustledComparisonMonthlyUsd * 100) / state.mailboxes) / 100
  );
  const selfHostEffectivePerMailboxUsd = normalizeZero(
    Math.round((selfHostTotalMonthlyUsd * 100) / state.mailboxes) / 100
  );

  const monthlyDeltaVsHustleMailUsd = normalizeZero(
    selfHostTotalMonthlyUsd - hustledComparisonMonthlyUsd
  );

  let recommendedOptionId: SelfHostingRecommendedOptionId;
  let recommendedOptionLabel: string;
  let primaryFitBadge: string;
  let comparisonNarrative: string;

  if (proCoversAllDomains) {
    if (
      selfHostTotalMonthlyUsd > proMonthlyUsd ||
      state.monthlyOpsHours >= 1
    ) {
      recommendedOptionId = "pro";
      recommendedOptionLabel = "HustleMail Pro ($8/mo)";
      primaryFitBadge = "Pro ($8/mo)";
      comparisonNarrative =
        state.hourlyOpsRateUsd > 0
          ? `Illustrative estimate: ${formatSelfHostingUsd(selfHostTotalMonthlyUsd)}/mo (${selfHostAnnualOpsHours} ops hrs/yr) vs Pro at $8/mo for 1 domain and ${state.mailboxes} ${state.mailboxes === 1 ? "mailbox" : "mailboxes"}.`
          : `Illustrative cash estimate: ${formatSelfHostingUsd(selfHostInfraMonthlyUsd)}/mo plus ${selfHostAnnualOpsHours} ops hrs/yr vs Pro at $8/mo for 1 domain.`;
    } else {
      recommendedOptionId = "free";
      recommendedOptionLabel = "Free Forever ($0 BYO) / OSS";
      primaryFitBadge = "Free ($0 BYO)";
      comparisonNarrative =
        "Illustrative estimate shows zero cash spend and zero ops hours; Free Forever ($0 BYO) or MIT self-hosting fits if you prefer direct provider custody.";
    }
  } else if (selfHostTotalMonthlyUsd >= managedMonthlyUsd) {
    recommendedOptionId = "managed";
    recommendedOptionLabel = `Managed (${formatSelfHostingUsd(managedMonthlyUsd)}/mo)`;
    primaryFitBadge = "Managed White-Glove";
    comparisonNarrative = `Illustrative estimate: ${formatSelfHostingUsd(selfHostTotalMonthlyUsd)}/mo (${selfHostAnnualOpsHours} ops hrs/yr) vs Managed at ${formatSelfHostingUsd(managedMonthlyUsd)}/mo across ${state.domains} domains; Free BYO ($0/mo) also supports unlimited domains.`;
  } else {
    recommendedOptionId = "free";
    recommendedOptionLabel = "Self-Host / Free ($0 BYO)";
    primaryFitBadge = "Self-Host / BYO";
    comparisonNarrative = `Pro covers 1 managed domain ($8/mo). For ${state.domains} domains, your illustrative self-host estimate is ${formatSelfHostingUsd(selfHostTotalMonthlyUsd)}/mo (${selfHostAnnualOpsHours} ops hrs/yr) vs Managed at ${formatSelfHostingUsd(managedMonthlyUsd)}/mo.`;
  }

  return Object.freeze({
    state,
    matchedPresetId,
    completedCount,
    totalChecklistItems: TOTAL_CHECKLIST_ITEMS,
    readinessPercent,
    readinessStatus,
    freeByoMonthlyUsd,
    proMonthlyUsd,
    proCoversAllDomains,
    managedMonthlyUsd,
    hustledComparisonLabel,
    hustledComparisonMonthlyUsd,
    hustledComparisonAnnualUsd,
    hustledEffectivePerMailboxUsd,
    selfHostInfraMonthlyUsd,
    selfHostOpsLaborMonthlyUsd,
    selfHostTotalMonthlyUsd,
    selfHostTotalAnnualUsd,
    selfHostAnnualOpsHours,
    selfHostEffectivePerMailboxUsd,
    monthlyDeltaVsHustleMailUsd,
    recommendedOptionId,
    recommendedOptionLabel,
    primaryFitBadge,
    comparisonNarrative,
    summary: Object.freeze({
      readinessLabel: `${completedCount}/${TOTAL_CHECKLIST_ITEMS} ready`,
      primaryFitLabel: primaryFitBadge,
      hustleMailPlanLabel: `${formatSelfHostingUsd(hustledComparisonMonthlyUsd)}/mo`,
      selfHostEstimateLabel: `${formatSelfHostingUsd(selfHostTotalMonthlyUsd)}/mo`,
    }),
  });
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const SELF_HOSTING_UNSIGNED_INT_RE = /^\d{1,9}$/;
const SELF_HOSTING_CHECK_ID_RE = /^[a-z0-9_]{1,40}$/;
const SELF_HOSTING_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MAX_SELF_HOSTING_PRESET_LENGTH = 48;

export interface ParsedSelfHostingPlannerParams
  extends SelfHostingPlannerState {
  readonly hasExplicitParams: boolean;
}

function getSingleSearchParam(
  params: URLSearchParams,
  key: string
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  return values[0];
}

function freezeParsedSelfHostingParams(
  state: SelfHostingPlannerState,
  hasExplicitParams: boolean
): ParsedSelfHostingPlannerParams {
  return Object.freeze({
    domains: state.domains,
    mailboxes: state.mailboxes,
    monthlyInfraUsd: state.monthlyInfraUsd,
    monthlyOpsHours: state.monthlyOpsHours,
    hourlyOpsRateUsd: state.hourlyOpsRateUsd,
    completedChecklistIds: state.completedChecklistIds,
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/self-hosting`
 * planner query parameters:
 * `?sh_preset=`, `?sh_domains=`, `?sh_mailboxes=`, `?sh_infra=`, `?sh_ops=`,
 * `?sh_rate=`, and `?sh_checks=`.
 *
 * Precedence: `DEFAULT_SELF_HOSTING_STATE` -> valid `sh_preset` -> valid
 * explicit numeric/checklist overrides. Duplicate keys (HPP), decoded or raw
 * control chars, `#`, negative/malformed/float numbers, overlong inputs, and
 * prototype keys fail closed silently with zero arbitrary string echo.
 */
export function parseSelfHostingPlannerSearchParams(
  search: string
): ParsedSelfHostingPlannerParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_SELF_HOSTING_SEARCH_LENGTH ||
    SELF_HOSTING_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedSelfHostingParams(DEFAULT_SELF_HOSTING_STATE, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0) {
    return freezeParsedSelfHostingParams(DEFAULT_SELF_HOSTING_STATE, false);
  }

  const params = new URLSearchParams(query);

  let domains = DEFAULT_SELF_HOSTING_STATE.domains;
  let mailboxes = DEFAULT_SELF_HOSTING_STATE.mailboxes;
  let monthlyInfraUsd = DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd;
  let monthlyOpsHours = DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours;
  let hourlyOpsRateUsd = DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd;
  let completedChecklistIds: readonly SelfHostingChecklistItemId[] =
    DEFAULT_SELF_HOSTING_STATE.completedChecklistIds;
  let hasExplicitParams = false;

  const rawPreset = getSingleSearchParam(params, "sh_preset");
  if (
    rawPreset !== null &&
    rawPreset.length > 0 &&
    rawPreset.length <= MAX_SELF_HOSTING_PRESET_LENGTH &&
    !SELF_HOSTING_CONTROL_CHAR_RE.test(rawPreset)
  ) {
    const preset = getSelfHostingPreset(rawPreset);
    if (preset) {
      domains = preset.domains;
      mailboxes = preset.mailboxes;
      monthlyInfraUsd = preset.monthlyInfraUsd;
      monthlyOpsHours = preset.monthlyOpsHours;
      hourlyOpsRateUsd = preset.hourlyOpsRateUsd;
      hasExplicitParams = true;
    }
  }

  const rawDomains = getSingleSearchParam(params, "sh_domains");
  if (rawDomains !== null && SELF_HOSTING_UNSIGNED_INT_RE.test(rawDomains)) {
    const parsed = Number(rawDomains);
    if (Number.isSafeInteger(parsed)) {
      domains = clampInt(
        parsed,
        domains,
        SELF_HOSTING_MIN_DOMAINS,
        SELF_HOSTING_MAX_DOMAINS
      );
      hasExplicitParams = true;
    }
  }

  const rawMailboxes = getSingleSearchParam(params, "sh_mailboxes");
  if (
    rawMailboxes !== null &&
    SELF_HOSTING_UNSIGNED_INT_RE.test(rawMailboxes)
  ) {
    const parsed = Number(rawMailboxes);
    if (Number.isSafeInteger(parsed)) {
      mailboxes = clampInt(
        parsed,
        mailboxes,
        SELF_HOSTING_MIN_MAILBOXES,
        SELF_HOSTING_MAX_MAILBOXES
      );
      hasExplicitParams = true;
    }
  }

  const rawInfra = getSingleSearchParam(params, "sh_infra");
  if (rawInfra !== null && SELF_HOSTING_UNSIGNED_INT_RE.test(rawInfra)) {
    const parsed = Number(rawInfra);
    if (Number.isSafeInteger(parsed)) {
      monthlyInfraUsd = clampSteppedInt(
        parsed,
        monthlyInfraUsd,
        SELF_HOSTING_MIN_INFRA_USD,
        SELF_HOSTING_MAX_INFRA_USD,
        SELF_HOSTING_INFRA_STEP_USD
      );
      hasExplicitParams = true;
    }
  }

  const rawOps = getSingleSearchParam(params, "sh_ops");
  if (rawOps !== null && SELF_HOSTING_UNSIGNED_INT_RE.test(rawOps)) {
    const parsed = Number(rawOps);
    if (Number.isSafeInteger(parsed)) {
      monthlyOpsHours = clampInt(
        parsed,
        monthlyOpsHours,
        SELF_HOSTING_MIN_OPS_HOURS,
        SELF_HOSTING_MAX_OPS_HOURS
      );
      hasExplicitParams = true;
    }
  }

  const rawRate = getSingleSearchParam(params, "sh_rate");
  if (rawRate !== null && SELF_HOSTING_UNSIGNED_INT_RE.test(rawRate)) {
    const parsed = Number(rawRate);
    if (Number.isSafeInteger(parsed)) {
      hourlyOpsRateUsd = clampSteppedInt(
        parsed,
        hourlyOpsRateUsd,
        SELF_HOSTING_MIN_HOURLY_RATE_USD,
        SELF_HOSTING_MAX_HOURLY_RATE_USD,
        SELF_HOSTING_HOURLY_RATE_STEP_USD
      );
      hasExplicitParams = true;
    }
  }

  const rawChecks = getSingleSearchParam(params, "sh_checks");
  if (
    rawChecks !== null &&
    rawChecks.length > 0 &&
    rawChecks.length <= MAX_SELF_HOSTING_CHECKS_LENGTH &&
    !SELF_HOSTING_CONTROL_CHAR_RE.test(rawChecks)
  ) {
    const segments = rawChecks.split(",");
    if (segments.length <= MAX_SELF_HOSTING_CHECKS_TOKENS) {
      const validIds: string[] = [];
      for (const token of segments) {
        if (
          SELF_HOSTING_CHECK_ID_RE.test(token) &&
          ALLOWED_CHECKLIST_ITEM_IDS.has(token)
        ) {
          validIds.push(token);
        }
      }
      const sanitized = sanitizeChecklistIds(validIds);
      if (sanitized.length > 0) {
        completedChecklistIds = sanitized;
        hasExplicitParams = true;
      }
    }
  }

  const normalizedState: SelfHostingPlannerState = Object.freeze({
    domains,
    mailboxes,
    monthlyInfraUsd,
    monthlyOpsHours,
    hourlyOpsRateUsd,
    completedChecklistIds,
  });

  return freezeParsedSelfHostingParams(normalizedState, hasExplicitParams);
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/self-hosting#self-hosting-readiness-planner`,
 * omitting default values cleanly so shared links stay short, readable, and
 * strictly within the allowlisted ASCII charset.
 */
export function buildSelfHostingPlannerShareUrl(
  input: SelfHostingPlannerInput = {}
): string {
  const state = normalizeSelfHostingState(input);
  const matchedPresetId = matchSelfHostingPreset(state);
  const queryParts: string[] = [];

  if (matchedPresetId !== null) {
    if (matchedPresetId !== SELF_HOSTING_PRESETS[0].id) {
      queryParts.push(`sh_preset=${matchedPresetId}`);
    }
  } else {
    if (state.domains !== DEFAULT_SELF_HOSTING_STATE.domains) {
      queryParts.push(`sh_domains=${state.domains}`);
    }
    if (state.mailboxes !== DEFAULT_SELF_HOSTING_STATE.mailboxes) {
      queryParts.push(`sh_mailboxes=${state.mailboxes}`);
    }
    if (state.monthlyInfraUsd !== DEFAULT_SELF_HOSTING_STATE.monthlyInfraUsd) {
      queryParts.push(`sh_infra=${state.monthlyInfraUsd}`);
    }
    if (state.monthlyOpsHours !== DEFAULT_SELF_HOSTING_STATE.monthlyOpsHours) {
      queryParts.push(`sh_ops=${state.monthlyOpsHours}`);
    }
    if (
      state.hourlyOpsRateUsd !== DEFAULT_SELF_HOSTING_STATE.hourlyOpsRateUsd
    ) {
      queryParts.push(`sh_rate=${state.hourlyOpsRateUsd}`);
    }
  }

  if (state.completedChecklistIds.length > 0) {
    const safeChecks = state.completedChecklistIds.filter(
      (id) =>
        SELF_HOSTING_CHECK_ID_RE.test(id) && ALLOWED_CHECKLIST_ITEM_IDS.has(id)
    );
    if (safeChecks.length > 0) {
      queryParts.push(`sh_checks=${safeChecks.join(",")}`);
    }
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${SELF_HOSTING_SHARE_ORIGIN}${SELF_HOSTING_CANONICAL_PATH}${queryString}#${SELF_HOSTING_PLANNER_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown Deployment Checklist Exporter               */
/* -------------------------------------------------------------------------- */

/**
 * Generates a deterministic, `.env.example`-safe Markdown deployment checklist.
 * - Zero free-text user input, zero PII, zero timestamps, zero real secrets.
 * - Strictly unquoted `KEY=<placeholder>` assignments (`gitleaks`-clean).
 * - Always reconstructs the canonical reopen URL strictly from normalized state
 *   (ignoring any untrusted `_shareUrl` argument) so arbitrary link injection
 *   and PII echo are impossible.
 * - Prototype-safe iteration over fixed constant arrays only.
 */
export function formatSelfHostingChecklistMarkdown(
  input: SelfHostingPlannerInput = {},
  _shareUrl?: string
): string {
  void _shareUrl;
  const evaluation = evaluateSelfHostingPlan(input);
  const { state } = evaluation;
  const safeShareUrl = buildSelfHostingPlannerShareUrl(state);

  const checkedMap: Record<string, true> = Object.create(null);
  for (const id of state.completedChecklistIds) {
    if (ALLOWED_CHECKLIST_ITEM_IDS.has(id)) {
      checkedMap[id] = true;
    }
  }

  const presetLabel = evaluation.matchedPresetId
    ? (getSelfHostingPreset(evaluation.matchedPresetId)?.label ?? "Custom")
    : "Custom operator profile";

  const lines: string[] = [
    "# HustleMail Self-Hosting Deployment Checklist",
    "",
    "> Generated locally in browser (zero PII, zero secret values). Replace every `<placeholder>` in your secret manager — never commit live secrets to git.",
    "",
    "## 1. Topology & Illustrative Estimate Summary",
    "",
    `- Profile: ${presetLabel}`,
    `- Workload: ${state.domains} custom ${state.domains === 1 ? "domain" : "domains"}, ${state.mailboxes} ${state.mailboxes === 1 ? "mailbox" : "mailboxes"}`,
    `- Pre-flight checklist: ${evaluation.completedCount}/${evaluation.totalChecklistItems} ready (${evaluation.readinessPercent}%)`,
    `- Illustrative self-host estimate (user inputs, not guaranteed savings): ${formatSelfHostingUsd(evaluation.selfHostInfraMonthlyUsd)}/mo infra + ${state.monthlyOpsHours} hrs/mo x ${formatSelfHostingUsd(state.hourlyOpsRateUsd)}/hr = ${formatSelfHostingUsd(evaluation.selfHostTotalMonthlyUsd)}/mo (${evaluation.selfHostAnnualOpsHours} ops hrs/yr)`,
    `- Verified HustleMail tiers: Free Forever ${formatSelfHostingUsd(SELF_HOSTING_FREE_MONTHLY_USD)}/mo (BYO keys, unlimited domains) | Pro ${formatSelfHostingUsd(SELF_HOSTING_PRO_MONTHLY_USD)}/mo (${SELF_HOSTING_PRO_INCLUDED_DOMAINS} managed domain, unlimited mailboxes) | Managed ${formatSelfHostingUsd(SELF_HOSTING_MANAGED_PER_DOMAIN_MONTHLY_USD)}/domain/mo (${formatSelfHostingUsd(evaluation.managedMonthlyUsd)}/mo for ${state.domains} ${state.domains === 1 ? "domain" : "domains"})`,
    `- Reopen this exact scenario: ${safeShareUrl}`,
    "",
    "## 2. Shipped Architecture Truth Note",
    "",
    "- Shipped workspace components: `apps/web` (Next.js), `convex/` (real-time DB + HTTP routes `/webhooks/resend`, `/attachments/download`, `/attachments/pending`), `packages/config` (`@hustlemail/config`), and `packages/cli` (`@hustlemail/cli`).",
    "- Shipped inbound path: Resend Inbound -> Convex `POST https://<your-deployment>.convex.site/webhooks/resend` (fail-closed Svix HMAC).",
    "- Not shipped in `packages/` today: `packages/smtp`, `Dockerfile`, `docker-compose.yml`, and `/api/inbound`. Direct port-25 TCP SMTP ingress (requires persistent VM/static IP/PTR, never serverless HTTP) and IMAP proxy are roadmap items.",
    "",
    "## 3. Verified Pre-Flight Checklist",
    "",
  ];

  for (const item of SELF_HOSTING_CHECKLIST_ITEMS) {
    const done = Object.prototype.hasOwnProperty.call(checkedMap, item.id);
    lines.push(`- [${done ? "x" : " "}] **[${item.layerLabel}]** ${item.title}`);
  }

  lines.push(
    "",
    "## 4. Web App Environment Variables (`apps/web` — Vercel or Node/Bun)",
    "",
    "```dotenv"
  );

  for (const entry of SELF_HOSTING_WEB_ENV_VARS) {
    if (entry.includeInEnvTemplate) {
      lines.push(`${entry.name}=${entry.placeholder}`);
    }
  }

  lines.push(
    "# Optional override (auto-derived from NEXT_PUBLIC_CONVEX_URL; must end in .convex.site on non-localhost):",
    "# CONVEX_SITE_URL=https://<your-deployment>.convex.site",
    "# Keep ALLOW_TEST_BILLING_SEND unset in production.",
    "```",
    "",
    "## 5. Convex Backend Environment Variables (`bunx convex env set`)",
    "",
    "```dotenv"
  );

  for (const entry of SELF_HOSTING_CONVEX_ENV_VARS) {
    if (entry.includeInEnvTemplate) {
      lines.push(`${entry.name}=${entry.placeholder}`);
    }
  }

  lines.push(
    "# Optional zero-downtime DKIM master-key rollover (Convex-only, never in Vercel):",
    "# DKIM_ENCRYPTION_KEY_PREVIOUS=<previous-256-bit-key>",
    "# Optional extra reserved platform domains (comma-separated):",
    "# RESERVED_PLATFORM_DOMAINS=example.net,ops.example.org",
    "```",
    "",
    "## 6. Post-Deploy Verification Commands",
    "",
    "```bash",
    "bun run config:validate",
    "bunx convex deploy",
    "curl -I https://<your-web-host>/",
    "curl -I https://<your-web-host>/pricing",
    "```"
  );

  return lines.join("\n");
}
