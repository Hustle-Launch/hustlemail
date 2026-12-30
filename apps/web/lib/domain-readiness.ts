/**
 * Pure, self-contained data and helpers for the client-only Custom Domain & DNS
 * Readiness Pre-Flight Checklist widget (`components/marketing/domain-readiness-checklist.tsx`).
 *
 * Security, Isolation & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, or `../../packages/*` runtime imports
 *   (safe under Vercel Root Directory `apps/web`).
 * - ZERO network calls, ZERO PII capture, strictly RFC 2606 `"example.com"` only.
 * - ZERO secret-like placeholder tokens (`re_*`, `sk_*`, etc.; `apiKey` omitted cleanly).
 * - All 3 modes expose an exact equal count of 5 checklist steps and equal-line (27-line)
 *   `mail.config.ts` snippets matching `@hustlemail/config`'s `MailConfig` (`z.output`) schema.
 * - `ReadonlyMap` / `Map.get` lookups reject prototype keys (`__proto__`, `constructor`, `toString`).
 * @module lib/domain-readiness
 */

import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

export const ILLUSTRATIVE_DOMAIN = "example.com" as const;
export const READINESS_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const READINESS_CANONICAL_PATH = "/demo" as const;
export const READINESS_ANCHOR_ID = "dns-checklist" as const;
export const MAX_READINESS_SEARCH_LENGTH = 512 as const;
export const MAX_READINESS_TOKEN_LENGTH = 96 as const;

export const SETUP_MODES = Object.freeze([
  "pro",
  "byo",
  "self-hosted",
] as const);

export type SetupMode = (typeof SETUP_MODES)[number];

export interface ReadinessStep {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

export interface ReadinessCta {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export interface IllustrativeMailConfigObject {
  readonly domain: typeof ILLUSTRATIVE_DOMAIN;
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
    readonly provider: "openrouter";
    readonly model: "meta-llama/llama-3.2-3b-instruct:free";
    readonly threshold: number;
  };
  readonly attachments: {
    readonly maxSize: "10mb";
    readonly largeFileStrategy: "store" | "bounce" | "byo";
    readonly storageProvider: "convex" | "s3" | "uploadthing";
  };
  readonly outbound: {
    readonly provider: "resend";
  };
}

export interface SetupModeDefinition {
  readonly id: SetupMode;
  readonly label: string;
  readonly badge: string;
  readonly summary: string;
  readonly snippetHeaderComment: string;
  readonly steps: readonly ReadinessStep[];
  readonly mailConfigObject: IllustrativeMailConfigObject;
  readonly primaryCta: ReadinessCta;
  readonly secondaryCta: ReadinessCta;
}

const SHARED_DNS_STEPS: readonly ReadinessStep[] = Object.freeze([
  Object.freeze({
    id: "dns-access",
    title: "DNS provider access ready",
    detail:
      "Confirm edit access in Cloudflare, Namecheap, Vercel DNS, or Route 53.",
  }),
  Object.freeze({
    id: "mx-spf",
    title: "Plan MX and SPF records",
    detail:
      "Prepare MX @ -> mail.example.com (10) and SPF include:_spf.resend.com.",
  }),
  Object.freeze({
    id: "dkim-dmarc",
    title: "Review DKIM and DMARC records",
    detail:
      "Add hustlemail._domainkey TXT (or 255-char split) plus _dmarc policy.",
  }),
]);

function createMailConfigObject(
  largeFileStrategy: "store" | "byo",
  storageProvider: "convex" | "uploadthing" | "s3"
): IllustrativeMailConfigObject {
  return Object.freeze({
    domain: ILLUSTRATIVE_DOMAIN,
    boxes: Object.freeze([
      "founder",
      Object.freeze({ name: "support", type: "shared" as const }),
      Object.freeze({ name: "billing", type: "shared" as const }),
      Object.freeze({
        name: "hello",
        type: "alias" as const,
        forwardTo: Object.freeze(["founder"]),
      }),
    ]),
    routes: Object.freeze({
      support: Object.freeze(["founder", "support"]),
      "*": Object.freeze(["founder"]),
    }),
    spam: Object.freeze({
      provider: "openrouter" as const,
      model: "meta-llama/llama-3.2-3b-instruct:free" as const,
      threshold: 0.7,
    }),
    attachments: Object.freeze({
      maxSize: "10mb" as const,
      largeFileStrategy,
      storageProvider,
    }),
    outbound: Object.freeze({
      provider: "resend" as const,
    }),
  });
}

function freezeMode(def: SetupModeDefinition): SetupModeDefinition {
  Object.freeze(def.steps);
  Object.freeze(def.primaryCta);
  Object.freeze(def.secondaryCta);
  return Object.freeze(def);
}

export const SETUP_MODE_DEFINITIONS: readonly SetupModeDefinition[] =
  Object.freeze([
    freezeMode({
      id: "pro",
      label: "Managed Pro",
      badge: "$8/mo · 1 domain",
      summary:
        "1 managed domain with unlimited mailboxes, managed Convex, SMTP ingress, Web Mail, spam AI, and Resend outbound (shared IP pool).",
      snippetHeaderComment:
        "// Managed Pro ($8/mo) — 1 managed domain, unlimited boxes",
      steps: [
        ...SHARED_DNS_STEPS,
        Object.freeze({
          id: "resend-sync",
          title: "Plan Resend custom-domain sync",
          detail:
            "Sync in Settings #dns-dkim to move from fallback to @example.com From.",
        }),
        Object.freeze({
          id: "test-send",
          title: "List boxes and verify test send",
          detail:
            "Define founder@, support@, billing@ and send a self-only test email.",
        }),
      ],
      mailConfigObject: createMailConfigObject("store", "convex"),
      primaryCta: {
        label: "Start Pro ($8/mo)",
        href: PRO_SIGNUP_HREF,
        external: false,
      },
      secondaryCta: {
        label: "Contact Managed Tier",
        href: MANAGED_CONTACT_HREF,
        external: false,
      },
    }),
    freezeMode({
      id: "byo",
      label: "Free Forever",
      badge: "$0 · BYO keys",
      summary:
        "Unlimited domains, mailboxes, routes, and rules at $0/mo to HustleMail using your own Resend, OpenRouter, Convex, and Uploadthing accounts.",
      snippetHeaderComment:
        "// Free Forever ($0/mo) — BYO Resend, OpenRouter, Convex",
      steps: [
        ...SHARED_DNS_STEPS,
        Object.freeze({
          id: "byo-keys",
          title: "Prepare four BYO provider accounts",
          detail:
            "Have Resend, OpenRouter, Convex, and Uploadthing accounts ready to link.",
        }),
        Object.freeze({
          id: "validate-config",
          title: "Validate mail.config.ts locally",
          detail:
            "Run bun run config:validate to check Zod schemas and SHA-256 hash.",
        }),
      ],
      mailConfigObject: createMailConfigObject("byo", "uploadthing"),
      primaryCta: {
        label: "Start Free Forever",
        href: FREE_SIGNUP_HREF,
        external: false,
      },
      secondaryCta: {
        label: "Upgrade to Pro ($8/mo)",
        href: PRO_SIGNUP_HREF,
        external: false,
      },
    }),
    freezeMode({
      id: "self-hosted",
      label: "Self-Hosted",
      badge: "Free · MIT OSS",
      summary:
        "Clone the MIT repo and operate Convex, persistent Node.js SMTP ingress (Fly.io, VPS, or Docker), and Next.js Web Mail on your own stack.",
      snippetHeaderComment:
        "// Self-Hosted MIT OSS — persistent SMTP + Convex + Next.js",
      steps: [
        ...SHARED_DNS_STEPS,
        Object.freeze({
          id: "smtp-host",
          title: "Provision persistent SMTP host",
          detail:
            "Use Fly.io, VPS, or Docker with port 25 + static IP (not serverless).",
        }),
        Object.freeze({
          id: "deploy-stack",
          title: "Deploy Convex, Web Mail & config",
          detail:
            "Deploy Convex and Next.js, then run bun run config:validate first.",
        }),
      ],
      mailConfigObject: createMailConfigObject("store", "s3"),
      primaryCta: {
        label: "View Source on GitHub",
        href: GITHUB_REPO_URL,
        external: true,
      },
      secondaryCta: {
        label: "Start Pro ($8/mo)",
        href: PRO_SIGNUP_HREF,
        external: false,
      },
    }),
  ]);

const SETUP_MODE_MAP: ReadonlyMap<string, SetupModeDefinition> = new Map(
  SETUP_MODE_DEFINITIONS.map((def) => [def.id, def])
);

export function getSetupModeDefinition(
  mode: string
): SetupModeDefinition | undefined {
  if (typeof mode !== "string") return undefined;
  return SETUP_MODE_MAP.get(mode);
}

export function normalizeSetupMode(mode: unknown): SetupMode {
  if (typeof mode === "string" && SETUP_MODE_MAP.has(mode)) {
    return mode as SetupMode;
  }
  return "pro";
}

/**
 * Formats an exact 27-line illustrative `mail.config.ts` snippet for `example.com`
 * matching `@hustlemail/config`'s `defineMailConfig(config: MailConfig)` schema.
 * Equal line count across all 3 modes guarantees `0px` vertical CLS on mode switch.
 */
export function buildIllustrativeMailConfig(mode: SetupMode): string {
  const def = SETUP_MODE_MAP.get(normalizeSetupMode(mode))!;
  const cfg = def.mailConfigObject;

  return [
    def.snippetHeaderComment,
    `import { defineMailConfig } from "@hustlemail/config";`,
    ``,
    `export default defineMailConfig({`,
    `  domain: "${cfg.domain}",`,
    `  boxes: [`,
    `    "founder",`,
    `    { name: "support", type: "shared" },`,
    `    { name: "billing", type: "shared" },`,
    `    { name: "hello", type: "alias", forwardTo: ["founder"] },`,
    `  ],`,
    `  routes: {`,
    `    support: ["founder", "support"],`,
    `    "*": ["founder"],`,
    `  },`,
    `  spam: {`,
    `    provider: "${cfg.spam.provider}",`,
    `    model: "${cfg.spam.model}",`,
    `    threshold: ${cfg.spam.threshold},`,
    `  },`,
    `  attachments: {`,
    `    maxSize: "${cfg.attachments.maxSize}",`,
    `    largeFileStrategy: "${cfg.attachments.largeFileStrategy}",`,
    `    storageProvider: "${cfg.attachments.storageProvider}",`,
    `  },`,
    `  outbound: { provider: "${cfg.outbound.provider}" },`,
    `});`,
  ].join("\n");
}

export type ChecklistSelectionsByMode = Record<
  SetupMode,
  Readonly<Record<string, boolean>>
>;

export function createInitialChecklistSelections(): ChecklistSelectionsByMode {
  return {
    pro: {},
    byo: {},
    "self-hosted": {},
  };
}

export function toggleChecklistStep(
  selections: ChecklistSelectionsByMode,
  mode: SetupMode,
  stepId: string
): ChecklistSelectionsByMode {
  const def = SETUP_MODE_MAP.get(normalizeSetupMode(mode))!;
  if (!def.steps.some((step) => step.id === stepId)) {
    return selections;
  }
  const currentModeMap = selections[def.id];
  const nextValue = !Boolean(
    Object.prototype.hasOwnProperty.call(currentModeMap, stepId) &&
      currentModeMap[stepId]
  );
  return {
    ...selections,
    [def.id]: {
      ...currentModeMap,
      [stepId]: nextValue,
    },
  };
}

export function resetChecklistMode(
  selections: ChecklistSelectionsByMode,
  mode: SetupMode
): ChecklistSelectionsByMode {
  const safeMode = normalizeSetupMode(mode);
  return {
    ...selections,
    [safeMode]: {},
  };
}

export interface ReadinessProgress {
  readonly completedCount: number;
  readonly totalCount: number;
  readonly percent: number;
  readonly isComplete: boolean;
  readonly statusMessage: string;
}

export function getReadinessProgress(
  mode: SetupMode,
  checkedSteps: Readonly<Record<string, boolean>> | undefined
): ReadinessProgress {
  const def = SETUP_MODE_MAP.get(normalizeSetupMode(mode))!;
  const totalCount = def.steps.length;
  let completedCount = 0;

  if (checkedSteps) {
    for (const step of def.steps) {
      if (
        Object.prototype.hasOwnProperty.call(checkedSteps, step.id) &&
        checkedSteps[step.id] === true
      ) {
        completedCount += 1;
      }
    }
  }

  const percent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const isComplete = completedCount === totalCount && totalCount > 0;

  const statusMessage = isComplete
    ? `${def.label} pre-flight ready (${completedCount}/${totalCount}). Launch now.`
    : `${completedCount} of ${totalCount} pre-flight checks ready for ${def.label}.`;

  return {
    completedCount,
    totalCount,
    percent,
    isComplete,
    statusMessage,
  };
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

export interface DomainReadinessShareState {
  readonly mode: SetupMode;
  readonly checkedStepIds: readonly string[];
}

export interface ParsedDomainReadinessParams extends DomainReadinessShareState {
  readonly hasExplicitParams: boolean;
}

export const DEFAULT_DOMAIN_READINESS_SHARE_STATE: DomainReadinessShareState =
  Object.freeze({
    mode: "pro" as const,
    checkedStepIds: Object.freeze([] as const),
  });

const CHK_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "chk_mode",
  "chk_steps",
] as const);

// Dedicated non-global regexes (never reuse stateful `/g` regexes with `.test()`)
const CHK_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const CHK_MODE_TOKEN_RE = /^[a-z-]{1,32}$/;
const CHK_STEPS_TOKEN_RE = /^[a-z0-9,-]{1,96}$/;

const MODE_STEP_IDS_MAP: ReadonlyMap<SetupMode, readonly string[]> = new Map(
  SETUP_MODE_DEFINITIONS.map((def) => [
    def.id,
    Object.freeze(def.steps.map((step) => step.id)),
  ])
);

const MODE_STEP_SET_MAP: ReadonlyMap<SetupMode, ReadonlySet<string>> = new Map(
  SETUP_MODE_DEFINITIONS.map((def) => [
    def.id,
    new Set(def.steps.map((step) => step.id)),
  ])
);

function hasOwnReadinessProp(
  obj: Record<string, unknown>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function getSingleReadinessParam(
  params: URLSearchParams,
  key: string,
  tokenRe: RegExp
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  if (
    val.length === 0 ||
    val.length > MAX_READINESS_TOKEN_LENGTH ||
    CHK_CONTROL_CHAR_RE.test(val) ||
    !tokenRe.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedReadinessParams(
  mode: SetupMode,
  checkedStepIds: readonly string[],
  hasExplicitParams: boolean
): ParsedDomainReadinessParams {
  return Object.freeze({
    mode,
    checkedStepIds: Object.freeze([...checkedStepIds]),
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/demo#dns-checklist`
 * query parameters (`chk_mode`, `chk_steps`).
 * Rejects overlong strings, raw or decoded control chars, `#`, double-leading-`?`
 * smuggling, HPP duplicate keys on any allowlisted `chk_*` parameter, invalid
 * parent `chk_mode` (preventing partial-confusion cross-mode steps), unknown or
 * cross-mode step IDs, prototype keys, and arbitrary strings — failing closed
 * silently with zero arbitrary string echo. Domain stays strictly frozen at
 * RFC-2606 `"example.com"`.
 */
export function parseDomainReadinessSearchParams(
  search: string
): ParsedDomainReadinessParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_READINESS_SEARCH_LENGTH ||
    CHK_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedReadinessParams(
      DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode,
      DEFAULT_DOMAIN_READINESS_SHARE_STATE.checkedStepIds,
      false
    );
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedReadinessParams(
      DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode,
      DEFAULT_DOMAIN_READINESS_SHARE_STATE.checkedStepIds,
      false
    );
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection on every allowlisted chk_* key
  for (const key of CHK_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (values.length > 1 || values.some((v) => CHK_CONTROL_CHAR_RE.test(v))) {
      return freezeParsedReadinessParams(
        DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode,
        DEFAULT_DOMAIN_READINESS_SHARE_STATE.checkedStepIds,
        false
      );
    }
  }

  let mode: SetupMode = DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode;
  let hasExplicitParams = false;

  // Parent-param gating: an explicit invalid chk_mode fails closed completely
  // so shared steps cannot be silently re-applied onto the default "pro" mode.
  if (params.has("chk_mode")) {
    const rawMode = getSingleReadinessParam(
      params,
      "chk_mode",
      CHK_MODE_TOKEN_RE
    );
    if (rawMode === null || !SETUP_MODE_MAP.has(rawMode)) {
      return freezeParsedReadinessParams(
        DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode,
        DEFAULT_DOMAIN_READINESS_SHARE_STATE.checkedStepIds,
        false
      );
    }
    mode = rawMode as SetupMode;
    hasExplicitParams = true;
  }

  let checkedStepIds: string[] = [];
  const rawSteps = getSingleReadinessParam(
    params,
    "chk_steps",
    CHK_STEPS_TOKEN_RE
  );
  if (rawSteps !== null) {
    const allowedSet = MODE_STEP_SET_MAP.get(mode)!;
    const canonicalOrder = MODE_STEP_IDS_MAP.get(mode)!;
    const parts = rawSteps.split(",");
    if (parts.length >= 1 && parts.length <= canonicalOrder.length) {
      const seen = new Set<string>();
      let allValid = true;
      for (const part of parts) {
        if (part.length === 0 || !allowedSet.has(part) || seen.has(part)) {
          allValid = false;
          break;
        }
        seen.add(part);
      }
      if (allValid) {
        checkedStepIds = canonicalOrder.filter((id) => seen.has(id));
        hasExplicitParams = true;
      }
    }
  }

  return freezeParsedReadinessParams(mode, checkedStepIds, hasExplicitParams);
}

/**
 * Prototype-safe, closed-allowlist state normalizer shared by both
 * `buildDomainReadinessShareUrl` and `formatDomainReadinessMarkdown`.
 * Fails closed on `null`, primitives, arrays, `Object.create(null)`, cross-mode
 * step IDs, and prototype/unknown keys.
 */
export function normalizeDomainReadinessShareState(
  rawInput?: Partial<Record<keyof DomainReadinessShareState, unknown>> | null
): DomainReadinessShareState {
  const safe: Record<string, unknown> =
    rawInput !== null && typeof rawInput === "object" && !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  const mode: SetupMode =
    hasOwnReadinessProp(safe, "mode") &&
    typeof safe.mode === "string" &&
    SETUP_MODE_MAP.has(safe.mode)
      ? (safe.mode as SetupMode)
      : DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode;

  const allowedSet = MODE_STEP_SET_MAP.get(mode)!;
  const canonicalOrder = MODE_STEP_IDS_MAP.get(mode)!;

  let orderedStepIds: string[] = [];
  if (
    hasOwnReadinessProp(safe, "checkedStepIds") &&
    Array.isArray(safe.checkedStepIds)
  ) {
    const validSet = new Set<string>();
    for (const item of safe.checkedStepIds) {
      if (typeof item === "string" && allowedSet.has(item)) {
        validSet.add(item);
      }
    }
    orderedStepIds = canonicalOrder.filter((id) => validSet.has(id));
  }

  return Object.freeze({
    mode,
    checkedStepIds: Object.freeze(orderedStepIds),
  });
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/demo#dns-checklist`, omitting default values
 * so shared links stay compact and strictly bounded to the selected mode's 5 steps.
 */
export function buildDomainReadinessShareUrl(
  rawInput?: Partial<Record<keyof DomainReadinessShareState, unknown>> | null
): string {
  const normalized = normalizeDomainReadinessShareState(rawInput);

  const queryParts: string[] = [];
  if (normalized.mode !== DEFAULT_DOMAIN_READINESS_SHARE_STATE.mode) {
    queryParts.push(`chk_mode=${normalized.mode}`);
  }
  if (normalized.checkedStepIds.length > 0) {
    queryParts.push(`chk_steps=${normalized.checkedStepIds.join(",")}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${READINESS_SHARE_ORIGIN}${READINESS_CANONICAL_PATH}${queryString}#${READINESS_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown Pre-Flight Checklist Exporter               */
/* -------------------------------------------------------------------------- */

/**
 * Generates a deterministic, zero-PII, RFC-2606 (`example.com`) GitHub-flavored
 * Markdown pre-flight checklist for the selected `/demo#dns-checklist` mode:
 * - Always normalizes inputs via `normalizeDomainReadinessShareState` (fail-closed
 *   on `null`, primitives, arrays, prototype keys, and cross-mode step IDs).
 * - Always ignores untrusted `_shareUrl` and reconstructs the bare canonical
 *   reopen URL deterministically via `buildDomainReadinessShareUrl(normalized)`.
 * - Iterates strictly over the mode's frozen 5-item `def.steps` using a `Set` of
 *   normalized step IDs to render GFM `- [x]` / `- [ ]` checkboxes.
 * - Embeds the exact 27-line `buildIllustrativeMailConfig(normalized.mode)` snippet
 *   inside a single fenced `ts` block (2 triple-backtick delimiters).
 * - Derives all published HustleMail tier prices strictly from `lib/pricing-tiers.ts`.
 */
export function formatDomainReadinessMarkdown(
  state?: Partial<Record<keyof DomainReadinessShareState, unknown>> | null,
  _shareUrl?: string
): string {
  void _shareUrl;
  const normalized = normalizeDomainReadinessShareState(state);
  const def = SETUP_MODE_MAP.get(normalized.mode)!;
  const checkedSet = new Set<string>(normalized.checkedStepIds);

  const checkedRecord: Record<string, boolean> = Object.create(null);
  for (const step of def.steps) {
    if (checkedSet.has(step.id)) {
      checkedRecord[step.id] = true;
    }
  }

  const progress = getReadinessProgress(normalized.mode, checkedRecord);
  const snippet = buildIllustrativeMailConfig(normalized.mode);
  const safeShareUrl = buildDomainReadinessShareUrl(normalized);

  const freeTier = getPricingTier("free");
  const proTier = getPricingTier("pro");
  const managedTier = getPricingTier("managed");
  const selfHostedTier = getPricingTier("self-hosted");

  const checklistLines = def.steps.map(
    (step) =>
      `- [${checkedSet.has(step.id) ? "x" : " "}] **${step.title}** — ${step.detail}`
  );

  return [
    `# HustleMail Custom Domain & DNS Pre-Flight Checklist (\`${ILLUSTRATIVE_DOMAIN}\`)`,
    "",
    `> Generated locally in browser on RFC-2606 \`${ILLUSTRATIVE_DOMAIN}\` (zero PII, zero secret tokens). Provide \`RESEND_API_KEY\` via environment variables—never commit secrets to git.`,
    "",
    "## Pre-Flight Summary",
    `- **Deployment Mode:** ${def.label} (\`${def.id}\` · ${def.badge})`,
    `- **Overview:** ${def.summary}`,
    `- **Illustrative Domain:** \`${ILLUSTRATIVE_DOMAIN}\``,
    `- **Progress:** ${progress.completedCount}/${progress.totalCount} ready (${progress.percent}%) — ${progress.statusMessage}`,
    `- **Reopen in DNS Checklist:** ${safeShareUrl}`,
    "",
    `## Pre-Flight Checks (${progress.completedCount}/${progress.totalCount})`,
    ...checklistLines,
    "",
    `## Illustrative \`mail.config.ts\` (\`${ILLUSTRATIVE_DOMAIN}\`)`,
    "```ts",
    snippet,
    "```",
    "",
    "## Published HustleMail Pricing Tiers",
    "| Tier | Published Price | Scope |",
    "| --- | --- | --- |",
    `| ${freeTier.name} | ${freeTier.price}${freeTier.period} | ${freeTier.description} — unlimited domains, mailboxes, routes & rules |`,
    `| ${proTier.name} | ${proTier.price}${proTier.period} | ${proTier.description} — unlimited mailboxes, routes & rules |`,
    `| ${managedTier.name} | ${managedTier.price}${managedTier.period} | ${managedTier.description} — migration & DNS assistance, 1TB bandwidth/mo |`,
    `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) | ${selfHostedTier.description} — full MIT repository |`,
    "",
    `> ${OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    "## Local Validation & Architecture Notes",
    "- Validate your repository config locally with `bun run config:validate`.",
    "- Shipped today: Resend Inbound webhooks (`POST /webhooks/resend`) + real-time Convex Web Mail. Phase 2 roadmap: standalone port-25 SMTP (`packages/smtp`), desktop IMAP proxy, and Managed dedicated IP warming.",
  ].join("\n");
}
