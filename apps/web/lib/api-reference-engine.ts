/**
 * Pure, zero-import API & Webhook Reference catalog, single-quote-safe cURL generator,
 * synthetic RFC-2606 request/response JSON previewer, prototype-safe URL scenario
 * deep-link helpers, Markdown endpoint spec exporter, and closed-allowlist zero-PII
 * telemetry helpers for `/docs/api#api-webhook-reference-builder`.
 *
 * Security, Isolation & Truthfulness invariants:
 * - ZERO imports or `export ... from` statements of any kind (safe under Vercel
 *   Root Directory `apps/web` and 1:1 parity-tested against `apps/web/app/api/**`
 *   and `convex/http.ts` in `acquisition.test.js`).
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals,
 *   ZERO `Date.now()` / `new Date(` / `Math.random()` / `crypto.*`.
 * - Documents strictly the 13 live routes shipped today (10 Next.js Web API routes +
 *   3 Convex HTTP Actions) — zero fabricated static REST API keys or unshipped routes.
 * - Strictly RFC-2606 example domains (`example.com`, `mail.example.com`) and
 *   `<UPPER_SNAKE_CASE>` placeholder tokens (gitleaks-clean).
 * - Prototype-key-safe `ReadonlyMap` / `ReadonlySet` lookups everywhere.
 * @module lib/api-reference-engine
 */

/* -------------------------------------------------------------------------- */
/*  Canonical Share URL Constants (Single Source of Truth)                    */
/* -------------------------------------------------------------------------- */

export const API_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const API_DOCS_CANONICAL_PATH = "/docs/api" as const;
export const API_DOCS_BUILDER_ANCHOR_ID =
  "api-webhook-reference-builder" as const;

export const MAX_API_SEARCH_LENGTH = 512 as const;
export const MAX_API_TOKEN_LENGTH = 64 as const;

/* -------------------------------------------------------------------------- */
/*  Closed-Allowlist Zero-PII Telemetry (mirrors apps/web/lib/analytics.ts)   */
/* -------------------------------------------------------------------------- */

export const API_REF_ANALYTICS_CUSTOM_EVENT = "hustlemail:analytics" as const;

export const API_REF_TELEMETRY_SURFACES = Object.freeze([
  "docs_api_builder",
  "docs_api_page",
] as const);

export type ApiRefTelemetrySurface =
  (typeof API_REF_TELEMETRY_SURFACES)[number];

export const API_REF_TELEMETRY_EVENTS = Object.freeze([
  "api_ref_category_filtered",
  "api_ref_endpoint_selected",
  "api_ref_scenario_selected",
  "api_ref_output_tab_changed",
  "api_ref_curl_copied",
  "api_ref_json_copied",
  "api_ref_markdown_copied",
  "api_ref_link_copied",
  "api_ref_builder_reset",
  "api_ref_cta_clicked",
] as const);

export type ApiRefTelemetryEvent = (typeof API_REF_TELEMETRY_EVENTS)[number];

export const ALLOWED_API_REF_TELEMETRY_SURFACES: ReadonlySet<string> = new Set(
  API_REF_TELEMETRY_SURFACES
);

export const ALLOWED_API_REF_TELEMETRY_EVENTS: ReadonlySet<string> = new Set(
  API_REF_TELEMETRY_EVENTS
);

export const ALLOWED_API_REF_SURFACE_EVENTS: Readonly<
  Record<ApiRefTelemetrySurface, readonly ApiRefTelemetryEvent[]>
> = Object.freeze({
  docs_api_builder: Object.freeze([
    "api_ref_category_filtered",
    "api_ref_endpoint_selected",
    "api_ref_scenario_selected",
    "api_ref_output_tab_changed",
    "api_ref_curl_copied",
    "api_ref_json_copied",
    "api_ref_markdown_copied",
    "api_ref_link_copied",
    "api_ref_builder_reset",
    "api_ref_cta_clicked",
  ] as const),
  docs_api_page: Object.freeze(["api_ref_cta_clicked"] as const),
});

const ALLOWED_API_REF_PAIR_SET: ReadonlySet<string> = new Set(
  Object.entries(ALLOWED_API_REF_SURFACE_EVENTS).flatMap(([surface, events]) =>
    events.map((event) => `${surface}:${event}`)
  )
);

const EMPTY_TELEMETRY_ATTRS: Readonly<Record<string, never>> = Object.freeze(
  {}
);

export function isAllowedApiRefSurfaceEvent(
  surface: unknown,
  event: unknown
): boolean {
  if (typeof surface !== "string" || typeof event !== "string") return false;
  if (
    !ALLOWED_API_REF_TELEMETRY_SURFACES.has(surface) ||
    !ALLOWED_API_REF_TELEMETRY_EVENTS.has(event)
  ) {
    return false;
  }
  return ALLOWED_API_REF_PAIR_SET.has(`${surface}:${event}`);
}

export function buildApiRefTelemetryAttributes(params: {
  readonly event: unknown;
  readonly surface: unknown;
}):
  | Readonly<{
      readonly "data-analytics-event": ApiRefTelemetryEvent;
      readonly "data-analytics-surface": ApiRefTelemetrySurface;
    }>
  | Readonly<Record<string, never>> {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedApiRefSurfaceEvent(params.surface, params.event)
  ) {
    return EMPTY_TELEMETRY_ATTRS;
  }
  return Object.freeze({
    "data-analytics-event": params.event as ApiRefTelemetryEvent,
    "data-analytics-surface": params.surface as ApiRefTelemetrySurface,
  });
}

export function emitApiRefTelemetryEvent(params: {
  readonly event: unknown;
  readonly surface: unknown;
}): boolean {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedApiRefSurfaceEvent(params.surface, params.event)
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
    category: "api_reference_builder" as const,
    event: params.event as ApiRefTelemetryEvent,
    surface: params.surface as ApiRefTelemetrySurface,
  });
  try {
    window.dispatchEvent(
      new CustomEvent(API_REF_ANALYTICS_CUSTOM_EVENT, { detail })
    );
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Closed Enums, Filter Categories & Output Tab Types                        */
/* -------------------------------------------------------------------------- */

export type ApiHttpMethod = "GET" | "POST";
export type ApiRuntime = "nextjs" | "convex";

export const API_CATEGORY_IDS = Object.freeze([
  "all",
  "mail",
  "domains-dns",
  "webhooks-convex",
  "billing-attachments",
] as const);

export type ApiCategoryId = (typeof API_CATEGORY_IDS)[number];

export type ApiEndpointCategory = Exclude<ApiCategoryId, "all">;

export type ApiSectionGroupId =
  | "mail-send"
  | "labels-rules"
  | "domains-dns"
  | "billing-attachments"
  | "webhooks-convex";

export type ApiAuthBoundaryId =
  | "clerk-session"
  | "clerk-pro-feature"
  | "clerk-pro-plan"
  | "clerk-pro-or-feature"
  | "svix-hmac"
  | "clerk-convex-jwt";

export const API_OUTPUT_TAB_IDS = Object.freeze([
  "curl",
  "json",
  "markdown",
] as const);

export type ApiOutputTabId = (typeof API_OUTPUT_TAB_IDS)[number];

export interface ApiCategoryOption {
  readonly id: ApiCategoryId;
  readonly label: string;
  readonly shortLabel: string;
}

export const API_CATEGORY_OPTIONS: readonly ApiCategoryOption[] = Object.freeze(
  [
    Object.freeze({ id: "all" as const, label: "All", shortLabel: "All" }),
    Object.freeze({ id: "mail" as const, label: "Mail", shortLabel: "Mail" }),
    Object.freeze({
      id: "domains-dns" as const,
      label: "Domains & DNS",
      shortLabel: "Domains & DNS",
    }),
    Object.freeze({
      id: "webhooks-convex" as const,
      label: "Webhooks & Convex",
      shortLabel: "Webhooks & Convex",
    }),
    Object.freeze({
      id: "billing-attachments" as const,
      label: "Billing & Attachments",
      shortLabel: "Billing & Files",
    }),
  ]
);

export const API_WEB_BASE_URL = "https://mail.example.com" as const;
export const API_CONVEX_BASE_URL =
  "https://<your-deployment>.convex.site" as const;

/* -------------------------------------------------------------------------- */
/*  Endpoint & Scenario Data Structures                                       */
/* -------------------------------------------------------------------------- */

export interface ApiParamSpec {
  readonly name: string;
  readonly location: "path" | "query" | "header" | "body";
  readonly required: boolean;
  readonly rule: string;
}

export interface ApiStatusSpec {
  readonly code: number;
  readonly meaning: string;
}

export interface ApiScenarioPreset {
  readonly id: string;
  readonly label: string;
  readonly statusCode: number;
  readonly statusBadge: string;
  readonly description: string;
  readonly concretePath: string;
  readonly queryString?: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly requestBody?: Readonly<Record<string, unknown>>;
  readonly responseHeaders: readonly (readonly [string, string])[];
  readonly responseBody: Readonly<Record<string, unknown>> | string;
}

export interface ApiEndpointSpec {
  readonly id: string;
  readonly method: ApiHttpMethod;
  readonly path: string;
  readonly runtime: ApiRuntime;
  readonly runtimeLabel: "Next.js Web API" | "Convex HTTP Action";
  readonly runtimeShortLabel: "Next.js" | "Convex";
  readonly sourceFile: string;
  readonly handlerFile: string;
  readonly category: ApiEndpointCategory;
  readonly sectionGroup: ApiSectionGroupId;
  readonly authBoundary: ApiAuthBoundaryId;
  readonly authLabel: string;
  readonly authShortLabel: string;
  readonly proRequired: boolean;
  readonly entitlementNote: string;
  readonly baseUrl: typeof API_WEB_BASE_URL | typeof API_CONVEX_BASE_URL;
  readonly summary: string;
  readonly responseHeadersSummary: string;
  readonly params: readonly ApiParamSpec[];
  readonly statusCodes: readonly ApiStatusSpec[];
  readonly guardrails: readonly string[];
  readonly scenarios: readonly [
    ApiScenarioPreset,
    ApiScenarioPreset,
    ApiScenarioPreset,
  ];
}

function freezeScenario(scenario: ApiScenarioPreset): ApiScenarioPreset {
  Object.freeze(scenario.headers);
  Object.freeze(scenario.responseHeaders);
  return Object.freeze(scenario);
}

function freezeEndpoint(spec: ApiEndpointSpec): ApiEndpointSpec {
  spec.params.forEach((p) => Object.freeze(p));
  Object.freeze(spec.params);
  spec.statusCodes.forEach((s) => Object.freeze(s));
  Object.freeze(spec.statusCodes);
  Object.freeze(spec.guardrails);
  Object.freeze(spec.scenarios);
  return Object.freeze(spec);
}

/* -------------------------------------------------------------------------- */
/*  Canonical 13 Verified Endpoints (10 Next.js + 3 Convex HTTP Actions)      */
/* -------------------------------------------------------------------------- */

const PRIVATE_BASE_HEADERS: readonly (readonly [string, string])[] =
  Object.freeze([
    Object.freeze(["Cache-Control", "no-store, private"] as const),
    Object.freeze(["Vary", "Cookie, Authorization"] as const),
  ]);

const PRIVATE_NOSNIFF_HEADERS: readonly (readonly [string, string])[] =
  Object.freeze([
    Object.freeze(["Cache-Control", "no-store, private"] as const),
    Object.freeze(["X-Content-Type-Options", "nosniff"] as const),
    Object.freeze(["Vary", "Cookie, Authorization"] as const),
  ]);

const CONVEX_PRIVATE_JSON_HEADERS: readonly (readonly [string, string])[] =
  Object.freeze([
    Object.freeze(["Content-Type", "application/json"] as const),
    Object.freeze(["Cache-Control", "private, no-store"] as const),
    Object.freeze(["X-Content-Type-Options", "nosniff"] as const),
  ]);

const CLERK_COOKIE_HEADER: readonly [string, string] = Object.freeze([
  "Cookie",
  "__session=<CLERK_SESSION_COOKIE>",
]);

const JSON_CONTENT_HEADER: readonly [string, string] = Object.freeze([
  "Content-Type",
  "application/json",
]);

const CONVEX_BEARER_HEADER: readonly [string, string] = Object.freeze([
  "Authorization",
  "Bearer <CLERK_CONVEX_JWT>",
]);

const SVIX_HEADERS: readonly (readonly [string, string])[] = Object.freeze([
  JSON_CONTENT_HEADER,
  Object.freeze(["svix-id", "<SVIX_MSG_ID>"] as const),
  Object.freeze(["svix-timestamp", "<SVIX_UNIX_TIMESTAMP>"] as const),
  Object.freeze(["svix-signature", "v1,<SVIX_SIGNATURE>"] as const),
]);

export const API_REFERENCE_ENDPOINTS: readonly ApiEndpointSpec[] =
  Object.freeze([
    /* 1. POST /api/send */
    freezeEndpoint({
      id: "post-api-send",
      method: "POST",
      path: "/api/send",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/send/route.ts",
      handlerFile: "apps/web/lib/api/send.ts",
      category: "mail",
      sectionGroup: "mail-send",
      authBoundary: "clerk-pro-feature",
      authLabel: "Clerk Session + Feature managed_outbound + Convex RBAC",
      authShortLabel: "Clerk Pro Feature",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) managed_outbound claim plus owner/member Convex RBAC on a non-alias active DKIM-verified domain.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Sends outbound mail via Resend in direct mode (200 + 10m HMAC deliveryReceipt) or durable queued mode (202 + server-only 5m enqueue HMAC). Client-supplied from and replyTo are always rejected.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · Vary: Cookie, Authorization",
      params: [
        {
          name: "mailboxId",
          location: "body",
          required: true,
          rule: "1–128 chars, no control chars; caller must hold owner/member RBAC on a non-alias active DKIM-verified mailbox",
        },
        {
          name: "to / cc / bcc",
          location: "body",
          required: true,
          rule: "to required (string or string[]); cc/bcc optional; max 50 total deduplicated recipients (<=254 chars each)",
        },
        {
          name: "subject / text / html",
          location: "body",
          required: true,
          rule: "subject 1–998 chars (no control chars); at least one of text or html (combined UTF-8 <= 256 KB)",
        },
        {
          name: "deliveryMode / idempotencyKey",
          location: "body",
          required: false,
          rule: 'deliveryMode: "direct" (default) | "queued". idempotencyKey (/^[a-zA-Z0-9._:-]{8,128}$/) required for queued (public calls reject reserved test: prefix); optional in direct mode',
        },
        {
          name: "attachments / inReplyTo / references",
          location: "body",
          required: false,
          rule: "Max 10 attachments ({ storageId } in direct or queued; inline base64 in direct only; <=5 MB single clamped, <=10 MB total). inReplyTo <=998 chars; references max 20 items (<=4096 chars joined). Optional draftId / composeKey",
        },
        {
          name: "from / replyTo",
          location: "body",
          required: false,
          rule: "Forbidden (400 if supplied). replyTo is server-locked to mailbox address; from uses custom mailbox address ONLY when resendVerified is true, else platform fallback noreply@<HUSTLEMAIL_DOMAIN>",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Direct send succeeded via Resend; returns { success, id, deliveryReceipt (10m HMAC), attachments }",
        },
        {
          code: 202,
          meaning:
            "Queued send accepted into Convex outboundQueue; returns { success, queued, queueId, status, idempotencyKey, deduplicated }",
        },
        {
          code: 400,
          meaning:
            "Invalid JSON, missing/invalid recipients/subject/body/headers/attachments, inline base64 in queued mode, reserved test: key prefix, or client-supplied from/replyTo",
        },
        { code: 401, meaning: "Missing Clerk session" },
        {
          code: 403,
          meaning:
            "Missing managed_outbound feature (includes upgradeUrl: /dashboard/billing), unauthorized mailbox, or inactive/DKIM-unverified/Resend-unverified domain",
        },
        {
          code: 404,
          meaning:
            "One or more uploaded storageId attachments are missing or expired (direct or queued)",
        },
        {
          code: 409,
          meaning:
            "Queued idempotencyKey already used for a different message payload",
        },
        {
          code: 422,
          meaning:
            "One or more To/Cc/Bcc recipients are on the domain suppression list (returns suppressedRecipients)",
        },
        {
          code: 429,
          meaning:
            "Outbound send queue is full for this mailbox (30 active items cap)",
        },
        {
          code: 500,
          meaning: "Uncaught runtime exception during direct Resend send",
        },
        {
          code: 502,
          meaning:
            "Resend returned delivery error, pending attachment fetch failed, or unexpected Convex enqueue failure",
        },
        {
          code: 503,
          meaning:
            "Clerk billing test mode active without ALLOW_TEST_BILLING_SEND=true, missing RESEND_API_KEY/receipt secret, missing Convex JWT (resolveAuthorizedMailbox returns null), or backend unavailable",
        },
      ],
      guardrails: [
        "Enforces strict 8-step check order before calling Resend: Clerk auth -> managed_outbound -> JSON/payload validation -> Convex RBAC + suppression check -> test-mode guard -> config/secrets -> attachment hydration -> send/enqueue.",
        "Pending storage attachments hydrate with concurrency 2, 8s timeout, 58 blocked extensions, 33 allowed MIME types, and 512-byte active-content magic-byte scanning.",
        "Attaches server-derived Resend tags (app=hustlemail, domain_id=<domainId>) so shared-account delivery webhooks isolate cleanly.",
      ],
      scenarios: [
        freezeScenario({
          id: "queued-send-202",
          label: "Queued Send",
          statusCode: 202,
          statusBadge: "202 Accepted",
          description:
            "Durable queued outbound send with idempotencyKey and uploaded Convex storage attachment.",
          concretePath: "/api/send",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            deliveryMode: "queued",
            idempotencyKey: "send-example-20261227-01",
            mailboxId: "mbx_example_01",
            to: ["ops@example.com"],
            subject: "Quarterly DNS readiness check",
            text: "All custom-domain MX, SPF, and 2048-bit DKIM checks passed.",
            attachments: [{ storageId: "kg2example01" }],
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            success: true,
            queued: true,
            queueId: "out_example_01",
            status: "queued",
            idempotencyKey: "send-example-20261227-01",
            deduplicated: false,
          },
        }),
        freezeScenario({
          id: "direct-send-200",
          label: "Direct + Receipt",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Direct send returning a 10-minute HMAC deliveryReceipt for recordSentMessage persistence.",
          concretePath: "/api/send",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            deliveryMode: "direct",
            idempotencyKey: "direct-example-20261227-02",
            mailboxId: "mbx_example_01",
            to: ["founder@example.com"],
            subject: "Re: Domain onboarding complete",
            inReplyTo: "<msg-001@mail.example.com>",
            text: "Your custom domain is verified and ready.",
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            success: true,
            id: "email_example_01",
            deliveryReceipt: "v1.1798430400000.<HMAC_RECEIPT_SIG>",
            attachments: [],
          },
        }),
        freezeScenario({
          id: "suppressed-422",
          label: "Suppressed Guard",
          statusCode: 422,
          statusBadge: "422 Blocked",
          description:
            "Fails closed before Resend when any recipient is on the workspace suppression list.",
          concretePath: "/api/send",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            deliveryMode: "queued",
            idempotencyKey: "send-example-20261227-03",
            mailboxId: "mbx_example_01",
            to: ["bounced@example.com"],
            subject: "Follow-up note",
            text: "Checking in on your account.",
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            error: "Cannot send to suppressed recipient(s): bounced@example.com",
            suppressedRecipients: ["bounced@example.com"],
          },
        }),
      ],
    }),

    /* 2. POST /api/send/retry */
    freezeEndpoint({
      id: "post-api-send-retry",
      method: "POST",
      path: "/api/send/retry",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/send/retry/route.ts",
      handlerFile: "apps/web/lib/api/send-retry.ts",
      category: "mail",
      sectionGroup: "mail-send",
      authBoundary: "clerk-pro-feature",
      authLabel: "Clerk Session + Feature managed_outbound + Sender RBAC",
      authShortLabel: "Clerk Pro Feature",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) managed_outbound claim; only the original sender with live member+ RBAC may retry a queued message.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Schedules an idempotent manual retry for a failed or retrying outbound queue item using a single-use 5-minute server-only HMAC retryToken.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · Vary: Cookie, Authorization",
      params: [
        {
          name: "queueId",
          location: "body",
          required: true,
          rule: "Convex outboundQueue ID matching /^[a-zA-Z0-9_-]{1,128}$/",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Retry scheduled; returns { success: true, queueId, status: \"queued\", manualRetryCount }",
        },
        { code: 400, meaning: "Invalid JSON or malformed/missing queueId" },
        { code: 401, meaning: "Missing Clerk session" },
        {
          code: 403,
          meaning:
            "Missing managed_outbound (with upgradeUrl: /dashboard/billing), uniform anti-oracle unauthorized (missing/foreign/readonly/alias), or distinct actionable domain_inactive / dkim_unverified / resend_unverified / invalid_from",
        },
        {
          code: 409,
          meaning:
            "already_sent, not_retryable, or uncertain_expired (deliveryUncertain true and >= 23h elapsed inside Resend 24h key window)",
        },
        {
          code: 422,
          meaning:
            "Recipient is now suppressed (suppressedRecipients includes visible to/cc only; BCC never exposed)",
        },
        {
          code: 429,
          meaning:
            "max_manual_retries (10) reached, or 5s cooldown active on a retrying item",
        },
        {
          code: 502,
          meaning: "Unexpected Convex outbound:retryFailed mutation error",
        },
        {
          code: 503,
          meaning:
            "Clerk billing test-mode guard, missing RESEND_API_KEY/receipt secret, or retry-state query unavailable",
        },
      ],
      guardrails: [
        "Mints a single-use 5-minute HMAC token (hustlemail:outbound-retry:v1) bound to (userId, queueId, expectedManualRetryCount) server-to-server; never returned to browsers.",
        "Uniform 403 error message on missing, foreign, readonly, or alias queue items prevents queue-ID existence oracles.",
        "Blocks blind manual retries past 23 hours when deliveryUncertain is true (1-hour safety margin inside Resend 24h Idempotency-Key retention).",
      ],
      scenarios: [
        freezeScenario({
          id: "retry-scheduled-200",
          label: "Retry Queued",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Original sender re-queues a failed outbound message with monotonic manualRetryCount.",
          concretePath: "/api/send/retry",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            queueId: "out_example_01",
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            success: true,
            queueId: "out_example_01",
            status: "queued",
            manualRetryCount: 1,
          },
        }),
        freezeScenario({
          id: "retry-uncertain-409",
          label: "23h Uncertain Cap",
          statusCode: 409,
          statusBadge: "409 Conflict",
          description:
            "Refuses blind manual retry once deliveryUncertain exceeds the 23-hour safety window.",
          concretePath: "/api/send/retry",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            queueId: "out_example_stale_02",
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            error:
              "Delivery status is uncertain after 24 hours. Verify Sent or confirm with the recipient before composing a new message.",
          },
        }),
        freezeScenario({
          id: "retry-cooldown-429",
          label: "5s Cooldown / Cap",
          statusCode: 429,
          statusBadge: "429 Rate Limit",
          description:
            "Enforces 5-second cooldown on retrying items and 10 manual-retry cap per message.",
          concretePath: "/api/send/retry",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            queueId: "out_example_01",
          },
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            error: "Please wait a few seconds before retrying again.",
          },
        }),
      ],
    }),

    /* 3. POST /api/mail/labels */
    freezeEndpoint({
      id: "post-api-mail-labels",
      method: "POST",
      path: "/api/mail/labels",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/mail/labels/route.ts",
      handlerFile: "apps/web/lib/api/mail-labels.ts",
      category: "mail",
      sectionGroup: "labels-rules",
      authBoundary: "clerk-pro-plan",
      authLabel: "Clerk Session + Plan pro + Convex JWT",
      authShortLabel: "Clerk Pro Plan",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) plan claim (has({ plan: \"pro\" })). Cleanup/delete mutations remain downgrade-safe in Convex.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Pro-gated server-to-server handler for creating, renaming, applying, and bulk-applying custom WCAG-AA mailbox labels (up to 50 labels/mailbox, 20 labels/message, 15 messages/batch).",
      responseHeadersSummary:
        "Cache-Control: no-store, private · X-Content-Type-Options: nosniff · Vary: Cookie, Authorization",
      params: [
        {
          name: "action",
          location: "body",
          required: true,
          rule: 'Closed enum: "create" | "rename" | "apply" | "bulkApply"',
        },
        {
          name: "mailboxId",
          location: "body",
          required: true,
          rule: "Valid Convex ID matching /^[a-zA-Z0-9_-]{1,128}$/ (non-alias mailbox)",
        },
        {
          name: "name / color",
          location: "body",
          required: false,
          rule: "Required on create; name required & color optional on rename. name 1–40 chars (no control chars). color: indigo | blue | emerald | amber | rose | purple | cyan | zinc",
        },
        {
          name: "labelId / messageId / messageIds",
          location: "body",
          required: false,
          rule: "labelId required for rename/apply/bulkApply; messageId for apply; messageIds (1–15 raw items checked before deduplication) for bulkApply",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "create/rename: { success, label }; apply: { success, alreadyApplied }; bulkApply: { success, appliedCount, alreadyAppliedCount }",
        },
        {
          code: 400,
          meaning:
            "Invalid JSON/action/ID/name/color, >50 labels/mailbox, >20 labels/message, or >15 messageIds in bulkApply",
        },
        {
          code: 401,
          meaning: "Missing Clerk session or Convex JWT could not be minted",
        },
        {
          code: 403,
          meaning:
            "Missing Pro plan (with upgradeUrl: /dashboard/billing), alias mailbox, or unauthorized mailbox",
        },
        {
          code: 409,
          meaning: "A label with that name already exists in this mailbox",
        },
        { code: 502, meaning: "Upstream Convex label mutation failed" },
        {
          code: 503,
          meaning: "Missing Pro-gate HMAC secret or Convex deployment URL",
        },
      ],
      guardrails: [
        "Mints a 5-minute domain-separated HMAC proGateToken (hustlemail:pro-feature-gate:v1) bound to (userId, mailboxId, labels:create|rename|apply|bulkApply, targetId); token is never sent to browsers.",
        "Validates raw messageIds.length <= 15 BEFORE deduplicating so duplicate-ID padding cannot bypass batch limits.",
        "bulkApply uses a collision-proof canonical JSON targetId array sorted over unique IDs.",
      ],
      scenarios: [
        freezeScenario({
          id: "label-create-200",
          label: "Create Label",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Creates a custom indigo label on a writable personal or shared mailbox.",
          concretePath: "/api/mail/labels",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "create",
            mailboxId: "mbx_example_01",
            name: "Billing Ops",
            color: "indigo",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
            label: {
              _id: "lbl_example_01",
              mailboxId: "mbx_example_01",
              name: "Billing Ops",
              color: "indigo",
            },
          },
        }),
        freezeScenario({
          id: "label-bulk-apply-200",
          label: "Bulk Apply (<=15)",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Applies one custom label across up to 15 messages in a single Pro-gated mutation.",
          concretePath: "/api/mail/labels",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "bulkApply",
            mailboxId: "mbx_example_01",
            labelId: "lbl_example_01",
            messageIds: ["msg_example_01", "msg_example_02"],
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
            appliedCount: 2,
            alreadyAppliedCount: 0,
          },
        }),
        freezeScenario({
          id: "label-pro-required-403",
          label: "Pro Plan Gate",
          statusCode: 403,
          statusBadge: "403 Pro Gate",
          description:
            "Free accounts receive 403 with upgradeUrl when calling Pro label write actions.",
          concretePath: "/api/mail/labels",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "rename",
            mailboxId: "mbx_example_01",
            labelId: "lbl_example_01",
            name: "Urgent Ops",
            color: "rose",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            error:
              "HustleMail Pro is required to create, rename, and apply custom labels.",
            upgradeUrl: "/dashboard/billing",
          },
        }),
      ],
    }),

    /* 4. POST /api/mail/rules */
    freezeEndpoint({
      id: "post-api-mail-rules",
      method: "POST",
      path: "/api/mail/rules",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/mail/rules/route.ts",
      handlerFile: "apps/web/lib/api/mail-rules.ts",
      category: "mail",
      sectionGroup: "labels-rules",
      authBoundary: "clerk-pro-plan",
      authLabel: "Clerk Session + Plan pro + Convex JWT",
      authShortLabel: "Clerk Pro Plan",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) plan claim (has({ plan: \"pro\" })). Disabling and removing rules remain downgrade-safe in Convex.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Pro-gated handler for creating, updating, and priority-reordering zero-ReDoS inbox automation rules (max 25 rules/mailbox).",
      responseHeadersSummary:
        "Cache-Control: no-store, private · X-Content-Type-Options: nosniff · Vary: Cookie, Authorization",
      params: [
        {
          name: "action",
          location: "body",
          required: true,
          rule: 'Closed enum: "create" | "update" | "reorder"',
        },
        {
          name: "mailboxId",
          location: "body",
          required: true,
          rule: "Valid Convex ID matching /^[a-zA-Z0-9_-]{1,128}$/ (non-alias mailbox)",
        },
        {
          name: "name / matchMode / enabled / stopProcessing",
          location: "body",
          required: false,
          rule: 'Required for create/update: name 1–80 chars (no control chars), matchMode "all" | "any". enabled defaults true (!== false); stopProcessing defaults false (=== true)',
        },
        {
          name: "conditions / actions",
          location: "body",
          required: false,
          rule: "Required for create/update: >=1 condition (fromContains, toContains, subjectContains <=200 chars; hasAttachment boolean) and >=1 action (applyLabelId, archive, markRead, star)",
        },
        {
          name: "ruleId / orderedRuleIds",
          location: "body",
          required: false,
          rule: "ruleId required for update; orderedRuleIds (1–25 unique valid Convex IDs) required for reorder",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "create/update: { success: true, rule }; reorder: { success: true }",
        },
        {
          code: 400,
          meaning:
            "Invalid JSON/action/ID/name/conditions/actions, >25 rules/mailbox, or duplicate/empty orderedRuleIds",
        },
        {
          code: 401,
          meaning: "Missing Clerk session or Convex JWT could not be minted",
        },
        {
          code: 403,
          meaning:
            "Missing Pro plan (with upgradeUrl: /dashboard/billing), alias mailbox, or unauthorized mailbox",
        },
        { code: 502, meaning: "Upstream Convex rule mutation failed" },
        {
          code: 503,
          meaning: "Missing Pro-gate HMAC secret or Convex deployment URL",
        },
      ],
      guardrails: [
        "Uses pure case-insensitive substring matching (zero user RegExp -> zero ReDoS) and rejects control characters in names and conditions.",
        "Mints a server-only 5-minute HMAC proGateToken bound to rules:create, rules:update, or rules:reorder.",
        "Rules evaluate server-side only on non-spam inbound messages after idempotency deduplication.",
      ],
      scenarios: [
        freezeScenario({
          id: "rule-create-200",
          label: "Create Rule",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Creates an inbound automation rule matching receipts with attachments.",
          concretePath: "/api/mail/rules",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "create",
            mailboxId: "mbx_example_01",
            name: "Label Invoices",
            enabled: true,
            matchMode: "all",
            conditions: {
              subjectContains: "invoice",
              hasAttachment: true,
            },
            actions: {
              applyLabelId: "lbl_example_01",
              star: true,
            },
            stopProcessing: false,
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
            rule: {
              _id: "rule_example_01",
              mailboxId: "mbx_example_01",
              name: "Label Invoices",
              enabled: true,
              matchMode: "all",
              priority: 0,
              stopProcessing: false,
            },
          },
        }),
        freezeScenario({
          id: "rule-reorder-200",
          label: "Reorder Priority",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Updates rule execution priority with 1–25 unique rule identifiers.",
          concretePath: "/api/mail/rules",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "reorder",
            mailboxId: "mbx_example_01",
            orderedRuleIds: ["rule_example_02", "rule_example_01"],
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
          },
        }),
        freezeScenario({
          id: "rule-validation-400",
          label: "Empty Conditions",
          statusCode: 400,
          statusBadge: "400 Invalid",
          description:
            "Rejects rule payloads that omit match conditions or actions before touching Convex.",
          concretePath: "/api/mail/rules",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "create",
            mailboxId: "mbx_example_01",
            name: "Incomplete Rule",
            matchMode: "all",
            conditions: {},
            actions: { archive: true },
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            error:
              "Add at least one match condition (From, To, Subject, or Attachment).",
          },
        }),
      ],
    }),

    /* 5. GET /api/dns/[domain] */
    freezeEndpoint({
      id: "get-api-dns-domain",
      method: "GET",
      path: "/api/dns/[domain]",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/dns/[domain]/route.ts",
      handlerFile: "apps/web/lib/api/dns.ts",
      category: "domains-dns",
      sectionGroup: "domains-dns",
      authBoundary: "clerk-session",
      authLabel: "Clerk Session (Free & Pro)",
      authShortLabel: "Clerk Session",
      proRequired: false,
      entitlementNote:
        "Available to all signed-in Free Forever ($0 BYO) and Pro ($8/mo) users with a valid Clerk session.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Inspects live MX, SPF, strict RFC 6376 RSA-2048 DKIM, optional DMARC, and optional app.<domain> CNAME records in parallel under a hard 5-second timeout.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · Vary: Cookie, Authorization",
      params: [
        {
          name: "domain",
          location: "path",
          required: true,
          rule: "RFC 1035 public domain (<=220 chars); rejects IPv4/IPv6, single-label hosts, and 13 reserved TLDs (.localhost, .internal, .local, .test, .example — note example.com has .com TLD and passes)",
        },
        {
          name: "selector",
          location: "query",
          required: false,
          rule: 'DKIM selector label; defaults to "hustlemail" when omitted. Supplying empty ?selector= returns 400. Full <selector>._domainkey.<domain> FQDN must be <=253 chars',
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Returns { domain, records: { mx, spf, dkim, dmarc, webmail }, checks: [...], verified: boolean, timestamp }",
        },
        {
          code: 400,
          meaning: "Invalid domain or invalid/empty DKIM selector",
        },
        { code: 401, meaning: "Missing Clerk session" },
      ],
      guardrails: [
        "Parallel DNS resolution with 3000ms per-query timeout and 5000ms hard overall Resolver.cancel() deadline prevents sequential DNS lookup DoS.",
        "Strict RFC 6376 DKIM verification requires a single TXT record starting with v=DKIM1, k=rsa, sha256 allowed, email/* allowed, and a valid >=2048-bit RSA SPKI key (rejecting p=pending or duplicate TXT records).",
        "verified is true only when all 3 required records pass: anchored MX (mail.<domain>), SPF token (include:_spf.resend.com), and RSA-2048 DKIM. Optional app.<domain> CNAME matches mail.hustlelaunch.com (plus the legacy deployment alias).",
      ],
      scenarios: [
        freezeScenario({
          id: "dns-verified-200",
          label: "Verified Domain",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Default hustlemail selector check with MX, SPF, and 2048-bit RSA DKIM passing.",
          concretePath: "/api/dns/example.com",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            domain: "example.com",
            verified: true,
            checks: [
              {
                type: "MX",
                host: "example.com",
                expectedValue: "10 mail.example.com",
                actualValue: "10 mail.example.com",
                status: "pass",
              },
              {
                type: "TXT (SPF)",
                host: "example.com",
                expectedValue: "v=spf1 include:_spf.resend.com ~all",
                actualValue: "v=spf1 include:_spf.resend.com ~all",
                status: "pass",
              },
              {
                type: "TXT (DKIM)",
                host: "hustlemail._domainkey.example.com",
                expectedValue: "v=DKIM1; k=rsa; p=<generated-per-domain>",
                actualValue: "v=DKIM1; k=rsa; p=<2048-bit-rsa-spki>",
                status: "pass",
              },
              {
                type: "TXT (DMARC)",
                host: "_dmarc.example.com",
                expectedValue: "v=DMARC1; p=none; rua=mailto:dmarc@example.com",
                actualValue: "Not set",
                status: "pending",
              },
              {
                type: "CNAME",
                host: "app.example.com",
                expectedValue: "mail.hustlelaunch.com",
                actualValue: "Not set",
                status: "pending",
              },
            ],
            timestamp: "2026-12-27T00:00:00.000Z",
          },
        }),
        freezeScenario({
          id: "dns-custom-selector-200",
          label: "Rotated Selector",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Verifies a staged RSA-2048 rotation selector passed via ?selector=.",
          concretePath: "/api/dns/example.com",
          queryString: "selector=hm202612a1b2c3d4",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            domain: "example.com",
            verified: false,
            checks: [
              {
                type: "TXT (DKIM)",
                host: "hm202612a1b2c3d4._domainkey.example.com",
                expectedValue: "v=DKIM1; k=rsa; p=<generated-per-domain>",
                actualValue: "Not set",
                status: "fail",
              },
            ],
            timestamp: "2026-12-27T00:00:00.000Z",
          },
        }),
        freezeScenario({
          id: "dns-invalid-domain-400",
          label: "Reserved TLD Block",
          statusCode: 400,
          statusBadge: "400 Rejected",
          description:
            "Rejects private/reserved TLDs (such as .internal or .localhost), IPs, and empty ?selector=.",
          concretePath: "/api/dns/mail.internal",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            error: "Invalid domain",
          },
        }),
      ],
    }),

    /* 6. POST /api/domains/resend */
    freezeEndpoint({
      id: "post-api-domains-resend",
      method: "POST",
      path: "/api/domains/resend",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/domains/resend/route.ts",
      handlerFile: "apps/web/lib/api/domains-resend.ts",
      category: "domains-dns",
      sectionGroup: "domains-dns",
      authBoundary: "clerk-pro-or-feature",
      authLabel:
        "Clerk Session + Plan pro or Feature managed_outbound + Owner RBAC",
      authShortLabel: "Clerk Pro / Feature",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) plan or managed_outbound claim plus domain-owner Convex RBAC.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Syncs an owned custom sending domain with Resend server-to-server, returning a sanitized Resend verification DTO and required DNS records.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · X-Content-Type-Options: nosniff · Vary: Cookie, Authorization (plus Retry-After on cooldown 429)",
      params: [
        {
          name: "action",
          location: "body",
          required: true,
          rule: 'Must be exact string "sync"',
        },
        {
          name: "domainId",
          location: "body",
          required: true,
          rule: "Owned Convex domains ID matching /^[a-zA-Z0-9_-]{1,128}$/",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Returns { success: true, domain: { resendDomainId, resendStatus, resendRawStatus, resendRegion?, resendReturnPath?, resendRecords, resendSyncedAt, resendNextCheckAt?, source } }",
        },
        {
          code: 400,
          meaning: "Invalid JSON, unsupported action, or invalid domainId",
        },
        {
          code: 401,
          meaning: "Missing Clerk session or Convex JWT verification failed",
        },
        {
          code: 403,
          meaning:
            "Not Pro/managed_outbound (upgradeUrl: /dashboard/billing), uniform missing/malformed/foreign domain, suspended domain, or reserved platform domain",
        },
        {
          code: 409,
          meaning:
            "dns_ownership_required (existing Resend domain requires local MX/SPF/2048-bit DKIM first), registered elsewhere, lookup limit exceeded, or sync already in progress",
        },
        {
          code: 429,
          meaning:
            "10s per-domain/per-owner cooldown or upstream Resend 429 (includes Retry-After 1..3600s), OR 20/UTC-day owner cap (no Retry-After header)",
        },
        { code: 502, meaning: "Upstream Resend domain sync failure" },
        {
          code: 503,
          meaning:
            "Billing test-mode guard (without ALLOW_TEST_BILLING_SEND=true), missing Pro-gate secret/Convex URL, or Resend API key unavailable",
        },
      ],
      guardrails: [
        "Mints a server-only 5-minute HMAC proGateToken (action: domains:resendSync, mailboxId: domain:<domainId>) and invokes Convex domainActions:syncResendDomain.",
        "Prevents shared-Resend-account hijacking by failing closed with 409 unless local HustleMail MX, SPF, and 2048-bit DKIM already verified.",
        "Returns an explicit allowlisted DTO (never raw DB documents, API keys, or HMAC tokens).",
      ],
      scenarios: [
        freezeScenario({
          id: "resend-sync-200",
          label: "Domain Synced",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Creates or fetches the Resend custom domain and returns sanitized DNS verification records.",
          concretePath: "/api/domains/resend",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "sync",
            domainId: "dom_example_01",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
            domain: {
              resendDomainId: "rdom_example_01",
              resendStatus: "pending",
              resendRawStatus: "not_started",
              resendRegion: "us-east-1",
              resendReturnPath: "send.example.com",
              resendRecords: [
                {
                  record: "SPF",
                  name: "send",
                  type: "TXT",
                  value: "v=spf1 include:amazonses.com ~all",
                  status: "not_started",
                },
              ],
              resendSyncedAt: 1798426800000,
              resendNextCheckAt: 1798426920000,
              source: "created",
            },
          },
        }),
        freezeScenario({
          id: "resend-ownership-409",
          label: "Ownership Proof",
          statusCode: 409,
          statusBadge: "409 Conflict",
          description:
            "Blocks adopting a domain that already exists in Resend until local MX/SPF/DKIM verify.",
          concretePath: "/api/domains/resend",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "sync",
            domainId: "dom_example_unverified_02",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            error:
              "This domain already exists in Resend. Verify your HustleMail MX, SPF, and 2048-bit DKIM records first to prove ownership before syncing.",
          },
        }),
        freezeScenario({
          id: "resend-cooldown-429",
          label: "10s Cooldown",
          statusCode: 429,
          statusBadge: "429 Retry-After",
          description:
            "Cooldown 429 emits Retry-After (1..3600s); the 20/UTC-day cap omits Retry-After.",
          concretePath: "/api/domains/resend",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            action: "sync",
            domainId: "dom_example_01",
          },
          responseHeaders: [
            ...PRIVATE_NOSNIFF_HEADERS,
            ["Retry-After", "10"],
          ],
          responseBody: {
            error: "Please wait a moment before syncing with Resend again.",
          },
        }),
      ],
    }),

    /* 7. POST /api/domains/test-email */
    freezeEndpoint({
      id: "post-api-domains-test-email",
      method: "POST",
      path: "/api/domains/test-email",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/domains/test-email/route.ts",
      handlerFile: "apps/web/lib/api/domains-test-email.ts",
      category: "domains-dns",
      sectionGroup: "domains-dns",
      authBoundary: "clerk-pro-feature",
      authLabel:
        "Clerk Session + Feature managed_outbound + Owner RBAC + Clerk Primary Email",
      authShortLabel: "Clerk Pro Feature",
      proRequired: true,
      entitlementNote:
        "Requires HustleMail Pro ($8/mo) managed_outbound claim, domain-owner RBAC, and a verified primary Clerk account email.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Queues ONE diagnostic test email strictly to the signed-in user's own verified primary Clerk email via unmodified handleSendPost.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · X-Content-Type-Options: nosniff · Vary: Cookie, Authorization (plus Retry-After on cooldown/daily 429)",
      params: [
        {
          name: "domainId",
          location: "body",
          required: true,
          rule: "Owned active DKIM-verified Convex domains ID matching /^[a-zA-Z0-9_-]{1,128}$/",
        },
        {
          name: "mailboxId",
          location: "body",
          required: true,
          rule: "Writable personal/shared mailbox ID on domainId (alias mailboxes return 400). Strict key allowlist: any extra JSON property returns 400",
        },
      ],
      statusCodes: [
        {
          code: 202,
          meaning:
            "Allowlisted DTO: { success, queued, queueId, status, to, from, replyTo, usingCustomDomain, dailyUsed, dailyLimit }",
        },
        {
          code: 400,
          meaning:
            "Invalid JSON, disallowed extra keys (e.g. to/from/subject), invalid IDs, or alias mailbox",
        },
        { code: 401, meaning: "Missing Clerk session or Convex JWT" },
        {
          code: 403,
          meaning:
            "Missing managed_outbound (upgradeUrl: /dashboard/billing), suspended or DNS/DKIM-unverified domain, or uniform missing/foreign domain/mailbox",
        },
        {
          code: 409,
          meaning: "Convex JWT email claim mismatch with Clerk primary email",
        },
        {
          code: 422,
          meaning:
            "Account lacks a verified primary Clerk email, or signed-in user email is on this domain's suppression list",
        },
        {
          code: 429,
          meaning:
            "60s cooldown (Retry-After 1..60s + retryAfterSeconds), 5/UTC-day cap (Retry-After 1..86400s + retryAfterSeconds), OR outbound queue full (no Retry-After)",
        },
        { code: 502, meaning: "Claim or internal queued send failure" },
        {
          code: 503,
          meaning:
            "Clerk billing test-mode guard, missing secrets/URL, or Clerk Backend API lookup timeout (8s)/error",
        },
      ],
      guardrails: [
        "Strict body key allowlist rejects any client-chosen recipient, sender, or body text; recipient is always resolved server-side from Clerk Backend API verified primary email.",
        "Checks auth, entitlement, allowlist, test-mode guard, secrets, JWT, and verified email BEFORE claiming the 5/UTC-day or 60s cooldown quota.",
        "Invokes handleSendPost in-process with reserved test: idempotency prefix and never leaks deliveryReceipt or HMAC tokens.",
      ],
      scenarios: [
        freezeScenario({
          id: "test-email-queued-202",
          label: "Self Test Queued",
          statusCode: 202,
          statusBadge: "202 Accepted",
          description:
            "Queues one verified diagnostic email to the signed-in owner's primary Clerk email.",
          concretePath: "/api/domains/test-email",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            domainId: "dom_example_01",
            mailboxId: "mbx_example_01",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            success: true,
            queued: true,
            queueId: "out_example_test_01",
            status: "queued",
            to: "founder@example.com",
            from: "founder@example.com",
            replyTo: "founder@example.com",
            usingCustomDomain: true,
            dailyUsed: 1,
            dailyLimit: 5,
          },
        }),
        freezeScenario({
          id: "test-email-extra-key-400",
          label: "Strict Key Gate",
          statusCode: 400,
          statusBadge: "400 Rejected",
          description:
            "Rejects any extra JSON property such as to or subject to prevent arbitrary relay abuse.",
          concretePath: "/api/domains/test-email",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            domainId: "dom_example_01",
            mailboxId: "mbx_example_01",
            to: "external@example.org",
          },
          responseHeaders: PRIVATE_NOSNIFF_HEADERS,
          responseBody: {
            error:
              "Only domainId and mailboxId are permitted; test emails are sent strictly to your signed-in account email address.",
          },
        }),
        freezeScenario({
          id: "test-email-cooldown-429",
          label: "60s Cooldown",
          statusCode: 429,
          statusBadge: "429 Retry-After",
          description:
            "Cooldown (60s) and daily cap (5/UTC-day) emit Retry-After + retryAfterSeconds; queue-full 429 omits Retry-After.",
          concretePath: "/api/domains/test-email",
          headers: [CLERK_COOKIE_HEADER, JSON_CONTENT_HEADER],
          requestBody: {
            domainId: "dom_example_01",
            mailboxId: "mbx_example_01",
          },
          responseHeaders: [
            ...PRIVATE_NOSNIFF_HEADERS,
            ["Retry-After", "45"],
          ],
          responseBody: {
            error: "Please wait 45 seconds before sending another test email.",
            retryAfterSeconds: 45,
          },
        }),
      ],
    }),

    /* 8. GET /api/billing/entitlement */
    freezeEndpoint({
      id: "get-api-billing-entitlement",
      method: "GET",
      path: "/api/billing/entitlement",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/billing/entitlement/route.ts",
      handlerFile: "apps/web/lib/api/entitlement.ts",
      category: "billing-attachments",
      sectionGroup: "billing-attachments",
      authBoundary: "clerk-session",
      authLabel: "Clerk Session (JWT Claims)",
      authShortLabel: "Clerk Session",
      proRequired: false,
      entitlementNote:
        "Available to all signed-in users; reports whether Free ($0) or Pro ($8/mo) claims are active in the session JWT.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Returns authoritative Clerk session JWT entitlements (plan, isPro, 4 feature booleans) plus optional ?fresh=1 Backend API subscription metadata for display.",
      responseHeadersSummary:
        "Cache-Control: no-store, private · Vary: Cookie, Authorization",
      params: [
        {
          name: "fresh",
          location: "query",
          required: false,
          rule: 'Set fresh=1 to also probe Clerk Backend API for display-only subscription metadata and billingEnabled (never overrides JWT-derived isPro/features)',
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Returns { userId, plan: \"pro\"|\"free\", isPro, features: { managed_infrastructure, managed_outbound, managed_spam_ai, email_support }, subscription, jwtSynced, billingEnabled: boolean | null }",
        },
        { code: 401, meaning: "Missing Clerk session" },
      ],
      guardrails: [
        "Authoritative authorization (plan, isPro, features) always derives strictly from Clerk session JWT auth().has(...) claims.",
        "When ?fresh=1 is omitted (or on transient Backend API failure), billingEnabled is null and jwtSynced accurately reflects sync health.",
        "Never exposes Stripe secret keys, payment methods, or raw billing tokens.",
      ],
      scenarios: [
        freezeScenario({
          id: "entitlement-jwt-200",
          label: "JWT Snapshot",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Fast JWT-only entitlement check (no Clerk Backend API round-trip; billingEnabled is null).",
          concretePath: "/api/billing/entitlement",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            userId: "user_example_01",
            plan: "free",
            isPro: false,
            features: {
              managed_infrastructure: false,
              managed_outbound: false,
              managed_spam_ai: false,
              email_support: false,
            },
            subscription: null,
            jwtSynced: true,
            billingEnabled: null,
          },
        }),
        freezeScenario({
          id: "entitlement-fresh-pro-200",
          label: "Fresh Pro Probe",
          statusCode: 200,
          statusBadge: "200 OK",
          description:
            "Passes ?fresh=1 after checkout to fetch display-only Pro subscription metadata and verify jwtSynced.",
          concretePath: "/api/billing/entitlement",
          queryString: "fresh=1",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            userId: "user_example_01",
            plan: "pro",
            isPro: true,
            features: {
              managed_infrastructure: true,
              managed_outbound: true,
              managed_spam_ai: true,
              email_support: true,
            },
            subscription: {
              status: "active",
              planSlug: "pro",
              periodEnd: 1801105200000,
              canceledAt: null,
              isLivePro: true,
            },
            jwtSynced: true,
            billingEnabled: true,
          },
        }),
        freezeScenario({
          id: "entitlement-unauth-401",
          label: "Unauthenticated",
          statusCode: 401,
          statusBadge: "401 Unauth",
          description:
            "Missing or expired Clerk session fails closed with private no-store JSON.",
          concretePath: "/api/billing/entitlement",
          headers: [],
          responseHeaders: PRIVATE_BASE_HEADERS,
          responseBody: {
            error: "Authentication required",
          },
        }),
      ],
    }),

    /* 9. GET /api/attachments/[messageId]/[index] */
    freezeEndpoint({
      id: "get-api-attachments-download",
      method: "GET",
      path: "/api/attachments/[messageId]/[index]",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/attachments/[messageId]/[index]/route.ts",
      handlerFile: "apps/web/lib/api/attachments.ts",
      category: "billing-attachments",
      sectionGroup: "billing-attachments",
      authBoundary: "clerk-session",
      authLabel: "Clerk Session + Minted Convex JWT Proxy",
      authShortLabel: "Clerk Session + JWT",
      proRequired: false,
      entitlementNote:
        "Available to any authorized mailbox reader (readonly, member, or owner) on Free Forever ($0) and Pro ($8/mo).",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Auth-scoped streaming attachment download proxy that forwards a minted Clerk Convex JWT to .convex.site/attachments/download without buffering into memory (zero public storage URLs).",
      responseHeadersSummary:
        "200: Content-Disposition: attachment (RFC 5987), nosniff, CSP sandbox, private/no-store, no-referrer, X-Frame-Options: DENY, Vary · Errors: private/no-store, nosniff, Vary",
      params: [
        {
          name: "messageId",
          location: "path",
          required: true,
          rule: "Convex message ID matching /^[A-Za-z0-9_-]{1,128}$/",
        },
        {
          name: "index",
          location: "path",
          required: true,
          rule: "Strict non-negative integer 0..49 matching /^\\d+$/",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Streams raw attachment bytes directly from upstream.body with hardened sandbox download headers",
        },
        {
          code: 400,
          meaning: "Malformed messageId or out-of-range/non-numeric index",
        },
        {
          code: 401,
          meaning:
            "Missing Clerk session, failed Convex JWT mint, or upstream 401",
        },
        { code: 403, meaning: "Upstream 403 passthrough" },
        {
          code: 404,
          meaning:
            "Attachment not found, unauthorized mailbox, or unbound storageId",
        },
        {
          code: 502,
          meaning: "Upstream Convex fetch failed or returned non-OK status",
        },
        {
          code: 503,
          meaning: "Validated .convex.site attachment origin not configured",
        },
      ],
      guardrails: [
        "Forwards Clerk Convex JWT exclusively to a strictly validated .convex.site host with redirect: error and request.signal abort propagation.",
        "Streams upstream.body directly (zero arrayBuffer() buffering) so 5 MB files stay safely below Vercel 4.5 MB buffered function ceilings.",
        "Strips Unicode BiDi/control chars from filenames, enforces allowlisted MIME (else application/octet-stream), and sets CSP default-src 'none'; sandbox.",
      ],
      scenarios: [
        freezeScenario({
          id: "attachment-proxy-200",
          label: "Stream PDF",
          statusCode: 200,
          statusBadge: "200 Stream",
          description:
            "Streams an authorized PDF attachment with hardened RFC 5987 and CSP sandbox headers.",
          concretePath: "/api/attachments/msg_example_01/0",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: [
            ["Content-Type", "application/pdf"],
            [
              "Content-Disposition",
              'attachment; filename="invoice.pdf"; filename*=UTF-8\'\'invoice.pdf',
            ],
            ["X-Content-Type-Options", "nosniff"],
            ["Content-Security-Policy", "default-src 'none'; sandbox"],
            ["Cache-Control", "private, no-store"],
            ["Referrer-Policy", "no-referrer"],
            ["X-Frame-Options", "DENY"],
            ["Vary", "Cookie, Authorization"],
          ],
          responseBody: "<binary stream: application/pdf>",
        }),
        freezeScenario({
          id: "attachment-proxy-400",
          label: "Invalid Index",
          statusCode: 400,
          statusBadge: "400 Invalid",
          description:
            "Rejects out-of-bounds attachment indices (>= 50) or malformed messageIds before contacting Convex.",
          concretePath: "/api/attachments/msg_example_01/99",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: [
            ["Cache-Control", "private, no-store"],
            ["X-Content-Type-Options", "nosniff"],
            ["Vary", "Cookie, Authorization"],
          ],
          responseBody: {
            error: "Invalid attachment index",
          },
        }),
        freezeScenario({
          id: "attachment-proxy-404",
          label: "Not Found / Denied",
          statusCode: 404,
          statusBadge: "404 Not Found",
          description:
            "Uniform 404 when the message or attachment is absent or outside the caller's mailbox RBAC.",
          concretePath: "/api/attachments/msg_example_other/0",
          headers: [CLERK_COOKIE_HEADER],
          responseHeaders: [
            ["Cache-Control", "private, no-store"],
            ["X-Content-Type-Options", "nosniff"],
            ["Vary", "Cookie, Authorization"],
          ],
          responseBody: {
            error: "Attachment not found",
          },
        }),
      ],
    }),

    /* 10. POST /api/webhooks/clerk */
    freezeEndpoint({
      id: "post-api-webhooks-clerk",
      method: "POST",
      path: "/api/webhooks/clerk",
      runtime: "nextjs",
      runtimeLabel: "Next.js Web API",
      runtimeShortLabel: "Next.js",
      sourceFile: "apps/web/app/api/webhooks/clerk/route.ts",
      handlerFile: "apps/web/lib/api/clerk-webhook.ts",
      category: "webhooks-convex",
      sectionGroup: "webhooks-convex",
      authBoundary: "svix-hmac",
      authLabel: "Svix HMAC Signature (CLERK_WEBHOOK_SIGNING_SECRET)",
      authShortLabel: "Svix HMAC",
      proRequired: false,
      entitlementNote:
        "Server-to-server Svix webhook endpoint (excluded from proxy.ts HTML redirects) verifying Clerk user and billing events.",
      baseUrl: API_WEB_BASE_URL,
      summary:
        "Verifies Clerk user and billing webhooks via Svix HMAC, classifies Pro entitlement state (preserving canceled items until period_end), and logs non-PII metadata only.",
      responseHeadersSummary: "Standard JSON response (Content-Type: application/json)",
      params: [
        {
          name: "svix-id",
          location: "header",
          required: true,
          rule: "Svix unique message identifier header",
        },
        {
          name: "svix-timestamp",
          location: "header",
          required: true,
          rule: "Svix Unix timestamp header verified by svix Webhook.verify()",
        },
        {
          name: "svix-signature",
          location: "header",
          required: true,
          rule: "Svix v1 HMAC signature verified against CLERK_WEBHOOK_SIGNING_SECRET (or legacy CLERK_WEBHOOK_SECRET)",
        },
        {
          name: "type / data",
          location: "body",
          required: true,
          rule: "Raw Clerk webhook JSON payload (user.*, subscription.*, subscriptionItem.*, paymentAttempt.*)",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Verified; returns { received: true, svixId, eventType, category, planSlug, status, entitledPro }",
        },
        {
          code: 400,
          meaning: "Missing svix-* headers or invalid Svix HMAC signature",
        },
        {
          code: 500,
          meaning:
            "CLERK_WEBHOOK_SIGNING_SECRET (and fallback CLERK_WEBHOOK_SECRET) not configured",
        },
      ],
      guardrails: [
        "Reads signing secret lazily per request so secret updates take effect cleanly without module-init crashes.",
        "Zero-PII operational logging: logs only svixId, category, eventType, objectId, clerkUserId, planSlug, status, and entitledPro (never email addresses, names, or tokens).",
        "Distinguishes canceled Pro subscriptions (entitledPro: true until period_end) from ended, expired, past_due, abandoned, and incomplete states.",
      ],
      scenarios: [
        freezeScenario({
          id: "clerk-sub-active-200",
          label: "Pro Active Event",
          statusCode: 200,
          statusBadge: "200 Verified",
          description:
            "Svix-verified subscription.updated event confirming active Pro plan entitlement.",
          concretePath: "/api/webhooks/clerk",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "subscription.updated",
            data: {
              id: "sub_example_01",
              status: "active",
              payer: { user_id: "user_example_01" },
              items: [
                {
                  id: "subi_example_01",
                  status: "active",
                  period_end: 1801105200000,
                  plan: { slug: "pro" },
                },
              ],
            },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            received: true,
            svixId: "<SVIX_MSG_ID>",
            eventType: "subscription.updated",
            category: "subscription",
            planSlug: "pro",
            status: "active",
            entitledPro: true,
          },
        }),
        freezeScenario({
          id: "clerk-user-created-200",
          label: "User Created",
          statusCode: 200,
          statusBadge: "200 Verified",
          description:
            "Svix-verified user.created event logged strictly without email or name PII.",
          concretePath: "/api/webhooks/clerk",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "user.created",
            data: {
              id: "user_example_01",
            },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            received: true,
            svixId: "<SVIX_MSG_ID>",
            eventType: "user.created",
            category: "user",
            planSlug: null,
            status: null,
            entitledPro: null,
          },
        }),
        freezeScenario({
          id: "clerk-bad-sig-400",
          label: "Invalid Signature",
          statusCode: 400,
          statusBadge: "400 Rejected",
          description:
            "Fails closed with HTTP 400 whenever Svix signature verification fails or headers are missing.",
          concretePath: "/api/webhooks/clerk",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "subscription.updated",
            data: { id: "sub_example_01" },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            error: "Invalid signature",
          },
        }),
      ],
    }),

    /* 11. POST /webhooks/resend (Convex HTTP Action) */
    freezeEndpoint({
      id: "post-convex-webhooks-resend",
      method: "POST",
      path: "/webhooks/resend",
      runtime: "convex",
      runtimeLabel: "Convex HTTP Action",
      runtimeShortLabel: "Convex",
      sourceFile: "convex/http.ts",
      handlerFile:
        "convex/lib/svix.ts · convex/lib/inbound.ts · convex/lib/delivery.ts",
      category: "webhooks-convex",
      sectionGroup: "webhooks-convex",
      authBoundary: "svix-hmac",
      authLabel: "Fail-Closed WebCrypto Svix v1 HMAC (RESEND_WEBHOOK_SECRET)",
      authShortLabel: "WebCrypto Svix",
      proRequired: false,
      entitlementNote:
        "Convex V8 HTTP Action on .convex.site handling all Resend inbound (email.received) and outbound delivery/bounce/complaint webhooks.",
      baseUrl: API_CONVEX_BASE_URL,
      summary:
        "Verifies Resend Svix v1 HMAC-SHA256 webhooks with a streaming 512 KiB body cap and ±300s replay window, routing inbound mail hydration and idempotent delivery/suppression state transitions.",
      responseHeadersSummary: "Content-Type: application/json",
      params: [
        {
          name: "svix-id",
          location: "header",
          required: true,
          rule: "Printable ASCII 1–256 chars; also used for O(1) deliveryEvents.by_svix_id deduplication",
        },
        {
          name: "svix-timestamp",
          location: "header",
          required: true,
          rule: "Digits <=20 chars within ±300 seconds (5 minutes) of current Unix time",
        },
        {
          name: "svix-signature",
          location: "header",
          required: true,
          rule: "Up to 2048 chars; space-delimited v1,<b64> candidates (first 10 checked via constant-time XOR against RESEND_WEBHOOK_SECRET)",
        },
        {
          name: "type / data",
          location: "body",
          required: true,
          rule: "Streaming cap 512 KiB UTF-8 (413 if exceeded). Routes email.received + email.sent / delivered / delivery_delayed / bounced / complained; unknown types return 200 ignored: true",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Inbound: { received, eventType, svixId, ingested, deduplicated, skipped } (or reason); Delivery: { received, eventType, svixId, deduplicated, ignored, buffered, updatedMessages, suppressed }; Other: { received, eventType, svixId, ignored: true }",
        },
        {
          code: 400,
          meaning:
            "Missing/invalid Svix headers, invalid JSON object, or malformed inbound/delivery payload or sender",
        },
        {
          code: 401,
          meaning:
            "Uniform Invalid webhook signature (expired timestamp, malformed secret, or HMAC mismatch)",
        },
        {
          code: 413,
          meaning:
            "Streamed UTF-8 body exceeds 512 KiB (524,288 bytes); stream cancelled mid-flight",
        },
        {
          code: 502,
          meaning:
            "Resend Receiving API error/timeout (8s/12s deadline) or storage/DB write error (triggers idempotent Svix retry)",
        },
        {
          code: 503,
          meaning:
            "RESEND_WEBHOOK_SECRET unset (fail-closed) or RESEND_API_KEY unset during inbound hydration",
        },
      ],
      guardrails: [
        "Resolves active-domain mailbox targets BEFORE calling Resend Receiving API so unrelated domains sharing a Resend account return 200 with 0 upstream API calls.",
        "Inbound attachments download sequentially (1 blob in memory at a time, HTTPS-443 SSRF guard, <=1 revalidated 3xx hop, 5 MB single / 10 MB total / 10 stored files) isolated per target mailbox.",
        "Delivery webhooks preserve BCC privacy and auto-suppress ONLY single-recipient hard bounces and spam complaints (never soft/transient/4xx bounces).",
      ],
      scenarios: [
        freezeScenario({
          id: "resend-inbound-200",
          label: "Inbound Mail",
          statusCode: 200,
          statusBadge: "200 Ingested",
          description:
            "Verified email.received event routed into active mailbox targets and hydrated via Resend Receiving API.",
          concretePath: "/webhooks/resend",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "email.received",
            created_at: "2026-12-27T00:00:00.000Z",
            data: {
              email_id: "email_inbound_example_01",
              from: "Customer <customer@example.org>",
              to: ["support@example.com"],
              subject: "Need help with DNS setup",
              message_id: "<inbound-001@mail.example.org>",
            },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            received: true,
            eventType: "email.received",
            svixId: "<SVIX_MSG_ID>",
            ingested: 1,
            deduplicated: 0,
            skipped: 0,
          },
        }),
        freezeScenario({
          id: "resend-hard-bounce-200",
          label: "Hard Bounce",
          statusCode: 200,
          statusBadge: "200 Suppressed",
          description:
            "Permanent single-recipient hard bounce updates delivery status and upserts a domain-scoped suppression.",
          concretePath: "/webhooks/resend",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "email.bounced",
            created_at: "2026-12-27T00:05:00.000Z",
            data: {
              email_id: "email_example_01",
              to: ["bounced@example.com"],
              bounce: {
                type: "Permanent",
                subType: "General",
                message: "550 5.1.1 User unknown",
              },
              tags: {
                app: "hustlemail",
                domain_id: "dom_example_01",
              },
            },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            received: true,
            eventType: "email.bounced",
            svixId: "<SVIX_MSG_ID>",
            deduplicated: false,
            ignored: false,
            buffered: false,
            updatedMessages: 1,
            suppressed: true,
          },
        }),
        freezeScenario({
          id: "resend-bad-sig-401",
          label: "Signature Fail",
          statusCode: 401,
          statusBadge: "401 Unauth",
          description:
            "Uniform 401 prevents oracle leakage between replay expiry (>300s) and HMAC signature mismatch.",
          concretePath: "/webhooks/resend",
          headers: SVIX_HEADERS,
          requestBody: {
            type: "email.delivered",
            data: { email_id: "email_example_01" },
          },
          responseHeaders: [JSON_CONTENT_HEADER],
          responseBody: {
            error: "Invalid webhook signature",
          },
        }),
      ],
    }),

    /* 12. GET /attachments/download (Convex HTTP Action) */
    freezeEndpoint({
      id: "get-convex-attachments-download",
      method: "GET",
      path: "/attachments/download",
      runtime: "convex",
      runtimeLabel: "Convex HTTP Action",
      runtimeShortLabel: "Convex",
      sourceFile: "convex/http.ts",
      handlerFile: "convex/lib/attachments.ts",
      category: "webhooks-convex",
      sectionGroup: "webhooks-convex",
      authBoundary: "clerk-convex-jwt",
      authLabel: "Clerk Convex Bearer JWT + Mailbox RBAC",
      authShortLabel: "Clerk Convex JWT",
      proRequired: false,
      entitlementNote:
        "Server-to-server Convex HTTP Action invoked by Next.js GET /api/attachments/[messageId]/[index] using a Clerk convex-template JWT.",
      baseUrl: API_CONVEX_BASE_URL,
      summary:
        "Streams a stored message attachment directly from Convex File Storage after verifying Clerk JWT identity, mailbox RBAC (readonly/member/owner), and storedAttachments binding.",
      responseHeadersSummary:
        "200: Content-Disposition: attachment, nosniff, CSP sandbox, private/no-store, no-referrer, X-Frame-Options: DENY (no Vary) · Errors: application/json, private/no-store, nosniff",
      params: [
        {
          name: "Authorization",
          location: "header",
          required: true,
          rule: 'Bearer <CLERK_CONVEX_JWT> minted via Clerk JWT template "convex" (verified by ctx.auth.getUserIdentity())',
        },
        {
          name: "messageId",
          location: "query",
          required: true,
          rule: "Trimmed Convex messages document ID",
        },
        {
          name: "index",
          location: "query",
          required: true,
          rule: "Strict integer 0..49 matching /^\\d+$/",
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Raw attachment blob from ctx.storage.get() with hardened sandbox download headers (no Vary header)",
        },
        {
          code: 400,
          meaning: "Missing/invalid messageId or index outside 0..49",
        },
        {
          code: 401,
          meaning: "Missing or invalid Clerk Convex Bearer JWT",
        },
        {
          code: 404,
          meaning:
            "Uniform 404 for missing message/attachment, unauthorized mailbox, or cross-tenant/unattached storedAttachments mismatch",
        },
      ],
      guardrails: [
        "Zero ctx.storage.getUrl calls anywhere in the codebase — attachments never receive public CDN URLs.",
        "Cross-checks storedAttachments.by_storage_id to confirm status === attached and matching messageId, mailboxId, and domainId.",
        "Returns uniform 404 (never 403) on authorization failures to prevent cross-tenant message/attachment enumeration.",
      ],
      scenarios: [
        freezeScenario({
          id: "convex-download-200",
          label: "Blob Stream",
          statusCode: 200,
          statusBadge: "200 Stream",
          description:
            "Returns the authorized Convex File Storage blob with hardened download headers.",
          concretePath: "/attachments/download",
          queryString: "messageId=msg_example_01&index=0",
          headers: [CONVEX_BEARER_HEADER],
          responseHeaders: [
            ["Content-Type", "application/pdf"],
            [
              "Content-Disposition",
              'attachment; filename="invoice.pdf"; filename*=UTF-8\'\'invoice.pdf',
            ],
            ["X-Content-Type-Options", "nosniff"],
            ["Content-Security-Policy", "default-src 'none'; sandbox"],
            ["Cache-Control", "private, no-store"],
            ["Referrer-Policy", "no-referrer"],
            ["X-Frame-Options", "DENY"],
          ],
          responseBody: "<binary blob: application/pdf>",
        }),
        freezeScenario({
          id: "convex-download-401",
          label: "Missing JWT",
          statusCode: 401,
          statusBadge: "401 Unauth",
          description:
            "Rejects unauthenticated requests lacking a valid Clerk Convex Bearer JWT.",
          concretePath: "/attachments/download",
          queryString: "messageId=msg_example_01&index=0",
          headers: [],
          responseHeaders: CONVEX_PRIVATE_JSON_HEADERS,
          responseBody: {
            error: "Authentication required",
          },
        }),
        freezeScenario({
          id: "convex-download-404",
          label: "Uniform Denial",
          statusCode: 404,
          statusBadge: "404 Not Found",
          description:
            "Missing attachments and unauthorized tenant requests both return uniform 404.",
          concretePath: "/attachments/download",
          queryString: "messageId=msg_example_other&index=0",
          headers: [CONVEX_BEARER_HEADER],
          responseHeaders: CONVEX_PRIVATE_JSON_HEADERS,
          responseBody: {
            error: "Attachment not found",
          },
        }),
      ],
    }),

    /* 13. GET /attachments/pending (Convex HTTP Action) */
    freezeEndpoint({
      id: "get-convex-attachments-pending",
      method: "GET",
      path: "/attachments/pending",
      runtime: "convex",
      runtimeLabel: "Convex HTTP Action",
      runtimeShortLabel: "Convex",
      sourceFile: "convex/http.ts",
      handlerFile: "convex/lib/attachments.ts",
      category: "webhooks-convex",
      sectionGroup: "webhooks-convex",
      authBoundary: "clerk-convex-jwt",
      authLabel: "Clerk Convex Bearer JWT + Member RBAC + Uploader Ownership",
      authShortLabel: "Clerk Convex JWT",
      proRequired: false,
      entitlementNote:
        "Server-to-server Convex HTTP Action invoked by Next.js POST /api/send (direct mode) to claim and stream uploaded compose attachments.",
      baseUrl: API_CONVEX_BASE_URL,
      summary:
        "Authorizes and streams a user's uploaded pending or draft outbound attachment for POST /api/send, extending pending expiresAt by +30 minutes on claim.",
      responseHeadersSummary:
        "200: Content-Type, Content-Length, X-Attachment-{Filename,Content-Type,Size,Max-Single}, private/no-store, nosniff, no-referrer, X-Frame-Options: DENY (no Content-Disposition/CSP)",
      params: [
        {
          name: "Authorization",
          location: "header",
          required: true,
          rule: 'Bearer <CLERK_CONVEX_JWT> minted via Clerk JWT template "convex"',
        },
        {
          name: "mailboxId",
          location: "query",
          required: true,
          rule: "Non-alias writable mailbox ID on an active DKIM-verified domain (member+ RBAC required)",
        },
        {
          name: "storageId",
          location: "query",
          required: true,
          rule: 'Convex _storage ID belonging to an outbound storedAttachments row owned by the caller with status "pending" (unexpired) or "draft"',
        },
      ],
      statusCodes: [
        {
          code: 200,
          meaning:
            "Raw uploaded blob plus X-Attachment-* metadata headers (pending rows also extend expiresAt by +30 minutes)",
        },
        {
          code: 400,
          meaning: "Missing mailboxId or storageId query parameters",
        },
        {
          code: 401,
          meaning: "Missing or invalid Clerk Convex Bearer JWT",
        },
        {
          code: 404,
          meaning:
            "Uniform 404 when expired, wrong uploader, wrong mailbox/domain, alias mailbox, inactive/DKIM-unverified domain, or blob missing",
        },
      ],
      guardrails: [
        "Re-verifies member+ RBAC, non-alias mailbox, active + DKIM-verified domain, direction === outbound, and uploadedByClerkId === identity.subject on every claim.",
        "Accepts both pending rows (enforcing unexpired expiresAt and extending +30m so hourly cleanup cannot race direct sends) and saved draft rows.",
        "Emits URI-encoded X-Attachment-Filename and domain-clamped X-Attachment-Max-Single without exposing public storage URLs.",
      ],
      scenarios: [
        freezeScenario({
          id: "convex-pending-200",
          label: "Claim Pending Blob",
          statusCode: 200,
          statusBadge: "200 Claimed",
          description:
            "Claims an outbound pending/draft attachment, extends pending TTL +30m, and returns blob + X-Attachment-* headers.",
          concretePath: "/attachments/pending",
          queryString: "mailboxId=mbx_example_01&storageId=kg2example01",
          headers: [CONVEX_BEARER_HEADER],
          responseHeaders: [
            ["Content-Type", "application/pdf"],
            ["Content-Length", "48120"],
            ["X-Attachment-Filename", "report.pdf"],
            ["X-Attachment-Content-Type", "application/pdf"],
            ["X-Attachment-Size", "48120"],
            ["X-Attachment-Max-Single", "5242880"],
            ["Cache-Control", "private, no-store"],
            ["X-Content-Type-Options", "nosniff"],
            ["Referrer-Policy", "no-referrer"],
            ["X-Frame-Options", "DENY"],
          ],
          responseBody: "<binary blob: application/pdf>",
        }),
        freezeScenario({
          id: "convex-pending-400",
          label: "Missing Params",
          statusCode: 400,
          statusBadge: "400 Invalid",
          description:
            "Rejects requests missing either mailboxId or storageId query parameters.",
          concretePath: "/attachments/pending",
          queryString: "mailboxId=mbx_example_01",
          headers: [CONVEX_BEARER_HEADER],
          responseHeaders: CONVEX_PRIVATE_JSON_HEADERS,
          responseBody: {
            error: "Missing attachment parameters",
          },
        }),
        freezeScenario({
          id: "convex-pending-404",
          label: "Expired / Foreign",
          statusCode: 404,
          statusBadge: "404 Not Found",
          description:
            "Uniform 404 when a pending blob expired (>2h TTL) or belongs to another uploader/mailbox.",
          concretePath: "/attachments/pending",
          queryString: "mailboxId=mbx_example_01&storageId=kg2expired02",
          headers: [CONVEX_BEARER_HEADER],
          responseHeaders: CONVEX_PRIVATE_JSON_HEADERS,
          responseBody: {
            error: "Attachment not found",
          },
        }),
      ],
    }),
  ]);

export const TOTAL_DOCUMENTED_ENDPOINTS = API_REFERENCE_ENDPOINTS.length;
export const TOTAL_NEXTJS_API_ENDPOINTS = API_REFERENCE_ENDPOINTS.filter(
  (ep) => ep.runtime === "nextjs"
).length;
export const TOTAL_CONVEX_HTTP_ENDPOINTS = API_REFERENCE_ENDPOINTS.filter(
  (ep) => ep.runtime === "convex"
).length;

/* -------------------------------------------------------------------------- */
/*  Prototype-Safe Lookups & Filtering                                        */
/* -------------------------------------------------------------------------- */

const API_CATEGORY_SET: ReadonlySet<string> = new Set(API_CATEGORY_IDS);
const API_OUTPUT_TAB_SET: ReadonlySet<string> = new Set(API_OUTPUT_TAB_IDS);

const API_ENDPOINT_MAP: ReadonlyMap<string, ApiEndpointSpec> = new Map(
  API_REFERENCE_ENDPOINTS.map((ep) => [ep.id, ep])
);

const API_SCENARIO_MAP_BY_ENDPOINT: ReadonlyMap<
  string,
  ReadonlyMap<string, ApiScenarioPreset>
> = new Map(
  API_REFERENCE_ENDPOINTS.map((ep) => [
    ep.id,
    new Map(ep.scenarios.map((sc) => [sc.id, sc])),
  ])
);

export const DEFAULT_API_CATEGORY: ApiCategoryId = "all";
export const DEFAULT_API_ENDPOINT_ID: string = API_REFERENCE_ENDPOINTS[0].id;
export const DEFAULT_API_SCENARIO_ID: string =
  API_REFERENCE_ENDPOINTS[0].scenarios[0].id;
export const DEFAULT_API_OUTPUT_TAB: ApiOutputTabId = "curl";

export function normalizeApiCategory(input: unknown): ApiCategoryId {
  if (typeof input === "string" && API_CATEGORY_SET.has(input)) {
    return input as ApiCategoryId;
  }
  return DEFAULT_API_CATEGORY;
}

export function normalizeApiOutputTab(input: unknown): ApiOutputTabId {
  if (typeof input === "string" && API_OUTPUT_TAB_SET.has(input)) {
    return input as ApiOutputTabId;
  }
  return DEFAULT_API_OUTPUT_TAB;
}

export function getApiEndpointById(id: unknown): ApiEndpointSpec | undefined {
  if (typeof id !== "string") return undefined;
  return API_ENDPOINT_MAP.get(id);
}

export function resolveApiEndpoint(id: unknown): ApiEndpointSpec {
  return getApiEndpointById(id) ?? API_REFERENCE_ENDPOINTS[0];
}

export function getApiEndpointsByCategory(
  category: unknown
): readonly ApiEndpointSpec[] {
  const safeCategory = normalizeApiCategory(category);
  if (safeCategory === "all") return API_REFERENCE_ENDPOINTS;
  return API_REFERENCE_ENDPOINTS.filter((ep) => ep.category === safeCategory);
}

export function getApiCategoryCount(category: unknown): number {
  return getApiEndpointsByCategory(category).length;
}

export function getApiScenario(
  endpointId: unknown,
  scenarioId: unknown
): ApiScenarioPreset | undefined {
  if (typeof endpointId !== "string" || typeof scenarioId !== "string") {
    return undefined;
  }
  return API_SCENARIO_MAP_BY_ENDPOINT.get(endpointId)?.get(scenarioId);
}

export function resolveApiEndpointAndScenario(
  endpointId: unknown,
  scenarioId: unknown
): {
  readonly endpoint: ApiEndpointSpec;
  readonly scenario: ApiScenarioPreset;
} {
  const endpoint = resolveApiEndpoint(endpointId);
  const scenario =
    (typeof scenarioId === "string"
      ? API_SCENARIO_MAP_BY_ENDPOINT.get(endpoint.id)?.get(scenarioId)
      : undefined) ?? endpoint.scenarios[0];
  return { endpoint, scenario };
}

/* -------------------------------------------------------------------------- */
/*  POSIX Single-Quote-Safe cURL, JSON Preview & Markdown Spec Exporters      */
/* -------------------------------------------------------------------------- */

const UNSAFE_SHELL_CONTROL_RE =
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;

/**
 * Strips ASCII control characters and JS line separators, escapes embedded single
 * quotes via POSIX `'\''`, and wraps the result in single quotes so shell expansions
 * (`$()`, backticks, variables, `<` / `>` redirections) can never execute.
 */
export function escapePosixSingleQuote(raw: string): string {
  const clean = String(raw).replace(UNSAFE_SHELL_CONTROL_RE, "");
  return `'${clean.replace(/'/g, "'\\''")}'`;
}

/**
 * Generates a deterministic, POSIX single-quote-safe `curl` command using strictly
 * RFC-2606 example origins (`https://mail.example.com` or `https://<your-deployment>.convex.site`),
 * `<UPPER_SNAKE_CASE>` placeholder auth headers, and `--data-raw` for POST JSON bodies.
 */
export function buildEndpointCurlCommand(
  endpointId: unknown,
  scenarioId?: unknown
): string {
  const { endpoint, scenario } = resolveApiEndpointAndScenario(
    endpointId,
    scenarioId
  );

  const querySuffix = scenario.queryString ? `?${scenario.queryString}` : "";
  const fullUrl = `${endpoint.baseUrl}${scenario.concretePath}${querySuffix}`;

  const lines: string[] = [
    `# ${endpoint.method} ${endpoint.path} — ${scenario.label} (${scenario.statusBadge})`,
    `# Runtime: ${endpoint.runtimeLabel} (${endpoint.sourceFile})`,
    `curl -sS -X ${endpoint.method} ${escapePosixSingleQuote(fullUrl)} \\`,
  ];

  const hasBody = scenario.requestBody !== undefined;

  for (let i = 0; i < scenario.headers.length; i++) {
    const [headerName, headerValue] = scenario.headers[i];
    const isLast = !hasBody && i === scenario.headers.length - 1;
    const headerArg = escapePosixSingleQuote(`${headerName}: ${headerValue}`);
    lines.push(`  -H ${headerArg}${isLast ? "" : " \\"}`);
  }

  if (!hasBody && scenario.headers.length === 0) {
    // Strip trailing continuation backslash on the curl URL line when there are zero headers/body
    lines[lines.length - 1] = lines[lines.length - 1].replace(/\s*\\$/, "");
  }

  if (hasBody) {
    const jsonBody = JSON.stringify(scenario.requestBody);
    lines.push(`  --data-raw ${escapePosixSingleQuote(jsonBody)}`);
  }

  return lines.join("\n");
}

/**
 * Generates a deterministic, valid-JSON synthetic request + expected response preview
 * strictly matching the real route handler schema and headers.
 */
export function formatEndpointPayloadJson(
  endpointId: unknown,
  scenarioId?: unknown
): string {
  const { endpoint, scenario } = resolveApiEndpointAndScenario(
    endpointId,
    scenarioId
  );

  const querySuffix = scenario.queryString ? `?${scenario.queryString}` : "";
  const requestHeadersObj: Record<string, string> = {};
  for (const [k, v] of scenario.headers) {
    requestHeadersObj[k] = v;
  }

  const responseHeadersObj: Record<string, string> = {};
  for (const [k, v] of scenario.responseHeaders) {
    responseHeadersObj[k] = v;
  }

  const preview = {
    endpoint: `${endpoint.method} ${endpoint.path}`,
    runtime: endpoint.runtimeLabel,
    sourceFile: endpoint.sourceFile,
    authBoundary: endpoint.authLabel,
    scenario: scenario.label,
    request: {
      url: `${endpoint.baseUrl}${scenario.concretePath}${querySuffix}`,
      headers: requestHeadersObj,
      ...(scenario.requestBody !== undefined
        ? { body: scenario.requestBody }
        : {}),
    },
    expectedResponse: {
      status: scenario.statusCode,
      headers: responseHeadersObj,
      body: scenario.responseBody,
    },
  };

  return JSON.stringify(preview, null, 2);
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const API_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "api_cat",
  "api_ep",
  "api_scenario",
  "api_tab",
] as const);

const API_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const API_TOKEN_RE = /^[a-z0-9-]{1,64}$/;

export interface ApiBuilderShareState {
  readonly category: ApiCategoryId;
  readonly endpointId: string;
  readonly scenarioId: string;
  readonly activeTab: ApiOutputTabId;
}

export interface ApiBuilderShareInput {
  readonly category?: unknown;
  readonly endpointId?: unknown;
  readonly scenarioId?: unknown;
  readonly activeTab?: unknown;
}

export interface ParsedApiBuilderParams extends ApiBuilderShareState {
  readonly hasExplicitParams: boolean;
}

export const DEFAULT_API_BUILDER_STATE: ApiBuilderShareState = Object.freeze({
  category: DEFAULT_API_CATEGORY,
  endpointId: DEFAULT_API_ENDPOINT_ID,
  scenarioId: DEFAULT_API_SCENARIO_ID,
  activeTab: DEFAULT_API_OUTPUT_TAB,
});

function getSingleApiSearchParam(
  params: URLSearchParams,
  key: string
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  if (
    val.length === 0 ||
    val.length > MAX_API_TOKEN_LENGTH ||
    API_CONTROL_CHAR_RE.test(val) ||
    !API_TOKEN_RE.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedApiParams(
  state: ApiBuilderShareState,
  hasExplicitParams: boolean
): ParsedApiBuilderParams {
  return Object.freeze({
    category: state.category,
    endpointId: state.endpointId,
    scenarioId: state.scenarioId,
    activeTab: state.activeTab,
    hasExplicitParams,
  });
}

export function normalizeApiBuilderState(
  input?: ApiBuilderShareInput | null
): ApiBuilderShareState {
  const safe =
    input !== null && typeof input === "object"
      ? (input as ApiBuilderShareInput)
      : {};

  let category: ApiCategoryId = normalizeApiCategory(safe.category);
  const explicitEndpoint = getApiEndpointById(safe.endpointId);

  let endpoint: ApiEndpointSpec;
  if (explicitEndpoint) {
    endpoint = explicitEndpoint;
    if (category !== "all" && endpoint.category !== category) {
      category = DEFAULT_API_CATEGORY;
    }
  } else if (category !== "all") {
    endpoint =
      getApiEndpointsByCategory(category)[0] ?? API_REFERENCE_ENDPOINTS[0];
  } else {
    endpoint = API_REFERENCE_ENDPOINTS[0];
  }

  const scenario =
    (typeof safe.scenarioId === "string"
      ? API_SCENARIO_MAP_BY_ENDPOINT.get(endpoint.id)?.get(safe.scenarioId)
      : undefined) ?? endpoint.scenarios[0];

  const activeTab: ApiOutputTabId = normalizeApiOutputTab(safe.activeTab);

  return Object.freeze({
    category,
    endpointId: endpoint.id,
    scenarioId: scenario.id,
    activeTab,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/api` query
 * parameters (`api_cat`, `api_ep`, `api_scenario`, `api_tab`). Rejects
 * overlong strings, raw or decoded control chars, `#` fragments,
 * double-leading-`?` smuggling, prototype keys, unknown tokens, and HPP
 * duplicate keys on any allowlisted `api_*` parameter (failing closed
 * silently to defaults with zero arbitrary string echo).
 */
export function parseApiBuilderSearchParams(
  search: string
): ParsedApiBuilderParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_API_SEARCH_LENGTH ||
    API_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedApiParams(DEFAULT_API_BUILDER_STATE, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedApiParams(DEFAULT_API_BUILDER_STATE, false);
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection: any duplicated or
  // control-char-smuggled allowlisted key fails closed to defaults
  for (const key of API_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (values.length > 1 || values.some((v) => API_CONTROL_CHAR_RE.test(v))) {
      return freezeParsedApiParams(DEFAULT_API_BUILDER_STATE, false);
    }
  }

  let category: ApiCategoryId = DEFAULT_API_CATEGORY;
  let apiCatValid = false;
  let endpoint: ApiEndpointSpec = API_REFERENCE_ENDPOINTS[0];
  let apiEpValid = false;
  let scenario: ApiScenarioPreset = endpoint.scenarios[0];
  let activeTab: ApiOutputTabId = DEFAULT_API_OUTPUT_TAB;
  let hasExplicitParams = false;

  const rawCategory = getSingleApiSearchParam(params, "api_cat");
  if (rawCategory !== null && API_CATEGORY_SET.has(rawCategory)) {
    category = rawCategory as ApiCategoryId;
    apiCatValid = true;
    hasExplicitParams = true;
  }

  const rawEndpoint = getSingleApiSearchParam(params, "api_ep");
  const matchedEndpoint =
    rawEndpoint !== null ? getApiEndpointById(rawEndpoint) : undefined;
  if (matchedEndpoint) {
    endpoint = matchedEndpoint;
    scenario = matchedEndpoint.scenarios[0];
    apiEpValid = true;
    hasExplicitParams = true;
    if (category !== "all" && matchedEndpoint.category !== category) {
      category = DEFAULT_API_CATEGORY;
    }
  } else if (apiCatValid && category !== "all") {
    const categoryEndpoints = getApiEndpointsByCategory(category);
    if (categoryEndpoints.length > 0) {
      endpoint = categoryEndpoints[0];
      scenario = endpoint.scenarios[0];
    }
  }

  // Gate api_scenario against partial-confusion when api_ep or api_cat is invalid
  const allowScenarioParam =
    apiEpValid ||
    (!params.has("api_ep") && (!params.has("api_cat") || apiCatValid));
  if (allowScenarioParam) {
    const rawScenario = getSingleApiSearchParam(params, "api_scenario");
    if (rawScenario !== null) {
      const matchedScenario = API_SCENARIO_MAP_BY_ENDPOINT.get(endpoint.id)?.get(
        rawScenario
      );
      if (matchedScenario) {
        scenario = matchedScenario;
        hasExplicitParams = true;
      }
    }
  }

  const rawTab = getSingleApiSearchParam(params, "api_tab");
  if (rawTab !== null && API_OUTPUT_TAB_SET.has(rawTab)) {
    activeTab = rawTab as ApiOutputTabId;
    hasExplicitParams = true;
  }

  return freezeParsedApiParams(
    Object.freeze({
      category,
      endpointId: endpoint.id,
      scenarioId: scenario.id,
      activeTab,
    }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/api#api-webhook-reference-builder`,
 * omitting default values so shared links stay compact and strictly within
 * the allowlisted ASCII charset.
 */
export function buildApiBuilderShareUrl(
  state?: ApiBuilderShareInput | null
): string {
  const normalized = normalizeApiBuilderState(state);
  const categoryEndpoints = getApiEndpointsByCategory(normalized.category);
  const defaultEndpointForCategory =
    categoryEndpoints[0] ?? API_REFERENCE_ENDPOINTS[0];
  const resolvedEndpoint = resolveApiEndpoint(normalized.endpointId);
  const queryParts: string[] = [];

  if (normalized.category !== DEFAULT_API_CATEGORY) {
    queryParts.push(`api_cat=${normalized.category}`);
  }
  if (normalized.endpointId !== defaultEndpointForCategory.id) {
    queryParts.push(`api_ep=${normalized.endpointId}`);
  }
  if (normalized.scenarioId !== resolvedEndpoint.scenarios[0].id) {
    queryParts.push(`api_scenario=${normalized.scenarioId}`);
  }
  if (normalized.activeTab !== DEFAULT_API_OUTPUT_TAB) {
    queryParts.push(`api_tab=${normalized.activeTab}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${API_SHARE_ORIGIN}${API_DOCS_CANONICAL_PATH}${queryString}#${API_DOCS_BUILDER_ANCHOR_ID}`;
}

/**
 * Generates a complete, zero-PII Markdown endpoint specification including verified
 * route metadata, canonical reopen scenario URL, parameters, HTTP status codes,
 * security guardrails, cURL example, and synthetic request/response JSON preview.
 * Always reconstructs the canonical reopen URL strictly from normalized allowlist
 * state (ignoring any untrusted `_shareUrl`).
 */
export function formatApiEndpointSpecMarkdown(
  endpointId: unknown,
  scenarioId?: unknown,
  _shareUrl?: string
): string {
  void _shareUrl;
  const { endpoint, scenario } = resolveApiEndpointAndScenario(
    endpointId,
    scenarioId
  );

  const curlCmd = buildEndpointCurlCommand(endpoint.id, scenario.id);
  const jsonPreview = formatEndpointPayloadJson(endpoint.id, scenario.id);
  const safeShareUrl = buildApiBuilderShareUrl({
    endpointId: endpoint.id,
    scenarioId: scenario.id,
  });

  const paramLines = endpoint.params.map(
    (p) =>
      `- \`${p.name}\` (${p.location}, ${p.required ? "required" : "optional"}): ${p.rule}`
  );
  const statusLines = endpoint.statusCodes.map(
    (s) => `- **${s.code}**: ${s.meaning}`
  );
  const guardrailLines = endpoint.guardrails.map((g) => `- ${g}`);

  return [
    `# HustleMail Endpoint Spec — ${endpoint.method} ${endpoint.path}`,
    "",
    `- **Runtime**: ${endpoint.runtimeLabel}`,
    `- **Source**: \`${endpoint.sourceFile}\` -> \`${endpoint.handlerFile}\``,
    `- **Auth Boundary**: ${endpoint.authLabel}`,
    `- **Plan / Entitlement**: ${endpoint.entitlementNote}`,
    `- **Response Headers**: ${endpoint.responseHeadersSummary}`,
    `- **Selected Scenario**: ${scenario.label} (${scenario.statusBadge})`,
    `- Reopen this exact scenario: ${safeShareUrl}`,
    "",
    "## Summary",
    endpoint.summary,
    "",
    "## Parameters & Headers",
    ...paramLines,
    "",
    "## HTTP Status Codes",
    ...statusLines,
    "",
    "## Verified Security & Validation Guardrails",
    ...guardrailLines,
    "",
    "## Single-Quote-Safe cURL Example (Placeholder Credentials Only)",
    "```bash",
    curlCmd,
    "```",
    "",
    "## Synthetic Request & Expected Response Preview",
    "```json",
    jsonPreview,
    "```",
  ].join("\n");
}
