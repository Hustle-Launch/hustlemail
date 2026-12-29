/**
 * Pure, zero-import CLI & `mail.config.ts` Command Reference catalog, POSIX
 * single-quote-safe shell command generator, verified RFC-2606 `mail.config.ts`
 * snippet generator, prototype-safe URL scenario deep-link helpers, Markdown
 * CLI runbook exporter, and closed-allowlist zero-PII telemetry helpers for
 * `/docs/cli#cli-command-builder`.
 *
 * Security, Isolation & Truthfulness invariants:
 * - ZERO imports or `export ... from` statements of any kind (safe under Vercel
 *   Root Directory `apps/web` and 1:1 parity-tested against `packages/cli/src/index.ts`,
 *   `packages/cli/package.json`, and `packages/config/src/index.ts` in `acquisition.test.js`).
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals,
 *   ZERO `Date.now()` / `new Date(` / `Math.random()` / `crypto.*`.
 * - Documents strictly the 8 runnable leaf commands across 7 top-level Commander entries
 *   and 14 environment variables shipped in `packages/cli/src/**` today—honestly
 *   distinguishing hardened active workflows (`execFileSync`, native `fetch` with scoped
 *   `CLOUDFLARE_API_TOKEN` Bearer auth + legacy fallback, masked `password()` prompts,
 *   `0o600` `.env` writes) from local MVP placeholder stubs (`logs`, `users list`,
 *   `users add`).
 * - Strictly RFC-2606 example domains (`example.com`, `mail.example.com`,
 *   `acme-studio.example`, `example.org`), synthetic RFC-2606 role addresses
 *   (`ops@example.com`, `support@example.com`, `billing@example.com`), and
 *   angle-bracket placeholder tokens (`<RESEND_API_KEY>`, `<CLOUDFLARE_API_TOKEN>`,
 *   `<CLOUDFLARE_GLOBAL_API_KEY>`).
 * - Prototype-key-safe `ReadonlyMap` / `ReadonlySet` lookups everywhere.
 * @module lib/cli-reference-engine
 */

/* -------------------------------------------------------------------------- */
/*  Canonical Package & Share URL Constants (1:1 Parity-Tested)               */
/* -------------------------------------------------------------------------- */

export const CLI_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const CLI_DOCS_CANONICAL_PATH = "/docs/cli" as const;
export const CLI_DOCS_BUILDER_ANCHOR_ID = "cli-command-builder" as const;

export const MAX_CLI_SEARCH_LENGTH = 512 as const;
export const MAX_CLI_TOKEN_LENGTH = 64 as const;

export const CLI_PACKAGE_NAME = "@hustlemail/cli" as const;
export const CLI_PACKAGE_VERSION = "0.1.0" as const;
export const CLI_BIN_NAME = "hustlemail" as const;
export const CLI_BIN_ENTRY = "./dist/index.js" as const;
export const CLI_SOURCE_FILE = "packages/cli/src/index.ts" as const;
export const CONFIG_PACKAGE_NAME = "@hustlemail/config" as const;
export const CONFIG_SOURCE_FILE = "packages/config/src/index.ts" as const;
export const VALIDATE_SCRIPT_FILE = "scripts/validate-mail-config.ts" as const;

export const CLI_DEFAULT_SPAM_MODEL =
  "meta-llama/llama-3.2-3b-instruct:free" as const;
export const CLI_DEFAULT_SPAM_THRESHOLD = 0.7 as const;
export const CLI_DEFAULT_ATTACHMENT_MAX_SIZE = "10mb" as const;
export const CLI_DEFAULT_INITIAL_BOX = "hello" as const;

/* -------------------------------------------------------------------------- */
/*  Closed-Allowlist Zero-PII Telemetry (mirrors apps/web/lib/analytics.ts)   */
/* -------------------------------------------------------------------------- */

export const CLI_REF_ANALYTICS_CUSTOM_EVENT = "hustlemail:analytics" as const;

export const CLI_REF_TELEMETRY_SURFACES = Object.freeze([
  "docs_cli_builder",
  "docs_cli_page",
] as const);

export type CliRefTelemetrySurface =
  (typeof CLI_REF_TELEMETRY_SURFACES)[number];

export const CLI_REF_TELEMETRY_EVENTS = Object.freeze([
  "cli_ref_stage_filtered",
  "cli_ref_command_selected",
  "cli_ref_scenario_selected",
  "cli_ref_output_tab_changed",
  "cli_ref_command_copied",
  "cli_ref_config_copied",
  "cli_ref_markdown_copied",
  "cli_ref_link_copied",
  "cli_ref_builder_reset",
  "cli_ref_cta_clicked",
] as const);

export type CliRefTelemetryEvent = (typeof CLI_REF_TELEMETRY_EVENTS)[number];

export const ALLOWED_CLI_REF_TELEMETRY_SURFACES: ReadonlySet<string> = new Set(
  CLI_REF_TELEMETRY_SURFACES
);

export const ALLOWED_CLI_REF_TELEMETRY_EVENTS: ReadonlySet<string> = new Set(
  CLI_REF_TELEMETRY_EVENTS
);

export const ALLOWED_CLI_REF_SURFACE_EVENTS: Readonly<
  Record<CliRefTelemetrySurface, readonly CliRefTelemetryEvent[]>
> = Object.freeze({
  docs_cli_builder: Object.freeze([
    "cli_ref_stage_filtered",
    "cli_ref_command_selected",
    "cli_ref_scenario_selected",
    "cli_ref_output_tab_changed",
    "cli_ref_command_copied",
    "cli_ref_config_copied",
    "cli_ref_markdown_copied",
    "cli_ref_link_copied",
    "cli_ref_builder_reset",
    "cli_ref_cta_clicked",
  ] as const),
  docs_cli_page: Object.freeze(["cli_ref_cta_clicked"] as const),
});

const ALLOWED_CLI_REF_PAIR_SET: ReadonlySet<string> = new Set(
  Object.entries(ALLOWED_CLI_REF_SURFACE_EVENTS).flatMap(([surface, events]) =>
    events.map((event) => `${surface}:${event}`)
  )
);

const EMPTY_TELEMETRY_ATTRS: Readonly<Record<string, never>> = Object.freeze(
  {}
);

export function isAllowedCliRefSurfaceEvent(
  surface: unknown,
  event: unknown
): boolean {
  if (typeof surface !== "string" || typeof event !== "string") return false;
  if (
    !ALLOWED_CLI_REF_TELEMETRY_SURFACES.has(surface) ||
    !ALLOWED_CLI_REF_TELEMETRY_EVENTS.has(event)
  ) {
    return false;
  }
  return ALLOWED_CLI_REF_PAIR_SET.has(`${surface}:${event}`);
}

export function buildCliRefTelemetryAttributes(params: {
  readonly event: unknown;
  readonly surface: unknown;
}):
  | Readonly<{
      readonly "data-analytics-event": CliRefTelemetryEvent;
      readonly "data-analytics-surface": CliRefTelemetrySurface;
    }>
  | Readonly<Record<string, never>> {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedCliRefSurfaceEvent(params.surface, params.event)
  ) {
    return EMPTY_TELEMETRY_ATTRS;
  }
  return Object.freeze({
    "data-analytics-event": params.event as CliRefTelemetryEvent,
    "data-analytics-surface": params.surface as CliRefTelemetrySurface,
  });
}

export function emitCliRefTelemetryEvent(params: {
  readonly event: unknown;
  readonly surface: unknown;
}): boolean {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedCliRefSurfaceEvent(params.surface, params.event)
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
    category: "cli_reference_builder" as const,
    event: params.event as CliRefTelemetryEvent,
    surface: params.surface as CliRefTelemetrySurface,
  });
  try {
    window.dispatchEvent(
      new CustomEvent(CLI_REF_ANALYTICS_CUSTOM_EVENT, { detail })
    );
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Closed Enums, Workflow Stages, Env Var Inventory & Output Tabs            */
/* -------------------------------------------------------------------------- */

export const CLI_STAGE_IDS = Object.freeze([
  "all",
  "bootstrap",
  "deploy-dns",
  "diagnostics",
  "mailboxes",
] as const);

export type CliStageId = (typeof CLI_STAGE_IDS)[number];
export type CliCommandStage = Exclude<CliStageId, "all">;
export type CliRuntimeStatus = "working" | "stub";

export const CLI_OUTPUT_TAB_IDS = Object.freeze([
  "command",
  "config",
  "markdown",
] as const);

export type CliOutputTabId = (typeof CLI_OUTPUT_TAB_IDS)[number];

export interface CliStageOption {
  readonly id: CliStageId;
  readonly label: string;
  readonly shortLabel: string;
}

export const CLI_STAGE_OPTIONS: readonly CliStageOption[] = Object.freeze([
  Object.freeze({ id: "all" as const, label: "All", shortLabel: "All" }),
  Object.freeze({
    id: "bootstrap" as const,
    label: "Bootstrap & Config",
    shortLabel: "Bootstrap",
  }),
  Object.freeze({
    id: "deploy-dns" as const,
    label: "Deploy & DNS",
    shortLabel: "Deploy & DNS",
  }),
  Object.freeze({
    id: "diagnostics" as const,
    label: "Diagnostics & Logs",
    shortLabel: "Diagnostics",
  }),
  Object.freeze({
    id: "mailboxes" as const,
    label: "Mailboxes",
    shortLabel: "Mailboxes",
  }),
]);

export interface CliEnvVarSpec {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly commands: readonly string[];
  readonly scopeLabel: string;
  readonly placeholder: string;
  readonly notes: string;
}

function freezeEnvSpec(spec: CliEnvVarSpec): CliEnvVarSpec {
  Object.freeze(spec.aliases);
  Object.freeze(spec.commands);
  return Object.freeze(spec);
}

/**
 * Exact 14 runtime environment variables read across `packages/cli/src/**`
 * (9 primary entries + 5 fallback aliases). `@hustlemail/cli` has no dotenv
 * loader—export variables in your shell or CI runner.
 */
export const CLI_VERIFIED_ENV_VARS: readonly CliEnvVarSpec[] = Object.freeze([
  freezeEnvSpec({
    name: "RESEND_API_KEY",
    aliases: [],
    commands: ["deploy", "status", "test"],
    scopeLabel: "Required in CI deploy",
    placeholder: "<RESEND_API_KEY>",
    notes:
      "Passed strictly via subprocess env (never shell interpolation) to Resend CLI via execFileSync in deploy (required non-interactively; interactive prompt uses masked password() and writes mode 0600 to ./.env with a .gitignore check), status (optional), and test --provider resend (optional).",
  }),
  freezeEnvSpec({
    name: "HUSTLEMAIL_DNS_PROVIDER",
    aliases: [],
    commands: ["deploy"],
    scopeLabel: "Required in CI deploy",
    placeholder: "manual",
    notes:
      "Closed allowlist (cloudflare, dnsimple, godaddy, vercel, or manual). Non-interactive deploy exits 1 cleanly if missing or unsupported. Only cloudflare automates DNS.",
  }),
  freezeEnvSpec({
    name: "CLOUDFLARE_API_TOKEN",
    aliases: ["CF_API_TOKEN"],
    commands: ["deploy"],
    scopeLabel: "Cloudflare (Preferred)",
    placeholder: "<CLOUDFLARE_API_TOKEN>",
    notes:
      "Recommended scoped Cloudflare API token (Zone:Read + DNS:Edit) sent via native fetch with Authorization: Bearer <CLOUDFLARE_API_TOKEN> and AbortSignal.timeout (zero curl subprocesses). Takes precedence over legacy Global API Key env vars.",
  }),
  freezeEnvSpec({
    name: "CLOUDFLARE_EMAIL",
    aliases: ["CF_EMAIL"],
    commands: ["deploy"],
    scopeLabel: "Cloudflare (Legacy)",
    placeholder: "ops@example.com",
    notes:
      "Legacy fallback sent as X-Auth-Email via native fetch only when CLOUDFLARE_API_TOKEN / CF_API_TOKEN is absent. Not required when using a scoped API token.",
  }),
  freezeEnvSpec({
    name: "CLOUDFLARE_GLOBAL_API_KEY",
    aliases: ["CLOUDFLARE_API_KEY", "CF_API_KEY"],
    commands: ["deploy"],
    scopeLabel: "Cloudflare (Legacy)",
    placeholder: "<CLOUDFLARE_GLOBAL_API_KEY>",
    notes:
      "Legacy fallback sent as X-Auth-Key via native fetch only when CLOUDFLARE_API_TOKEN is absent. Prefer scoped CLOUDFLARE_API_TOKEN (Zone:Read + DNS:Edit) over account-wide Global API Keys.",
  }),
  freezeEnvSpec({
    name: "CI",
    aliases: [],
    commands: ["setup", "deploy"],
    scopeLabel: "Optional (CI mode)",
    placeholder: "true",
    notes:
      'Set CI="true" for consistent non-interactive mode across setup and deploy. Empty strings, "false", and "0" are treated as interactive when stdin is a TTY.',
  }),
  freezeEnvSpec({
    name: "MAIL_DOMAIN",
    aliases: ["DOMAIN"],
    commands: ["deploy"],
    scopeLabel: "Interactive setup only",
    placeholder: "example.com",
    notes:
      "Strictly validated RFC hostname suggested only during interactive deploy when ./mail.config.ts does not exist yet. Ignored once mail.config.ts exists and unreachable in non-interactive mode (which exits 1 when mail.config.ts is missing).",
  }),
  freezeEnvSpec({
    name: "HUSTLEMAIL_WEBMAIL_SUBDOMAIN",
    aliases: [],
    commands: ["deploy"],
    scopeLabel: "Optional override",
    placeholder: "mail.example.com",
    notes:
      "Validated single label (e.g. mail) or child host under the configured domain (rejects apex/foreign hosts) overriding the default mail.<domain> CNAME label targeting mail.hustlelaunch.com (proxied: false on Cloudflare). Override to app.<domain> if mail.<domain> holds an A/AAAA MX target per /docs/dns.",
  }),
  freezeEnvSpec({
    name: "HUSTLEMAIL_INITIAL_BOX",
    aliases: [],
    commands: ["deploy"],
    scopeLabel: "Optional override",
    placeholder: "hello",
    notes:
      'Validated mailbox local-part overriding the default "hello" local-part printed in deploy summary and passed via execFileSync argv to the optional Resend self-test email. Does not edit mail.config.ts or Convex.',
  }),
]);

export const ALLOWED_CLI_ENV_VAR_NAMES: ReadonlySet<string> = new Set(
  CLI_VERIFIED_ENV_VARS.flatMap((spec) => [spec.name, ...spec.aliases])
);

/* -------------------------------------------------------------------------- */
/*  Synthetic RFC-2606 mail.config.ts Presets (1:1 MailConfigSchema Parity)   */
/* -------------------------------------------------------------------------- */

export type CliConfigDomain =
  | "example.com"
  | "acme-studio.example"
  | "example.org";

export interface CliMailConfigObject {
  readonly domain: CliConfigDomain;
  readonly boxes: readonly (
    | string
    | {
        readonly name: string;
        readonly displayName?: string;
        readonly type: "personal" | "shared" | "alias";
        readonly forwardTo?: readonly string[];
      }
  )[];
  readonly routes: Readonly<Record<string, readonly string[]>>;
  readonly users?: readonly {
    readonly email: string;
    readonly name: string;
    readonly boxes: readonly string[];
  }[];
  readonly spam: {
    readonly provider: "openrouter" | "none";
    readonly model: string;
    readonly threshold: number;
  };
  readonly attachments: {
    readonly maxSize: string;
    readonly largeFileStrategy: "bounce" | "store" | "byo";
    readonly storageProvider: "convex" | "s3" | "uploadthing";
  };
  readonly outbound: {
    readonly provider: "resend";
  };
  readonly catchAll: string;
}

export type CliConfigPresetId =
  | "starter-example"
  | "agency-studio"
  | "ops-monitoring";

const CLI_CONFIG_PRESET_MAP: ReadonlyMap<CliConfigPresetId, CliMailConfigObject> =
  new Map<CliConfigPresetId, CliMailConfigObject>([
    [
      "starter-example",
      Object.freeze({
        domain: "example.com" as const,
        boxes: Object.freeze([
          "hello",
          Object.freeze({
            name: "support",
            displayName: "Support Desk",
            type: "shared" as const,
          }),
          Object.freeze({
            name: "team",
            displayName: "Team Inbox",
            type: "shared" as const,
          }),
        ]),
        routes: Object.freeze({
          support: Object.freeze(["support", "team"]),
          "*": Object.freeze(["team"]),
        }),
        spam: Object.freeze({
          provider: "openrouter" as const,
          model: CLI_DEFAULT_SPAM_MODEL,
          threshold: CLI_DEFAULT_SPAM_THRESHOLD,
        }),
        attachments: Object.freeze({
          maxSize: CLI_DEFAULT_ATTACHMENT_MAX_SIZE,
          largeFileStrategy: "bounce" as const,
          storageProvider: "convex" as const,
        }),
        outbound: Object.freeze({
          provider: "resend" as const,
        }),
        catchAll: "team",
      }),
    ],
    [
      "agency-studio",
      Object.freeze({
        domain: "acme-studio.example" as const,
        boxes: Object.freeze([
          "founder",
          Object.freeze({
            name: "support",
            displayName: "Client Support",
            type: "shared" as const,
          }),
          Object.freeze({
            name: "billing",
            displayName: "Billing Ops",
            type: "shared" as const,
          }),
          Object.freeze({
            name: "hello",
            type: "alias" as const,
            forwardTo: Object.freeze(["founder@acme-studio.example"]),
          }),
        ]),
        routes: Object.freeze({
          support: Object.freeze(["support", "founder"]),
          billing: Object.freeze(["billing"]),
          "*": Object.freeze(["support"]),
        }),
        users: Object.freeze([
          Object.freeze({
            email: "ops@acme-studio.example",
            name: "Operations Lead",
            boxes: Object.freeze(["support", "billing"]),
          }),
        ]),
        spam: Object.freeze({
          provider: "openrouter" as const,
          model: CLI_DEFAULT_SPAM_MODEL,
          threshold: 0.65,
        }),
        attachments: Object.freeze({
          maxSize: CLI_DEFAULT_ATTACHMENT_MAX_SIZE,
          largeFileStrategy: "store" as const,
          storageProvider: "convex" as const,
        }),
        outbound: Object.freeze({
          provider: "resend" as const,
        }),
        catchAll: "support",
      }),
    ],
    [
      "ops-monitoring",
      Object.freeze({
        domain: "example.org" as const,
        boxes: Object.freeze([
          "ops",
          Object.freeze({
            name: "triage",
            displayName: "Ops Triage",
            type: "shared" as const,
          }),
          Object.freeze({
            name: "security",
            displayName: "Security Desk",
            type: "shared" as const,
          }),
        ]),
        routes: Object.freeze({
          security: Object.freeze(["ops", "security"]),
          "*": Object.freeze(["triage"]),
        }),
        spam: Object.freeze({
          provider: "openrouter" as const,
          model: CLI_DEFAULT_SPAM_MODEL,
          threshold: 0.75,
        }),
        attachments: Object.freeze({
          maxSize: "5mb",
          largeFileStrategy: "bounce" as const,
          storageProvider: "convex" as const,
        }),
        outbound: Object.freeze({
          provider: "resend" as const,
        }),
        catchAll: "triage",
      }),
    ],
  ]);

export function getCliMailConfigObject(
  presetId: CliConfigPresetId
): CliMailConfigObject {
  return (
    CLI_CONFIG_PRESET_MAP.get(presetId) ??
    CLI_CONFIG_PRESET_MAP.get("starter-example")!
  );
}

/* -------------------------------------------------------------------------- */
/*  CLI Command & Scenario Specification Structures                           */
/* -------------------------------------------------------------------------- */

export interface CliArgOrOptionSpec {
  readonly syntax: string;
  readonly kind: "argument" | "option";
  readonly required: boolean;
  readonly defaultValue: string;
  readonly rule: string;
}

export interface CliExitCodeSpec {
  readonly code: string;
  readonly meaning: string;
}

export interface CliScenarioPreset {
  readonly id: string;
  readonly label: string;
  readonly modeBadge: string;
  readonly description: string;
  readonly runnerPrefix:
    | "bun packages/cli/dist/index.js"
    | "node packages/cli/dist/index.js";
  readonly subcommandTokens: readonly string[];
  readonly envAssignments: readonly (readonly [string, string])[];
  readonly positionalArgs: readonly string[];
  readonly optionArgs: readonly (readonly [string, string | null])[];
  readonly configPresetId: CliConfigPresetId;
  readonly checklistLines: readonly string[];
}

export interface CliCommandSpec {
  readonly id: string;
  readonly commanderPath: string;
  readonly syntax: string;
  readonly shortSyntax: string;
  readonly description: string;
  readonly stage: CliCommandStage;
  readonly stageLabel: string;
  readonly runtimeStatus: CliRuntimeStatus;
  readonly statusBadge: "Working" | "MVP Stub";
  readonly summaryStatusLabel: string;
  readonly summaryConfigLabel: string;
  readonly summaryBehaviorLabel: string;
  readonly sourceLines: string;
  readonly prerequisites: string;
  readonly summary: string;
  readonly conversionBadge: string;
  readonly conversionNote: string;
  readonly argsAndOptions: readonly CliArgOrOptionSpec[];
  readonly envVarsUsed: readonly string[];
  readonly exitCodes: readonly CliExitCodeSpec[];
  readonly guardrails: readonly string[];
  readonly scenarios: readonly [
    CliScenarioPreset,
    CliScenarioPreset,
    CliScenarioPreset,
  ];
}

function freezeScenario(scenario: CliScenarioPreset): CliScenarioPreset {
  Object.freeze(scenario.subcommandTokens);
  scenario.envAssignments.forEach((pair) => Object.freeze(pair));
  Object.freeze(scenario.envAssignments);
  Object.freeze(scenario.positionalArgs);
  scenario.optionArgs.forEach((pair) => Object.freeze(pair));
  Object.freeze(scenario.optionArgs);
  Object.freeze(scenario.checklistLines);
  return Object.freeze(scenario);
}

function freezeCommand(spec: CliCommandSpec): CliCommandSpec {
  spec.argsAndOptions.forEach((item) => Object.freeze(item));
  Object.freeze(spec.argsAndOptions);
  Object.freeze(spec.envVarsUsed);
  spec.exitCodes.forEach((item) => Object.freeze(item));
  Object.freeze(spec.exitCodes);
  Object.freeze(spec.guardrails);
  Object.freeze(spec.scenarios);
  return Object.freeze(spec);
}

/* -------------------------------------------------------------------------- */
/*  Canonical 8 Runnable Leaf Commands (1:1 Parity With packages/cli/src)     */
/* -------------------------------------------------------------------------- */

export const CLI_REFERENCE_COMMANDS: readonly CliCommandSpec[] = Object.freeze([
  /* 1. hustlemail setup [domain] */
  freezeCommand({
    id: "setup",
    commanderPath: "setup",
    syntax: "hustlemail setup [domain]",
    shortSyntax: "hustlemail setup [domain]",
    description: "Set up email for a domain",
    stage: "bootstrap",
    stageLabel: "Bootstrap & Config",
    runtimeStatus: "working",
    statusBadge: "Working",
    summaryStatusLabel: "Working",
    summaryConfigLabel: "Writes mail.config.ts",
    summaryBehaviorLabel: "Exit 0/1 · Local file",
    sourceLines: "packages/cli/src/index.ts (L71-L200)",
    prerequisites:
      "Built workspace CLI; non-interactive runs require [domain] and exit 1 if ./mail.config.ts already exists (or is a symlink).",
    summary:
      "Validates the domain with strict RFC hostname checks, scaffolds and schema-validates ./mail.config.ts via generateExampleConfig(domain) + parseMailConfig(), and prints all 7 unified canonical DNS records.",
    conversionBadge: "Working Self-Host Workflow",
    conversionNote:
      "Skip manual config scaffolding and DNS edits: Managed Pro ($8/mo) provisions 1 custom domain with unlimited mailboxes in the dashboard.",
    argsAndOptions: [
      {
        syntax: "[domain]",
        kind: "argument",
        required: false,
        defaultValue: "Interactive prompt",
        rule: "Optional domain argument validated via strict RFC hostname label checks (ASCII letters/digits/hyphens/dots, punycode TLDs allowed, rejects whitespace/CR/LF/shell metachars/path traversal). Required in non-interactive runs.",
      },
    ],
    envVarsUsed: ["CI"],
    exitCodes: [
      {
        code: "0",
        meaning:
          "Created ./mail.config.ts and printed unified DNS note, or user cancelled an interactive prompt cleanly.",
      },
      {
        code: "1",
        meaning:
          "Invalid [domain], missing [domain] or existing/symlinked ./mail.config.ts in non-interactive mode, or filesystem write error.",
      },
    ],
    guardrails: [
      "Validates [domain] via validateDomainName(), verifies the generated config through parseAndValidateMailConfigSource() + parseMailConfig(), and refuses symlinked targets via O_NOFOLLOW.",
      "Generated starter omits spam.model and attachments.storageProvider: passes both CLI parseMailConfig() and bun run config:validate at runtime via Zod defaults, while strict TS defineMailConfig() expects defaulted nested keys.",
      "Prints all 7 unified canonical DNS records (root SPF v=spf1 include:amazonses.com include:_spf.resend.com ~all, Resend send MX/TXT, root MX, DKIM placeholder, DMARC, and CNAME mail -> mail.hustlelaunch.com) matching dns and deploy 1:1.",
    ],
    scenarios: [
      freezeScenario({
        id: "setup-example-domain",
        label: "Scaffold example.com",
        modeBadge: "Direct Arg",
        description:
          "Writes starter ./mail.config.ts for example.com without prompting when no config exists.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["setup"],
        envAssignments: [],
        positionalArgs: ["example.com"],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Writes ./mail.config.ts via generateExampleConfig('example.com') with O_NOFOLLOW symlink protection",
          "Prints all 7 unified DNS records including root SPF (include:_spf.resend.com) and mail -> mail.hustlelaunch.com",
          "Next: run `bun run config:validate` for full TS execution and SHA-256 config digest",
        ],
      }),
      freezeScenario({
        id: "setup-interactive",
        label: "Interactive Prompt",
        modeBadge: "TTY Prompt",
        description:
          "Prompts for domain with strict RFC hostname validation and confirms before overwriting existing mail.config.ts.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["setup"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Prompts for domain interactively with strict RFC hostname validation (no whitespace/metachars)",
          "If ./mail.config.ts exists, prompts overwrite confirmation (refuses symlinks; cancel exits 0)",
          "Next: commit mail.config.ts without secrets and run `bun run config:validate`",
        ],
      }),
      freezeScenario({
        id: "setup-agency-domain",
        label: "Secondary Brand",
        modeBadge: "Node Bin",
        description:
          "Runs the built CJS binary directly for a second RFC-2606 brand domain.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["setup"],
        envAssignments: [],
        positionalArgs: ["acme-studio.example"],
        optionArgs: [],
        configPresetId: "agency-studio",
        checklistLines: [
          "Invokes built packages/cli/dist/index.js directly without global npm install",
          "Creates validated ./mail.config.ts for acme-studio.example and prints unified 7-record DNS note",
          "Next: inspect mail.config.ts and verify with `bun run config:validate`",
        ],
      }),
    ],
  }),

  /* 2. hustlemail dns */
  freezeCommand({
    id: "dns",
    commanderPath: "dns",
    syntax: "hustlemail dns",
    shortSyntax: "hustlemail dns",
    description: "Show required DNS records",
    stage: "deploy-dns",
    stageLabel: "Deploy & DNS",
    runtimeStatus: "working",
    statusBadge: "Working",
    summaryStatusLabel: "Working",
    summaryConfigLabel: "Validates config",
    summaryBehaviorLabel: "Exit 0/1 · Offline",
    sourceLines: "packages/cli/src/index.ts (L1232-L1277)",
    prerequisites:
      "Requires a valid, regular (non-symlink, <=128 KiB) ./mail.config.ts passing static parseMailConfig() validation. Makes zero network or DNS calls.",
    summary:
      "Offline checklist printout that validates ./mail.config.ts with zero code execution via @hustlemail/config parseMailConfig() and prints all 7 unified canonical DNS records plus validated mailbox count.",
    conversionBadge: "Working Offline Checklist",
    conversionNote:
      "Need live RFC 6376 verification and 255-char DKIM splits? Managed Pro ($8/mo) validates DNS continuously in Settings without CLI setup.",
    argsAndOptions: [],
    envVarsUsed: [],
    exitCodes: [
      {
        code: "0",
        meaning:
          "Validated ./mail.config.ts via parseMailConfig() and printed all 7 unified DNS records.",
      },
      {
        code: "1",
        meaning:
          "./mail.config.ts is missing, symlinked/oversized, contains non-static executable expressions, or fails parseMailConfig()/domain/box validation.",
      },
    ],
    guardrails: [
      "Loads ./mail.config.ts via O_NOFOLLOW + 128 KiB cap and a zero-code-execution static parser fed into @hustlemail/config parseMailConfig() (rejecting invalid domains, empty/duplicate boxes, prototype keys, and arbitrary code).",
      "Prints the exact same 7 canonical DNS records as setup and deploy: DKIM, send MX/SPF, root MX, root SPF v=spf1 include:amazonses.com include:_spf.resend.com ~all, DMARC, and mail -> mail.hustlelaunch.com CNAME.",
      "Final hint points directly to `hustlemail test <domain>` (and `hustlemail status`), with RFC 7208 apex SPF merge and app.<domain> MX/CNAME collision notes.",
    ],
    scenarios: [
      freezeScenario({
        id: "dns-starter-checklist",
        label: "Print 7 DNS Records",
        modeBadge: "Offline",
        description:
          "Validates local mail.config.ts via parseMailConfig() and prints all 7 unified DNS records offline.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["dns"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Makes zero network calls; validates ./mail.config.ts via zero-execution parseMailConfig() (exits 1 on invalid schema)",
          "Prints 7 unified records including root SPF (include:_spf.resend.com) and mail -> mail.hustlelaunch.com",
          "Follow the printed next step and run `hustlemail test example.com` or `hustlemail status`",
        ],
      }),
      freezeScenario({
        id: "dns-agency-cutover",
        label: "Agency Zone Audit",
        modeBadge: "Node Bin",
        description:
          "Prints validated DNS checklist via built CJS binary before opening Cloudflare or Route 53.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["dns"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "agency-studio",
        checklistLines: [
          "Validates ./mail.config.ts schema, domain, and unique boxes offline under Node CJS without executing TS code",
          "Cross-check 255-char Route 53/BIND DKIM formatting in /docs/dns#formatter",
          "Verify live propagation afterward with `hustlemail test acme-studio.example`",
        ],
      }),
      freezeScenario({
        id: "dns-ops-preflight",
        label: "Ops Pre-Flight",
        modeBadge: "Zero Secrets",
        description:
          "Zero-credential offline DNS reference before wiring Resend receiving and DMARC.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["dns"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "ops-monitoring",
        checklistLines: [
          "Zero env vars or API keys required; safe to run in air-gapped terminals",
          "Root SPF includes both amazonses.com and _spf.resend.com, matching deploy and /docs/dns",
          "Prints canonical mail -> mail.hustlelaunch.com CNAME (use app.<domain> if mail.<domain> is an SMTP A/AAAA target)",
        ],
      }),
    ],
  }),

  /* 3. hustlemail deploy */
  freezeCommand({
    id: "deploy",
    commanderPath: "deploy",
    syntax: "hustlemail deploy",
    shortSyntax: "hustlemail deploy",
    description: "Deploy mail configuration changes",
    stage: "deploy-dns",
    stageLabel: "Deploy & DNS",
    runtimeStatus: "working",
    statusBadge: "Working",
    summaryStatusLabel: "Working",
    summaryConfigLabel: "Validates/creates",
    summaryBehaviorLabel: "Exit 0/1 · Resend+CF",
    sourceLines: "packages/cli/src/index.ts (L205-L1100)",
    prerequisites:
      "Non-interactive CI requires: valid ./mail.config.ts (passing parseMailConfig()), HUSTLEMAIL_DNS_PROVIDER, RESEND_API_KEY, and `resend` CLI on PATH (plus scoped CLOUDFLARE_API_TOKEN or legacy email+key when provider=cloudflare; zero curl needed).",
    summary:
      "Hardened deploy that fail-closed validates ./mail.config.ts via zero-code-execution parseMailConfig() before touching Cloudflare or Resend, runs Resend CLI via execFileSync, and provisions unified DNS records (root SPF + mail.hustlelaunch.com CNAME) via native fetch.",
    conversionBadge: "Hardened Self-Host Flow",
    conversionNote:
      "Skip Resend CLI, Cloudflare API tokens, and local .env management: Managed Pro ($8/mo) provisions 1 custom domain with unlimited mailboxes.",
    argsAndOptions: [],
    envVarsUsed: [
      "CI",
      "RESEND_API_KEY",
      "HUSTLEMAIL_DNS_PROVIDER",
      "CLOUDFLARE_API_TOKEN",
      "CF_API_TOKEN",
      "CLOUDFLARE_EMAIL",
      "CF_EMAIL",
      "CLOUDFLARE_GLOBAL_API_KEY",
      "CLOUDFLARE_API_KEY",
      "CF_API_KEY",
      "MAIL_DOMAIN",
      "DOMAIN",
      "HUSTLEMAIL_WEBMAIL_SUBDOMAIN",
      "HUSTLEMAIL_INITIAL_BOX",
    ],
    exitCodes: [
      {
        code: "0",
        meaning:
          "Completed flow to outro (note: exits 0 even if Cloudflare record creation, Resend verify, or self-test email fails), or user cancelled an interactive prompt.",
      },
      {
        code: "1",
        meaning:
          "Missing, symlinked/oversized, or schema-invalid ./mail.config.ts (failing parseMailConfig(), domain, or unique-box checks), invalid env vars/options, missing non-interactive credentials/zone, or declining interactive prompts.",
      },
    ],
    guardrails: [
      "Fails fast before any API call if ./mail.config.ts is symlinked, >128 KiB, contains executable code, or fails @hustlemail/config parseMailConfig() + domain/box/duplicate checks; warns without leaking if inline outbound.apiKey is set.",
      "Uses unified canonical DNS builders (preferring live Resend region send MX/SPF values when returned, root SPF include:amazonses.com include:_spf.resend.com ~all, and mail.hustlelaunch.com CNAME), detects Cloudflare duplicate codes 81057/81058 and CNAME conflict 81053, and skips placeholder/revoked DKIM.",
      "Zero execSync and zero curl: Resend CLI runs via execFileSync (env-only RESEND_API_KEY), Cloudflare uses native fetch with scoped CLOUDFLARE_API_TOKEN Bearer precedence, interactive prompts mask secrets, and ./.env writes enforce mode 0600 via fchmodSync.",
    ],
    scenarios: [
      freezeScenario({
        id: "deploy-ci-manual-dns",
        label: "CI + Manual DNS",
        modeBadge: "Recommended",
        description:
          "Non-interactive Resend domain deploy with manual DNS printout (zero Cloudflare credentials required).",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["deploy"],
        envAssignments: [
          ["CI", "true"],
          ["HUSTLEMAIL_DNS_PROVIDER", "manual"],
          ["RESEND_API_KEY", "<RESEND_API_KEY>"],
          ["HUSTLEMAIL_WEBMAIL_SUBDOMAIN", "mail.example.com"],
          ["HUSTLEMAIL_INITIAL_BOX", "hello"],
        ],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Validates ./mail.config.ts via zero-execution parseMailConfig() before touching Resend; warns cleanly if `resend` CLI is absent in CI",
          "Runs Resend CLI via execFileSync (env-only RESEND_API_KEY) and prints 6 unified email DNS records + mail.hustlelaunch.com CNAME",
          "Triggers `resend domains verify` and attempts self-test email; verify live DNS via `hustlemail test example.com`",
        ],
      }),
      freezeScenario({
        id: "deploy-ci-cloudflare",
        label: "CI + Cloudflare Token",
        modeBadge: "Scoped Token",
        description:
          "Non-interactive Cloudflare DNS creation using scoped CLOUDFLARE_API_TOKEN (Zone:Read + DNS:Edit) via native fetch.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["deploy"],
        envAssignments: [
          ["CI", "true"],
          ["HUSTLEMAIL_DNS_PROVIDER", "cloudflare"],
          ["CLOUDFLARE_API_TOKEN", "<CLOUDFLARE_API_TOKEN>"],
          ["RESEND_API_KEY", "<RESEND_API_KEY>"],
        ],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "agency-studio",
        checklistLines: [
          "Validates ./mail.config.ts via parseMailConfig(), then calls Cloudflare v4 via native fetch + Bearer token (zero curl)",
          "Creates unified SPF (include:_spf.resend.com) and mail.hustlelaunch.com CNAME (surfaces 81053 conflict hint for app.<domain>)",
          "Skips invalid/placeholder DKIM, detects duplicates 81057/81058, prefers live Resend region records, and redacts caught errors",
        ],
      }),
      freezeScenario({
        id: "deploy-interactive-local",
        label: "Interactive Local",
        modeBadge: "Masked TTY",
        description:
          "Interactive terminal deploy with masked password() secret prompts, 0600 .env writes, and .gitignore checks.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["deploy"],
        envAssignments: [
          ["MAIL_DOMAIN", "example.org"],
          ["HUSTLEMAIL_WEBMAIL_SUBDOMAIN", "mail.example.org"],
          ["HUSTLEMAIL_INITIAL_BOX", "ops"],
        ],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "ops-monitoring",
        checklistLines: [
          "MAIL_DOMAIN is validated and suggested only interactively when ./mail.config.ts is absent (refuses symlinks)",
          "Prompts secrets with masked password() inputs and appends RESEND_API_KEY to .env with mode 0600",
          "Warns if .env is not covered by .gitignore; HUSTLEMAIL_INITIAL_BOX does not write mailboxes to Convex",
        ],
      }),
    ],
  }),

  /* 4. hustlemail test <domain> [--provider <provider>] */
  freezeCommand({
    id: "test",
    commanderPath: "test",
    syntax: "hustlemail test <domain> [--provider <provider>]",
    shortSyntax: "hustlemail test <domain>",
    description: "Run DNS + email provider checks for a domain",
    stage: "diagnostics",
    stageLabel: "Diagnostics & Logs",
    runtimeStatus: "working",
    statusBadge: "Working",
    summaryStatusLabel: "Working",
    summaryConfigLabel: "No config needed",
    summaryBehaviorLabel: "Exit 0/1 · CI Gate",
    sourceLines: "packages/cli/src/index.ts (L1282-L1467)",
    prerequisites:
      "Does NOT require ./mail.config.ts. Optional RESEND_API_KEY + `resend` CLI on PATH enables live Resend verification check via execFileSync.",
    summary:
      "CI-ready live check validating <domain> strictly before verifying MX, anchored SPF tokens (amazonses.com / _spf.resend.com / resend.com), non-revoked DKIM (resend & hustlemail selectors), anchored DMARC, and optional Resend verification.",
    conversionBadge: "CI-Ready DNS Verifier",
    conversionNote:
      "HustleMail Pro ($8/mo) runs stepped MX, SPF, 2048-bit RSA DKIM, and Resend checks automatically with zero scripts to maintain.",
    argsAndOptions: [
      {
        syntax: "<domain>",
        kind: "argument",
        required: true,
        defaultValue: "—",
        rule: "Required target domain validated via strict RFC hostname checks before live dns.promises lookups and optional Resend domain list matching.",
      },
      {
        syntax: "--provider <provider>",
        kind: "option",
        required: false,
        defaultValue: '"resend"',
        rule: 'Email provider check mode (normalized lowercase, alphanumeric/hyphen/underscore only). Only exact "resend" triggers Resend CLI lookup when RESEND_API_KEY is set; any other valid value skips the provider API check.',
      },
    ],
    envVarsUsed: ["RESEND_API_KEY"],
    exitCodes: [
      {
        code: "0",
        meaning:
          "Zero failures (MX, SPF, DKIM, and optional Resend check passed; warnings like missing/duplicate DMARC or multiple SPF records still exit 0).",
      },
      {
        code: "1",
        meaning:
          "Invalid <domain> or --provider, missing MX, missing SPF, missing/revoked DKIM at both selectors, or unverified/missing Resend domain when RESEND_API_KEY is set.",
      },
    ],
    guardrails: [
      "Joins multi-chunk TXT records via shared helpers, enforces anchored v=spf1 exact token matching (rejecting prefix/negation spoofs) + multi-SPF RFC 7208 warnings, requires non-empty base64 p= on DKIM (rejecting revoked p=), and checks anchored DMARC policies.",
      "Missing or ENODATA/ENOTFOUND MX, SPF, and DMARC guidance prints the exact canonical defaults shared with setup/deploy/dns (inbound-smtp.us-east-1.amazonaws.com, v=spf1 include:amazonses.com include:_spf.resend.com ~all, and v=DMARC1; p=none; rua=mailto:dmarc@<domain>).",
      "When RESEND_API_KEY is set with --provider resend: invokes `resend domains list --json` via execFileSync (env-only key); malformed optional key warns and skips Resend without breaking DNS checks.",
    ],
    scenarios: [
      freezeScenario({
        id: "test-dns-and-resend",
        label: "DNS + Resend Gate",
        modeBadge: "Exit 0/1",
        description:
          "Runs full live MX/SPF/DKIM/DMARC lookups plus Resend domain verification check via RESEND_API_KEY.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["test"],
        envAssignments: [["RESEND_API_KEY", "<RESEND_API_KEY>"]],
        positionalArgs: ["example.com"],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Requires `resend` CLI on PATH when RESEND_API_KEY is set; no ./mail.config.ts required",
          "Checks MX, anchored SPF tokens, non-revoked DKIM (resend/hustlemail), anchored DMARC, and Resend status",
          "Exits 1 if MX/SPF/DKIM fail or Resend status !== 'verified'; exits 0 on pass or warnings-only",
        ],
      }),
      freezeScenario({
        id: "test-dns-only",
        label: "DNS-Only Check",
        modeBadge: "Zero Secrets",
        description:
          "Runs live MX, SPF, DKIM, and DMARC checks with zero API keys by omitting RESEND_API_KEY.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["test"],
        envAssignments: [],
        positionalArgs: ["example.com"],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Zero credentials needed; skips Resend API check and prints '(SMTP port check skipped)'",
          "Warns (exit 0) if DMARC is absent, duplicate SPF/DMARC exist, or SPF lacks exact Resend/SES include token",
          "Fails (exit 1) with canonical MX/SPF/DKIM guidance if MX, SPF, or both DKIM selectors are missing",
        ],
      }),
      freezeScenario({
        id: "test-explicit-provider",
        label: "Explicit --provider",
        modeBadge: "CI Flag",
        description:
          "Passes explicit --provider resend for a secondary domain using the workspace CJS binary.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["test"],
        envAssignments: [["RESEND_API_KEY", "<RESEND_API_KEY>"]],
        positionalArgs: ["acme-studio.example"],
        optionArgs: [["--provider", "resend"]],
        configPresetId: "agency-studio",
        checklistLines: [
          "Default --provider value is 'resend'; passing any other string skips the Resend API check",
          "Matches domainInfo.name case-insensitively from `resend domains list --json` via execFileSync",
          "Canonical CI verification gate recommended directly by `hustlemail dns`",
        ],
      }),
    ],
  }),

  /* 5. hustlemail status */
  freezeCommand({
    id: "status",
    commanderPath: "status",
    syntax: "hustlemail status",
    shortSyntax: "hustlemail status",
    description: "Check domain status and health",
    stage: "diagnostics",
    stageLabel: "Diagnostics & Logs",
    runtimeStatus: "working",
    statusBadge: "Working",
    summaryStatusLabel: "Working",
    summaryConfigLabel: "Validates config",
    summaryBehaviorLabel: "Exit 0/1 · DNS+API",
    sourceLines: "packages/cli/src/index.ts (L1105-L1227)",
    prerequisites:
      "Requires a valid, regular (non-symlink, <=128 KiB) ./mail.config.ts passing static parseMailConfig() validation. Optional RESEND_API_KEY + `resend` CLI queries Resend status via execFileSync.",
    summary:
      "Validates ./mail.config.ts with zero code execution via @hustlemail/config parseMailConfig(), displays validated domain and mailbox count, optionally fetches Resend status via execFileSync, and runs shared multi-chunk DNS checks for MX, SPF, DKIM, and DMARC.",
    conversionBadge: "Quick Local Snapshot",
    conversionNote:
      "Want continuous live DNS & Resend readiness badges without CLI polling? Managed Pro ($8/mo) surfaces live domain health in /dashboard.",
    argsAndOptions: [],
    envVarsUsed: ["RESEND_API_KEY"],
    exitCodes: [
      {
        code: "0",
        meaning:
          "Validated ./mail.config.ts via parseMailConfig() and printed status summary (exits 0 even when DNS records or Resend verification are missing).",
      },
      {
        code: "1",
        meaning:
          "./mail.config.ts is missing, symlinked/oversized, contains executable code, or fails parseMailConfig()/domain/box validation.",
      },
    ],
    guardrails: [
      "Unlike `hustlemail test <domain>`, `status` exits 0 once a valid ./mail.config.ts passes parseMailConfig()—do not rely on `status` exit codes in CI.",
      "Shares multi-chunk TXT joining, anchored SPF token matching, non-revoked DKIM checks across both resend._domainkey and hustlemail._domainkey, and anchored DMARC checks with `hustlemail test`.",
      "Without a valid RESEND_API_KEY (or if `resend` CLI errors), prints Status: unknown non-fatally and still runs all 4 DNS checks.",
    ],
    scenarios: [
      freezeScenario({
        id: "status-with-resend",
        label: "DNS + Resend Status",
        modeBadge: "Full Check",
        description:
          "Validates mail.config.ts, prints mailbox count, and queries Resend status plus MX, SPF, DKIM, and DMARC.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["status"],
        envAssignments: [["RESEND_API_KEY", "<RESEND_API_KEY>"]],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Exits 1 if ./mail.config.ts is missing or fails parseMailConfig(); prints validated domain + box count",
          "Checks MX, anchored SPF token, non-revoked DKIM (resend & hustlemail selectors), and anchored DMARC",
          "Always exits 0 once mail.config.ts is valid—use `hustlemail test example.com` for CI fail gates",
        ],
      }),
      freezeScenario({
        id: "status-dns-only",
        label: "DNS-Only Snapshot",
        modeBadge: "Zero Secrets",
        description:
          "Runs quick local DNS checks without RESEND_API_KEY (Resend status prints as unknown).",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["status"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "Prints Status: unknown when RESEND_API_KEY is unset and continues to DNS checks",
          "Validates ./mail.config.ts via zero-execution parseMailConfig() (exits 1 on invalid schema or boxes)",
          "Joins multi-chunk TXT records and inspects both resend._domainkey and hustlemail._domainkey",
        ],
      }),
      freezeScenario({
        id: "status-agency-recheck",
        label: "Post-Cutover Recheck",
        modeBadge: "Node Bin",
        description:
          "Checks DNS and Resend state for a studio domain right after DNS propagation.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["status"],
        envAssignments: [["RESEND_API_KEY", "<RESEND_API_KEY>"]],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "agency-studio",
        checklistLines: [
          "Confirms Resend status transitions from pending to verified after DNS propagation",
          "Non-fatal if `resend` CLI fails; prints validated box summary, status icon, and 4 DNS rows",
          "Follow with `hustlemail test acme-studio.example` for strict pass/fail exit code",
        ],
      }),
    ],
  }),

  /* 6. hustlemail logs [-f|--follow] */
  freezeCommand({
    id: "logs",
    commanderPath: "logs",
    syntax: "hustlemail logs [-f|--follow]",
    shortSyntax: "hustlemail logs [-f]",
    description: "Stream real-time logs",
    stage: "diagnostics",
    stageLabel: "Diagnostics & Logs",
    runtimeStatus: "stub",
    statusBadge: "MVP Stub",
    summaryStatusLabel: "MVP Stub (Demo)",
    summaryConfigLabel: "No config needed",
    summaryBehaviorLabel: "Exit 0 · Local stub",
    sourceLines: "packages/cli/src/index.ts (L1472-L1498)",
    prerequisites:
      "None—local MVP placeholder stub only. For real runtime logs, use `bunx convex logs` and the Resend Dashboard.",
    summary:
      "MVP placeholder stub that prints 5 hardcoded demo log lines with 200ms sleeps and exits immediately—even when `-f` / `--follow` is supplied. Connects to zero backend services.",
    conversionBadge: "MVP Stub — Use Live Web App",
    conversionNote:
      "CLI logs currently print simulated demo lines only. Inspect live delivery status and bounces in Managed Pro ($8/mo) or `bunx convex logs`.",
    argsAndOptions: [
      {
        syntax: "-f, --follow",
        kind: "option",
        required: false,
        defaultValue: "false",
        rule: 'Prints a trailing "Waiting for new logs... (Ctrl+C to exit)" message after the 5 demo lines and then exits 0 without opening a stream.',
      },
    ],
    envVarsUsed: [],
    exitCodes: [
      {
        code: "0",
        meaning: "Printed 5 simulated MVP demo lines and exited cleanly.",
      },
    ],
    guardrails: [
      "Truthfulness note: makes ZERO network calls and reads neither Convex nor Resend.",
      "For real self-hosted backend logs, run `bunx convex logs` against your Convex deployment and monitor webhook deliveries in the Resend Dashboard.",
      "Do not wire `hustlemail logs` into alerting, SIEM pipelines, or incident runbooks.",
    ],
    scenarios: [
      freezeScenario({
        id: "logs-default-stub",
        label: "Default Stub Output",
        modeBadge: "Simulated",
        description:
          "Prints 5 hardcoded MVP demo lines spaced 200ms apart and exits 0 (zero live telemetry).",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["logs"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "MVP PLACEHOLDER STUB: outputs 5 hardcoded sample lines only—zero live Convex or Resend data",
          "Makes zero network requests and does not read ./mail.config.ts or env vars",
          "Production alternative: run `bunx convex logs` and check delivery events in Resend Dashboard",
        ],
      }),
      freezeScenario({
        id: "logs-short-follow",
        label: "Short -f Flag",
        modeBadge: "Simulated",
        description:
          "Demonstrates the `-f` option; prints waiting notice after sample lines and exits immediately.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["logs"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [["-f", null]],
        configPresetId: "ops-monitoring",
        checklistLines: [
          "MVP PLACEHOLDER STUB: `-f` prints a static waiting notice and still exits 0 without streaming",
          "Use `bunx convex logs` (or `bunx convex logs --history 50`) for real Convex function logs",
          "Hosted Pro ($8/mo) surfaces per-message delivery & bounce states directly in Web Mail",
        ],
      }),
      freezeScenario({
        id: "logs-long-follow",
        label: "Long --follow Flag",
        modeBadge: "Node Bin",
        description:
          "Invokes `--follow` via the built workspace binary; identical simulated MVP behavior.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["logs"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [["--follow", null]],
        configPresetId: "agency-studio",
        checklistLines: [
          "MVP PLACEHOLDER STUB: identical demo output to `-f` with zero live socket or polling",
          "Do not automate monitoring around `hustlemail logs`",
          "Use Convex Dashboard / `bunx convex logs` for live webhook and outbound worker diagnostics",
        ],
      }),
    ],
  }),

  /* 7. hustlemail users list */
  freezeCommand({
    id: "users-list",
    commanderPath: "users list",
    syntax: "hustlemail users list",
    shortSyntax: "hustlemail users list",
    description: "List all users",
    stage: "mailboxes",
    stageLabel: "Mailboxes",
    runtimeStatus: "stub",
    statusBadge: "MVP Stub",
    summaryStatusLabel: "MVP Stub (Demo)",
    summaryConfigLabel: "No config needed",
    summaryBehaviorLabel: "Exit 0 · Local stub",
    sourceLines: "packages/cli/src/index.ts (L1501-L1517)",
    prerequisites:
      "None—local MVP placeholder stub only. Manage real team members and mailbox RBAC in the Web Dashboard.",
    summary:
      "MVP placeholder stub under the `users` command group that prints 3 hardcoded sample user rows to stdout without reading ./mail.config.ts, Clerk, or Convex.",
    conversionBadge: "MVP Stub — Use Web Dashboard",
    conversionNote:
      "CLI user listing prints static demo rows only. Manage real owner, member, and readonly mailbox roles live in Pro ($8/mo) or Free ($0).",
    argsAndOptions: [],
    envVarsUsed: [],
    exitCodes: [
      {
        code: "0",
        meaning: "Printed 3 hardcoded sample user lines and exited cleanly.",
      },
    ],
    guardrails: [
      "Truthfulness note: does NOT read mail.config.ts `users[]`, Clerk users, or Convex `mailboxAccess` records.",
      "Live multi-tenant mailbox access uses verified-email consent invitations (`owner`, `member`, `readonly`) managed exclusively in the Web Dashboard.",
      "Use `mail.config.ts` `users[]` only as declarative repo documentation validated by `bun run config:validate`.",
    ],
    scenarios: [
      freezeScenario({
        id: "users-list-stub",
        label: "Default Stub Output",
        modeBadge: "Simulated",
        description:
          "Prints 3 static sample rows via `bun packages/cli/dist/index.js users list` without querying any backend.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["users", "list"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "starter-example",
        checklistLines: [
          "MVP PLACEHOLDER STUB: prints 3 hardcoded sample users only—ignores mail.config.ts & Convex",
          "Makes zero network calls and requires zero credentials",
          "Production alternative: inspect live mailbox members and pending invites in Web Dashboard",
        ],
      }),
      freezeScenario({
        id: "users-list-node-bin",
        label: "Workspace CJS Binary",
        modeBadge: "Node Bin",
        description:
          "Runs `users list` via the built packages/cli/dist/index.js binary; identical static stub output.",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["users", "list"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "agency-studio",
        checklistLines: [
          "MVP PLACEHOLDER STUB: verifies Commander `users` subcommand group registration only",
          "Does NOT reflect real Clerk identities or Convex `mailboxAccess` rows",
          "See /docs/security#tenant-isolation for verified-email RBAC & consent invitation architecture",
        ],
      }),
      freezeScenario({
        id: "users-list-ops-audit",
        label: "RBAC Audit Reminder",
        modeBadge: "Read-Only",
        description:
          "Reference invocation reminding operators to audit live team permissions in Dashboard, not CLI.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["users", "list"],
        envAssignments: [],
        positionalArgs: [],
        optionArgs: [],
        configPresetId: "ops-monitoring",
        checklistLines: [
          "MVP PLACEHOLDER STUB: output never changes regardless of repo or workspace state",
          "Validate declared `users[]` schema syntax locally with `bun run config:validate`",
          "Audit real `owner` / `member` / `readonly` assignments in HustleMail Web Dashboard",
        ],
      }),
    ],
  }),

  /* 8. hustlemail users add <email> [-n|--name <name>] */
  freezeCommand({
    id: "users-add",
    commanderPath: "users add",
    syntax: "hustlemail users add <email> [-n|--name <name>]",
    shortSyntax: "hustlemail users add <email>",
    description: "Add a new user",
    stage: "mailboxes",
    stageLabel: "Mailboxes",
    runtimeStatus: "stub",
    statusBadge: "MVP Stub",
    summaryStatusLabel: "MVP Stub (Demo)",
    summaryConfigLabel: "No config needed",
    summaryBehaviorLabel: "Exit 0/1 · Local echo",
    sourceLines: "packages/cli/src/index.ts (L1522-L1546)",
    prerequisites:
      "None—local MVP placeholder stub only. Invite real team members through the Web Dashboard consent flow.",
    summary:
      "MVP placeholder stub under `users` that validates <email> and optional --name, then echoes `✓ Added user: <name> <<email>>` to stdout without modifying mail.config.ts, Clerk, or Convex.",
    conversionBadge: "MVP Stub — Use Web Dashboard",
    conversionNote:
      "CLI `users add` only echoes locally with zero backend write. Send verified consent invitations in the hosted Web Mail app ($0 Free / $8/mo Pro).",
    argsAndOptions: [
      {
        syntax: "<email>",
        kind: "argument",
        required: true,
        defaultValue: "—",
        rule: "Required email address validated via strict RFC local-part and hostname checks (exits 1 if invalid); echoed locally with zero backend write.",
      },
      {
        syntax: "-n, --name <name>",
        kind: "option",
        required: false,
        defaultValue: 'email.split("@")[0]',
        rule: "Optional display name validated against control characters and max 120 chars; falls back to the local-part before '@' when omitted.",
      },
    ],
    envVarsUsed: [],
    exitCodes: [
      {
        code: "0",
        meaning: "Validated inputs and echoed local confirmation line without writing any file or database.",
      },
      {
        code: "1",
        meaning: "Invalid <email> format or disallowed control characters in -n/--name.",
      },
    ],
    guardrails: [
      "Truthfulness note: does NOT edit ./mail.config.ts, does NOT create Clerk accounts, and does NOT send Convex mailbox invitations.",
      "Live HustleMail enforces anti-enumeration consent-based invitations with verified Clerk email matching in the Web Dashboard (up to 25 members/mailbox, 100 pending invites/domain).",
      "Use strictly RFC-2606 example addresses when testing the local CLI stub.",
    ],
    scenarios: [
      freezeScenario({
        id: "users-add-short-flag",
        label: "With -n Display Name",
        modeBadge: "Local Echo",
        description:
          "Passes required RFC-2606 email and short `-n` display name; echoes locally with zero DB write.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["users", "add"],
        envAssignments: [],
        positionalArgs: ["ops@example.com"],
        optionArgs: [["-n", "Operations Lead"]],
        configPresetId: "starter-example",
        checklistLines: [
          "MVP PLACEHOLDER STUB: prints `✓ Added user: Operations Lead <ops@example.com>` locally only",
          "Writes zero changes to ./mail.config.ts, Clerk, or Convex",
          "Production alternative: send consent-based mailbox invitations in the Web Dashboard",
        ],
      }),
      freezeScenario({
        id: "users-add-long-flag",
        label: "With --name Flag",
        modeBadge: "Local Echo",
        description:
          "Passes explicit `--name` long option using POSIX single quotes around multi-word display names.",
        runnerPrefix: "bun packages/cli/dist/index.js",
        subcommandTokens: ["users", "add"],
        envAssignments: [],
        positionalArgs: ["support@acme-studio.example"],
        optionArgs: [["--name", "Support Desk"]],
        configPresetId: "agency-studio",
        checklistLines: [
          "MVP PLACEHOLDER STUB: single-quoted `--name 'Support Desk'` is validated and echoed locally only",
          "Validates email format & display name, but does not mutate team access or config",
          "Add real teammates with verified Clerk email consent in Dashboard Mailbox Settings",
        ],
      }),
      freezeScenario({
        id: "users-add-default-name",
        label: "Default Local-Part",
        modeBadge: "Omit -n",
        description:
          "Omits `-n`/`--name` so the stub falls back to `email.split('@')[0]` ('billing').",
        runnerPrefix: "node packages/cli/dist/index.js",
        subcommandTokens: ["users", "add"],
        envAssignments: [],
        positionalArgs: ["billing@example.org"],
        optionArgs: [],
        configPresetId: "ops-monitoring",
        checklistLines: [
          "MVP PLACEHOLDER STUB: omits `-n`, falling back to local-part 'billing' in stdout echo",
          "Zero filesystem, Clerk, or Convex side effects",
          "To declare team metadata in git, edit mail.config.ts `users[]` and run `bun run config:validate`",
        ],
      }),
    ],
  }),
]);

export const TOTAL_DOCUMENTED_CLI_COMMANDS = CLI_REFERENCE_COMMANDS.length;
export const TOTAL_WORKING_CLI_COMMANDS = CLI_REFERENCE_COMMANDS.filter(
  (cmd) => cmd.runtimeStatus === "working"
).length;
export const TOTAL_STUB_CLI_COMMANDS = CLI_REFERENCE_COMMANDS.filter(
  (cmd) => cmd.runtimeStatus === "stub"
).length;
export const TOTAL_CLI_ENV_VARS = ALLOWED_CLI_ENV_VAR_NAMES.size;

/* -------------------------------------------------------------------------- */
/*  Prototype-Safe Lookups & Filtering                                        */
/* -------------------------------------------------------------------------- */

const CLI_STAGE_SET: ReadonlySet<string> = new Set(CLI_STAGE_IDS);
const CLI_OUTPUT_TAB_SET: ReadonlySet<string> = new Set(CLI_OUTPUT_TAB_IDS);

const CLI_COMMAND_MAP: ReadonlyMap<string, CliCommandSpec> = new Map(
  CLI_REFERENCE_COMMANDS.map((cmd) => [cmd.id, cmd])
);

const CLI_SCENARIO_MAP_BY_COMMAND: ReadonlyMap<
  string,
  ReadonlyMap<string, CliScenarioPreset>
> = new Map(
  CLI_REFERENCE_COMMANDS.map((cmd) => [
    cmd.id,
    new Map(cmd.scenarios.map((sc) => [sc.id, sc])),
  ])
);

export const DEFAULT_CLI_STAGE: CliStageId = "all";
export const DEFAULT_CLI_COMMAND_ID: string = CLI_REFERENCE_COMMANDS[0].id;
export const DEFAULT_CLI_SCENARIO_ID: string =
  CLI_REFERENCE_COMMANDS[0].scenarios[0].id;
export const DEFAULT_CLI_OUTPUT_TAB: CliOutputTabId = "command";

export function normalizeCliStage(input: unknown): CliStageId {
  if (typeof input === "string" && CLI_STAGE_SET.has(input)) {
    return input as CliStageId;
  }
  return DEFAULT_CLI_STAGE;
}

export function normalizeCliOutputTab(input: unknown): CliOutputTabId {
  if (typeof input === "string" && CLI_OUTPUT_TAB_SET.has(input)) {
    return input as CliOutputTabId;
  }
  return DEFAULT_CLI_OUTPUT_TAB;
}

export function getCliCommandById(id: unknown): CliCommandSpec | undefined {
  if (typeof id !== "string") return undefined;
  return CLI_COMMAND_MAP.get(id);
}

export function resolveCliCommand(id: unknown): CliCommandSpec {
  return getCliCommandById(id) ?? CLI_REFERENCE_COMMANDS[0];
}

export function getCliCommandsByStage(
  stage: unknown
): readonly CliCommandSpec[] {
  const safeStage = normalizeCliStage(stage);
  if (safeStage === "all") return CLI_REFERENCE_COMMANDS;
  return CLI_REFERENCE_COMMANDS.filter((cmd) => cmd.stage === safeStage);
}

export function getCliStageCount(stage: unknown): number {
  return getCliCommandsByStage(stage).length;
}

export function getCliScenario(
  commandId: unknown,
  scenarioId: unknown
): CliScenarioPreset | undefined {
  if (typeof commandId !== "string" || typeof scenarioId !== "string") {
    return undefined;
  }
  return CLI_SCENARIO_MAP_BY_COMMAND.get(commandId)?.get(scenarioId);
}

export function resolveCliCommandAndScenario(
  commandId: unknown,
  scenarioId: unknown
): {
  readonly command: CliCommandSpec;
  readonly scenario: CliScenarioPreset;
} {
  const command = resolveCliCommand(commandId);
  const scenario =
    (typeof scenarioId === "string"
      ? CLI_SCENARIO_MAP_BY_COMMAND.get(command.id)?.get(scenarioId)
      : undefined) ?? command.scenarios[0];
  return { command, scenario };
}

/* -------------------------------------------------------------------------- */
/*  POSIX Single-Quote-Safe Command, mail.config.ts & Markdown Exporters      */
/* -------------------------------------------------------------------------- */

/**
 * Strips C0 control chars, DEL, C1 control chars (`\u0080-\u009f`, e.g., 8-bit CSI),
 * JS line separators (`\u2028-\u2029`), and Unicode BiDi override/isolate controls
 * against terminal copy-paste spoofing.
 */
const UNSAFE_SHELL_CONTROL_RE =
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;

/**
 * Strips terminal/BiDi control characters, escapes embedded single quotes via
 * POSIX `'\''`, and wraps the result in single quotes so shell expansions
 * (`$()`, backticks, variables, `<` / `>` redirections) can never execute.
 */
export function escapePosixSingleQuote(raw: string): string {
  const clean = String(raw).replace(UNSAFE_SHELL_CONTROL_RE, "");
  return `'${clean.replace(/'/g, "'\\''")}'`;
}

/**
 * Generates a deterministic, POSIX single-quote-safe shell invocation + expected
 * terminal verification checklist using strictly RFC-2606 example domains and
 * single-quoted `<UPPER_SNAKE_CASE>` placeholders.
 */
export function buildCliCommandSnippet(
  commandId: unknown,
  scenarioId?: unknown
): string {
  const { command, scenario } = resolveCliCommandAndScenario(
    commandId,
    scenarioId
  );

  const lines: string[] = [
    `# ${command.syntax} — ${scenario.label} (${command.statusBadge})`,
    `# Source: ${command.sourceLines}`,
  ];

  const envLines: string[] = [];
  for (const [envKey, envVal] of scenario.envAssignments) {
    if (!ALLOWED_CLI_ENV_VAR_NAMES.has(envKey)) continue;
    envLines.push(`${envKey}=${escapePosixSingleQuote(envVal)} \\`);
  }

  const parts: string[] = [
    scenario.runnerPrefix,
    ...scenario.subcommandTokens,
  ];
  for (const arg of scenario.positionalArgs) {
    parts.push(escapePosixSingleQuote(arg));
  }
  for (const [flag, flagVal] of scenario.optionArgs) {
    if (flagVal === null) {
      parts.push(flag);
    } else {
      parts.push(`${flag} ${escapePosixSingleQuote(flagVal)}`);
    }
  }

  if (envLines.length > 0) {
    lines.push(...envLines);
    lines.push(`  ${parts.join(" ")}`);
  } else {
    lines.push(parts.join(" "));
  }

  lines.push("");
  lines.push("# Expected terminal behavior & verification checklist:");
  for (const note of scenario.checklistLines) {
    lines.push(`# - ${note}`);
  }

  return lines.join("\n");
}

/**
 * Formats a deterministic, zero-secret, strictly typed `mail.config.ts` file
 * matching BOTH `MailConfigSchema.safeParse()` and `defineMailConfig()` in
 * `packages/config/src/index.ts` (never embedding `outbound.apiKey`).
 */
export function formatCliMailConfigTs(
  commandId: unknown,
  scenarioId?: unknown
): string {
  const { scenario } = resolveCliCommandAndScenario(commandId, scenarioId);
  const cfg = getCliMailConfigObject(scenario.configPresetId);

  const boxLines = cfg.boxes.map((box) => {
    if (typeof box === "string") {
      return `    ${JSON.stringify(box)},`;
    }
    const fields: string[] = [
      `name: ${JSON.stringify(box.name)}`,
      ...(box.displayName
        ? [`displayName: ${JSON.stringify(box.displayName)}`]
        : []),
      `type: ${JSON.stringify(box.type)}`,
      ...(box.forwardTo
        ? [`forwardTo: [${box.forwardTo.map((f) => JSON.stringify(f)).join(", ")}]`]
        : []),
    ];
    return `    { ${fields.join(", ")} },`;
  });

  const routeLines = Object.entries(cfg.routes).map(([key, targets]) => {
    const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)
      ? key
      : JSON.stringify(key);
    const list = targets.map((t) => JSON.stringify(t)).join(", ");
    return `    ${safeKey}: [${list}],`;
  });

  const userBlock = cfg.users
    ? [
        "  users: [",
        ...cfg.users.map(
          (u) =>
            `    { email: ${JSON.stringify(u.email)}, name: ${JSON.stringify(u.name)}, boxes: [${u.boxes.map((b) => JSON.stringify(b)).join(", ")}] },`
        ),
        "  ],",
      ]
    : [];

  return [
    'import { defineMailConfig } from "@hustlemail/config";',
    "",
    "export default defineMailConfig({",
    `  domain: ${JSON.stringify(cfg.domain)},`,
    "  boxes: [",
    ...boxLines,
    "  ],",
    "  routes: {",
    ...routeLines,
    "  },",
    ...userBlock,
    "  spam: {",
    `    provider: ${JSON.stringify(cfg.spam.provider)},`,
    `    model: ${JSON.stringify(cfg.spam.model)},`,
    `    threshold: ${cfg.spam.threshold},`,
    "  },",
    "  attachments: {",
    `    maxSize: ${JSON.stringify(cfg.attachments.maxSize)},`,
    `    largeFileStrategy: ${JSON.stringify(cfg.attachments.largeFileStrategy)},`,
    `    storageProvider: ${JSON.stringify(cfg.attachments.storageProvider)},`,
    "  },",
    "  // Supply RESEND_API_KEY via runtime env only (never commit apiKey)",
    "  outbound: {",
    `    provider: ${JSON.stringify(cfg.outbound.provider)},`,
    "  },",
    `  catchAll: ${JSON.stringify(cfg.catchAll)},`,
    "});",
  ].join("\n");
}

/**
 * Pure, prototype-safe, closed-allowlist URL scenario deep-link helpers for
 * `/docs/cli#cli-command-builder` (`cli_stage`, `cli_cmd`, `cli_scenario`,
 * `cli_tab`).
 *
 * Security invariants:
 * - Rejects overlong strings, raw or decoded control chars, `#` fragments,
 *   double-leading-`?` smuggling, prototype keys, unknown tokens, and HPP
 *   duplicate keys on any allowlisted `cli_*` parameter (failing closed
 *   silently to defaults with zero arbitrary string echo).
 */

const CLI_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "cli_stage",
  "cli_cmd",
  "cli_scenario",
  "cli_tab",
] as const);

const CLI_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const CLI_TOKEN_RE = /^[a-z0-9-]{1,64}$/;

export interface CliBuilderShareState {
  readonly stage: CliStageId;
  readonly commandId: string;
  readonly scenarioId: string;
  readonly activeTab: CliOutputTabId;
}

export interface CliBuilderShareInput {
  readonly stage?: unknown;
  readonly commandId?: unknown;
  readonly scenarioId?: unknown;
  readonly activeTab?: unknown;
}

export interface ParsedCliBuilderParams extends CliBuilderShareState {
  readonly hasExplicitParams: boolean;
}

export const DEFAULT_CLI_BUILDER_STATE: CliBuilderShareState = Object.freeze({
  stage: DEFAULT_CLI_STAGE,
  commandId: DEFAULT_CLI_COMMAND_ID,
  scenarioId: DEFAULT_CLI_SCENARIO_ID,
  activeTab: DEFAULT_CLI_OUTPUT_TAB,
});

function getSingleCliSearchParam(
  params: URLSearchParams,
  key: string
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  if (
    val.length === 0 ||
    val.length > MAX_CLI_TOKEN_LENGTH ||
    CLI_CONTROL_CHAR_RE.test(val) ||
    !CLI_TOKEN_RE.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedCliParams(
  state: CliBuilderShareState,
  hasExplicitParams: boolean
): ParsedCliBuilderParams {
  return Object.freeze({
    stage: state.stage,
    commandId: state.commandId,
    scenarioId: state.scenarioId,
    activeTab: state.activeTab,
    hasExplicitParams,
  });
}

export function normalizeCliBuilderState(
  input?: CliBuilderShareInput | null
): CliBuilderShareState {
  const safe =
    input !== null && typeof input === "object"
      ? (input as CliBuilderShareInput)
      : {};

  let stage: CliStageId = normalizeCliStage(safe.stage);
  const explicitCmd = getCliCommandById(safe.commandId);

  let command: CliCommandSpec;
  if (explicitCmd) {
    command = explicitCmd;
    if (stage !== "all" && command.stage !== stage) {
      stage = DEFAULT_CLI_STAGE;
    }
  } else if (stage !== "all") {
    command = getCliCommandsByStage(stage)[0] ?? CLI_REFERENCE_COMMANDS[0];
  } else {
    command = CLI_REFERENCE_COMMANDS[0];
  }

  const scenario =
    (typeof safe.scenarioId === "string"
      ? CLI_SCENARIO_MAP_BY_COMMAND.get(command.id)?.get(safe.scenarioId)
      : undefined) ?? command.scenarios[0];

  const activeTab: CliOutputTabId = normalizeCliOutputTab(safe.activeTab);

  return Object.freeze({
    stage,
    commandId: command.id,
    scenarioId: scenario.id,
    activeTab,
  });
}

/**
 * Parses `/docs/cli` query parameters (`cli_stage`, `cli_cmd`, `cli_scenario`,
 * `cli_tab`) strictly against closed allowlists with up-front HPP duplicate-key
 * rejection and zero arbitrary string echo.
 */
export function parseCliBuilderSearchParams(
  search: string
): ParsedCliBuilderParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_CLI_SEARCH_LENGTH ||
    CLI_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedCliParams(DEFAULT_CLI_BUILDER_STATE, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedCliParams(DEFAULT_CLI_BUILDER_STATE, false);
  }

  const params = new URLSearchParams(query);

  // Up-front HPP protection: any duplicated allowlisted key fails closed to defaults
  for (const key of CLI_ALLOWLISTED_QUERY_KEYS) {
    if (params.getAll(key).length > 1) {
      return freezeParsedCliParams(DEFAULT_CLI_BUILDER_STATE, false);
    }
  }

  let stage: CliStageId = DEFAULT_CLI_STAGE;
  let cliStageValid = false;
  let command: CliCommandSpec = CLI_REFERENCE_COMMANDS[0];
  let cliCmdValid = false;
  let scenario: CliScenarioPreset = command.scenarios[0];
  let activeTab: CliOutputTabId = DEFAULT_CLI_OUTPUT_TAB;
  let hasExplicitParams = false;

  const rawStage = getSingleCliSearchParam(params, "cli_stage");
  if (rawStage !== null && CLI_STAGE_SET.has(rawStage)) {
    stage = rawStage as CliStageId;
    cliStageValid = true;
    hasExplicitParams = true;
  }

  const rawCmd = getSingleCliSearchParam(params, "cli_cmd");
  const matchedCmd = rawCmd !== null ? getCliCommandById(rawCmd) : undefined;
  if (matchedCmd) {
    command = matchedCmd;
    scenario = matchedCmd.scenarios[0];
    cliCmdValid = true;
    hasExplicitParams = true;
    if (stage !== "all" && matchedCmd.stage !== stage) {
      stage = DEFAULT_CLI_STAGE;
    }
  } else if (cliStageValid && stage !== "all") {
    const stageCommands = getCliCommandsByStage(stage);
    if (stageCommands.length > 0) {
      command = stageCommands[0];
      scenario = command.scenarios[0];
    }
  }

  // Gate cli_scenario against partial-confusion when cli_cmd or cli_stage is invalid
  const allowScenarioParam =
    cliCmdValid ||
    (!params.has("cli_cmd") && (!params.has("cli_stage") || cliStageValid));
  if (allowScenarioParam) {
    const rawScenario = getSingleCliSearchParam(params, "cli_scenario");
    if (rawScenario !== null) {
      const matchedScenario = CLI_SCENARIO_MAP_BY_COMMAND.get(command.id)?.get(
        rawScenario
      );
      if (matchedScenario) {
        scenario = matchedScenario;
        hasExplicitParams = true;
      }
    }
  }

  const rawTab = getSingleCliSearchParam(params, "cli_tab");
  if (rawTab !== null && CLI_OUTPUT_TAB_SET.has(rawTab)) {
    activeTab = rawTab as CliOutputTabId;
    hasExplicitParams = true;
  }

  return freezeParsedCliParams(
    Object.freeze({
      stage,
      commandId: command.id,
      scenarioId: scenario.id,
      activeTab,
    }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/cli#cli-command-builder`, omitting default
 * values so shared links stay compact and strictly within the allowlisted ASCII charset.
 */
export function buildCliBuilderShareUrl(
  state?: CliBuilderShareInput | null
): string {
  const normalized = normalizeCliBuilderState(state);
  const stageCommands = getCliCommandsByStage(normalized.stage);
  const defaultCommandForStage =
    stageCommands[0] ?? CLI_REFERENCE_COMMANDS[0];
  const resolvedCommand = resolveCliCommand(normalized.commandId);
  const queryParts: string[] = [];

  if (normalized.stage !== DEFAULT_CLI_STAGE) {
    queryParts.push(`cli_stage=${normalized.stage}`);
  }
  if (normalized.commandId !== defaultCommandForStage.id) {
    queryParts.push(`cli_cmd=${normalized.commandId}`);
  }
  if (normalized.scenarioId !== resolvedCommand.scenarios[0].id) {
    queryParts.push(`cli_scenario=${normalized.scenarioId}`);
  }
  if (normalized.activeTab !== DEFAULT_CLI_OUTPUT_TAB) {
    queryParts.push(`cli_tab=${normalized.activeTab}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${CLI_SHARE_ORIGIN}${CLI_DOCS_CANONICAL_PATH}${queryString}#${CLI_DOCS_BUILDER_ANCHOR_ID}`;
}

/**
 * Generates a complete, zero-PII Markdown CLI runbook for the selected command
 * and RFC-2606 scenario, including verified flags, env vars, exit codes, POSIX-safe
 * command block, typed `mail.config.ts` block, canonical reopen link, and
 * security/truthfulness notes. Always reconstructs the canonical reopen URL
 * strictly from normalized allowlist state (ignoring any untrusted `_shareUrl`).
 */
export function formatCliCommandSpecMarkdown(
  commandId: unknown,
  scenarioId?: unknown,
  _shareUrl?: string
): string {
  void _shareUrl;
  const { command, scenario } = resolveCliCommandAndScenario(
    commandId,
    scenarioId
  );

  const cmdSnippet = buildCliCommandSnippet(command.id, scenario.id);
  const configSnippet = formatCliMailConfigTs(command.id, scenario.id);
  const safeShareUrl = buildCliBuilderShareUrl({
    commandId: command.id,
    scenarioId: scenario.id,
  });

  const argLines =
    command.argsAndOptions.length > 0
      ? command.argsAndOptions.map(
          (item) =>
            `- \`${item.syntax}\` (${item.kind}, ${item.required ? "required" : "optional"}, default: ${item.defaultValue}): ${item.rule}`
        )
      : ["- None (standard Commander `-h, --help` only)."];

  const envLines =
    command.envVarsUsed.length > 0
      ? command.envVarsUsed.map((name) => `- \`${name}\``)
      : ["- None."];

  const exitLines = command.exitCodes.map(
    (e) => `- **Exit ${e.code}**: ${e.meaning}`
  );
  const guardrailLines = command.guardrails.map((g) => `- ${g}`);

  return [
    `# HustleMail CLI Runbook — \`${command.syntax}\``,
    "",
    `- **Package**: \`${CLI_PACKAGE_NAME}@${CLI_PACKAGE_VERSION}\` (monorepo workspace bin \`${CLI_BIN_NAME}\` -> \`${CLI_BIN_ENTRY}\`)`,
    `- **Source**: \`${command.sourceLines}\``,
    `- **Workflow Stage**: ${command.stageLabel}`,
    `- **Runtime Status**: ${command.statusBadge} (${command.summaryStatusLabel})`,
    `- **Selected Scenario**: ${scenario.label} (${scenario.modeBadge})`,
    `- **Prerequisites**: ${command.prerequisites}`,
    `- **Reopen in CLI Builder**: ${safeShareUrl}`,
    "",
    "## Summary",
    command.summary,
    "",
    "## Arguments & Options",
    ...argLines,
    "",
    "## Environment Variables Read",
    ...envLines,
    "",
    "## Exit Codes",
    ...exitLines,
    "",
    "## Verified Guardrails & Truthfulness Notes",
    ...guardrailLines,
    "",
    "## Single-Quote-Safe CLI Command (Placeholder Credentials Only)",
    "```bash",
    cmdSnippet,
    "```",
    "",
    "## Verified `mail.config.ts` Reference (RFC-2606 · Zero Secrets)",
    "```ts",
    configSnippet,
    "```",
    "",
    "## Pre-Deploy Config Validation",
    "```bash",
    "bun run config:validate",
    "```",
  ].join("\n");
}
