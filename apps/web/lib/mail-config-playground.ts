/**
 * Pure, zero-dependency, client-safe state, validator, route resolver, and TypeScript
 * generator for the interactive `mail.config.ts` Playground embedded on `/docs#playground`.
 *
 * Security, Isolation & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, or `../../packages/*` runtime imports
 *   (safe under Vercel Root Directory `apps/web`).
 * - ZERO network calls, ZERO browser storage, ZERO free-text inputs (zero PII).
 * - Domain is strictly frozen RFC-2606 `"example.com"` (never accepts user domain input).
 * - `validatePlaygroundMailConfig`, `normalizePlaygroundBox`, and
 *   `resolvePlaygroundRouteRecipients` mirror `packages/config/src/index.ts` 1:1 and are
 *   cross-tested directly against `@hustlemail/config` in `apps/web/acquisition.test.js`.
 * - Every `formatPlaygroundMailConfigTs` output stays <= 27 lines with explicit `z.output`
 *   defaulted fields, JSON.stringify-escaped string literals, and zero secret-like tokens.
 * @module lib/mail-config-playground
 */

import {
  FREE_SIGNUP_HREF,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export const PLAYGROUND_DOMAIN = "example.com" as const;
export const DEFAULT_SPAM_MODEL =
  "meta-llama/llama-3.2-3b-instruct:free" as const;

export const PLAYGROUND_PRESET_IDS = Object.freeze([
  "founder-starter",
  "support-ops-team",
  "multi-brand-portfolio",
] as const);

export type PlaygroundPresetId = (typeof PLAYGROUND_PRESET_IDS)[number];

export const PLAYGROUND_BOX_IDS = Object.freeze([
  "founder",
  "support",
  "billing",
  "security",
  "ops",
  "hello",
] as const);

export type PlaygroundBoxId = (typeof PLAYGROUND_BOX_IDS)[number];

export const PLAYGROUND_ROUTE_IDS = Object.freeze([
  "support",
  "billing",
  "security",
] as const);

export type PlaygroundRouteId = (typeof PLAYGROUND_ROUTE_IDS)[number];

export const PLAYGROUND_SPAM_PROVIDERS = Object.freeze([
  "openrouter",
  "none",
] as const);

export type PlaygroundSpamProvider = (typeof PLAYGROUND_SPAM_PROVIDERS)[number];

export const PLAYGROUND_SPAM_THRESHOLDS = Object.freeze([
  0.5,
  0.7,
  0.85,
] as const);

export type PlaygroundSpamThreshold =
  (typeof PLAYGROUND_SPAM_THRESHOLDS)[number];

export const PLAYGROUND_LARGE_FILE_STRATEGIES = Object.freeze([
  "bounce",
  "store",
  "byo",
] as const);

export type PlaygroundLargeFileStrategy =
  (typeof PLAYGROUND_LARGE_FILE_STRATEGIES)[number];

export const PLAYGROUND_STORAGE_PROVIDERS = Object.freeze([
  "convex",
  "s3",
  "uploadthing",
] as const);

export type PlaygroundStorageProvider =
  (typeof PLAYGROUND_STORAGE_PROVIDERS)[number];

export type PlaygroundBoxInput =
  | string
  | {
      readonly name: string;
      readonly displayName?: string;
      readonly type?: "personal" | "shared" | "alias";
      readonly forwardTo?: readonly string[];
    };

export interface PlaygroundNormalizedBox {
  readonly name: string;
  readonly displayName?: string;
  readonly type: "personal" | "shared" | "alias";
  readonly forwardTo?: readonly string[];
}

export interface PlaygroundBoxOption {
  readonly id: PlaygroundBoxId;
  readonly label: string;
  readonly kindLabel: "personal" | "shared" | "alias";
  readonly configEntry: PlaygroundBoxInput;
}

export interface PlaygroundRouteOption {
  readonly id: PlaygroundRouteId;
  readonly label: string;
  readonly preferredRecipients: readonly PlaygroundBoxId[];
}

export interface PlaygroundState {
  readonly presetId: PlaygroundPresetId;
  readonly enabledBoxes: readonly PlaygroundBoxId[];
  readonly enabledRoutes: readonly PlaygroundRouteId[];
  readonly catchAllEnabled: boolean;
  readonly spamProvider: PlaygroundSpamProvider;
  readonly spamThreshold: PlaygroundSpamThreshold;
  readonly largeFileStrategy: PlaygroundLargeFileStrategy;
  readonly storageProvider: PlaygroundStorageProvider;
}

export interface PlaygroundPresetDefinition {
  readonly id: PlaygroundPresetId;
  readonly label: string;
  readonly badge: string;
  readonly summary: string;
  readonly preferredCatchAllTarget: PlaygroundBoxId;
  readonly initialState: PlaygroundState;
}

export interface PlaygroundValidationIssue {
  readonly path: string;
  readonly message: string;
}

export interface ValidatedPlaygroundMailConfig {
  readonly domain: string;
  readonly boxes: readonly PlaygroundBoxInput[];
  readonly mailboxes?: undefined;
  readonly routes?: Readonly<Record<string, string | readonly string[]>>;
  readonly users?: readonly {
    readonly email: string;
    readonly name: string;
    readonly boxes?: readonly string[];
  }[];
  readonly spam?: {
    readonly provider: "openrouter" | "none";
    readonly model: string;
    readonly threshold: number;
    readonly blocklist?: readonly string[];
    readonly allowlist?: readonly string[];
  };
  readonly attachments?: {
    readonly maxSize: string | number;
    readonly largeFileStrategy: "store" | "bounce" | "byo";
    readonly bounceMessage?: string;
    readonly storageProvider: "convex" | "s3" | "uploadthing";
  };
  readonly outbound?: {
    readonly provider: "resend";
    readonly apiKey?: string;
    readonly fromName?: string;
    readonly replyTo?: string;
  };
  readonly catchAll?: string;
}

export type PlaygroundValidationResult =
  | {
      readonly success: true;
      readonly data: ValidatedPlaygroundMailConfig;
      readonly issues: readonly [];
    }
  | {
      readonly success: false;
      readonly data?: undefined;
      readonly issues: readonly PlaygroundValidationIssue[];
    };

export interface PlaygroundCta {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const PLAYGROUND_CTAS: readonly PlaygroundCta[] = Object.freeze([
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
    label: "DNS Pre-Flight Checklist",
    href: "/demo#dns-checklist",
    external: false,
  }),
]);

export const PLAYGROUND_BOX_OPTIONS: readonly PlaygroundBoxOption[] =
  Object.freeze([
    Object.freeze({
      id: "founder",
      label: "founder@",
      kindLabel: "personal" as const,
      configEntry: "founder",
    }),
    Object.freeze({
      id: "support",
      label: "support@",
      kindLabel: "shared" as const,
      configEntry: Object.freeze({
        name: "support",
        displayName: "Support",
        type: "shared" as const,
      }),
    }),
    Object.freeze({
      id: "billing",
      label: "billing@",
      kindLabel: "shared" as const,
      configEntry: Object.freeze({
        name: "billing",
        displayName: "Billing",
        type: "shared" as const,
      }),
    }),
    Object.freeze({
      id: "security",
      label: "security@",
      kindLabel: "shared" as const,
      configEntry: Object.freeze({
        name: "security",
        type: "shared" as const,
      }),
    }),
    Object.freeze({
      id: "ops",
      label: "ops@",
      kindLabel: "shared" as const,
      configEntry: Object.freeze({
        name: "ops",
        type: "shared" as const,
      }),
    }),
    Object.freeze({
      id: "hello",
      label: "hello@",
      kindLabel: "alias" as const,
      configEntry: Object.freeze({
        name: "hello",
        type: "alias" as const,
        forwardTo: Object.freeze(["founder"]),
      }),
    }),
  ]);

export const PLAYGROUND_ROUTE_OPTIONS: readonly PlaygroundRouteOption[] =
  Object.freeze([
    Object.freeze({
      id: "support",
      label: "support@",
      preferredRecipients: Object.freeze(["founder", "support", "ops"] as const),
    }),
    Object.freeze({
      id: "billing",
      label: "billing@",
      preferredRecipients: Object.freeze(["founder", "billing", "ops"] as const),
    }),
    Object.freeze({
      id: "security",
      label: "security@",
      preferredRecipients: Object.freeze(["security", "ops", "founder"] as const),
    }),
  ]);

function freezePreset(
  def: PlaygroundPresetDefinition
): PlaygroundPresetDefinition {
  Object.freeze(def.initialState.enabledBoxes);
  Object.freeze(def.initialState.enabledRoutes);
  Object.freeze(def.initialState);
  return Object.freeze(def);
}

export const PLAYGROUND_PRESETS: readonly PlaygroundPresetDefinition[] =
  Object.freeze([
    freezePreset({
      id: "founder-starter",
      label: "Founder Starter",
      badge: "3 boxes · explicit routes",
      summary:
        "Lean solo-founder layout with founder@, support@, and billing@, explicit fan-out routes, and safe attachment bounce defaults.",
      preferredCatchAllTarget: "founder",
      initialState: {
        presetId: "founder-starter",
        enabledBoxes: ["founder", "support", "billing"],
        enabledRoutes: ["support", "billing"],
        catchAllEnabled: false,
        spamProvider: "openrouter",
        spamThreshold: 0.7,
        largeFileStrategy: "bounce",
        storageProvider: "convex",
      },
    }),
    freezePreset({
      id: "support-ops-team",
      label: "Support & Ops Team",
      badge: "4 shared boxes · team routes",
      summary:
        "Shared support@, billing@, security@, and ops@ mailboxes with multi-recipient team routing and Convex attachment storage.",
      preferredCatchAllTarget: "ops",
      initialState: {
        presetId: "support-ops-team",
        enabledBoxes: ["support", "billing", "security", "ops"],
        enabledRoutes: ["support", "billing", "security"],
        catchAllEnabled: false,
        spamProvider: "openrouter",
        spamThreshold: 0.7,
        largeFileStrategy: "store",
        storageProvider: "convex",
      },
    }),
    freezePreset({
      id: "multi-brand-portfolio",
      label: "Multi-Brand Portfolio",
      badge: "5 boxes · catch-all + S3",
      summary:
        "Team mailboxes plus hello@ alias, controlled catch-all fallback, relaxed 0.85 spam threshold, and BYO S3 attachments.",
      preferredCatchAllTarget: "ops",
      initialState: {
        presetId: "multi-brand-portfolio",
        enabledBoxes: ["founder", "support", "billing", "ops", "hello"],
        enabledRoutes: ["support", "billing"],
        catchAllEnabled: true,
        spamProvider: "openrouter",
        spamThreshold: 0.85,
        largeFileStrategy: "byo",
        storageProvider: "s3",
      },
    }),
  ]);

const PRESET_MAP: ReadonlyMap<string, PlaygroundPresetDefinition> = new Map(
  PLAYGROUND_PRESETS.map((preset) => [preset.id, preset])
);
const BOX_MAP: ReadonlyMap<string, PlaygroundBoxOption> = new Map(
  PLAYGROUND_BOX_OPTIONS.map((box) => [box.id, box])
);
const ROUTE_MAP: ReadonlyMap<string, PlaygroundRouteOption> = new Map(
  PLAYGROUND_ROUTE_OPTIONS.map((route) => [route.id, route])
);
const SPAM_PROVIDER_SET: ReadonlySet<string> = new Set(
  PLAYGROUND_SPAM_PROVIDERS
);
const SPAM_THRESHOLD_SET: ReadonlySet<number> = new Set(
  PLAYGROUND_SPAM_THRESHOLDS
);
const LARGE_FILE_STRATEGY_SET: ReadonlySet<string> = new Set(
  PLAYGROUND_LARGE_FILE_STRATEGIES
);
const STORAGE_PROVIDER_SET: ReadonlySet<string> = new Set(
  PLAYGROUND_STORAGE_PROVIDERS
);

export function getPlaygroundPreset(
  id: string
): PlaygroundPresetDefinition | undefined {
  if (typeof id !== "string") return undefined;
  return PRESET_MAP.get(id);
}

export function createPlaygroundStateFromPreset(
  id: PlaygroundPresetId
): PlaygroundState {
  const preset = PRESET_MAP.get(id) ?? PLAYGROUND_PRESETS[0];
  return {
    ...preset.initialState,
    enabledBoxes: [...preset.initialState.enabledBoxes],
    enabledRoutes: [...preset.initialState.enabledRoutes],
  };
}

export function togglePlaygroundBox(
  state: PlaygroundState,
  boxId: string
): PlaygroundState {
  if (!BOX_MAP.has(boxId)) return state;
  const typedId = boxId as PlaygroundBoxId;
  const currentSet = new Set(state.enabledBoxes);
  if (currentSet.has(typedId)) {
    currentSet.delete(typedId);
  } else {
    currentSet.add(typedId);
  }
  const ordered = PLAYGROUND_BOX_IDS.filter((id) => currentSet.has(id));
  return {
    ...state,
    enabledBoxes: ordered,
  };
}

export function togglePlaygroundRoute(
  state: PlaygroundState,
  routeId: string
): PlaygroundState {
  if (!ROUTE_MAP.has(routeId)) return state;
  const typedId = routeId as PlaygroundRouteId;
  const currentSet = new Set(state.enabledRoutes);
  if (currentSet.has(typedId)) {
    currentSet.delete(typedId);
  } else {
    currentSet.add(typedId);
  }
  const ordered = PLAYGROUND_ROUTE_IDS.filter((id) => currentSet.has(id));
  return {
    ...state,
    enabledRoutes: ordered,
  };
}

export function setPlaygroundCatchAll(
  state: PlaygroundState,
  enabled: boolean
): PlaygroundState {
  return {
    ...state,
    catchAllEnabled: Boolean(enabled),
  };
}

export function setPlaygroundSpamProvider(
  state: PlaygroundState,
  provider: string
): PlaygroundState {
  if (!SPAM_PROVIDER_SET.has(provider)) return state;
  return {
    ...state,
    spamProvider: provider as PlaygroundSpamProvider,
  };
}

export function setPlaygroundSpamThreshold(
  state: PlaygroundState,
  threshold: number
): PlaygroundState {
  if (
    typeof threshold !== "number" ||
    !Number.isFinite(threshold) ||
    !SPAM_THRESHOLD_SET.has(threshold)
  ) {
    return state;
  }
  const normalized = threshold === 0 ? 0 : threshold;
  return {
    ...state,
    spamThreshold: normalized as PlaygroundSpamThreshold,
  };
}

export function setPlaygroundLargeFileStrategy(
  state: PlaygroundState,
  strategy: string
): PlaygroundState {
  if (!LARGE_FILE_STRATEGY_SET.has(strategy)) return state;
  return {
    ...state,
    largeFileStrategy: strategy as PlaygroundLargeFileStrategy,
  };
}

export function setPlaygroundStorageProvider(
  state: PlaygroundState,
  provider: string
): PlaygroundState {
  if (!STORAGE_PROVIDER_SET.has(provider)) return state;
  return {
    ...state,
    storageProvider: provider as PlaygroundStorageProvider,
  };
}

function getSafeEnabledBoxes(state: PlaygroundState): PlaygroundBoxId[] {
  if (!Array.isArray(state.enabledBoxes)) return [];
  return PLAYGROUND_BOX_IDS.filter((id) => state.enabledBoxes.includes(id));
}

/**
 * Picks a deterministic active box for catch-all routing/forwarding so catch-all
 * always points to an allowlisted active box when at least one box is enabled.
 */
export function resolveActiveCatchAllTarget(
  state: PlaygroundState
): PlaygroundBoxId | undefined {
  const safeBoxes = getSafeEnabledBoxes(state);
  const activeSet = new Set(safeBoxes);
  if (activeSet.size === 0) return undefined;
  const preset = PRESET_MAP.get(state.presetId) ?? PLAYGROUND_PRESETS[0];
  if (activeSet.has(preset.preferredCatchAllTarget)) {
    return preset.preferredCatchAllTarget;
  }
  for (const fallback of ["founder", "ops", "support"] as const) {
    if (activeSet.has(fallback)) return fallback;
  }
  return safeBoxes[0];
}

/**
 * Resolves deterministic recipient boxes for an enabled route toggle, staying
 * aligned with currently active allowlisted boxes whenever boxes are enabled.
 */
function resolveRouteTargetsForState(
  routeId: PlaygroundRouteId,
  state: PlaygroundState
): PlaygroundBoxId[] {
  const safeBoxes = getSafeEnabledBoxes(state);
  const activeSet = new Set(safeBoxes);
  if (activeSet.size === 0) return [];
  const routeOpt = ROUTE_MAP.get(routeId);
  if (!routeOpt) return [];

  const matched = routeOpt.preferredRecipients
    .filter((candidate) => activeSet.has(candidate))
    .slice(0, 2);

  if (matched.length > 0) return matched;
  return [safeBoxes[0]];
}

/**
 * Builds the raw `mail.config.ts` configuration object for the current playground state.
 * Always hardcodes `domain: "example.com"` and omits `boxes` (along with `routes`/`catchAll`)
 * when 0 boxes are selected so both `validatePlaygroundMailConfig` and `@hustlemail/config`
 * cleanly report `"Either 'boxes' or 'mailboxes' (deprecated) must be provided"`.
 */
export function buildPlaygroundMailConfigObject(
  state: PlaygroundState
): Record<string, unknown> {
  const activeBoxIds = getSafeEnabledBoxes(state);
  const activeSet = new Set(activeBoxIds);
  const catchAllTarget = resolveActiveCatchAllTarget(state);

  const raw: Record<string, unknown> = {
    domain: PLAYGROUND_DOMAIN,
  };

  if (activeBoxIds.length > 0) {
    const aliasFallback = activeSet.has("founder")
      ? "founder"
      : activeBoxIds[0];

    raw.boxes = activeBoxIds.map((id) => {
      const opt = BOX_MAP.get(id)!;
      if (id === "hello") {
        return {
          name: "hello",
          type: "alias" as const,
          forwardTo: [aliasFallback],
        };
      }
      if (typeof opt.configEntry === "string") {
        return opt.configEntry;
      }
      return { ...opt.configEntry };
    });

    const routes: Record<string, string[]> = {};
    for (const routeId of PLAYGROUND_ROUTE_IDS) {
      if (state.enabledRoutes.includes(routeId)) {
        const recipients = resolveRouteTargetsForState(routeId, state);
        if (recipients.length > 0) {
          routes[routeId] = recipients;
        }
      }
    }
    if (state.catchAllEnabled && catchAllTarget) {
      routes["*"] = [catchAllTarget];
    }
    if (Object.keys(routes).length > 0) {
      raw.routes = routes;
    }
  }

  const rawThreshold: number = state.spamThreshold;
  const safeThreshold =
    typeof rawThreshold === "number" &&
    Number.isFinite(rawThreshold) &&
    rawThreshold >= 0 &&
    rawThreshold <= 1
      ? rawThreshold === 0
        ? 0
        : rawThreshold
      : 0.7;

  raw.spam = {
    provider: SPAM_PROVIDER_SET.has(state.spamProvider)
      ? state.spamProvider
      : "openrouter",
    model: DEFAULT_SPAM_MODEL,
    threshold: safeThreshold,
  };

  raw.attachments = {
    maxSize: "10mb",
    largeFileStrategy: LARGE_FILE_STRATEGY_SET.has(state.largeFileStrategy)
      ? state.largeFileStrategy
      : "bounce",
    storageProvider: STORAGE_PROVIDER_SET.has(state.storageProvider)
      ? state.storageProvider
      : "convex",
  };

  raw.outbound = {
    provider: "resend",
  };

  if (state.catchAllEnabled && catchAllTarget) {
    raw.catchAll = catchAllTarget;
  }

  return raw;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Mirrors Zod v3's `z.string().email()` pattern closely for pure-client validation parity.
const ZOD_EMAIL_RE =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

const BOX_TYPES = new Set(["personal", "shared", "alias"]);

function validateBoxesArray(
  rawBoxes: unknown,
  fieldName: "boxes" | "mailboxes",
  issues: PlaygroundValidationIssue[]
): PlaygroundBoxInput[] | undefined {
  if (rawBoxes === undefined) return undefined;
  if (!Array.isArray(rawBoxes)) {
    issues.push({ path: fieldName, message: "Expected array" });
    return undefined;
  }

  const normalized: PlaygroundBoxInput[] = [];
  for (let i = 0; i < rawBoxes.length; i += 1) {
    const entry = rawBoxes[i];
    if (typeof entry === "string") {
      normalized.push(entry);
      continue;
    }
    if (!isPlainRecord(entry)) {
      issues.push({
        path: `${fieldName}[${i}]`,
        message: "Expected string or box object",
      });
      continue;
    }

    let entryValid = true;
    if (typeof entry.name !== "string") {
      issues.push({ path: `${fieldName}[${i}].name`, message: "Required string" });
      entryValid = false;
    }
    if (
      entry.displayName !== undefined &&
      typeof entry.displayName !== "string"
    ) {
      issues.push({
        path: `${fieldName}[${i}].displayName`,
        message: "Expected string",
      });
      entryValid = false;
    }
    let resolvedType: "personal" | "shared" | "alias" = "personal";
    if (entry.type !== undefined) {
      if (typeof entry.type !== "string" || !BOX_TYPES.has(entry.type)) {
        issues.push({
          path: `${fieldName}[${i}].type`,
          message: 'Expected "personal" | "shared" | "alias"',
        });
        entryValid = false;
      } else {
        resolvedType = entry.type as "personal" | "shared" | "alias";
      }
    }
    let resolvedForwardTo: string[] | undefined;
    if (entry.forwardTo !== undefined) {
      if (
        !Array.isArray(entry.forwardTo) ||
        !entry.forwardTo.every((f) => typeof f === "string")
      ) {
        issues.push({
          path: `${fieldName}[${i}].forwardTo`,
          message: "Expected string[]",
        });
        entryValid = false;
      } else {
        resolvedForwardTo = [...entry.forwardTo];
      }
    }

    if (entryValid) {
      const boxObj: {
        name: string;
        displayName?: string;
        type: "personal" | "shared" | "alias";
        forwardTo?: string[];
      } = {
        name: entry.name as string,
        type: resolvedType,
      };
      if (entry.displayName !== undefined) {
        boxObj.displayName = entry.displayName as string;
      }
      if (resolvedForwardTo !== undefined) {
        boxObj.forwardTo = resolvedForwardTo;
      }
      normalized.push(boxObj);
    }
  }
  return normalized;
}

/**
 * Pure-client validator matching `@hustlemail/config`'s `MailConfigSchema.safeParse()` 1:1:
 * - Validates `domain` (`min(1)` without `.trim()`), `boxes`/`mailboxes`, `routes`, `users`,
 *   `spam`, `attachments`, `outbound`, and `catchAll`.
 * - Strips unknown keys rather than rejecting.
 * - Runs the missing-boxes refine (`"Either 'boxes' or 'mailboxes' (deprecated) must be provided"`)
 *   only when object-level field validation succeeds (matching Zod v3 semantics).
 * - Accepts `boxes: []` (truthy in `data.boxes || data.mailboxes`) and normalizes deprecated
 *   `mailboxes` into `boxes` with `mailboxes: undefined`.
 */
export function validatePlaygroundMailConfig(
  input: unknown
): PlaygroundValidationResult {
  if (!isPlainRecord(input)) {
    return {
      success: false,
      issues: [{ path: "", message: "Expected mail config object" }],
    };
  }

  const issues: PlaygroundValidationIssue[] = [];

  if (typeof input.domain !== "string" || input.domain.length < 1) {
    issues.push({
      path: "domain",
      message: "String must contain at least 1 character(s)",
    });
  }

  const parsedBoxes = validateBoxesArray(input.boxes, "boxes", issues);
  const parsedMailboxes = validateBoxesArray(
    input.mailboxes,
    "mailboxes",
    issues
  );

  let parsedRoutes: Record<string, string | string[]> | undefined;
  if (input.routes !== undefined) {
    if (!isPlainRecord(input.routes)) {
      issues.push({ path: "routes", message: "Expected object" });
    } else {
      const routesObj: Record<string, string | string[]> = {};
      for (const key of Object.keys(input.routes)) {
        const val = input.routes[key];
        if (typeof val === "string") {
          Object.defineProperty(routesObj, key, {
            value: val,
            enumerable: true,
            writable: true,
            configurable: true,
          });
        } else if (
          Array.isArray(val) &&
          val.every((item) => typeof item === "string")
        ) {
          Object.defineProperty(routesObj, key, {
            value: [...val],
            enumerable: true,
            writable: true,
            configurable: true,
          });
        } else {
          issues.push({
            path: `routes.${key}`,
            message: "Expected string or string[]",
          });
        }
      }
      parsedRoutes = routesObj;
    }
  }

  let parsedUsers:
    | { email: string; name: string; boxes?: string[] }[]
    | undefined;
  if (input.users !== undefined) {
    if (!Array.isArray(input.users)) {
      issues.push({ path: "users", message: "Expected array" });
    } else {
      const usersArr: { email: string; name: string; boxes?: string[] }[] = [];
      for (let i = 0; i < input.users.length; i += 1) {
        const u = input.users[i];
        if (!isPlainRecord(u)) {
          issues.push({ path: `users[${i}]`, message: "Expected object" });
          continue;
        }
        let ok = true;
        if (typeof u.email !== "string" || !ZOD_EMAIL_RE.test(u.email)) {
          issues.push({ path: `users[${i}].email`, message: "Invalid email" });
          ok = false;
        }
        if (typeof u.name !== "string") {
          issues.push({ path: `users[${i}].name`, message: "Expected string" });
          ok = false;
        }
        let userBoxes: string[] | undefined;
        if (u.boxes !== undefined) {
          if (
            !Array.isArray(u.boxes) ||
            !u.boxes.every((b) => typeof b === "string")
          ) {
            issues.push({
              path: `users[${i}].boxes`,
              message: "Expected string[]",
            });
            ok = false;
          } else {
            userBoxes = [...u.boxes];
          }
        }
        if (ok) {
          usersArr.push({
            email: u.email as string,
            name: u.name as string,
            ...(userBoxes !== undefined ? { boxes: userBoxes } : {}),
          });
        }
      }
      parsedUsers = usersArr;
    }
  }

  let parsedSpam: ValidatedPlaygroundMailConfig["spam"];
  if (input.spam !== undefined) {
    if (!isPlainRecord(input.spam)) {
      issues.push({ path: "spam", message: "Expected object" });
    } else {
      let provider: "openrouter" | "none" = "openrouter";
      if (input.spam.provider !== undefined) {
        if (
          typeof input.spam.provider !== "string" ||
          !SPAM_PROVIDER_SET.has(input.spam.provider)
        ) {
          issues.push({
            path: "spam.provider",
            message: 'Expected "openrouter" | "none"',
          });
        } else {
          provider = input.spam.provider as "openrouter" | "none";
        }
      }

      let model: string = DEFAULT_SPAM_MODEL;
      if (input.spam.model !== undefined) {
        if (typeof input.spam.model !== "string") {
          issues.push({ path: "spam.model", message: "Expected string" });
        } else {
          model = input.spam.model;
        }
      }

      let threshold = 0.7;
      if (input.spam.threshold !== undefined) {
        if (
          typeof input.spam.threshold !== "number" ||
          !Number.isFinite(input.spam.threshold) ||
          input.spam.threshold < 0 ||
          input.spam.threshold > 1
        ) {
          issues.push({
            path: "spam.threshold",
            message: "Number must be between 0 and 1",
          });
        } else {
          threshold = input.spam.threshold === 0 ? 0 : input.spam.threshold;
        }
      }

      let blocklist: string[] | undefined;
      if (input.spam.blocklist !== undefined) {
        if (
          !Array.isArray(input.spam.blocklist) ||
          !input.spam.blocklist.every((b) => typeof b === "string")
        ) {
          issues.push({ path: "spam.blocklist", message: "Expected string[]" });
        } else {
          blocklist = [...input.spam.blocklist];
        }
      }

      let allowlist: string[] | undefined;
      if (input.spam.allowlist !== undefined) {
        if (
          !Array.isArray(input.spam.allowlist) ||
          !input.spam.allowlist.every((a) => typeof a === "string")
        ) {
          issues.push({ path: "spam.allowlist", message: "Expected string[]" });
        } else {
          allowlist = [...input.spam.allowlist];
        }
      }

      parsedSpam = {
        provider,
        model,
        threshold,
        ...(blocklist !== undefined ? { blocklist } : {}),
        ...(allowlist !== undefined ? { allowlist } : {}),
      };
    }
  }

  let parsedAttachments: ValidatedPlaygroundMailConfig["attachments"];
  if (input.attachments !== undefined) {
    if (!isPlainRecord(input.attachments)) {
      issues.push({ path: "attachments", message: "Expected object" });
    } else {
      let maxSize: string | number = "10mb";
      if (input.attachments.maxSize !== undefined) {
        if (typeof input.attachments.maxSize === "string") {
          maxSize = input.attachments.maxSize;
        } else if (
          typeof input.attachments.maxSize === "number" &&
          Number.isFinite(input.attachments.maxSize)
        ) {
          maxSize =
            input.attachments.maxSize === 0 ? 0 : input.attachments.maxSize;
        } else {
          issues.push({
            path: "attachments.maxSize",
            message: "Expected string or finite number",
          });
        }
      }

      let largeFileStrategy: "store" | "bounce" | "byo" = "bounce";
      if (input.attachments.largeFileStrategy !== undefined) {
        if (
          typeof input.attachments.largeFileStrategy !== "string" ||
          !LARGE_FILE_STRATEGY_SET.has(input.attachments.largeFileStrategy)
        ) {
          issues.push({
            path: "attachments.largeFileStrategy",
            message: 'Expected "store" | "bounce" | "byo"',
          });
        } else {
          largeFileStrategy = input.attachments
            .largeFileStrategy as "store" | "bounce" | "byo";
        }
      }

      let bounceMessage: string | undefined;
      if (input.attachments.bounceMessage !== undefined) {
        if (typeof input.attachments.bounceMessage !== "string") {
          issues.push({
            path: "attachments.bounceMessage",
            message: "Expected string",
          });
        } else {
          bounceMessage = input.attachments.bounceMessage;
        }
      }

      let storageProvider: "convex" | "s3" | "uploadthing" = "convex";
      if (input.attachments.storageProvider !== undefined) {
        if (
          typeof input.attachments.storageProvider !== "string" ||
          !STORAGE_PROVIDER_SET.has(input.attachments.storageProvider)
        ) {
          issues.push({
            path: "attachments.storageProvider",
            message: 'Expected "convex" | "s3" | "uploadthing"',
          });
        } else {
          storageProvider = input.attachments
            .storageProvider as "convex" | "s3" | "uploadthing";
        }
      }

      parsedAttachments = {
        maxSize,
        largeFileStrategy,
        storageProvider,
        ...(bounceMessage !== undefined ? { bounceMessage } : {}),
      };
    }
  }

  let parsedOutbound: ValidatedPlaygroundMailConfig["outbound"];
  if (input.outbound !== undefined) {
    if (!isPlainRecord(input.outbound)) {
      issues.push({ path: "outbound", message: "Expected object" });
    } else {
      if (
        input.outbound.provider !== undefined &&
        input.outbound.provider !== "resend"
      ) {
        issues.push({
          path: "outbound.provider",
          message: 'Expected "resend"',
        });
      }
      let apiKey: string | undefined;
      if (input.outbound.apiKey !== undefined) {
        if (typeof input.outbound.apiKey !== "string") {
          issues.push({ path: "outbound.apiKey", message: "Expected string" });
        } else {
          apiKey = input.outbound.apiKey;
        }
      }
      let fromName: string | undefined;
      if (input.outbound.fromName !== undefined) {
        if (typeof input.outbound.fromName !== "string") {
          issues.push({
            path: "outbound.fromName",
            message: "Expected string",
          });
        } else {
          fromName = input.outbound.fromName;
        }
      }
      let replyTo: string | undefined;
      if (input.outbound.replyTo !== undefined) {
        if (typeof input.outbound.replyTo !== "string") {
          issues.push({ path: "outbound.replyTo", message: "Expected string" });
        } else {
          replyTo = input.outbound.replyTo;
        }
      }

      parsedOutbound = {
        provider: "resend",
        ...(apiKey !== undefined ? { apiKey } : {}),
        ...(fromName !== undefined ? { fromName } : {}),
        ...(replyTo !== undefined ? { replyTo } : {}),
      };
    }
  }

  let parsedCatchAll: string | undefined;
  if (input.catchAll !== undefined) {
    if (typeof input.catchAll !== "string") {
      issues.push({ path: "catchAll", message: "Expected string" });
    } else {
      parsedCatchAll = input.catchAll;
    }
  }

  if (issues.length > 0) {
    return { success: false, issues };
  }

  // Matches Zod v3 refine timing: runs only after object field validation passes.
  if (!parsedBoxes && !parsedMailboxes) {
    return {
      success: false,
      issues: [
        {
          path: "",
          message: "Either 'boxes' or 'mailboxes' (deprecated) must be provided",
        },
      ],
    };
  }

  const normalizedData: ValidatedPlaygroundMailConfig = {
    domain: input.domain as string,
    boxes: parsedBoxes ?? parsedMailboxes ?? [],
    mailboxes: undefined,
    ...(parsedRoutes !== undefined ? { routes: parsedRoutes } : {}),
    ...(parsedUsers !== undefined ? { users: parsedUsers } : {}),
    ...(parsedSpam !== undefined ? { spam: parsedSpam } : {}),
    ...(parsedAttachments !== undefined
      ? { attachments: parsedAttachments }
      : {}),
    ...(parsedOutbound !== undefined ? { outbound: parsedOutbound } : {}),
    ...(parsedCatchAll !== undefined ? { catchAll: parsedCatchAll } : {}),
  };

  return {
    success: true,
    data: normalizedData,
    issues: [],
  };
}

/**
 * Normalizes a box definition identically to `normalizeBox()` in `@hustlemail/config`.
 */
export function normalizePlaygroundBox(
  box: PlaygroundBoxInput
): PlaygroundNormalizedBox {
  if (typeof box === "string") {
    return { name: box, type: "personal" };
  }
  return {
    name: box.name,
    displayName: box.displayName,
    type: box.type || "personal",
    forwardTo: box.forwardTo,
  };
}

/**
 * Resolves route recipients identically to `getRouteRecipients()` in `@hustlemail/config`
 * while guarding against prototype-key lookups (`__proto__`, `constructor`, `toString`).
 */
export function resolvePlaygroundRouteRecipients(
  config: Pick<ValidatedPlaygroundMailConfig, "routes">,
  mailbox: string
): string[] {
  if (!config.routes) return [mailbox];

  const hasExact = Object.prototype.hasOwnProperty.call(config.routes, mailbox);
  if (hasExact) {
    const route = config.routes[mailbox];
    if (route) {
      return Array.isArray(route) ? [...route] : [route as string];
    }
  }

  const hasWildcard = Object.prototype.hasOwnProperty.call(config.routes, "*");
  if (hasWildcard) {
    const catchAll = config.routes["*"];
    if (catchAll) {
      return Array.isArray(catchAll) ? [...catchAll] : [catchAll as string];
    }
  }

  return [mailbox];
}

export const SAMPLE_ROUTE_PROBES = Object.freeze([
  "founder",
  "support",
  "billing",
  "security",
  "unknown",
] as const);

export interface RouteResolutionRow {
  readonly probe: (typeof SAMPLE_ROUTE_PROBES)[number];
  readonly address: string;
  readonly recipients: readonly string[];
  readonly recipientsLabel: string;
  readonly matchType:
    | "Explicit route"
    | "Catch-all (*)"
    | "Direct box"
    | "Unconfigured";
}

/**
 * Builds an exact 5-row deterministic route resolution preview table for `example.com`
 * guaranteeing `0.0px` vertical CLS across all toggle states.
 */
export function buildRouteResolutionRows(
  validation: PlaygroundValidationResult
): readonly RouteResolutionRow[] {
  if (!validation.success) {
    return SAMPLE_ROUTE_PROBES.map((probe) => ({
      probe,
      address: `${probe}@${PLAYGROUND_DOMAIN}`,
      recipients: [],
      recipientsLabel: "Add at least 1 box",
      matchType: "Unconfigured" as const,
    }));
  }

  const config = validation.data;
  const declaredBoxes = new Set(
    config.boxes.map((box) => normalizePlaygroundBox(box).name)
  );

  return SAMPLE_ROUTE_PROBES.map((probe) => {
    const hasExact =
      Boolean(config.routes) &&
      Object.prototype.hasOwnProperty.call(config.routes, probe);
    const hasWildcard =
      Boolean(config.routes) &&
      Object.prototype.hasOwnProperty.call(config.routes, "*");

    const recipients = resolvePlaygroundRouteRecipients(config, probe);

    let matchType: RouteResolutionRow["matchType"];
    if (hasExact) {
      matchType = "Explicit route";
    } else if (hasWildcard) {
      matchType = "Catch-all (*)";
    } else if (declaredBoxes.has(probe)) {
      matchType = "Direct box";
    } else {
      matchType = "Unconfigured";
    }

    const recipientsLabel =
      matchType === "Unconfigured"
        ? `No box (returns ["${probe}"])`
        : recipients.map((r) => `${r}@${PLAYGROUND_DOMAIN}`).join(", ");

    return {
      probe,
      address: `${probe}@${PLAYGROUND_DOMAIN}`,
      recipients,
      recipientsLabel,
      matchType,
    };
  });
}

function formatBoxLine(box: PlaygroundBoxInput): string {
  if (typeof box === "string") {
    return `    ${JSON.stringify(box)},`;
  }
  const parts: string[] = [`name: ${JSON.stringify(box.name)}`];
  if (box.displayName !== undefined) {
    parts.push(`displayName: ${JSON.stringify(box.displayName)}`);
  }
  parts.push(`type: ${JSON.stringify(box.type ?? "personal")}`);
  if (box.forwardTo && box.forwardTo.length > 0) {
    parts.push(
      `forwardTo: [${box.forwardTo.map((f) => JSON.stringify(f)).join(", ")}]`
    );
  }
  return `    { ${parts.join(", ")} },`;
}

/**
 * Formats a clean, valid, <=27-line TypeScript `mail.config.ts` snippet for `example.com`.
 * Explicitly includes defaulted fields required by `defineMailConfig(config: MailConfig)`
 * (`z.output`) and serializes all string literals via `JSON.stringify`.
 */
export function formatPlaygroundMailConfigTs(state: PlaygroundState): string {
  const raw = buildPlaygroundMailConfigObject(state);
  const boxes = Array.isArray(raw.boxes)
    ? (raw.boxes as PlaygroundBoxInput[])
    : undefined;
  const routes = isPlainRecord(raw.routes)
    ? (raw.routes as Record<string, string[]>)
    : undefined;
  const spam = raw.spam as {
    provider: string;
    model: string;
    threshold: number;
  };
  const attachments = raw.attachments as {
    maxSize: string;
    largeFileStrategy: string;
    storageProvider: string;
  };
  const catchAll =
    typeof raw.catchAll === "string" ? raw.catchAll : undefined;

  const lines: string[] = [
    `import { defineMailConfig } from "@hustlemail/config";`,
    ``,
    `export default defineMailConfig({`,
    `  domain: ${JSON.stringify(PLAYGROUND_DOMAIN)},`,
  ];

  if (boxes && boxes.length > 0) {
    lines.push(`  boxes: [`);
    for (const box of boxes) {
      lines.push(formatBoxLine(box));
    }
    lines.push(`  ],`);
  } else {
    lines.push(
      `  // boxes omitted -> MailConfigSchema fails until >=1 box is enabled`
    );
  }

  if (routes && Object.keys(routes).length > 0) {
    lines.push(`  routes: {`);
    for (const key of Object.keys(routes)) {
      const formattedKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
        ? key
        : JSON.stringify(key);
      const targets = routes[key].map((t) => JSON.stringify(t)).join(", ");
      lines.push(`    ${formattedKey}: [${targets}],`);
    }
    lines.push(`  },`);
  }

  lines.push(
    `  spam: {`,
    `    provider: ${JSON.stringify(spam.provider)},`,
    `    model: ${JSON.stringify(spam.model)},`,
    `    threshold: ${spam.threshold},`,
    `  },`,
    `  attachments: { maxSize: ${JSON.stringify(attachments.maxSize)}, largeFileStrategy: ${JSON.stringify(attachments.largeFileStrategy)}, storageProvider: ${JSON.stringify(attachments.storageProvider)} },`,
    `  outbound: { provider: "resend" },`
  );

  if (catchAll) {
    lines.push(`  catchAll: ${JSON.stringify(catchAll)},`);
  }

  lines.push(`});`);
  return lines.join("\n");
}
