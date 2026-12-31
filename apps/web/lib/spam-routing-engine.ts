/**
 * Pure, zero-import simulation engine, RFC-2606 scenario allowlists, and mirrored
 * schema/runtime helpers for `/docs/spam-and-routing#simulator`.
 *
 * Security & Isolation invariants:
 * - ZERO imports of any kind (safe under both Vercel Root Directory `apps/web` and
 *   root `tests/convex.test.js` live parity execution without path-alias resolution).
 * - Cross-tested 1:1 against `packages/config/src/index.ts` in `apps/web/acquisition.test.js`
 *   and live against `convex/lib/{rules,attachments,limits,labels,pro_gate,inbound,domains}.ts`
 *   in `tests/convex.test.js`.
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals, ZERO free-text PII.
 * - Prototype-key-safe `ReadonlyMap`/`ReadonlySet` and `Object.prototype.hasOwnProperty.call`
 *   lookups; exact 31-line `mail.config.ts` output and `<= 120`-char summaries across all 540
 *   states for `0.0px` CLS.
 * @module lib/spam-routing-engine
 */

/* -------------------------------------------------------------------------- */
/*  Canonical Share URL Constants (Single Source of Truth)                    */
/* -------------------------------------------------------------------------- */

export const SPAM_ROUTING_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const SPAM_ROUTING_CANONICAL_PATH = "/docs/spam-and-routing" as const;
export const SPAM_ROUTING_SIMULATOR_ANCHOR_ID = "simulator" as const;
export const MAX_SPAM_ROUTING_SEARCH_LENGTH = 512 as const;
export const MAX_SPAM_ROUTING_TOKEN_LENGTH = 48 as const;

export const SIMULATOR_DOMAIN = "example.com" as const;

/* -------------------------------------------------------------------------- */
/*  Canonical Mirrored Pricing Constants (1:1 Tested Against pricing-tiers)   */
/* -------------------------------------------------------------------------- */

export const SPAM_ROUTING_FREE_MONTHLY_USD = 0 as const;
export const SPAM_ROUTING_PRO_MONTHLY_USD = 8 as const;
export const SPAM_ROUTING_PRO_INCLUDED_DOMAINS = 1 as const;
export const SPAM_ROUTING_MANAGED_PER_DOMAIN_MONTHLY_USD = 80 as const;
export const SPAM_ROUTING_OUTBOUND_DELIVERY_NOTE_SHORT =
  "Pro tier outbound is routed through Resend's shared IP infrastructure. Need additional managed domains or dedicated IP warming (roadmap)? Email support@hustlelaunch.com." as const;

export const DEFAULT_SPAM_MODEL =
  "meta-llama/llama-3.2-3b-instruct:free" as const;
export const DEFAULT_SPAM_THRESHOLD = 0.7 as const;
export const DEFAULT_CONFIG_MAX_ATTACHMENT_SIZE = "10mb" as const;
export const DEFAULT_BOUNCE_MESSAGE =
  "Attachments over 10mb are bounced; share a link instead." as const;

/* -------------------------------------------------------------------------- */
/*  Mirrored Verified Runtime Constants (1:1 cross-tested against convex/lib) */
/* -------------------------------------------------------------------------- */

export const RUNTIME_MAX_DOMAIN_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export const RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES = 5 * 1024 * 1024;
export const RUNTIME_TOTAL_ATTACHMENT_CAP_BYTES = 10 * 1024 * 1024;
export const RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS = 10 as const;
export const RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED = 25 as const;
export const RUNTIME_MAX_OUTBOUND_ATTACHMENTS = 10 as const;
export const RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX = 25 as const;
export const RUNTIME_MAX_WEBHOOK_RECIPIENTS = 50 as const;
export const RUNTIME_MAX_WEBHOOK_DOMAINS = 10 as const;

export const RUNTIME_MAX_RULES_PER_MAILBOX = 25 as const;
export const RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE = 25 as const;
export const RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE = 10 as const;
export const RUNTIME_MAX_RULE_NAME_CHARS = 80 as const;
export const RUNTIME_MAX_RULE_CONDITION_CHARS = 200 as const;

export const RUNTIME_MAX_LABELS_PER_MAILBOX = 50 as const;
export const RUNTIME_MAX_LABELS_PER_MESSAGE = 20 as const;
export const RUNTIME_MAX_LABEL_NAME_CHARS = 40 as const;
export const RUNTIME_MAX_BULK_MESSAGE_BATCH = 15 as const;
export const RUNTIME_PRO_GATE_TTL_MINUTES = 5 as const;

export const RUNTIME_LABEL_COLORS = Object.freeze([
  "indigo",
  "blue",
  "emerald",
  "amber",
  "rose",
  "purple",
  "cyan",
  "zinc",
] as const);

export const RUNTIME_ALLOWED_SKIPPED_REASONS = Object.freeze([
  "exceeds_size_limit",
  "attachment_limit",
  "disallowed_type",
  "empty_file",
  "download_failed",
  "expired",
] as const);

export const RUNTIME_PRO_GATE_ACTIONS = Object.freeze([
  "labels:create",
  "labels:rename",
  "labels:apply",
  "labels:bulkApply",
  "rules:create",
  "rules:update",
  "rules:reorder",
  "domains:resendSync",
  "domains:testEmail",
] as const);

export const RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS = Object.freeze([
  "rules:disable",
  "rules:remove",
  "labels:remove",
  "labels:removeFromMessage",
  "labels:bulkRemoveFromMessages",
] as const);

/* -------------------------------------------------------------------------- */
/*  Closed RFC-2606 Scenarios & Policy Selector Allowlists                    */
/* -------------------------------------------------------------------------- */

export const SIMULATOR_SCENARIO_IDS = Object.freeze([
  "vip-invoice",
  "cold-outreach",
  "catchall-digest",
  "noreply-reply",
  "partner-false-positive",
] as const);

export type SimulatorScenarioId = (typeof SIMULATOR_SCENARIO_IDS)[number];

export interface SimulatorAttachmentFixture {
  readonly filename: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly sizeLabel: string;
}

export interface SimulatorScenarioDefinition {
  readonly id: SimulatorScenarioId;
  readonly shortLabel: string;
  readonly tabSublabel: string;
  readonly fromName: string;
  readonly fromAddress: string;
  readonly toLocalPart: string;
  readonly toAddress: string;
  readonly subject: string;
  readonly syntheticSpamScore: number;
  readonly attachment: SimulatorAttachmentFixture | null;
}

export const SIMULATOR_SCENARIOS: readonly SimulatorScenarioDefinition[] =
  Object.freeze([
    Object.freeze({
      id: "vip-invoice" as const,
      shortLabel: "VIP Invoice",
      tabSublabel: "14 MB PDF · support@",
      fromName: "Acme Billing",
      fromAddress: "billing@partner.example.org",
      toLocalPart: "support",
      toAddress: "support@example.com",
      subject: "Q4 Enterprise Invoice #4082 (PDF attached)",
      syntheticSpamScore: 0.12,
      attachment: Object.freeze({
        filename: "invoice-4082.pdf",
        contentType: "application/pdf",
        sizeBytes: 14 * 1024 * 1024,
        sizeLabel: "14 MB",
      }),
    }),
    Object.freeze({
      id: "cold-outreach" as const,
      shortLabel: "Cold Outreach",
      tabSublabel: "Score 0.64 · sales@",
      fromName: "Growth Desk",
      fromAddress: "offers@promo.example.net",
      toLocalPart: "sales",
      toAddress: "sales@example.com",
      subject: "Quick 15-min call to scale your pipeline?",
      syntheticSpamScore: 0.64,
      attachment: null,
    }),
    Object.freeze({
      id: "catchall-digest" as const,
      shortLabel: "Catch-All Digest",
      tabSublabel: "2 MB PDF · unmatched@",
      fromName: "Weekly Digest",
      fromAddress: "news@digest.example.org",
      toLocalPart: "updates-2026",
      toAddress: "updates-2026@example.com",
      subject: "Weekly Infrastructure Digest — Issue 48",
      syntheticSpamScore: 0.28,
      attachment: Object.freeze({
        filename: "summary.pdf",
        contentType: "application/pdf",
        sizeBytes: 2 * 1024 * 1024,
        sizeLabel: "2 MB",
      }),
    }),
    Object.freeze({
      id: "noreply-reply" as const,
      shortLabel: "No-Reply Reply",
      tabSublabel: "noreply@ convention",
      fromName: "Customer Desk",
      fromAddress: "customer@client.example.net",
      toLocalPart: "noreply",
      toAddress: "noreply@example.com",
      subject: "Re: Password reset confirmation",
      syntheticSpamScore: 0.18,
      attachment: null,
    }),
    Object.freeze({
      id: "partner-false-positive" as const,
      shortLabel: "Urgent Alert",
      tabSublabel: "Score 0.78 · 6 MB PDF",
      fromName: "Security Alerts",
      fromAddress: "alerts@monitor.example.org",
      toLocalPart: "ops",
      toAddress: "ops@example.com",
      subject: "URGENT: Automated certificate renewal action required",
      syntheticSpamScore: 0.78,
      attachment: Object.freeze({
        filename: "cert-report.pdf",
        contentType: "application/pdf",
        sizeBytes: 6 * 1024 * 1024,
        sizeLabel: "6 MB",
      }),
    }),
  ]);

const SCENARIO_MAP: ReadonlyMap<string, SimulatorScenarioDefinition> = new Map(
  SIMULATOR_SCENARIOS.map((s) => [s.id, s])
);

export function getSimulatorScenario(
  id: unknown
): SimulatorScenarioDefinition | undefined {
  if (typeof id !== "string") return undefined;
  return SCENARIO_MAP.get(id);
}

export function normalizeSimulatorScenarioId(
  input: unknown
): SimulatorScenarioId {
  if (typeof input === "string" && SCENARIO_MAP.has(input)) {
    return input as SimulatorScenarioId;
  }
  return "vip-invoice";
}

export const SIMULATOR_SPAM_MODE_IDS = Object.freeze([
  "strict",
  "default",
  "relaxed",
  "off",
] as const);

export type SimulatorSpamModeId = (typeof SIMULATOR_SPAM_MODE_IDS)[number];

export interface SimulatorSpamModeOption {
  readonly id: SimulatorSpamModeId;
  readonly label: string;
  readonly valueLabel: string;
  readonly provider: "openrouter" | "none";
  readonly threshold: number;
}

export const SIMULATOR_SPAM_MODE_OPTIONS: readonly SimulatorSpamModeOption[] =
  Object.freeze([
    Object.freeze({
      id: "strict" as const,
      label: "Strict",
      valueLabel: "0.55",
      provider: "openrouter" as const,
      threshold: 0.55,
    }),
    Object.freeze({
      id: "default" as const,
      label: "Default",
      valueLabel: "0.70",
      provider: "openrouter" as const,
      threshold: 0.7,
    }),
    Object.freeze({
      id: "relaxed" as const,
      label: "Relaxed",
      valueLabel: "0.85",
      provider: "openrouter" as const,
      threshold: 0.85,
    }),
    Object.freeze({
      id: "off" as const,
      label: "AI Off",
      valueLabel: "none",
      provider: "none" as const,
      threshold: 0.7,
    }),
  ]);

const SPAM_MODE_MAP: ReadonlyMap<string, SimulatorSpamModeOption> = new Map(
  SIMULATOR_SPAM_MODE_OPTIONS.map((opt) => [opt.id, opt])
);

export function getSimulatorSpamMode(
  id: unknown
): SimulatorSpamModeOption | undefined {
  if (typeof id !== "string") return undefined;
  return SPAM_MODE_MAP.get(id);
}

export function normalizeSimulatorSpamMode(
  input: unknown
): SimulatorSpamModeId {
  if (typeof input === "string" && SPAM_MODE_MAP.has(input)) {
    return input as SimulatorSpamModeId;
  }
  return "default";
}

export const SIMULATOR_LIST_OVERRIDES = Object.freeze([
  "default",
  "allowlist",
  "blocklist",
] as const);

export type SimulatorListOverride = (typeof SIMULATOR_LIST_OVERRIDES)[number];

export interface SimulatorListOverrideOption {
  readonly id: SimulatorListOverride;
  readonly label: string;
}

export const SIMULATOR_LIST_OVERRIDE_OPTIONS: readonly SimulatorListOverrideOption[] =
  Object.freeze([
    Object.freeze({ id: "default" as const, label: "None" }),
    Object.freeze({ id: "allowlist" as const, label: "Allowlist" }),
    Object.freeze({ id: "blocklist" as const, label: "Blocklist" }),
  ]);

const LIST_OVERRIDE_SET: ReadonlySet<string> = new Set(SIMULATOR_LIST_OVERRIDES);

export function normalizeSimulatorListOverride(
  input: unknown
): SimulatorListOverride {
  if (typeof input === "string" && LIST_OVERRIDE_SET.has(input)) {
    return input as SimulatorListOverride;
  }
  return "default";
}

export const SIMULATOR_LARGE_FILE_STRATEGIES = Object.freeze([
  "bounce",
  "store",
  "byo",
] as const);

export type SimulatorLargeFileStrategy =
  (typeof SIMULATOR_LARGE_FILE_STRATEGIES)[number];

export interface SimulatorStrategyOption {
  readonly id: SimulatorLargeFileStrategy;
  readonly label: string;
}

export const SIMULATOR_LARGE_FILE_STRATEGY_OPTIONS: readonly SimulatorStrategyOption[] =
  Object.freeze([
    Object.freeze({ id: "bounce" as const, label: "Bounce" }),
    Object.freeze({ id: "store" as const, label: "Store" }),
    Object.freeze({ id: "byo" as const, label: "BYO" }),
  ]);

const LARGE_FILE_STRATEGY_SET: ReadonlySet<string> = new Set(
  SIMULATOR_LARGE_FILE_STRATEGIES
);

export function normalizeSimulatorLargeFileStrategy(
  input: unknown
): SimulatorLargeFileStrategy {
  if (typeof input === "string" && LARGE_FILE_STRATEGY_SET.has(input)) {
    return input as SimulatorLargeFileStrategy;
  }
  return "bounce";
}

export const SIMULATOR_STORAGE_PROVIDERS = Object.freeze([
  "convex",
  "s3",
  "uploadthing",
] as const);

export type SimulatorStorageProvider =
  (typeof SIMULATOR_STORAGE_PROVIDERS)[number];

export interface SimulatorStorageOption {
  readonly id: SimulatorStorageProvider;
  readonly label: string;
}

export const SIMULATOR_STORAGE_PROVIDER_OPTIONS: readonly SimulatorStorageOption[] =
  Object.freeze([
    Object.freeze({ id: "convex" as const, label: "Convex" }),
    Object.freeze({ id: "s3" as const, label: "S3" }),
    Object.freeze({ id: "uploadthing" as const, label: "Uploadthing" }),
  ]);

const STORAGE_PROVIDER_SET: ReadonlySet<string> = new Set(
  SIMULATOR_STORAGE_PROVIDERS
);

export function normalizeSimulatorStorageProvider(
  input: unknown
): SimulatorStorageProvider {
  if (typeof input === "string" && STORAGE_PROVIDER_SET.has(input)) {
    return input as SimulatorStorageProvider;
  }
  return "convex";
}

export interface SimulatorSelection {
  readonly scenarioId: SimulatorScenarioId;
  readonly spamMode: SimulatorSpamModeId;
  readonly listOverride: SimulatorListOverride;
  readonly largeFileStrategy: SimulatorLargeFileStrategy;
  readonly storageProvider: SimulatorStorageProvider;
}

export const DEFAULT_SIMULATOR_SELECTION: SimulatorSelection = Object.freeze({
  scenarioId: "vip-invoice" as const,
  spamMode: "default" as const,
  listOverride: "default" as const,
  largeFileStrategy: "bounce" as const,
  storageProvider: "convex" as const,
});

function hasOwnSimProp(
  obj: Record<string, unknown>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Prototype-safe, fail-closed selection normalizer shared across all simulator
 * helpers (`buildSimulatorMailConfigObject`, `formatSimulatorMailConfigTs`,
 * `evaluateSimulatorTrace`, `buildSpamRoutingShareUrl`, and
 * `formatSpamRoutingMarkdown`).
 */
export function normalizeSimulatorSelection(
  rawInput?: Partial<Record<keyof SimulatorSelection, unknown>> | null
): SimulatorSelection {
  const safe: Record<string, unknown> =
    rawInput !== null &&
    typeof rawInput === "object" &&
    !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  return Object.freeze({
    scenarioId: hasOwnSimProp(safe, "scenarioId")
      ? normalizeSimulatorScenarioId(safe.scenarioId)
      : DEFAULT_SIMULATOR_SELECTION.scenarioId,
    spamMode: hasOwnSimProp(safe, "spamMode")
      ? normalizeSimulatorSpamMode(safe.spamMode)
      : DEFAULT_SIMULATOR_SELECTION.spamMode,
    listOverride: hasOwnSimProp(safe, "listOverride")
      ? normalizeSimulatorListOverride(safe.listOverride)
      : DEFAULT_SIMULATOR_SELECTION.listOverride,
    largeFileStrategy: hasOwnSimProp(safe, "largeFileStrategy")
      ? normalizeSimulatorLargeFileStrategy(safe.largeFileStrategy)
      : DEFAULT_SIMULATOR_SELECTION.largeFileStrategy,
    storageProvider: hasOwnSimProp(safe, "storageProvider")
      ? normalizeSimulatorStorageProvider(safe.storageProvider)
      : DEFAULT_SIMULATOR_SELECTION.storageProvider,
  });
}

/* -------------------------------------------------------------------------- */
/*  Pure Mirrored Helpers (`@hustlemail/config` & `convex/lib/*` 1:1 Parity)  */
/* -------------------------------------------------------------------------- */

export function normalizeUnitInterval(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

/**
 * Mirrors `packages/config/src/index.ts#parseSize` 1:1.
 */
export function parseConfigSizeBytes(size: string | number): number {
  if (typeof size === "number") {
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Invalid size: ${String(size)}`);
    }
    return Object.is(size, -0) ? 0 : size;
  }
  const match = size.match(/^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb|tb)?$/i);
  if (!match) throw new Error(`Invalid size: ${size}`);
  const value = parseFloat(match[1]);
  const unit = (match[2] || "b").toLowerCase();
  const multipliers: Record<string, number> = {
    b: 1,
    kb: 1024,
    mb: 1024 * 1024,
    gb: 1024 * 1024 * 1024,
    tb: 1024 * 1024 * 1024 * 1024,
  };
  return Math.floor(value * multipliers[unit]);
}

/**
 * Mirrors `convex/lib/attachments.ts#clampEffectiveSingleAttachmentMax` 1:1.
 */
export function clampRuntimeSingleAttachmentBytes(
  domainMaxBytes?: number | null
): number {
  if (
    typeof domainMaxBytes === "number" &&
    Number.isFinite(domainMaxBytes) &&
    domainMaxBytes >= 1
  ) {
    return Math.min(
      RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES,
      Math.floor(domainMaxBytes)
    );
  }
  return RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES;
}

/**
 * Mirrors `packages/config/src/index.ts#getRouteRecipients` 1:1 with strict
 * `Object.prototype.hasOwnProperty.call` prototype-key defense and exact `""` vs `[]` parity.
 */
export function resolveSimulatorRouteRecipients(
  routes: Readonly<Record<string, string | readonly string[]>> | undefined,
  mailbox: string
): string[] {
  if (!routes) return [mailbox];

  const hasExact = Object.prototype.hasOwnProperty.call(routes, mailbox);
  const route = hasExact ? routes[mailbox] : undefined;
  if (!route) {
    const hasWildcard = Object.prototype.hasOwnProperty.call(routes, "*");
    const catchAll = hasWildcard ? routes["*"] : undefined;
    if (catchAll) {
      return Array.isArray(catchAll) ? [...catchAll] : [catchAll as string];
    }
    return [mailbox];
  }

  return Array.isArray(route) ? [...route] : [route as string];
}

export interface SimulatorRuleCandidateMessage {
  readonly from: { readonly name?: string; readonly address: string };
  readonly to: readonly { readonly name?: string; readonly address: string }[];
  readonly cc?: readonly { readonly name?: string; readonly address: string }[];
  readonly subject: string;
  readonly hasAttachment: boolean;
}

export interface SimulatorInboxRule {
  readonly _id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly priority: number;
  readonly matchMode: "all" | "any";
  readonly conditions: {
    readonly fromContains?: string;
    readonly toContains?: string;
    readonly subjectContains?: string;
    readonly hasAttachment?: boolean;
  };
  readonly actions: {
    readonly applyLabelId?: string;
    readonly archive?: boolean;
    readonly markRead?: boolean;
    readonly star?: boolean;
  };
  readonly stopProcessing?: boolean;
}

export interface SimulatorRuleEvaluationResult {
  readonly matchedRuleIds: string[];
  readonly appliedLabelIds: string[];
  readonly isArchived: boolean;
  readonly isRead: boolean;
  readonly isStarred: boolean;
}

/**
 * Mirrors `convex/lib/rules.ts#matchesInboxRule` 1:1:
 * - Pure case-insensitive substring matching (zero RegExp -> zero ReDoS).
 * - `fromContains` checks `from.address` ONLY (never display name).
 * - `toContains` checks each `to[]` and `cc[]` address individually.
 * - Returns `false` if disabled or 0 active conditions (prevents vacuous match).
 */
export function matchesSimulatorInboxRule(
  message: SimulatorRuleCandidateMessage,
  rule: Pick<SimulatorInboxRule, "enabled" | "matchMode" | "conditions">
): boolean {
  if (!rule.enabled) return false;

  const checks: boolean[] = [];

  const fromNeedle = rule.conditions.fromContains?.trim().toLowerCase();
  if (fromNeedle) {
    const fromAddr = (message.from?.address ?? "").trim().toLowerCase();
    checks.push(fromAddr.includes(fromNeedle));
  }

  const toNeedle = rule.conditions.toContains?.trim().toLowerCase();
  if (toNeedle) {
    const recipients = [...(message.to ?? []), ...(message.cc ?? [])];
    const matched = recipients.some((r) =>
      (r?.address ?? "").trim().toLowerCase().includes(toNeedle)
    );
    checks.push(matched);
  }

  const subjectNeedle = rule.conditions.subjectContains?.trim().toLowerCase();
  if (subjectNeedle) {
    const subjectLower = (message.subject ?? "").toLowerCase();
    checks.push(subjectLower.includes(subjectNeedle));
  }

  if (typeof rule.conditions.hasAttachment === "boolean") {
    checks.push(Boolean(message.hasAttachment) === rule.conditions.hasAttachment);
  }

  if (checks.length === 0) return false;

  return rule.matchMode === "any" ? checks.some(Boolean) : checks.every(Boolean);
}

/**
 * Mirrors `convex/lib/rules.ts#evaluateInboxRules` 1:1 over pre-ordered rules
 * (`priority asc, createdAt asc`), capped at 25 rules and 10 unique labels.
 */
export function evaluateSimulatorInboxRules(
  message: SimulatorRuleCandidateMessage,
  rules: readonly SimulatorInboxRule[]
): SimulatorRuleEvaluationResult {
  const matchedRuleIds: string[] = [];
  const labelSet = new Set<string>();
  const appliedLabelIds: string[] = [];
  let isArchived = false;
  let isRead = false;
  let isStarred = false;

  const bounded = rules.slice(0, RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE);

  for (const rule of bounded) {
    if (!matchesSimulatorInboxRule(message, rule)) continue;

    matchedRuleIds.push(rule._id);

    const candidateLabel = rule.actions.applyLabelId;
    if (
      candidateLabel &&
      !labelSet.has(candidateLabel) &&
      appliedLabelIds.length < RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE
    ) {
      labelSet.add(candidateLabel);
      appliedLabelIds.push(candidateLabel);
    }

    if (rule.actions.archive === true) isArchived = true;
    if (rule.actions.markRead === true) isRead = true;
    if (rule.actions.star === true) isStarred = true;

    if (rule.stopProcessing === true) {
      break;
    }
  }

  return {
    matchedRuleIds,
    appliedLabelIds,
    isArchived,
    isRead,
    isStarred,
  };
}

/**
 * Ordered Pro mailbox ruleset evaluated strictly server-side in Convex on `!isSpam`
 * messages (separate from `mail.config.ts`). Cross-tested against `convex/lib/rules.ts`.
 */
export const SIMULATOR_PRO_RULES: readonly SimulatorInboxRule[] = Object.freeze([
  Object.freeze({
    _id: "rule_vip_billing",
    name: "VIP Billing Invoices",
    enabled: true,
    priority: 0,
    matchMode: "all" as const,
    conditions: Object.freeze({
      fromContains: "@partner.example.org",
      hasAttachment: true,
    }),
    actions: Object.freeze({
      applyLabelId: "Billing",
      star: true,
    }),
    stopProcessing: true,
  }),
  Object.freeze({
    _id: "rule_ops_alerts",
    name: "Ops Security Alerts",
    enabled: true,
    priority: 1,
    matchMode: "all" as const,
    conditions: Object.freeze({
      fromContains: "alerts@monitor.example.org",
      subjectContains: "urgent",
    }),
    actions: Object.freeze({
      applyLabelId: "Urgent",
      star: true,
    }),
    stopProcessing: true,
  }),
  Object.freeze({
    _id: "rule_sales_leads",
    name: "Inbound Sales Leads",
    enabled: true,
    priority: 2,
    matchMode: "any" as const,
    conditions: Object.freeze({
      toContains: "sales@example.com",
    }),
    actions: Object.freeze({
      applyLabelId: "Sales",
    }),
    stopProcessing: false,
  }),
  Object.freeze({
    _id: "rule_digest_archive",
    name: "Auto-Archive Digests",
    enabled: true,
    priority: 3,
    matchMode: "all" as const,
    conditions: Object.freeze({
      subjectContains: "digest",
    }),
    actions: Object.freeze({
      applyLabelId: "Newsletters",
      archive: true,
      markRead: true,
    }),
    stopProcessing: false,
  }),
]);

const SIMULATOR_RULE_BY_ID: ReadonlyMap<string, SimulatorInboxRule> = new Map(
  SIMULATOR_PRO_RULES.map((r) => [r._id, r])
);

/* -------------------------------------------------------------------------- */
/*  Config Object Builder, Exact 31-Line TS Generator & 4-Step Trace Engine   */
/* -------------------------------------------------------------------------- */

export interface SimulatorMailConfigObject {
  readonly domain: string;
  readonly boxes: readonly (
    | string
    | {
        readonly name: string;
        readonly type: "personal" | "shared" | "alias";
        readonly forwardTo?: readonly string[];
      }
  )[];
  readonly routes: Readonly<Record<string, readonly string[]>>;
  readonly spam: {
    readonly provider: "openrouter" | "none";
    readonly model: string;
    readonly threshold: number;
    readonly allowlist: readonly string[];
    readonly blocklist: readonly string[];
  };
  readonly attachments: {
    readonly maxSize: string;
    readonly largeFileStrategy: "bounce" | "store" | "byo";
    readonly storageProvider: "convex" | "s3" | "uploadthing";
    readonly bounceMessage?: string;
  };
  readonly outbound: {
    readonly provider: "resend";
  };
  readonly catchAll: string;
}

const SIMULATOR_BASE_BOXES: SimulatorMailConfigObject["boxes"] = Object.freeze([
  "founder",
  Object.freeze({ name: "support", type: "shared" as const }),
  Object.freeze({ name: "sales", type: "shared" as const }),
  Object.freeze({ name: "ops", type: "shared" as const }),
  Object.freeze({ name: "triage", type: "shared" as const }),
  Object.freeze({
    name: "hello",
    type: "alias" as const,
    forwardTo: Object.freeze(["founder@example.com"]),
  }),
]);

const SIMULATOR_BASE_ROUTES: Readonly<Record<string, readonly string[]>> =
  Object.freeze({
    support: Object.freeze(["susan", "sarah", "laura"]),
    sales: Object.freeze(["sales", "founder"]),
    ops: Object.freeze(["ops"]),
    noreply: Object.freeze(["bounce"]),
    "*": Object.freeze(["triage"]),
  });

/**
 * Builds a complete `MailConfig` (`z.output` type for `defineMailConfig`) validated
 * 1:1 against `@hustlemail/config` `MailConfigSchema` across all 540 states.
 */
export function buildSimulatorMailConfigObject(
  input?: Partial<Record<keyof SimulatorSelection, unknown>> | null
): SimulatorMailConfigObject {
  const sel = normalizeSimulatorSelection(input);
  const scenario = getSimulatorScenario(sel.scenarioId) ?? SIMULATOR_SCENARIOS[0];
  const spamOpt =
    getSimulatorSpamMode(sel.spamMode) ?? SIMULATOR_SPAM_MODE_OPTIONS[1];

  const allowlist =
    sel.listOverride === "allowlist" ? [scenario.fromAddress] : [];
  const blocklist =
    sel.listOverride === "blocklist" ? [scenario.fromAddress] : [];

  return {
    domain: SIMULATOR_DOMAIN,
    boxes: SIMULATOR_BASE_BOXES,
    routes: SIMULATOR_BASE_ROUTES,
    spam: {
      provider: spamOpt.provider,
      model: DEFAULT_SPAM_MODEL,
      threshold: normalizeUnitInterval(spamOpt.threshold, DEFAULT_SPAM_THRESHOLD),
      allowlist,
      blocklist,
    },
    attachments: {
      maxSize: DEFAULT_CONFIG_MAX_ATTACHMENT_SIZE,
      largeFileStrategy: sel.largeFileStrategy,
      storageProvider: sel.storageProvider,
      ...(sel.largeFileStrategy === "bounce"
        ? { bounceMessage: DEFAULT_BOUNCE_MESSAGE }
        : {}),
    },
    outbound: {
      provider: "resend",
    },
    catchAll: "triage",
  };
}

export const SIMULATOR_SNIPPET_LINE_COUNT = 31 as const;

/**
 * Emits an exact 31-line `mail.config.ts` snippet across all 540 simulator states
 * (`0.0px` CLS). Every string literal is `JSON.stringify`-escaped, all required
 * `defineMailConfig` (`z.output`) fields are present, and zero secrets or non-schema
 * keys (`apiKey`, `auth`, `rules`) appear anywhere.
 */
export function formatSimulatorMailConfigTs(
  input?: Partial<Record<keyof SimulatorSelection, unknown>> | null
): string {
  const cfg = buildSimulatorMailConfigObject(input);
  const bounceLine = cfg.attachments.bounceMessage
    ? `    bounceMessage: ${JSON.stringify(cfg.attachments.bounceMessage)},`
    : `    // bounceMessage applies only when largeFileStrategy is "bounce"`;

  return [
    `import { defineMailConfig } from "@hustlemail/config";`,
    ``,
    `export default defineMailConfig({`,
    `  domain: ${JSON.stringify(cfg.domain)},`,
    `  boxes: [`,
    `    "founder",`,
    `    { name: "support", type: "shared" },`,
    `    { name: "sales", type: "shared" },`,
    `    { name: "ops", type: "shared" },`,
    `    { name: "triage", type: "shared" },`,
    `    { name: "hello", type: "alias", forwardTo: ["founder@example.com"] },`,
    `  ],`,
    `  routes: {`,
    `    support: ["susan", "sarah", "laura"],`,
    `    sales: ["sales", "founder"],`,
    `    ops: ["ops"],`,
    `    noreply: ["bounce"],`,
    `    ${JSON.stringify("*")}: ["triage"],`,
    `  },`,
    `  spam: {`,
    `    provider: ${JSON.stringify(cfg.spam.provider)}, model: ${JSON.stringify(cfg.spam.model)}, threshold: ${cfg.spam.threshold},`,
    `    allowlist: ${JSON.stringify(cfg.spam.allowlist)},`,
    `    blocklist: ${JSON.stringify(cfg.spam.blocklist)},`,
    `  },`,
    `  attachments: {`,
    `    maxSize: ${JSON.stringify(cfg.attachments.maxSize)}, largeFileStrategy: ${JSON.stringify(cfg.attachments.largeFileStrategy)}, storageProvider: ${JSON.stringify(cfg.attachments.storageProvider)},`,
    bounceLine,
    `  },`,
    `  outbound: { provider: "resend" },`,
    `  catchAll: ${JSON.stringify(cfg.catchAll)},`,
    `});`,
  ].join("\n");
}

export type TraceTone = "ok" | "info" | "warning" | "danger" | "neutral";

export interface SimulatorTraceStep {
  readonly id: "spam" | "routing" | "attachments" | "rules";
  readonly stepTitle: string;
  readonly badge: string;
  readonly tone: TraceTone;
  readonly summary: string;
}

export interface SimulatorEvaluationTrace {
  readonly selection: SimulatorSelection;
  readonly scenario: SimulatorScenarioDefinition;
  readonly configObject: SimulatorMailConfigObject;
  readonly isSpam: boolean;
  readonly isDeclarativeBounceRoute: boolean;
  readonly resolvedRecipients: readonly string[];
  readonly ruleEvaluation: SimulatorRuleEvaluationResult;
  readonly steps: readonly [
    SimulatorTraceStep,
    SimulatorTraceStep,
    SimulatorTraceStep,
    SimulatorTraceStep,
  ];
}

export function evaluateSimulatorTrace(
  input?: Partial<Record<keyof SimulatorSelection, unknown>> | null
): SimulatorEvaluationTrace {
  const selection = normalizeSimulatorSelection(input);
  const scenario =
    getSimulatorScenario(selection.scenarioId) ?? SIMULATOR_SCENARIOS[0];
  const configObject = buildSimulatorMailConfigObject(selection);

  const score = normalizeUnitInterval(scenario.syntheticSpamScore, 0);
  const threshold = normalizeUnitInterval(
    configObject.spam.threshold,
    DEFAULT_SPAM_THRESHOLD
  );
  const scoreStr = score.toFixed(2);
  const threshStr = threshold.toFixed(2);

  // Stage 1: Declarative allowlist -> blocklist -> OpenRouter AI threshold precedence
  const isAllowlisted = configObject.spam.allowlist.includes(
    scenario.fromAddress
  );
  const isBlocklisted = configObject.spam.blocklist.includes(
    scenario.fromAddress
  );
  const aiEnabled = configObject.spam.provider === "openrouter";

  let isSpam = false;
  let spamStep: SimulatorTraceStep;

  if (isAllowlisted) {
    isSpam = false;
    spamStep = {
      id: "spam",
      stepTitle: "1 · Spam & List Verdict",
      badge: "ALLOWED · LIST BYPASS",
      tone: "ok",
      summary: `Sender matched mail.config.ts allowlist; bypasses AI score (${scoreStr}) and delivers clean.`,
    };
  } else if (isBlocklisted) {
    isSpam = true;
    spamStep = {
      id: "spam",
      stepTitle: "1 · Spam & List Verdict",
      badge: "SPAM · BLOCKLIST",
      tone: "danger",
      summary: `Sender matched mail.config.ts blocklist (${aiEnabled ? `overrides ${scoreStr}` : "AI off"}); quarantined as spam.`,
    };
  } else if (!aiEnabled) {
    isSpam = false;
    spamStep = {
      id: "spam",
      stepTitle: "1 · Spam & List Verdict",
      badge: "CLEAN · AI DISABLED",
      tone: "info",
      summary: `spam.provider is "none"; OpenRouter skipped (${scoreStr} not scored). Live Convex checks upstream isSpam.`,
    };
  } else if (score >= threshold) {
    isSpam = true;
    spamStep = {
      id: "spam",
      stepTitle: "1 · Spam & List Verdict",
      badge: "SPAM · AI QUARANTINE",
      tone: "danger",
      summary: `OpenRouter score ${scoreStr} >= threshold ${threshStr}; quarantined as spam (skips Pro inbox rules).`,
    };
  } else {
    isSpam = false;
    spamStep = {
      id: "spam",
      stepTitle: "1 · Spam & List Verdict",
      badge: "CLEAN · PASSED AI",
      tone: "ok",
      summary: `OpenRouter score ${scoreStr} < threshold ${threshStr}; cleared for mailbox delivery and Pro rules.`,
    };
  }

  // Stage 2: Declarative getRouteRecipients() vs Live Convex inbound resolution
  const resolvedRecipients = resolveSimulatorRouteRecipients(
    configObject.routes,
    scenario.toLocalPart
  );
  const isDeclarativeBounceRoute =
    scenario.toLocalPart === "noreply" &&
    resolvedRecipients.length === 1 &&
    resolvedRecipients[0] === "bounce";

  let routingStep: SimulatorTraceStep;
  if (isDeclarativeBounceRoute) {
    routingStep = {
      id: "routing",
      stepTitle: "2 · Route & Box Target",
      badge: "DECLARATIVE BOUNCE",
      tone: "warning",
      summary: `getRouteRecipients() -> ["bounce"] convention; live Convex drops unmatched noreply as no_matching_mailbox.`,
    };
  } else if (
    !Object.prototype.hasOwnProperty.call(
      configObject.routes,
      scenario.toLocalPart
    )
  ) {
    routingStep = {
      id: "routing",
      stepTitle: "2 · Route & Box Target",
      badge: "CATCH-ALL · TRIAGE",
      tone: "info",
      summary: `Unlisted address matched routes["*"] -> ["triage"]; live Convex falls back to domains.config.catchAllMailbox.`,
    };
  } else if (resolvedRecipients.length > 1) {
    routingStep = {
      id: "routing",
      stepTitle: "2 · Route & Box Target",
      badge: `EXACT ROUTE · ${resolvedRecipients.length} BOXES`,
      tone: "ok",
      summary: `Exact route ${scenario.toLocalPart} -> ${JSON.stringify(resolvedRecipients)}; live Convex delivers via exact box or 1-hop alias.`,
    };
  } else {
    routingStep = {
      id: "routing",
      stepTitle: "2 · Route & Box Target",
      badge: `SHARED BOX · ${resolvedRecipients[0].toUpperCase()}`,
      tone: "ok",
      summary: `Exact route ${scenario.toLocalPart} -> ${JSON.stringify(resolvedRecipients)} shared box; writable for Web Mail, labels, and Pro rules.`,
    };
  }

  // Stage 3: Attachment policy across all 3 size zones (<= 5 MB, 5-10 MB, > 10 MB)
  const configMaxBytes = parseConfigSizeBytes(configObject.attachments.maxSize);
  const runtimeSingleCap = clampRuntimeSingleAttachmentBytes(configMaxBytes);
  const strategy = configObject.attachments.largeFileStrategy;
  const provider = configObject.attachments.storageProvider;
  const att = scenario.attachment;

  let attachmentStep: SimulatorTraceStep;
  if (!att) {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "NO ATTACHMENTS",
      tone: "neutral",
      summary: `No files attached. Config cap is 10mb (${strategy}/${provider}); live Convex clamps 5 MB/file & 10 MB total.`,
    };
  } else if (att.sizeBytes <= runtimeSingleCap) {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "STORED · <= 5 MB",
      tone: "ok",
      summary: `${att.sizeLabel} fits 10mb config (${provider}) & live Convex 5 MB/file cap; stored privately with sandbox headers.`,
    };
  } else if (att.sizeBytes <= configMaxBytes) {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "CONFIG OK · 5 MB CLAMP",
      tone: "warning",
      summary: `${att.sizeLabel} fits 10mb config (${provider}), but live Convex clamps >5 MB blobs (exceeds_size_limit metadata).`,
    };
  } else if (strategy === "bounce") {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "CONFIG BOUNCE · CLAMPED",
      tone: "danger",
      summary: `${att.sizeLabel} > 10mb triggers declarative bounce; live Convex skips blob (exceeds_size_limit) & keeps metadata.`,
    };
  } else if (strategy === "store") {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "CONFIG STORE · CLAMPED",
      tone: "warning",
      summary: `${att.sizeLabel} > 10mb uses declarative store (${provider}); live Convex clamps <=5 MB (exceeds_size_limit metadata).`,
    };
  } else {
    attachmentStep = {
      id: "attachments",
      stepTitle: "3 · Attachment Policy",
      badge: "CONFIG BYO · CLAMPED",
      tone: "warning",
      summary: `${att.sizeLabel} > 10mb uses declarative BYO (${provider}); live Convex clamps <=5 MB (exceeds_size_limit metadata).`,
    };
  }

  // Stage 4: Server-side Convex Pro inbox rules (!isSpam gate, hasAttachment counts metadata-only files)
  const emptyRuleResult: SimulatorRuleEvaluationResult = {
    matchedRuleIds: [],
    appliedLabelIds: [],
    isArchived: false,
    isRead: false,
    isStarred: false,
  };

  let ruleEvaluation: SimulatorRuleEvaluationResult = emptyRuleResult;
  let rulesStep: SimulatorTraceStep;

  if (isSpam) {
    rulesStep = {
      id: "rules",
      stepTitle: "4 · Pro Rules & Inbox",
      badge: "RULES SKIPPED · SPAM",
      tone: "danger",
      summary: `Filed to Spam folder. Convex Pro inbox rules run strictly on !isSpam messages (archive & spam are exclusive).`,
    };
  } else if (isDeclarativeBounceRoute) {
    rulesStep = {
      id: "rules",
      stepTitle: "4 · Pro Rules & Inbox",
      badge: "NO MAILBOX · NO RULES",
      tone: "warning",
      summary: `No writable mailbox delivered (declarative bounce / Convex no_matching_mailbox); Pro inbox rules do not run.`,
    };
  } else {
    ruleEvaluation = evaluateSimulatorInboxRules(
      {
        from: { name: scenario.fromName, address: scenario.fromAddress },
        to: [{ address: scenario.toAddress }],
        subject: scenario.subject,
        hasAttachment: scenario.attachment !== null,
      },
      SIMULATOR_PRO_RULES
    );

    if (ruleEvaluation.matchedRuleIds.length === 0) {
      rulesStep = {
        id: "rules",
        stepTitle: "4 · Pro Rules & Inbox",
        badge: "INBOX · NO RULE MATCH",
        tone: "neutral",
        summary: `No enabled Pro inbox rule matched; delivered unread to Inbox without automated labels or archive flags.`,
      };
    } else {
      const firstRule = SIMULATOR_RULE_BY_ID.get(
        ruleEvaluation.matchedRuleIds[0]
      );
      const actions: string[] = [];
      if (ruleEvaluation.appliedLabelIds.length > 0) {
        actions.push(`Label: ${ruleEvaluation.appliedLabelIds.join(", ")}`);
      }
      if (ruleEvaluation.isStarred) actions.push("Star");
      if (ruleEvaluation.isArchived) actions.push("Archive");
      if (ruleEvaluation.isRead) actions.push("Mark Read");
      if (firstRule?.stopProcessing) actions.push("stopProcessing");

      const destination = ruleEvaluation.isArchived ? "Archive" : "Inbox";
      const badge = ruleEvaluation.isArchived
        ? "RULE MATCH · ARCHIVED"
        : "RULE MATCH · LABELED";

      rulesStep = {
        id: "rules",
        stepTitle: "4 · Pro Rules & Inbox",
        badge,
        tone: "ok",
        summary: `Matched "${firstRule?.name ?? "Rule"}" (${actions.join(", ")}). Delivered to ${destination}.`,
      };
    }
  }

  return {
    selection,
    scenario,
    configObject,
    isSpam,
    isDeclarativeBounceRoute,
    resolvedRecipients,
    ruleEvaluation,
    steps: [spamStep, routingStep, attachmentStep, rulesStep],
  };
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const SR_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "sr_scenario",
  "sr_spam",
  "sr_list",
  "sr_strategy",
  "sr_storage",
] as const);

const SR_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SR_TOKEN_RE = /^[a-z0-9-]{1,48}$/;

export interface ParsedSpamRoutingParams extends SimulatorSelection {
  readonly hasExplicitParams: boolean;
}

function getSingleSpamRoutingSearchParam(
  params: URLSearchParams,
  key: string
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  if (
    val.length === 0 ||
    val.length > MAX_SPAM_ROUTING_TOKEN_LENGTH ||
    SR_CONTROL_CHAR_RE.test(val) ||
    !SR_TOKEN_RE.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedSpamRoutingParams(
  selection: SimulatorSelection,
  hasExplicitParams: boolean
): ParsedSpamRoutingParams {
  return Object.freeze({
    scenarioId: selection.scenarioId,
    spamMode: selection.spamMode,
    listOverride: selection.listOverride,
    largeFileStrategy: selection.largeFileStrategy,
    storageProvider: selection.storageProvider,
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/spam-and-routing`
 * simulator query parameters (`sr_scenario`, `sr_spam`, `sr_list`,
 * `sr_strategy`, `sr_storage`). Rejects overlong strings, raw or decoded
 * control chars, `#`, double-leading-`?` smuggling, prototype keys, arbitrary
 * sender/subject/header strings, and HPP duplicate keys on any allowlisted
 * `sr_*` parameter — failing closed silently with zero arbitrary string echo.
 */
export function parseSpamRoutingSearchParams(
  search: string
): ParsedSpamRoutingParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_SPAM_ROUTING_SEARCH_LENGTH ||
    SR_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedSpamRoutingParams(DEFAULT_SIMULATOR_SELECTION, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedSpamRoutingParams(DEFAULT_SIMULATOR_SELECTION, false);
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection: any duplicated or
  // control-char-smuggled allowlisted key fails closed to defaults
  for (const key of SR_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (values.length > 1 || values.some((v) => SR_CONTROL_CHAR_RE.test(v))) {
      return freezeParsedSpamRoutingParams(DEFAULT_SIMULATOR_SELECTION, false);
    }
  }

  let scenarioId: SimulatorScenarioId = DEFAULT_SIMULATOR_SELECTION.scenarioId;
  let spamMode: SimulatorSpamModeId = DEFAULT_SIMULATOR_SELECTION.spamMode;
  let listOverride: SimulatorListOverride =
    DEFAULT_SIMULATOR_SELECTION.listOverride;
  let largeFileStrategy: SimulatorLargeFileStrategy =
    DEFAULT_SIMULATOR_SELECTION.largeFileStrategy;
  let storageProvider: SimulatorStorageProvider =
    DEFAULT_SIMULATOR_SELECTION.storageProvider;
  let hasExplicitParams = false;

  const rawScenario = getSingleSpamRoutingSearchParam(params, "sr_scenario");
  if (rawScenario !== null && SCENARIO_MAP.has(rawScenario)) {
    scenarioId = rawScenario as SimulatorScenarioId;
    hasExplicitParams = true;
  }

  const rawSpam = getSingleSpamRoutingSearchParam(params, "sr_spam");
  if (rawSpam !== null && SPAM_MODE_MAP.has(rawSpam)) {
    spamMode = rawSpam as SimulatorSpamModeId;
    hasExplicitParams = true;
  }

  const rawList = getSingleSpamRoutingSearchParam(params, "sr_list");
  if (rawList !== null && LIST_OVERRIDE_SET.has(rawList)) {
    listOverride = rawList as SimulatorListOverride;
    hasExplicitParams = true;
  }

  const rawStrategy = getSingleSpamRoutingSearchParam(params, "sr_strategy");
  if (rawStrategy !== null && LARGE_FILE_STRATEGY_SET.has(rawStrategy)) {
    largeFileStrategy = rawStrategy as SimulatorLargeFileStrategy;
    hasExplicitParams = true;
  }

  const rawStorage = getSingleSpamRoutingSearchParam(params, "sr_storage");
  if (rawStorage !== null && STORAGE_PROVIDER_SET.has(rawStorage)) {
    storageProvider = rawStorage as SimulatorStorageProvider;
    hasExplicitParams = true;
  }

  return freezeParsedSpamRoutingParams(
    Object.freeze({
      scenarioId,
      spamMode,
      listOverride,
      largeFileStrategy,
      storageProvider,
    }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/spam-and-routing#simulator`, omitting
 * default values so shared links stay compact and strictly allowlisted.
 */
export function buildSpamRoutingShareUrl(
  rawInput?: Partial<Record<keyof SimulatorSelection, unknown>> | null
): string {
  const normalized = normalizeSimulatorSelection(rawInput);

  const queryParts: string[] = [];
  if (normalized.scenarioId !== DEFAULT_SIMULATOR_SELECTION.scenarioId) {
    queryParts.push(`sr_scenario=${normalized.scenarioId}`);
  }
  if (normalized.spamMode !== DEFAULT_SIMULATOR_SELECTION.spamMode) {
    queryParts.push(`sr_spam=${normalized.spamMode}`);
  }
  if (normalized.listOverride !== DEFAULT_SIMULATOR_SELECTION.listOverride) {
    queryParts.push(`sr_list=${normalized.listOverride}`);
  }
  if (
    normalized.largeFileStrategy !==
    DEFAULT_SIMULATOR_SELECTION.largeFileStrategy
  ) {
    queryParts.push(`sr_strategy=${normalized.largeFileStrategy}`);
  }
  if (
    normalized.storageProvider !== DEFAULT_SIMULATOR_SELECTION.storageProvider
  ) {
    queryParts.push(`sr_storage=${normalized.storageProvider}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${SPAM_ROUTING_SHARE_ORIGIN}${SPAM_ROUTING_CANONICAL_PATH}${queryString}#${SPAM_ROUTING_SIMULATOR_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown Simulation Trace Exporter                   */
/* -------------------------------------------------------------------------- */

/**
 * Generates a deterministic, zero-PII, RFC-2606 Markdown trace & config spec
 * for the active `/docs/spam-and-routing#simulator` state:
 * - Always normalizes inputs via `normalizeSimulatorSelection` (fail-closed on
 *   `null`, primitives, arrays, inherited prototype properties, and unknown keys).
 * - Always ignores untrusted `_shareUrl` and reconstructs the bare canonical
 *   reopen URL deterministically via `buildSpamRoutingShareUrl(normalized)`.
 * - Reuses `evaluateSimulatorTrace(normalized)` and `formatSimulatorMailConfigTs(normalized)`
 *   verbatim inside a single fenced `ts` block (exact 2 triple-backtick delimiters).
 * - Uses mirrored pricing constants 1:1 parity-tested against `lib/pricing-tiers.ts`
 *   while preserving this engine's zero-import invariant.
 */
export function formatSpamRoutingMarkdown(
  selection?: Partial<Record<keyof SimulatorSelection, unknown>> | null,
  _shareUrl?: string
): string {
  void _shareUrl;
  const normalized = normalizeSimulatorSelection(selection);
  const trace = evaluateSimulatorTrace(normalized);
  const tsSnippet = formatSimulatorMailConfigTs(normalized);
  const safeShareUrl = buildSpamRoutingShareUrl(normalized);

  const spamOpt =
    getSimulatorSpamMode(normalized.spamMode) ?? SIMULATOR_SPAM_MODE_OPTIONS[1];
  const listOpt =
    SIMULATOR_LIST_OVERRIDE_OPTIONS.find(
      (opt) => opt.id === normalized.listOverride
    ) ?? SIMULATOR_LIST_OVERRIDE_OPTIONS[0];
  const strategyOpt =
    SIMULATOR_LARGE_FILE_STRATEGY_OPTIONS.find(
      (opt) => opt.id === normalized.largeFileStrategy
    ) ?? SIMULATOR_LARGE_FILE_STRATEGY_OPTIONS[0];
  const storageOpt =
    SIMULATOR_STORAGE_PROVIDER_OPTIONS.find(
      (opt) => opt.id === normalized.storageProvider
    ) ?? SIMULATOR_STORAGE_PROVIDER_OPTIONS[0];

  const attachmentSummary = trace.scenario.attachment
    ? `\`${trace.scenario.attachment.filename}\` (${trace.scenario.attachment.sizeLabel}, \`${trace.scenario.attachment.contentType}\`)`
    : "None (0 KB)";

  const resolvedRecipientsSummary = trace.resolvedRecipients
    .map((recipient) => `\`${recipient}\``)
    .join(", ");

  const spamModeSummary =
    spamOpt.provider === "none"
      ? `${spamOpt.label} (\`${normalized.spamMode}\` · \`provider: "none"\`, threshold \`${spamOpt.threshold.toFixed(2)}\` kept schema-valid)`
      : `${spamOpt.label} (\`${normalized.spamMode}\` · \`provider: "${spamOpt.provider}"\`, model \`${DEFAULT_SPAM_MODEL}\`, threshold \`${spamOpt.threshold.toFixed(2)}\`)`;

  const listOverrideSummary =
    normalized.listOverride === "default"
      ? `${listOpt.label} (\`default\`)`
      : `${listOpt.label} (\`${normalized.listOverride}\` targeting \`${trace.scenario.fromAddress}\`)`;

  const stepTableLines = trace.steps.map(
    (step) => `| ${step.stepTitle} | \`${step.badge}\` | ${step.summary} |`
  );

  const matchedRuleNames = trace.ruleEvaluation.matchedRuleIds
    .map((id) => SIMULATOR_RULE_BY_ID.get(id)?.name ?? id)
    .join(", ");

  const ruleSummaryLine = trace.isSpam
    ? "- **Pro Inbox Rules Outcome:** Skipped (message quarantined as spam; Convex Pro rules run strictly on `!isSpam` messages)."
    : trace.isDeclarativeBounceRoute
      ? "- **Pro Inbox Rules Outcome:** Skipped (declarative `noreply` bounce / no writable mailbox delivered)."
      : trace.ruleEvaluation.matchedRuleIds.length === 0
        ? "- **Pro Inbox Rules Outcome:** No enabled Pro rule matched; delivered unread to Inbox."
        : `- **Pro Inbox Rules Outcome:** Matched ${matchedRuleNames} (labels: ${
            trace.ruleEvaluation.appliedLabelIds.length > 0
              ? trace.ruleEvaluation.appliedLabelIds
                  .map((label) => `\`${label}\``)
                  .join(", ")
              : "none"
          }; archived: \`${trace.ruleEvaluation.isArchived}\`; read: \`${trace.ruleEvaluation.isRead}\`; starred: \`${trace.ruleEvaluation.isStarred}\`).`;

  return [
    `# HustleMail Spam, Routing & Pro Inbox Rules Trace (\`${SIMULATOR_DOMAIN}\`)`,
    "",
    `> Generated locally in browser on synthetic RFC-2606 addresses (\`${SIMULATOR_DOMAIN}\`, \`example.org\`, \`example.net\`; zero PII, zero secret tokens). Provide \`RESEND_API_KEY\` and \`OPENROUTER_API_KEY\` via environment variables—never commit secrets to git.`,
    "",
    "## Simulation Configuration",
    `- **Scenario:** ${trace.scenario.shortLabel} (\`${trace.scenario.id}\` · ${trace.scenario.tabSublabel})`,
    `- **Envelope:** From \`${trace.scenario.fromAddress}\` -> To \`${trace.scenario.toAddress}\` · Subject: ${trace.scenario.subject}`,
    `- **Attachment:** ${attachmentSummary}`,
    `- **Synthetic AI Spam Score:** \`${trace.scenario.syntheticSpamScore.toFixed(2)}\` / \`1.00\``,
    `- **Spam Mode:** ${spamModeSummary}`,
    `- **Sender List Override:** ${listOverrideSummary}`,
    `- **Large-File Strategy:** ${strategyOpt.label} (\`${normalized.largeFileStrategy}\`, \`maxSize: "${DEFAULT_CONFIG_MAX_ATTACHMENT_SIZE}"\`)`,
    `- **Attachment Storage Provider:** ${storageOpt.label} (\`${normalized.storageProvider}\`)`,
    `- **Resolved Route Recipients (\`getRouteRecipients\`):** ${resolvedRecipientsSummary}${trace.isDeclarativeBounceRoute ? " (declarative bounce convention)" : ""}`,
    `- **Spam Verdict:** ${trace.isSpam ? "Quarantined as Spam (`isSpam: true`)" : "Clean (`isSpam: false`)"}`,
    `- **Reopen in Simulator:** ${safeShareUrl}`,
    "",
    "## 4-Step Pipeline Evaluation Trace",
    "| Stage | Verdict | Detail |",
    "| --- | --- | --- |",
    ...stepTableLines,
    "",
    ruleSummaryLine,
    "",
    `## Generated \`mail.config.ts\` (\`${SIMULATOR_DOMAIN}\`)`,
    "```ts",
    tsSnippet,
    "```",
    "",
    "## Published HustleMail Pricing Tiers",
    "| Tier | Published Price | Scope |",
    "| --- | --- | --- |",
    `| Free Forever | $${SPAM_ROUTING_FREE_MONTHLY_USD}/mo — forever | Bring your own API keys — unlimited domains, mailboxes, routes & rules |`,
    `| Pro | $${SPAM_ROUTING_PRO_MONTHLY_USD}/month | Managed infrastructure (${SPAM_ROUTING_PRO_INCLUDED_DOMAINS} managed domain) — unlimited mailboxes, routes & rules |`,
    `| Managed | $${SPAM_ROUTING_MANAGED_PER_DOMAIN_MONTHLY_USD}/domain/month | White glove service — migration & DNS assistance, 1TB bandwidth/mo |`,
    `| Self-Hosted | Free (OSS) | Run it yourself — full MIT repository |`,
    "",
    `> ${SPAM_ROUTING_OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    "## Local Validation & Runtime Notes",
    "- Validate `mail.config.ts` locally with `bun run config:validate`.",
    `- Live Convex attachment runtime clamps stored blobs to \`5 MB\`/file and \`10 MB\` total (up to ${RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS} stored of ${RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED} scanned); oversized files remain metadata-only (\`exceeds_size_limit\`).`,
    `- Hosted Pro inbox rules (up to ${RUNTIME_MAX_RULES_PER_MAILBOX} rules and ${RUNTIME_MAX_LABELS_PER_MAILBOX} custom labels per writable mailbox) use zero-ReDoS substring checks behind a ${RUNTIME_PRO_GATE_TTL_MINUTES}-minute HMAC gate with ${RUNTIME_DOWNGRADE_SAFE_CLEANUP_MUTATIONS.length} downgrade-safe cleanup mutations.`,
    "- Shipped today: Resend Inbound webhooks (`POST /webhooks/resend`) + real-time Convex Web Mail. Phase 2 roadmap: standalone port-25 SMTP (`packages/smtp`), desktop IMAP proxy, and Managed dedicated IP warming.",
  ].join("\n");
}
