/**
 * Pure, zero-import simulation engine, RFC-2606 scenario allowlists, prototype-safe
 * URL scenario deep-link helpers, and mirrored runtime helpers for
 * `/docs/deliverability#outbound-deliverability-simulator`.
 *
 * Security & Isolation invariants:
 * - ZERO imports of any kind (safe under both Vercel Root Directory `apps/web` and
 *   root `tests/convex.test.js` live parity execution without path-alias resolution).
 * - Cross-tested 1:1 against `convex/lib/{delivery,outbound,outbound_worker,resend_domains,
 *   dkim_shared,sent_receipt,pro_gate,limits,domains}.ts` in `tests/convex.test.js` and
 *   `apps/web/acquisition.test.js`.
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals, ZERO free-text PII.
 * - Prototype-key-safe `ReadonlyMap`/`ReadonlySet` lookups; exact 16-line trace output,
 *   `<= 24`-char badges, and `<= 120`-char step summaries across all 80 states for `0.0px` CLS.
 * @module lib/deliverability-engine
 */

export const DELIVERABILITY_SHARE_ORIGIN =
  "https://mail.hustlelaunch.com" as const;
export const DELIVERABILITY_CANONICAL_PATH = "/docs/deliverability" as const;
export const DELIVERABILITY_SIMULATOR_ANCHOR_ID =
  "outbound-deliverability-simulator" as const;

export const MAX_DELIVERABILITY_SEARCH_LENGTH = 512 as const;
export const MAX_DELIVERABILITY_TOKEN_LENGTH = 48 as const;

export const DELIVERABILITY_DOMAIN = "example.com" as const;
export const DELIVERABILITY_FALLBACK_DOMAIN = "mail.hustlelaunch.com" as const;
export const DELIVERABILITY_FALLBACK_EMAIL =
  "noreply@mail.hustlelaunch.com" as const;
export const DELIVERABILITY_FALLBACK_FROM =
  "HustleMail <noreply@mail.hustlelaunch.com>" as const;

/* -------------------------------------------------------------------------- */
/*  Canonical Mirrored Pricing Constants (1:1 Tested Against pricing-tiers)   */
/* -------------------------------------------------------------------------- */

export const DELIVERABILITY_FREE_MONTHLY_USD = 0 as const;
export const DELIVERABILITY_PRO_MONTHLY_USD = 8 as const;
export const DELIVERABILITY_PRO_INCLUDED_DOMAINS = 1 as const;
export const DELIVERABILITY_MANAGED_PER_DOMAIN_MONTHLY_USD = 80 as const;
export const DELIVERABILITY_OUTBOUND_DELIVERY_NOTE_SHORT =
  "Pro tier outbound is routed through Resend's shared IP infrastructure. Need additional managed domains or dedicated IP warming (roadmap)? Email support@hustlelaunch.com." as const;

/* -------------------------------------------------------------------------- */
/*  Mirrored Verified Runtime Constants (1:1 cross-tested against convex/lib) */
/* -------------------------------------------------------------------------- */

export const RUNTIME_MAX_OUTBOUND_ATTEMPTS = 5 as const;
export const RUNTIME_MAX_MANUAL_RETRIES = 10 as const;
export const RUNTIME_OUTBOUND_LOCK_LEASE_MS = 120 * 1000;
export const RUNTIME_OUTBOUND_BASE_DELAY_MS = 15 * 1000;
export const RUNTIME_OUTBOUND_MAX_DELAY_MS = 5 * 60 * 1000;
export const RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS = 5 * 1000;
export const RUNTIME_OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS = 5 * 1000;
export const RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS = 23 * 60 * 60 * 1000;

export const RUNTIME_MAX_ACTIVE_OUTBOUND_PER_MAILBOX = 30 as const;
export const RUNTIME_MAX_OUTBOUND_BATCH_SIZE = 10 as const;
export const RUNTIME_MAX_OUTBOUND_RECIPIENTS = 50 as const;
export const RUNTIME_MAX_MESSAGE_BODY_BYTES = 256 * 1024;
export const RUNTIME_RESEND_REQUEST_TIMEOUT_MS = 15 * 1000;
export const RUNTIME_WORKER_ATTACHMENT_CONCURRENCY = 2 as const;

export const RUNTIME_SENT_RECEIPT_TTL_MS = 10 * 60 * 1000;
export const RUNTIME_OUTBOUND_TOKEN_TTL_MS = 5 * 60 * 1000;
export const RUNTIME_PRO_GATE_TOKEN_TTL_MS = 5 * 60 * 1000;
export const RUNTIME_HMAC_CLOCK_SKEW_MS = 60 * 1000;

export const RUNTIME_RESEND_SYNC_DEADLINE_MS = 20_000 as const;
export const RUNTIME_RESEND_VERIFY_DEADLINE_MS = 8_000 as const;
export const RUNTIME_RESEND_PER_REQUEST_TIMEOUT_MS = 8_000 as const;
export const RUNTIME_MAX_RESEND_DOMAIN_RESPONSE_BYTES = 256 * 1024;
export const RUNTIME_MAX_RESEND_LIST_PAGES = 10 as const;
export const RUNTIME_RESEND_LIST_PAGE_LIMIT = 100 as const;
export const RUNTIME_RESEND_RETRY_AFTER_MIN_MS = 5_000 as const;
export const RUNTIME_RESEND_RETRY_AFTER_MAX_MS = 60 * 60_000;

export const RUNTIME_RESEND_SYNC_COOLDOWN_MS = 10_000 as const;
export const RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER = 20 as const;
export const RUNTIME_MAX_SCHEDULED_RESEND_RETRIES = 12 as const;
export const RUNTIME_MAX_SCHEDULED_DNS_RETRIES = 12 as const;
export const RUNTIME_DNS_VERIFY_LEASE_MS = 5 * 60_000;
export const RUNTIME_MAX_RESEND_RECORDS_STORED = 20 as const;

export const RUNTIME_TEST_EMAIL_COOLDOWN_MS = 60_000 as const;
export const RUNTIME_MAX_DAILY_TEST_EMAILS_PER_OWNER = 5 as const;

export const RUNTIME_MAX_BUFFERED_DELIVERY_EVENTS = 64 as const;
export const RUNTIME_MAX_RESEND_TRANSITION_ENTRIES = 100 as const;
export const RUNTIME_SVIX_TOLERANCE_SECONDS = 300 as const;
export const RUNTIME_SVIX_MAX_BODY_BYTES = 512 * 1024;

export const RUNTIME_HMAC_DOMAIN_LABELS = Object.freeze([
  "hustlemail:outbound-enqueue:v1",
  "hustlemail:outbound-retry:v1",
  "hustlemail:sent-receipt:v1",
  "hustlemail:pro-feature-gate:v1",
] as const);

export const RUNTIME_RESEND_DELIVERY_EVENT_MAP: Readonly<
  Record<string, DeliverabilityWebhookStatus>
> = Object.freeze({
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
});

export type DeliverabilityWebhookStatus =
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "complained";

export type DeliverabilityBounceType = "hard" | "soft";
export type DeliverabilityResendStatus = "pending" | "verified" | "failed";

/* -------------------------------------------------------------------------- */
/*  Mirrored Pure Convex Helpers (1:1 parity-tested in tests/convex.test.js)  */
/* -------------------------------------------------------------------------- */

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const STRICT_FROM_FORBIDDEN_CHAR_RE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const DISPLAY_NAME_RFC5322_SPECIALS_RE = /[@,;:"\\()[\]<>]/;
const RESEND_DOMAIN_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const STRICT_EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const MAX_FROM_ADDRESS_CHARS = 320;
const MAX_DELIVERY_DETAILS_BYTES = 500;

const SOFT_BOUNCE_TYPES: ReadonlySet<string> = new Set([
  "temporary",
  "transient",
  "undetermined",
  "soft",
]);
const HARD_BOUNCE_TYPES: ReadonlySet<string> = new Set(["permanent", "hard"]);
const SOFT_BOUNCE_SUBTYPES: ReadonlySet<string> = new Set([
  "mailboxfull",
  "messagetoolarge",
  "contentrejected",
  "attachmentrejected",
  "generaltransient",
  "greylisted",
]);

function isValidEmailAddressMirror(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !STRICT_EMAIL_RE.test(trimmed)) {
    return false;
  }
  const atIdx = trimmed.indexOf("@");
  if (atIdx <= 0) return false;
  const local = trimmed.slice(0, atIdx);
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  return true;
}

function truncateUtf8Mirror(value: string, maxBytes: number): string {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  let bytes = 0;
  let endIdx = value.length;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) {
      if (bytes + 1 > safeMax) {
        endIdx = i;
        break;
      }
      bytes += 1;
    } else if (code <= 0x7ff) {
      if (bytes + 2 > safeMax) {
        endIdx = i;
        break;
      }
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        if (bytes + 4 > safeMax) {
          endIdx = i;
          break;
        }
        bytes += 4;
        i += 1;
        continue;
      }
      if (bytes + 3 > safeMax) {
        endIdx = i;
        break;
      }
      bytes += 3;
    } else {
      if (bytes + 3 > safeMax) {
        endIdx = i;
        break;
      }
      bytes += 3;
    }
  }
  return value.slice(0, endIdx);
}

function sanitizeDiagnosticMirror(
  raw: string | undefined,
  maxBytes: number
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(CONTROL_CHAR_RE, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return truncateUtf8Mirror(cleaned, maxBytes) || undefined;
}

/**
 * Mirrors `convex/lib/resend_domains.ts#normalizeResendDomainStatus` 1:1.
 * Fail-closed: ONLY exact `"verified"` maps to canonical `"verified"`.
 */
export function normalizeDeliverabilityResendStatus(raw: unknown): {
  status: DeliverabilityResendStatus;
  rawStatus: string;
} {
  const cleaned =
    typeof raw === "string"
      ? raw.replace(CONTROL_CHAR_RE, "").trim().toLowerCase()
      : "";

  switch (cleaned) {
    case "verified":
      return { status: "verified", rawStatus: "verified" };
    case "not_started":
    case "pending":
    case "partially_verified":
    case "temporary_failure":
      return { status: "pending", rawStatus: cleaned };
    case "failed":
    case "partially_failed":
      return { status: "failed", rawStatus: cleaned };
    default:
      return { status: "pending", rawStatus: "unknown" };
  }
}

/**
 * Mirrors `convex/lib/dkim_shared.ts#isDomainResendVerified` 1:1.
 */
export function isDeliverabilityResendVerified(domain: {
  status?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
}): boolean {
  if (domain.status === "suspended") return false;
  return (
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim()) &&
    domain.resendStatus === "verified"
  );
}

/**
 * Mirrors `convex/lib/outbound.ts#parseStrictOutboundFromEmail` 1:1.
 */
export function parseStrictDeliverabilityFromEmail(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_FROM_ADDRESS_CHARS ||
    STRICT_FROM_FORBIDDEN_CHAR_RE.test(trimmed)
  ) {
    return null;
  }

  let candidate = trimmed;
  if (trimmed.includes("<") || trimmed.includes(">")) {
    const openIdx = trimmed.indexOf("<");
    const closeIdx = trimmed.indexOf(">");
    if (
      openIdx <= 0 ||
      closeIdx !== trimmed.length - 1 ||
      openIdx !== trimmed.lastIndexOf("<") ||
      closeIdx !== trimmed.lastIndexOf(">") ||
      closeIdx <= openIdx + 1 ||
      trimmed[openIdx - 1] !== " "
    ) {
      return null;
    }
    const displayName = trimmed.slice(0, openIdx - 1).trim();
    if (!displayName || DISPLAY_NAME_RFC5322_SPECIALS_RE.test(displayName)) {
      return null;
    }
    candidate = trimmed.slice(openIdx + 1, closeIdx);
    if (/\s/.test(candidate)) {
      return null;
    }
  }

  const normalized = candidate.toLowerCase();
  if (normalized.indexOf("@") !== normalized.lastIndexOf("@")) {
    return null;
  }
  if (!isValidEmailAddressMirror(normalized)) {
    return null;
  }
  return normalized;
}

/**
 * Mirrors `convex/lib/outbound.ts#getPlatformFallbackFromAddress` 1:1.
 */
export function getDeliverabilityFallbackFromAddress(
  platformDomain?: string
): string {
  const cleanDomain = (
    platformDomain?.trim() || DELIVERABILITY_FALLBACK_DOMAIN
  ).toLowerCase();
  return `HustleMail <noreply@${cleanDomain}>`;
}

/**
 * Mirrors `convex/lib/outbound.ts#checkOutboundFromAddressAllowed` 1:1.
 * Note: `isDomainSendReady` is an outer upstream gate enforced BEFORE calling this check.
 */
export function checkDeliverabilityFromAddressAllowed(params: {
  fromAddress: string;
  mailboxName: string;
  domain: {
    name: string;
    resendDomainId?: string | null;
    resendStatus?: string | null;
    status?: string | null;
  };
  platformDomain?: string;
}):
  | { ok: true; isCustomDomain: boolean }
  | { ok: false; reason: "invalid_from" | "resend_unverified" } {
  const trimmed =
    typeof params.fromAddress === "string" ? params.fromAddress.trim() : "";
  const parsedEmail = parseStrictDeliverabilityFromEmail(trimmed);
  if (!parsedEmail) {
    return { ok: false, reason: "invalid_from" };
  }

  const expectedFallback = getDeliverabilityFallbackFromAddress(
    params.platformDomain
  );
  if (
    trimmed.startsWith("HustleMail <") &&
    trimmed.toLowerCase() === expectedFallback.toLowerCase()
  ) {
    return { ok: true, isCustomDomain: false };
  }

  const expectedMailboxEmail = `${params.mailboxName.trim().toLowerCase()}@${params.domain.name.trim().toLowerCase()}`;
  if (trimmed.toLowerCase() === expectedMailboxEmail) {
    if (!isDeliverabilityResendVerified(params.domain)) {
      return { ok: false, reason: "resend_unverified" };
    }
    return { ok: true, isCustomDomain: true };
  }

  if (parsedEmail === expectedMailboxEmail) {
    return { ok: false, reason: "invalid_from" };
  }

  const atIdx = parsedEmail.lastIndexOf("@");
  const fromDomain = atIdx >= 0 ? parsedEmail.slice(atIdx + 1) : "";
  if (fromDomain === params.domain.name.trim().toLowerCase()) {
    return {
      ok: false,
      reason: isDeliverabilityResendVerified(params.domain)
        ? "invalid_from"
        : "resend_unverified",
    };
  }

  return { ok: false, reason: "invalid_from" };
}

/**
 * Mirrors `convex/lib/outbound.ts#buildResendIdempotencyHeader` 1:1.
 */
export function buildDeliverabilityIdempotencyHeader(
  mailboxId: string,
  idempotencyKey: string
): string {
  const combined = `hustlemail:${mailboxId.trim()}:${idempotencyKey.trim()}`;
  return combined.slice(0, 256);
}

/**
 * Mirrors `convex/lib/outbound.ts#computeOutboundRetryDelayMs` 1:1.
 * Equal jitter (50%–100% of capped 15s..300s backoff), honoring `Retry-After` clamped [5s, 5m].
 */
export function computeDeliverabilityRetryDelayMs(
  attemptCount: number,
  randomFloat: number = 0.5,
  retryAfterMs?: number | null
): number {
  const safeAttempt = Math.max(1, Math.floor(attemptCount));
  const rawExp = RUNTIME_OUTBOUND_BASE_DELAY_MS * Math.pow(2, safeAttempt - 1);
  const capped = Math.min(RUNTIME_OUTBOUND_MAX_DELAY_MS, rawExp);
  const clampedRand = Number.isFinite(randomFloat)
    ? Math.max(0, Math.min(1, randomFloat))
    : 0.5;
  const jittered = Math.round(capped * (0.5 + 0.5 * clampedRand));

  if (
    typeof retryAfterMs === "number" &&
    Number.isFinite(retryAfterMs) &&
    retryAfterMs > 0
  ) {
    const clampedRetryAfter = Math.max(
      RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS,
      Math.min(RUNTIME_OUTBOUND_MAX_DELAY_MS, Math.round(retryAfterMs))
    );
    return Math.max(jittered, clampedRetryAfter);
  }

  return jittered;
}

export interface DeliverabilityProviderFailureClassification {
  readonly retryable: boolean;
  readonly deliveryUncertain: boolean;
  readonly errorCode: string;
  readonly safeMessage: string;
}

/**
 * Mirrors `convex/lib/outbound.ts#classifyProviderFailure` 1:1.
 */
export function classifyDeliverabilityProviderFailure(input: {
  statusCode?: number | null;
  errorName?: string | null;
  isNetworkOrTimeout?: boolean;
  isTimeout?: boolean;
}): DeliverabilityProviderFailureClassification {
  if (input.isNetworkOrTimeout) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: input.isTimeout ? "timeout" : "network_error",
      safeMessage: input.isTimeout
        ? "Email provider timed out while accepting the message."
        : "Temporary network error contacting the email provider.",
    };
  }

  const status =
    typeof input.statusCode === "number" && Number.isFinite(input.statusCode)
      ? Math.floor(input.statusCode)
      : 0;
  const name =
    typeof input.errorName === "string"
      ? input.errorName.trim().toLowerCase()
      : "";

  if (status === 409) {
    if (name === "concurrent_idempotent_requests") {
      return {
        retryable: true,
        deliveryUncertain: true,
        errorCode: "http_409_concurrent",
        safeMessage:
          "Email provider is still processing an earlier attempt for this message.",
      };
    }
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode:
        name === "invalid_idempotent_request" ? "http_409_mismatch" : "http_409",
      safeMessage:
        "Email provider rejected a duplicate send key mismatch. Compose a new message if needed.",
    };
  }

  if (status === 429) {
    return {
      retryable: true,
      deliveryUncertain: false,
      errorCode: "http_429",
      safeMessage: "Email provider rate limit reached temporarily.",
    };
  }

  if (status === 408 || status === 425) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: `http_${status}`,
      safeMessage: `Email provider request timed out temporarily (HTTP ${status}).`,
    };
  }

  if (status >= 500 && status <= 599) {
    return {
      retryable: true,
      deliveryUncertain: true,
      errorCode: `http_${status}`,
      safeMessage: `Email provider temporarily unavailable (HTTP ${status}).`,
    };
  }

  if (status === 401 || status === 403) {
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode: `http_${status}`,
      safeMessage:
        "Email provider rejected relay authentication or sender domain authorization.",
    };
  }

  if (status === 400 || status === 404 || status === 422) {
    return {
      retryable: false,
      deliveryUncertain: false,
      errorCode: `http_${status}`,
      safeMessage:
        "Email provider rejected the message payload (HTTP " +
        status +
        "). Verify recipients and attachments.",
    };
  }

  return {
    retryable: false,
    deliveryUncertain: status === 0,
    errorCode: status > 0 ? `http_${status}` : "provider_error",
    safeMessage: "Email provider could not deliver this message.",
  };
}

/**
 * Mirrors `convex/lib/outbound.ts#isUncertainWindowExpired` 1:1.
 */
export function isDeliverabilityUncertainExpired(
  item: { deliveryUncertain?: boolean; firstAttemptAt?: number },
  nowMs: number
): boolean {
  return Boolean(
    item.deliveryUncertain === true &&
      typeof item.firstAttemptAt === "number" &&
      item.firstAttemptAt > 0 &&
      nowMs - item.firstAttemptAt >= RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS
  );
}

/**
 * Mirrors `convex/lib/delivery.ts#classifyResendBounce` 1:1.
 * Soft/transient bounces NEVER trigger auto-suppression.
 */
export function classifyDeliverabilityResendBounce(rawBounce: unknown): {
  bounceType: DeliverabilityBounceType;
  shouldSuppress: boolean;
  reason?: string;
} {
  if (!rawBounce || typeof rawBounce !== "object" || Array.isArray(rawBounce)) {
    return {
      bounceType: "hard",
      shouldSuppress: true,
      reason: "Recipient server permanently rejected the message",
    };
  }

  const bounceObj = rawBounce as {
    type?: unknown;
    subType?: unknown;
    sub_type?: unknown;
    message?: unknown;
    diagnosticCode?: unknown;
    diagnostic_code?: unknown;
  };

  const rawType =
    typeof bounceObj.type === "string"
      ? bounceObj.type.trim().toLowerCase()
      : "";
  const rawSubType =
    typeof bounceObj.subType === "string"
      ? bounceObj.subType.trim().toLowerCase()
      : typeof bounceObj.sub_type === "string"
        ? bounceObj.sub_type.trim().toLowerCase()
        : "";
  const rawMessage =
    typeof bounceObj.message === "string" ? bounceObj.message : "";
  const rawDiagList = Array.isArray(bounceObj.diagnosticCode)
    ? bounceObj.diagnosticCode
    : Array.isArray(bounceObj.diagnostic_code)
      ? bounceObj.diagnostic_code
      : typeof bounceObj.diagnosticCode === "string"
        ? [bounceObj.diagnosticCode]
        : [];
  const firstDiag =
    rawDiagList.find((item): item is string => typeof item === "string") ?? "";

  const reasonParts: string[] = [];
  if (rawMessage.trim()) reasonParts.push(rawMessage.trim());
  if (firstDiag.trim() && !rawMessage.includes(firstDiag.trim())) {
    reasonParts.push(firstDiag.trim());
  }
  const combinedReason = sanitizeDiagnosticMirror(
    reasonParts.join(" — ") ||
      (rawSubType ? `Bounce (${rawSubType})` : undefined),
    MAX_DELIVERY_DETAILS_BYTES
  );

  if (SOFT_BOUNCE_TYPES.has(rawType) || SOFT_BOUNCE_SUBTYPES.has(rawSubType)) {
    return {
      bounceType: "soft",
      shouldSuppress: false,
      reason: combinedReason ?? "Temporary delivery bounce",
    };
  }

  if (HARD_BOUNCE_TYPES.has(rawType)) {
    return {
      bounceType: "hard",
      shouldSuppress: true,
      reason:
        combinedReason ?? "Recipient server permanently rejected the message",
    };
  }

  const probe = `${rawMessage} ${firstDiag}`;
  const has4xx = /\b4\d{2}\b|\b4\.\d+\.\d+\b/.test(probe);
  const has5xx = /\b5\d{2}\b|\b5\.\d+\.\d+\b/.test(probe);
  if (has4xx && !has5xx) {
    return {
      bounceType: "soft",
      shouldSuppress: false,
      reason: combinedReason ?? "Temporary SMTP 4xx delivery failure",
    };
  }

  return {
    bounceType: "hard",
    shouldSuppress: true,
    reason:
      combinedReason ?? "Recipient server permanently rejected the message",
  };
}

/**
 * Mirrors `convex/lib/delivery.ts#aggregateSeverityRank` 1:1.
 */
export function getDeliverabilityAggregateSeverityRank(
  status: DeliverabilityWebhookStatus,
  bounceType?: DeliverabilityBounceType
): number {
  switch (status) {
    case "complained":
      return 5;
    case "bounced":
      return bounceType === "soft" ? 3 : 4;
    case "delayed":
      return 2;
    case "delivered":
      return 1;
    case "sent":
      return 0;
  }
}

/**
 * Mirrors `convex/lib/delivery.ts#transitionSingleRecipientDelivery` 1:1.
 */
export function transitionDeliverabilityRecipientStatus(
  existing:
    | {
        status: DeliverabilityWebhookStatus;
        bounceType?: DeliverabilityBounceType;
        reason?: string;
        updatedAt: number;
      }
    | undefined,
  incoming: {
    status: DeliverabilityWebhookStatus;
    bounceType?: DeliverabilityBounceType;
    reason?: string;
    occurredAt: number;
  }
): {
  status: DeliverabilityWebhookStatus;
  bounceType?: DeliverabilityBounceType;
  reason?: string;
  updatedAt: number;
  changed: boolean;
} {
  if (!existing) {
    return {
      status: incoming.status,
      bounceType:
        incoming.status === "bounced" ? incoming.bounceType : undefined,
      reason: incoming.reason,
      updatedAt: incoming.occurredAt,
      changed: true,
    };
  }

  if (existing.status === "complained") {
    return { ...existing, changed: false };
  }

  if (incoming.status === "complained") {
    return {
      status: "complained",
      bounceType: undefined,
      reason: incoming.reason ?? existing.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }

  if (existing.status === "bounced" && existing.bounceType !== "soft") {
    return { ...existing, changed: false };
  }

  if (incoming.status === "bounced" && incoming.bounceType !== "soft") {
    return {
      status: "bounced",
      bounceType: "hard",
      reason: incoming.reason ?? existing.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }

  if (incoming.status === "sent") {
    return { ...existing, changed: false };
  }

  if (existing.status === "delivered") {
    if (
      incoming.status === "bounced" &&
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "bounced",
        bounceType: incoming.bounceType ?? "soft",
        reason: incoming.reason ?? existing.reason,
        updatedAt: incoming.occurredAt,
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  if (incoming.status === "delivered") {
    if (
      existing.status === "sent" ||
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "delivered",
        bounceType: undefined,
        reason: undefined,
        updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  if (incoming.status === "bounced") {
    if (
      existing.status === "sent" ||
      existing.status === "delayed" ||
      incoming.occurredAt >= existing.updatedAt
    ) {
      return {
        status: "bounced",
        bounceType: "soft",
        reason: incoming.reason ?? existing.reason,
        updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
        changed: true,
      };
    }
    return { ...existing, changed: false };
  }

  if (existing.status === "sent") {
    return {
      status: "delayed",
      bounceType: undefined,
      reason: incoming.reason,
      updatedAt: Math.max(existing.updatedAt, incoming.occurredAt),
      changed: true,
    };
  }
  if (
    existing.status === "delayed" &&
    incoming.occurredAt >= existing.updatedAt
  ) {
    return {
      status: "delayed",
      bounceType: undefined,
      reason: incoming.reason ?? existing.reason,
      updatedAt: incoming.occurredAt,
      changed:
        incoming.occurredAt > existing.updatedAt ||
        incoming.reason !== existing.reason,
    };
  }

  return { ...existing, changed: false };
}

/* -------------------------------------------------------------------------- */
/*  Closed RFC-2606 Allowlist Simulator Axes (80 Deterministic States)        */
/* -------------------------------------------------------------------------- */

export const DELIVERABILITY_SCENARIO_IDS = Object.freeze([
  "clean-delivery",
  "transient-429",
  "uncertain-expired",
  "soft-bounce",
  "hard-bounce-suppressed",
] as const);

export type DeliverabilityScenarioId =
  (typeof DELIVERABILITY_SCENARIO_IDS)[number];

export const DELIVERABILITY_DOMAIN_STATES = Object.freeze([
  "resend-verified",
  "resend-pending",
  "resend-failed",
  "dns-unverified",
] as const);

export type DeliverabilityDomainStateId =
  (typeof DELIVERABILITY_DOMAIN_STATES)[number];

export const DELIVERABILITY_PLAN_IDS = Object.freeze(["pro", "free"] as const);

export type DeliverabilityPlanId = (typeof DELIVERABILITY_PLAN_IDS)[number];

export const DELIVERABILITY_MODE_IDS = Object.freeze([
  "queued",
  "direct",
] as const);

export type DeliverabilityModeId = (typeof DELIVERABILITY_MODE_IDS)[number];

export type DeliverabilityTraceTone =
  | "ok"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export interface DeliverabilityScenarioDef {
  readonly id: DeliverabilityScenarioId;
  readonly shortLabel: string;
  readonly tabSublabel: string;
  readonly mailboxName: string;
  readonly mailboxId: string;
  readonly idempotencySlug: string;
  readonly recipientEmail: string;
  readonly subject: string;
  readonly providerOutcomeLabel: string;
}

export const DELIVERABILITY_SCENARIOS: readonly DeliverabilityScenarioDef[] =
  Object.freeze([
    Object.freeze({
      id: "clean-delivery" as const,
      shortLabel: "Clean Send",
      tabSublabel: "2xx · Delivered",
      mailboxName: "founder",
      mailboxId: "mbx-founder",
      idempotencySlug: "send-example-001",
      recipientEmail: "customer@partner.example.org",
      subject: "Onboarding confirmation for Q1 rollout",
      providerOutcomeLabel: "Resend 200 OK -> email.delivered",
    }),
    Object.freeze({
      id: "transient-429" as const,
      shortLabel: "Transient 429",
      tabSublabel: "Rate limit · Retry",
      mailboxName: "support",
      mailboxId: "mbx-support",
      idempotencySlug: "send-example-002",
      recipientEmail: "ops@client.example.org",
      subject: "Ticket #1042 status update",
      providerOutcomeLabel: "Resend HTTP 429 (Retry-After: 30s)",
    }),
    Object.freeze({
      id: "uncertain-expired" as const,
      shortLabel: "Uncertain >23h",
      tabSublabel: "Timeout · Past cap",
      mailboxName: "founder",
      mailboxId: "mbx-founder",
      idempotencySlug: "send-example-003",
      recipientEmail: "billing@vendor.example.org",
      subject: "Renewal invoice approval",
      providerOutcomeLabel: "15s timeout -> deliveryUncertain at 24h",
    }),
    Object.freeze({
      id: "soft-bounce" as const,
      shortLabel: "Soft Bounce",
      tabSublabel: "452 Full · Keep",
      mailboxName: "support",
      mailboxId: "mbx-support",
      idempotencySlug: "send-example-004",
      recipientEmail: "inbox@partner.example.org",
      subject: "Follow-up on your support request",
      providerOutcomeLabel: "email.bounced (Temporary / MailboxFull)",
    }),
    Object.freeze({
      id: "hard-bounce-suppressed" as const,
      shortLabel: "Hard Bounce",
      tabSublabel: "550 · Suppress 422",
      mailboxName: "founder",
      mailboxId: "mbx-founder",
      idempotencySlug: "send-example-005",
      recipientEmail: "stale@bounced.example.net",
      subject: "Quarterly product update",
      providerOutcomeLabel: "email.bounced (Permanent 550 5.1.1)",
    }),
  ]);

const SCENARIO_MAP: ReadonlyMap<string, DeliverabilityScenarioDef> = new Map(
  DELIVERABILITY_SCENARIOS.map((item) => [item.id, item])
);

export interface DeliverabilityDomainStateOption {
  readonly id: DeliverabilityDomainStateId;
  readonly label: string;
  readonly sublabel: string;
  readonly isDomainSendReady: boolean;
  readonly resendDomainId: string | null;
  readonly resendStatus: DeliverabilityResendStatus | null;
  readonly rawResendStatus: string;
}

export const DELIVERABILITY_DOMAIN_STATE_OPTIONS: readonly DeliverabilityDomainStateOption[] =
  Object.freeze([
    Object.freeze({
      id: "resend-verified" as const,
      label: "Resend Verified",
      sublabel: "Custom From",
      isDomainSendReady: true,
      resendDomainId: "dom_example_01",
      resendStatus: "verified" as const,
      rawResendStatus: "verified",
    }),
    Object.freeze({
      id: "resend-pending" as const,
      label: "Resend Pending",
      sublabel: "Fallback From",
      isDomainSendReady: true,
      resendDomainId: "dom_example_01",
      resendStatus: "pending" as const,
      rawResendStatus: "partially_verified",
    }),
    Object.freeze({
      id: "resend-failed" as const,
      label: "Resend Failed",
      sublabel: "Fallback + Fix",
      isDomainSendReady: true,
      resendDomainId: "dom_example_01",
      resendStatus: "failed" as const,
      rawResendStatus: "failed",
    }),
    Object.freeze({
      id: "dns-unverified" as const,
      label: "DNS Unverified",
      sublabel: "Blocked 403",
      isDomainSendReady: false,
      resendDomainId: null,
      resendStatus: null,
      rawResendStatus: "not_synced",
    }),
  ]);

const DOMAIN_STATE_MAP: ReadonlyMap<string, DeliverabilityDomainStateOption> =
  new Map(DELIVERABILITY_DOMAIN_STATE_OPTIONS.map((opt) => [opt.id, opt]));

export interface DeliverabilityPlanOption {
  readonly id: DeliverabilityPlanId;
  readonly label: string;
  readonly sublabel: string;
  readonly hasManagedOutbound: boolean;
}

export const DELIVERABILITY_PLAN_OPTIONS: readonly DeliverabilityPlanOption[] =
  Object.freeze([
    Object.freeze({
      id: "pro" as const,
      label: "Pro ($8/mo)",
      sublabel: "managed_outbound",
      hasManagedOutbound: true,
    }),
    Object.freeze({
      id: "free" as const,
      label: "Free ($0 BYO)",
      sublabel: "403 hosted send",
      hasManagedOutbound: false,
    }),
  ]);

const PLAN_MAP: ReadonlyMap<string, DeliverabilityPlanOption> = new Map(
  DELIVERABILITY_PLAN_OPTIONS.map((opt) => [opt.id, opt])
);

export interface DeliverabilityModeOption {
  readonly id: DeliverabilityModeId;
  readonly label: string;
  readonly sublabel: string;
}

export const DELIVERABILITY_MODE_OPTIONS: readonly DeliverabilityModeOption[] =
  Object.freeze([
    Object.freeze({
      id: "queued" as const,
      label: "Queued Worker",
      sublabel: "202 + Auto Retry",
    }),
    Object.freeze({
      id: "direct" as const,
      label: "Direct Relay",
      sublabel: "200 + 10m Receipt",
    }),
  ]);

const MODE_MAP: ReadonlyMap<string, DeliverabilityModeOption> = new Map(
  DELIVERABILITY_MODE_OPTIONS.map((opt) => [opt.id, opt])
);

export function getDeliverabilityScenario(
  id: unknown
): DeliverabilityScenarioDef | undefined {
  if (typeof id !== "string") return undefined;
  return SCENARIO_MAP.get(id);
}

export function normalizeDeliverabilityScenarioId(
  input: unknown
): DeliverabilityScenarioId {
  if (typeof input === "string" && SCENARIO_MAP.has(input)) {
    return input as DeliverabilityScenarioId;
  }
  return "clean-delivery";
}

export function getDeliverabilityDomainState(
  id: unknown
): DeliverabilityDomainStateOption | undefined {
  if (typeof id !== "string") return undefined;
  return DOMAIN_STATE_MAP.get(id);
}

export function normalizeDeliverabilityDomainState(
  input: unknown
): DeliverabilityDomainStateId {
  if (typeof input === "string" && DOMAIN_STATE_MAP.has(input)) {
    return input as DeliverabilityDomainStateId;
  }
  return "resend-verified";
}

export function normalizeDeliverabilityPlanId(
  input: unknown
): DeliverabilityPlanId {
  if (typeof input === "string" && PLAN_MAP.has(input)) {
    return input as DeliverabilityPlanId;
  }
  return "pro";
}

export function normalizeDeliverabilityModeId(
  input: unknown
): DeliverabilityModeId {
  if (typeof input === "string" && MODE_MAP.has(input)) {
    return input as DeliverabilityModeId;
  }
  return "queued";
}

export interface DeliverabilitySelection {
  readonly scenarioId: DeliverabilityScenarioId;
  readonly domainState: DeliverabilityDomainStateId;
  readonly planId: DeliverabilityPlanId;
  readonly deliveryMode: DeliverabilityModeId;
}

export const DEFAULT_DELIVERABILITY_SELECTION: DeliverabilitySelection =
  Object.freeze({
    scenarioId: "clean-delivery" as const,
    domainState: "resend-verified" as const,
    planId: "pro" as const,
    deliveryMode: "queued" as const,
  });

function hasOwnDeliverabilityProp(
  obj: Record<string, unknown>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Prototype-safe, fail-closed selection normalizer shared across all
 * deliverability simulator builders (`evaluateDeliverabilityTrace`,
 * `formatDeliverabilityTraceOutput`, `buildDeliverabilityShareUrl`, and
 * `formatDeliverabilityMarkdown`).
 * Safely handles `Object.create(null)` while rejecting inherited prototype
 * properties, prototype keys, `null`, `undefined`, primitives, and arrays.
 */
export function normalizeDeliverabilitySelection(
  rawInput?: Partial<Record<keyof DeliverabilitySelection, unknown>> | null
): DeliverabilitySelection {
  const safe: Record<string, unknown> =
    rawInput !== null &&
    typeof rawInput === "object" &&
    !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  return Object.freeze({
    scenarioId: hasOwnDeliverabilityProp(safe, "scenarioId")
      ? normalizeDeliverabilityScenarioId(safe.scenarioId)
      : DEFAULT_DELIVERABILITY_SELECTION.scenarioId,
    domainState: hasOwnDeliverabilityProp(safe, "domainState")
      ? normalizeDeliverabilityDomainState(safe.domainState)
      : DEFAULT_DELIVERABILITY_SELECTION.domainState,
    planId: hasOwnDeliverabilityProp(safe, "planId")
      ? normalizeDeliverabilityPlanId(safe.planId)
      : DEFAULT_DELIVERABILITY_SELECTION.planId,
    deliveryMode: hasOwnDeliverabilityProp(safe, "deliveryMode")
      ? normalizeDeliverabilityModeId(safe.deliveryMode)
      : DEFAULT_DELIVERABILITY_SELECTION.deliveryMode,
  });
}

export interface DeliverabilityTraceStep {
  readonly id: "sender" | "hmac" | "delivery" | "checklist";
  readonly stepTitle: string;
  readonly badge: string;
  readonly summary: string;
  readonly tone: DeliverabilityTraceTone;
}

export interface DeliverabilityTraceResult {
  readonly selection: DeliverabilitySelection;
  readonly scenario: DeliverabilityScenarioDef;
  readonly domainOption: DeliverabilityDomainStateOption;
  readonly planOption: DeliverabilityPlanOption;
  readonly modeOption: DeliverabilityModeOption;
  readonly isBlocked: boolean;
  readonly usingCustomDomain: boolean;
  readonly usingFallback: boolean;
  readonly canRetry: boolean;
  readonly willSuppress: boolean;
  readonly effectiveFrom: string;
  readonly lockedReplyTo: string;
  readonly idempotencyHeader: string;
  readonly hmacScope: string;
  readonly httpStatusLabel: string;
  readonly verdictTone: DeliverabilityTraceTone;
  readonly envelope: {
    readonly fromLabel: string;
    readonly replyToLabel: string;
    readonly tokenOrKeyLabel: string;
    readonly verdictLabel: string;
  };
  readonly steps: readonly [
    DeliverabilityTraceStep,
    DeliverabilityTraceStep,
    DeliverabilityTraceStep,
    DeliverabilityTraceStep,
  ];
}

export const DELIVERABILITY_TRACE_LINE_COUNT = 16 as const;

export function evaluateDeliverabilityTrace(
  rawInput?: Partial<Record<keyof DeliverabilitySelection, unknown>> | null
): DeliverabilityTraceResult {
  const selection = normalizeDeliverabilitySelection(rawInput);

  const scenario = SCENARIO_MAP.get(selection.scenarioId)!;
  const domainOption = DOMAIN_STATE_MAP.get(selection.domainState)!;
  const planOption = PLAN_MAP.get(selection.planId)!;
  const modeOption = MODE_MAP.get(selection.deliveryMode)!;

  const mailboxAddress = `${scenario.mailboxName}@${DELIVERABILITY_DOMAIN}`;
  const idempotencyHeader = buildDeliverabilityIdempotencyHeader(
    scenario.mailboxId,
    scenario.idempotencySlug
  );
  const resendVerified = isDeliverabilityResendVerified({
    status: domainOption.isDomainSendReady ? "active" : "pending",
    resendDomainId: domainOption.resendDomainId,
    resendStatus: domainOption.resendStatus,
  });

  // Gate 1: Plan entitlement (POST /api/send step 2 -> HTTP 403 before DNS/suppression/Resend)
  if (!planOption.hasManagedOutbound) {
    const steps: readonly [
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
    ] = [
      {
        id: "sender",
        stepTitle: "01 · Entitlement & Sender Gate",
        badge: "403 · PRO REQUIRED",
        summary:
          "Hosted POST /api/send checks managed_outbound before DNS/Resend and returns 403 (upgradeUrl: /dashboard/billing).",
        tone: "danger",
      },
      {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "NO TOKEN MINTED",
        summary:
          "Aborts before minting enqueue, receipt, or pro-feature-gate HMAC tokens; zero queue rows are written.",
        tone: "neutral",
      },
      {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "NOT DISPATCHED",
        summary:
          "Zero Resend API calls on hosted Free tier; BYO ($0) and MIT self-hosted deployments send through your own Resend key.",
        tone: "info",
      },
      {
        id: "checklist",
        stepTitle: "04 · Actionable DNS / Resend Checklist",
        badge: "UPGRADE OR BYO KEY",
        summary:
          "Upgrade to Pro ($8/mo) for managed outbound + Resend sync, or run Free Forever ($0) with your own Resend key.",
        tone: "info",
      },
    ];

    return {
      selection,
      scenario,
      domainOption,
      planOption,
      modeOption,
      isBlocked: true,
      usingCustomDomain: false,
      usingFallback: false,
      canRetry: false,
      willSuppress: false,
      effectiveFrom: "Blocked (managed_outbound required)",
      lockedReplyTo: mailboxAddress,
      idempotencyHeader,
      hmacScope: "none (rejected at Clerk entitlement step 2)",
      httpStatusLabel: "HTTP 403 Forbidden (upgradeUrl: /dashboard/billing)",
      verdictTone: "danger",
      envelope: {
        fromLabel: "Blocked (Pro managed_outbound required)",
        replyToLabel: `${mailboxAddress} (server-locked)`,
        tokenOrKeyLabel: "None minted (403 pre-gate)",
        verdictLabel: "HTTP 403 · Upgrade or BYO",
      },
      steps,
    };
  }

  // Gate 2: Outer core DNS readiness (`isDomainSendReady`) blocks ALL sends (fallback + custom)
  if (!domainOption.isDomainSendReady) {
    const steps: readonly [
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
      DeliverabilityTraceStep,
    ] = [
      {
        id: "sender",
        stepTitle: "01 · Entitlement & Sender Gate",
        badge: "403 · DNS BLOCKED",
        summary:
          "isDomainSendReady() fails closed: active status + verified MX, SPF & 2048-bit DKIM are required even for fallback.",
        tone: "danger",
      },
      {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "FAIL-CLOSED · NO QUEUE",
        summary:
          "Rejects with HTTP 403 (domain_inactive/dkim_unverified) before minting tokens or calling Resend; zero relay egress.",
        tone: "warning",
      },
      {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "PAUSED UNTIL VERIFIED",
        summary:
          "No outbound dispatch occurs; once DNS clears, healthy active domains keep send readiness during in-flight re-checks.",
        tone: "neutral",
      },
      {
        id: "checklist",
        stepTitle: "04 · Actionable DNS / Resend Checklist",
        badge: "VERIFY MX · SPF · DKIM",
        summary:
          "Publish MX, SPF, and 2048-bit DKIM TXT (split <=255B on Route 53), then click Verify DNS (up to 12 auto retries).",
        tone: "warning",
      },
    ];

    return {
      selection,
      scenario,
      domainOption,
      planOption,
      modeOption,
      isBlocked: true,
      usingCustomDomain: false,
      usingFallback: false,
      canRetry: false,
      willSuppress: false,
      effectiveFrom: "Blocked (core MX/SPF/DKIM unverified)",
      lockedReplyTo: mailboxAddress,
      idempotencyHeader,
      hmacScope: "none (rejected at Convex RBAC/DNS step 4)",
      httpStatusLabel: "HTTP 403 Forbidden (domain_inactive / dkim_unverified)",
      verdictTone: "danger",
      envelope: {
        fromLabel: "Blocked (isDomainSendReady = false)",
        replyToLabel: `${mailboxAddress} (server-locked)`,
        tokenOrKeyLabel: "None minted (403 DNS gate)",
        verdictLabel: "HTTP 403 · Verify DNS",
      },
      steps,
    };
  }

  // Gate 3: Core DNS verified -> compute server-locked From via exact allowlist mirror
  const candidateFrom = resendVerified
    ? mailboxAddress
    : DELIVERABILITY_FALLBACK_FROM;
  const fromAllowed = checkDeliverabilityFromAddressAllowed({
    fromAddress: candidateFrom,
    mailboxName: scenario.mailboxName,
    domain: {
      name: DELIVERABILITY_DOMAIN,
      status: "active",
      resendDomainId: domainOption.resendDomainId,
      resendStatus: domainOption.resendStatus,
    },
  });
  const usingCustomDomain = fromAllowed.ok && fromAllowed.isCustomDomain;
  const usingFallback = fromAllowed.ok && !fromAllowed.isCustomDomain;
  const effectiveFrom = usingCustomDomain
    ? mailboxAddress
    : DELIVERABILITY_FALLBACK_FROM;

  const senderStep: DeliverabilityTraceStep = usingCustomDomain
    ? {
        id: "sender",
        stepTitle: "01 · Entitlement & Sender Gate",
        badge: "CUSTOM FROM VERIFIED",
        summary: `Core DNS and Resend verified: server locks From to bare ${mailboxAddress} and Reply-To to ${mailboxAddress}.`,
        tone: "ok",
      }
    : domainOption.id === "resend-failed"
      ? {
          id: "sender",
          stepTitle: "01 · Entitlement & Sender Gate",
          badge: "FALLBACK · RESEND FAIL",
          summary: `Core DNS ready, Resend failed: uses fallback ${DELIVERABILITY_FALLBACK_EMAIL} + Reply-To ${mailboxAddress}.`,
          tone: "warning",
        }
      : {
          id: "sender",
          stepTitle: "01 · Entitlement & Sender Gate",
          badge: "FALLBACK · SYNC WAIT",
          summary: `Resend "${domainOption.rawResendStatus}" -> pending: sends via ${DELIVERABILITY_FALLBACK_EMAIL} + custom Reply-To.`,
          tone: "info",
        };

  const isQueued = selection.deliveryMode === "queued";

  // Scenario-specific HMAC, delivery/bounce, and checklist evaluation
  let hmacStep: DeliverabilityTraceStep;
  let deliveryStep: DeliverabilityTraceStep;
  let checklistStep: DeliverabilityTraceStep;
  let canRetry = false;
  let willSuppress = false;
  let hmacScope: string;
  let httpStatusLabel: string;
  let verdictTone: DeliverabilityTraceTone;
  let verdictLabel: string;
  let tokenOrKeyLabel: string;

  if (selection.scenarioId === "clean-delivery") {
    hmacScope = isQueued
      ? "hustlemail:outbound-enqueue:v1 (5m TTL)"
      : "hustlemail:sent-receipt:v1 (10m TTL)";
    httpStatusLabel = isQueued
      ? "HTTP 202 Accepted -> outboundQueue sent"
      : "HTTP 200 OK + deliveryReceipt";
    verdictTone = usingCustomDomain ? "ok" : "info";
    verdictLabel = isQueued
      ? usingCustomDomain
        ? "202 Queued · Delivered"
        : "202 Fallback · Delivered"
      : usingCustomDomain
        ? "200 Direct · Receipt OK"
        : "200 Fallback · Receipt";
    tokenOrKeyLabel = isQueued
      ? `${idempotencyHeader}`
      : "sent-receipt:v1 (10m HMAC)";

    hmacStep = isQueued
      ? {
          id: "hmac",
          stepTitle: "02 · HMAC Token & Idempotency",
          badge: "5M ENQUEUE · DEDUPED",
          summary:
            "Mints 5m outbound-enqueue:v1 HMAC binding payloadHash; freezes From + Idempotency-Key across worker attempts.",
          tone: "ok",
        }
      : {
          id: "hmac",
          stepTitle: "02 · HMAC Token & Idempotency",
          badge: "10M SENT RECEIPT HMAC",
          summary:
            "Synchronous relay returns 10m sent-receipt:v1 HMAC for Sent persistence; optional Idempotency-Key forwarded to Resend.",
          tone: "ok",
        };

    deliveryStep = {
      id: "delivery",
      stepTitle: "03 · Delivery, Bounce & Suppression",
      badge: "DELIVERED · RANK 1",
      summary:
        "Svix webhook email.delivered dedupes via by_svix_id and marks delivered (severity rank 1); 0 suppressions.",
      tone: "ok",
    };
  } else if (selection.scenarioId === "transient-429") {
    const classified = classifyDeliverabilityProviderFailure({
      statusCode: 429,
    });
    const nextDelaySec = Math.round(
      computeDeliverabilityRetryDelayMs(1, 0.5, 30_000) / 1000
    );
    canRetry = isQueued && classified.retryable;

    if (isQueued) {
      hmacScope =
        "hustlemail:outbound-enqueue:v1 + outbound-retry:v1 (5m single-use)";
      httpStatusLabel = `HTTP 202 -> retrying (Retry-After ${nextDelaySec}s)`;
      verdictTone = "warning";
      verdictLabel = `Retrying · ${nextDelaySec}s Backoff`;
      tokenOrKeyLabel = "outbound-retry:v1 (monotonic)";

      hmacStep = {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "RETRYABLE · SAME KEY",
        summary:
          "Preserves frozen Idempotency-Key; manual nudge mints single-use 5m outbound-retry:v1 bound to manualRetryCount.",
        tone: "info",
      };

      deliveryStep = {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "HTTP 429 · AUTO RETRY",
        summary: `HTTP 429 is retryable (deliveryUncertain: false); schedules ${nextDelaySec}s backoff (5m cap, 5 auto tries).`,
        tone: "warning",
      };
    } else {
      hmacScope = "none (direct mode aborted on Resend error)";
      httpStatusLabel = "HTTP 502 Bad Gateway (no queue / no retry)";
      verdictTone = "danger";
      verdictLabel = "HTTP 502 · Direct Fail";
      tokenOrKeyLabel = "No receipt minted (direct 502)";

      hmacStep = {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "DIRECT · NO QUEUE ROW",
        summary:
          "Direct mode creates no outboundQueue row or deliveryReceipt on Resend error; POST /api/send/retry does not apply.",
        tone: "warning",
      };

      deliveryStep = {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "HTTP 502 · NO BACKOFF",
        summary:
          "Returns immediate HTTP 502 without automatic backoff or Retry-After scheduling; use queued mode for resilient retries.",
        tone: "danger",
      };
    }
  } else if (selection.scenarioId === "uncertain-expired") {
    const t0 = 1_700_000_000_000;
    const expired = isDeliverabilityUncertainExpired(
      { deliveryUncertain: true, firstAttemptAt: t0 },
      t0 + 24 * 60 * 60 * 1000
    );
    canRetry = false;

    if (isQueued) {
      hmacScope =
        "hustlemail:outbound-retry:v1 BLOCKED (uncertain_expired >= 23h)";
      httpStatusLabel = expired
        ? "HTTP 409 Conflict (idempotency_window_expired)"
        : "HTTP 202 Retrying";
      verdictTone = "danger";
      verdictLabel = "HTTP 409 · Past 23h Cap";
      tokenOrKeyLabel = "23h TTL fence (no blind retry)";

      hmacStep = {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "409 · 23H WINDOW CAP",
        summary:
          "deliveryUncertain=true past 23h (inside Resend's 24h key TTL): worker claim and /api/send/retry both return 409.",
        tone: "danger",
      };

      deliveryStep = {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "TERMINAL · NO DUPES",
        summary:
          "15s Resend timeout or expired 120s worker lease sets deliveryUncertain=true; terminal fail prevents duplicates.",
        tone: "warning",
      };
    } else {
      hmacScope = "none (direct timeout -> HTTP 500/502, no 23h fence)";
      httpStatusLabel = "HTTP 500 / 502 (no durable queue or 23h fence)";
      verdictTone = "danger";
      verdictLabel = "HTTP 500/502 · Uncertain";
      tokenOrKeyLabel = "No queue row (verify Sent)";

      hmacStep = {
        id: "hmac",
        stepTitle: "02 · HMAC Token & Idempotency",
        badge: "DIRECT · NO 23H FENCE",
        summary:
          "Direct mode throws HTTP 500/502 with no outboundQueue row or 23h HTTP 409 fence; caller must inspect Sent.",
        tone: "danger",
      };

      deliveryStep = {
        id: "delivery",
        stepTitle: "03 · Delivery, Bounce & Suppression",
        badge: "SYNC ERROR · CHECK SENT",
        summary:
          "Network timeout in direct mode leaves delivery uncertain without persisted firstAttemptAt; prefer queued deliveryMode.",
        tone: "warning",
      };
    }
  } else if (selection.scenarioId === "soft-bounce") {
    const bounce = classifyDeliverabilityResendBounce({
      type: "Temporary",
      subType: "MailboxFull",
      message: "452 4.2.2 Mailbox full",
    });
    const rank = getDeliverabilityAggregateSeverityRank(
      "bounced",
      bounce.bounceType
    );
    willSuppress = bounce.shouldSuppress;
    hmacScope = isQueued
      ? "hustlemail:outbound-enqueue:v1 (5m TTL)"
      : "hustlemail:sent-receipt:v1 (10m TTL)";
    httpStatusLabel = isQueued
      ? "HTTP 202 -> webhook soft bounce (not suppressed)"
      : "HTTP 200 -> webhook soft bounce (not suppressed)";
    verdictTone = "warning";
    verdictLabel = "Soft Bounce · Kept Open";
    tokenOrKeyLabel = isQueued ? idempotencyHeader : "sent-receipt:v1 (10m HMAC)";

    hmacStep = {
      id: "hmac",
      stepTitle: "02 · HMAC Token & Idempotency",
      badge: isQueued ? "5M ENQUEUE · DELIVERED" : "10M RECEIPT · DELIVERED",
      summary:
        "Message accepted by Resend cleanly; later email.bounced webhook is Svix-verified (300s skew, 512 KiB cap) and deduped.",
      tone: "info",
    };

    deliveryStep = {
      id: "delivery",
      stepTitle: "03 · Delivery, Bounce & Suppression",
      badge: `SOFT BOUNCE · RANK ${rank}`,
      summary:
        "classifyResendBounce marks Temporary/MailboxFull as soft (shouldSuppress: false); recipient stays sendable.",
      tone: "warning",
    };
  } else {
    // hard-bounce-suppressed
    const bounce = classifyDeliverabilityResendBounce({
      type: "Permanent",
      subType: "General",
      message: "550 5.1.1 User unknown",
    });
    const rank = getDeliverabilityAggregateSeverityRank(
      "bounced",
      bounce.bounceType
    );
    willSuppress = bounce.shouldSuppress;
    hmacScope = "none on repeat send (blocked pre-Resend HTTP 422)";
    httpStatusLabel = "HTTP 422 Unprocessable Entity (suppressed)";
    verdictTone = "danger";
    verdictLabel = "HTTP 422 · Auto-Suppressed";
    tokenOrKeyLabel = "Blocked pre-Resend (by_domain_email)";

    hmacStep = {
      id: "hmac",
      stepTitle: "02 · HMAC Token & Idempotency",
      badge: "422 · PRE-SEND BLOCK",
      summary:
        "O(1) suppressions.by_domain_email check blocks repeat sends & retries across To/Cc/Bcc with HTTP 422 before Resend.",
      tone: "danger",
    };

    deliveryStep = {
      id: "delivery",
      stepTitle: "03 · Delivery, Bounce & Suppression",
      badge: `HARD BOUNCE · RANK ${rank}`,
      summary:
        "Permanent 550 bounce auto-suppresses one recipient per domain; BCC addresses stay stripped from message logs.",
      tone: "danger",
    };
  }

  // Step 4: Actionable DNS / Resend Checklist (synthesizing domain sync + scenario outcome)
  if (selection.scenarioId === "hard-bounce-suppressed") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "VERIFY & UNSUPPRESS",
      summary:
        "Confirm recipient address validity before removing the entry in Security suppressions; never bulk-retry hard bounces.",
      tone: "danger",
    };
  } else if (selection.scenarioId === "uncertain-expired") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "CHECK SENT FIRST",
      summary:
        "Inspect Sent folder or confirm with recipient before composing a fresh message; dismiss failed queue row once verified.",
      tone: "warning",
    };
  } else if (domainOption.id === "resend-failed") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "FIX RESEND DNS RECORDS",
      summary:
        "Fix Resend SPF/DKIM in Settings #dns-dkim, click Re-check now (10s cooldown; Re-sync if removed), then test send.",
      tone: "warning",
    };
  } else if (domainOption.id === "resend-pending") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "WAIT SYNC -> TEST SEND",
      summary:
        "Keep sending safely on fallback while up to 12 Resend checks run (~48h); send 1 custom-mode test email once verified.",
      tone: "info",
    };
  } else if (selection.scenarioId === "transient-429" && !isQueued) {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "USE QUEUED DELIVERY",
      summary:
        "Switch to deliveryMode: queued with an idempotencyKey to gain automatic 15s..300s backoff and HMAC-signed retries.",
      tone: "warning",
    };
  } else if (selection.scenarioId === "transient-429") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "AUTO RETRY ARMED",
      summary:
        "Wait for the scheduled worker retry (up to 5 auto attempts) or trigger manual retry (5s cooldown, max 10 manual tries).",
      tone: "info",
    };
  } else if (selection.scenarioId === "soft-bounce") {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "RETRY LATER SAFELY",
      summary:
        "No unsuppression needed: soft bounces never auto-suppress. Resend once recipient mailbox space clears or check DMARC.",
      tone: "info",
    };
  } else {
    checklistStep = {
      id: "checklist",
      stepTitle: "04 · Actionable DNS / Resend Checklist",
      badge: "CUSTOM SENDING READY",
      summary:
        "Domain is fully verified in DNS + Resend. Run a self-only test email (5/day, 60s cooldown) to stamp custom-mode health.",
      tone: "ok",
    };
  }

  return {
    selection,
    scenario,
    domainOption,
    planOption,
    modeOption,
    isBlocked: selection.scenarioId === "hard-bounce-suppressed",
    usingCustomDomain,
    usingFallback,
    canRetry,
    willSuppress,
    effectiveFrom,
    lockedReplyTo: mailboxAddress,
    idempotencyHeader,
    hmacScope,
    httpStatusLabel,
    verdictTone,
    envelope: {
      fromLabel: effectiveFrom,
      replyToLabel: mailboxAddress,
      tokenOrKeyLabel,
      verdictLabel,
    },
    steps: [senderStep, hmacStep, deliveryStep, checklistStep],
  };
}

/**
 * Formats an exact 16-line deterministic, zero-PII, gitleaks-clean trace summary
 * across all 80 simulator states (guarantees `0.0px` vertical CLS inside `h-[24rem]`).
 */
export function formatDeliverabilityTraceOutput(
  rawInput?: Partial<Record<keyof DeliverabilitySelection, unknown>> | null
): string {
  const trace = evaluateDeliverabilityTrace(rawInput);
  const { scenario, domainOption, planOption, modeOption } = trace;
  const senderMode = trace.usingCustomDomain
    ? "verified_custom_domain"
    : trace.usingFallback
      ? "platform_fallback_sender"
      : "blocked_pre_dispatch";
  const tokenFormat = trace.hmacScope.startsWith("none")
    ? "not_minted"
    : "v1.<expMs>.<base64Sig> (env: SENT_RECEIPT_SECRET || RESEND_API_KEY)";

  const lines = [
    `# HustleMail Outbound Deliverability Trace (RFC 2606 · Zero-PII)`,
    `scenario:         ${scenario.id} (${scenario.providerOutcomeLabel})`,
    `plan_tier:        ${planOption.label} [managed_outbound=${String(planOption.hasManagedOutbound)}]`,
    `delivery_mode:    ${modeOption.id} (${modeOption.label})`,
    `dns_send_ready:   ${String(domainOption.isDomainSendReady)} (MX + SPF + 2048-bit RSA DKIM)`,
    `resend_sync:      ${domainOption.resendStatus ?? "unsynced"} (raw: ${domainOption.rawResendStatus})`,
    `sender_mode:      ${senderMode}`,
    `from_header:      ${trace.effectiveFrom}`,
    `reply_to_header:  ${trace.lockedReplyTo}`,
    `recipient:        ${scenario.recipientEmail}`,
    `idempotency_hdr:  ${trace.idempotencyHeader}`,
    `hmac_scope:       ${trace.hmacScope}`,
    `hmac_wire_shape:  ${tokenFormat}`,
    `http_verdict:     ${trace.httpStatusLabel}`,
    `retry_eligible:   ${String(trace.canRetry)} (auto_max=5 · manual_max=10 · uncertain_cap=23h)`,
    `auto_suppress:    ${String(trace.willSuppress)} (domain-scoped by_domain_email · BCC private)`,
  ];

  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const DELIVERABILITY_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "dlv_scenario",
  "dlv_domain",
  "dlv_plan",
  "dlv_mode",
] as const);

const DELIVERABILITY_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const DELIVERABILITY_TOKEN_RE = /^[a-z0-9-]{1,48}$/;

export interface ParsedDeliverabilityParams extends DeliverabilitySelection {
  readonly hasExplicitParams: boolean;
}

function getSingleDeliverabilitySearchParam(
  params: URLSearchParams,
  key: string
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  if (
    val.length === 0 ||
    val.length > MAX_DELIVERABILITY_TOKEN_LENGTH ||
    DELIVERABILITY_CONTROL_CHAR_RE.test(val) ||
    !DELIVERABILITY_TOKEN_RE.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedDeliverabilityParams(
  selection: DeliverabilitySelection,
  hasExplicitParams: boolean
): ParsedDeliverabilityParams {
  return Object.freeze({
    scenarioId: selection.scenarioId,
    domainState: selection.domainState,
    planId: selection.planId,
    deliveryMode: selection.deliveryMode,
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/deliverability`
 * simulator query parameters (`dlv_scenario`, `dlv_domain`, `dlv_plan`,
 * `dlv_mode`). Rejects overlong strings, raw or decoded control chars, `#`,
 * double-leading-`?` smuggling, prototype keys, unknown IDs, and HPP duplicate
 * keys on any allowlisted `dlv_*` param — failing closed silently with zero
 * arbitrary string echo.
 */
export function parseDeliverabilitySearchParams(
  search: string
): ParsedDeliverabilityParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_DELIVERABILITY_SEARCH_LENGTH ||
    DELIVERABILITY_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedDeliverabilityParams(
      DEFAULT_DELIVERABILITY_SELECTION,
      false
    );
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedDeliverabilityParams(
      DEFAULT_DELIVERABILITY_SELECTION,
      false
    );
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection: any duplicated or
  // control-char-smuggled allowlisted key fails closed to defaults
  for (const key of DELIVERABILITY_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (
      values.length > 1 ||
      values.some((v) => DELIVERABILITY_CONTROL_CHAR_RE.test(v))
    ) {
      return freezeParsedDeliverabilityParams(
        DEFAULT_DELIVERABILITY_SELECTION,
        false
      );
    }
  }

  let scenarioId: DeliverabilityScenarioId =
    DEFAULT_DELIVERABILITY_SELECTION.scenarioId;
  let domainState: DeliverabilityDomainStateId =
    DEFAULT_DELIVERABILITY_SELECTION.domainState;
  let planId: DeliverabilityPlanId = DEFAULT_DELIVERABILITY_SELECTION.planId;
  let deliveryMode: DeliverabilityModeId =
    DEFAULT_DELIVERABILITY_SELECTION.deliveryMode;
  let hasExplicitParams = false;

  const rawScenario = getSingleDeliverabilitySearchParam(
    params,
    "dlv_scenario"
  );
  if (rawScenario !== null && SCENARIO_MAP.has(rawScenario)) {
    scenarioId = rawScenario as DeliverabilityScenarioId;
    hasExplicitParams = true;
  }

  const rawDomain = getSingleDeliverabilitySearchParam(params, "dlv_domain");
  if (rawDomain !== null && DOMAIN_STATE_MAP.has(rawDomain)) {
    domainState = rawDomain as DeliverabilityDomainStateId;
    hasExplicitParams = true;
  }

  const rawPlan = getSingleDeliverabilitySearchParam(params, "dlv_plan");
  if (rawPlan !== null && PLAN_MAP.has(rawPlan)) {
    planId = rawPlan as DeliverabilityPlanId;
    hasExplicitParams = true;
  }

  const rawMode = getSingleDeliverabilitySearchParam(params, "dlv_mode");
  if (rawMode !== null && MODE_MAP.has(rawMode)) {
    deliveryMode = rawMode as DeliverabilityModeId;
    hasExplicitParams = true;
  }

  return freezeParsedDeliverabilityParams(
    Object.freeze({ scenarioId, domainState, planId, deliveryMode }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/deliverability#outbound-deliverability-simulator`,
 * omitting default values so shared links stay compact and strictly allowlisted.
 */
export function buildDeliverabilityShareUrl(
  rawInput?: Partial<Record<keyof DeliverabilitySelection, unknown>> | null
): string {
  const { scenarioId, domainState, planId, deliveryMode } =
    normalizeDeliverabilitySelection(rawInput);

  const queryParts: string[] = [];
  if (scenarioId !== DEFAULT_DELIVERABILITY_SELECTION.scenarioId) {
    queryParts.push(`dlv_scenario=${scenarioId}`);
  }
  if (domainState !== DEFAULT_DELIVERABILITY_SELECTION.domainState) {
    queryParts.push(`dlv_domain=${domainState}`);
  }
  if (planId !== DEFAULT_DELIVERABILITY_SELECTION.planId) {
    queryParts.push(`dlv_plan=${planId}`);
  }
  if (deliveryMode !== DEFAULT_DELIVERABILITY_SELECTION.deliveryMode) {
    queryParts.push(`dlv_mode=${deliveryMode}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${DELIVERABILITY_SHARE_ORIGIN}${DELIVERABILITY_CANONICAL_PATH}${queryString}#${DELIVERABILITY_SIMULATOR_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown Deliverability Trace Exporter               */
/* -------------------------------------------------------------------------- */

function escapeDeliverabilityMarkdownTableCell(value: string): string {
  return value.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

/**
 * Generates a deterministic, zero-PII, RFC-2606 Markdown trace & summary for
 * the active `/docs/deliverability#outbound-deliverability-simulator` state:
 * - Always normalizes inputs via `normalizeDeliverabilitySelection` (fail-closed
 *   on `null`, primitives, arrays, inherited prototype properties, and unknown keys).
 * - Always ignores untrusted `_shareUrl` and reconstructs the bare canonical
 *   reopen URL deterministically via `buildDeliverabilityShareUrl(normalized)`.
 * - Reuses `evaluateDeliverabilityTrace(normalized)` and
 *   `formatDeliverabilityTraceOutput(normalized)` verbatim inside a single
 *   fenced `text` block (exact 2 triple-backtick delimiters).
 * - Uses mirrored pricing constants 1:1 parity-tested against `lib/pricing-tiers.ts`
 *   while preserving this engine's zero-import invariant.
 */
export function formatDeliverabilityMarkdown(
  selection?: Partial<Record<keyof DeliverabilitySelection, unknown>> | null,
  _shareUrl?: string
): string {
  void _shareUrl;
  const normalized = normalizeDeliverabilitySelection(selection);
  const trace = evaluateDeliverabilityTrace(normalized);
  const traceOutput = formatDeliverabilityTraceOutput(normalized);
  const safeShareUrl = buildDeliverabilityShareUrl(normalized);

  const senderMode = trace.usingCustomDomain
    ? "Verified custom domain (`From` locked to bare mailbox address)"
    : trace.usingFallback
      ? `Platform fallback (\`${DELIVERABILITY_FALLBACK_EMAIL}\` + custom \`Reply-To\`)`
      : "Blocked pre-dispatch (zero Resend egress)";

  const stepTableLines = trace.steps.map(
    (step) =>
      `| ${escapeDeliverabilityMarkdownTableCell(step.stepTitle)} | \`${escapeDeliverabilityMarkdownTableCell(step.badge)}\` | ${escapeDeliverabilityMarkdownTableCell(step.summary)} |`
  );

  return [
    `# HustleMail Outbound Deliverability & HMAC Retry Trace (\`${DELIVERABILITY_DOMAIN}\`)`,
    "",
    `> Generated locally in browser on RFC-2606 fixtures (\`${DELIVERABILITY_DOMAIN}\`, \`partner.example.org\`, \`client.example.org\`, \`vendor.example.org\`, \`bounced.example.net\`, fallback \`${DELIVERABILITY_FALLBACK_DOMAIN}\`; zero PII, zero secret tokens). Server-side signing keys (\`SENT_RECEIPT_SECRET\` or \`RESEND_API_KEY\`) never leave Convex/Next.js servers.`,
    "",
    "## Simulation Configuration",
    `- **Scenario:** ${trace.scenario.shortLabel} (\`${trace.scenario.id}\` · ${trace.scenario.providerOutcomeLabel})`,
    `- **Domain Verification & Resend Sync:** ${trace.domainOption.label} (\`${trace.domainOption.id}\` · \`isDomainSendReady=${String(trace.domainOption.isDomainSendReady)}\` · raw Resend status \`${trace.domainOption.rawResendStatus}\`)`,
    `- **Workspace Plan Tier:** ${trace.planOption.label} (\`${trace.planOption.id}\` · \`managed_outbound=${String(trace.planOption.hasManagedOutbound)}\`)`,
    `- **Outbound Delivery Mode:** ${trace.modeOption.label} (\`${trace.modeOption.id}\` · ${trace.modeOption.sublabel})`,
    `- **Sender Mode:** ${senderMode}`,
    `- **Effective From:** \`${trace.effectiveFrom}\``,
    `- **Server-Locked Reply-To:** \`${trace.lockedReplyTo}\``,
    `- **Recipient Fixture:** \`${trace.scenario.recipientEmail}\``,
    `- **Idempotency Header:** \`${trace.idempotencyHeader}\``,
    `- **HMAC Scope:** \`${trace.hmacScope}\``,
    `- **HTTP Outcome Verdict:** \`${trace.httpStatusLabel}\` (${trace.envelope.verdictLabel})`,
    `- **Retry Eligible / Auto-Suppress:** \`retry=${String(trace.canRetry)}\` · \`autoSuppress=${String(trace.willSuppress)}\``,
    `- **Reopen in Simulator:** ${safeShareUrl}`,
    "",
    "## 4-Step Pipeline Evaluation Trace",
    "| Stage | Verdict | Detail |",
    "| --- | --- | --- |",
    ...stepTableLines,
    "",
    `## Exact 16-Line Outbound Trace (\`${DELIVERABILITY_DOMAIN}\`)`,
    "```text",
    traceOutput,
    "```",
    "",
    "## Published HustleMail Pricing Tiers",
    "| Tier | Published Price | Scope |",
    "| --- | --- | --- |",
    `| Free Forever | $${DELIVERABILITY_FREE_MONTHLY_USD}/mo — forever | Bring your own API keys — unlimited domains, mailboxes, routes & rules |`,
    `| Pro | $${DELIVERABILITY_PRO_MONTHLY_USD}/month | Managed infrastructure (${DELIVERABILITY_PRO_INCLUDED_DOMAINS} managed domain) — unlimited mailboxes, routes & rules |`,
    `| Managed | $${DELIVERABILITY_MANAGED_PER_DOMAIN_MONTHLY_USD}/domain/month | White glove service — migration & DNS assistance, 1TB bandwidth/mo |`,
    `| Self-Hosted | Free (OSS) | Run it yourself — full MIT repository |`,
    "",
    `> ${DELIVERABILITY_OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    "## Runtime & Delivery Safety Notes",
    `- Enqueue and Pro-gate HMAC tokens expire in \`5m\`; direct-mode Sent receipts expire in \`10m\`; uncertain deliveries enforce a strict \`23h\` cap inside Resend's 24h idempotency window (HTTP \`409\` past \`23h\`).`,
    `- Queued worker allows up to \`${RUNTIME_MAX_OUTBOUND_ATTEMPTS}\` automatic attempts (\`15s..300s\` equal-jitter backoff honoring \`Retry-After\`) and \`${RUNTIME_MAX_MANUAL_RETRIES}\` sender-only manual retries (\`5s\` cooldown).`,
    "- Soft/transient bounces (such as `MailboxFull` or 4xx errors) never auto-suppress recipients; permanent hard bounces and complaints upsert domain-scoped suppressions that block repeat sends with HTTP `422` pre-Resend.",
    "- Shipped today: Resend Inbound webhooks (`POST /webhooks/resend`), Resend outbound relay, and real-time Convex Web Mail. Phase 2 roadmap: standalone port-25 SMTP (`packages/smtp`), desktop IMAP proxy, and Managed dedicated IP warming.",
  ].join("\n");
}
