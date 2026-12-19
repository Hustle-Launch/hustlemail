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
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export const ILLUSTRATIVE_DOMAIN = "example.com" as const;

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
