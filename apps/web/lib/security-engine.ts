/**
 * Pure, zero-import Security & Webhook Verification engine, RFC-2606 scenario allowlists,
 * mirrored Convex security validators, prototype-safe URL scenario deep-link helpers,
 * and closed-allowlist zero-PII telemetry helpers for
 * `/docs/security#security-architecture-inspector`.
 *
 * Security & Isolation invariants:
 * - ZERO imports or `export ... from` statements of any kind (safe under both Vercel Root
 *   Directory `apps/web` and root `tests/convex.test.js` live differential parity tests).
 * - ZERO network calls, ZERO browser storage, ZERO URL/hash/history globals, ZERO `crypto.*`,
 *   ZERO `Date.now()` / `Math.random()` (100% deterministic across SSR and hydration).
 * - Cross-tested 1:1 against `convex/lib/{svix,dkim_node,dkim_shared,auth,auth_config,
 *   invitations,domains,pro_gate,attachments,limits}.ts` in `tests/convex.test.js` and
 *   `apps/web/acquisition.test.js`.
 * - Prototype-key-safe `ReadonlyMap` / `ReadonlySet` lookups; exact 16-line trace output,
 *   `<= 24`-char badges, `<= 110`-char summaries (no >22-char unbroken tokens), and
 *   `<= 28`-char summary-strip fields across all 90 states for guaranteed `0.0000` CLS.
 * @module lib/security-engine
 */

/* -------------------------------------------------------------------------- */
/*  Canonical Share URL Constants (Single Source of Truth)                    */
/* -------------------------------------------------------------------------- */

export const SECURITY_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const SECURITY_CANONICAL_PATH = "/docs/security" as const;
export const SECURITY_INSPECTOR_ANCHOR_ID =
  "security-architecture-inspector" as const;

export const MAX_SECURITY_SEARCH_LENGTH = 512 as const;
export const MAX_SECURITY_TOKEN_LENGTH = 48 as const;

/* -------------------------------------------------------------------------- */
/*  RFC-2606 Deterministic Fixtures & Mirrored Runtime Constants              */
/* -------------------------------------------------------------------------- */

export const SECURITY_FIXTURE_NOW_SECONDS = 1766844000 as const;
export const SECURITY_FIXTURE_NOW_MS = 1766844000000 as const;
export const SECURITY_DEMO_KEY_SEED =
  "hustlemail-docs-rfc2606-example.com-demo-v1" as const;

export const SECURITY_PRIMARY_DOMAIN = "example.com" as const;
export const SECURITY_SUBDOMAIN = "ops.example.com" as const;

/* -------------------------------------------------------------------------- */
/*  Canonical Mirrored Pricing Constants (1:1 Tested Against pricing-tiers)   */
/* -------------------------------------------------------------------------- */

export const SECURITY_FREE_MONTHLY_USD = 0 as const;
export const SECURITY_PRO_MONTHLY_USD = 8 as const;
export const SECURITY_PRO_INCLUDED_DOMAINS = 1 as const;
export const SECURITY_MANAGED_PER_DOMAIN_MONTHLY_USD = 80 as const;
export const SECURITY_OUTBOUND_DELIVERY_NOTE_SHORT =
  "Pro tier outbound is routed through Resend's shared IP infrastructure. Need additional managed domains or dedicated IP warming (roadmap)? Email support@hustlelaunch.com." as const;

// Svix webhook invariants (`convex/lib/svix.ts`)
export const RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS = 300 as const;
export const RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES = 512 * 1024;
export const RUNTIME_SVIX_MAX_ID_CHARS = 256 as const;
export const RUNTIME_SVIX_MAX_TIMESTAMP_CHARS = 20 as const;
export const RUNTIME_SVIX_MAX_SIGNATURE_CHARS = 2048 as const;
export const RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES = 10 as const;

// DKIM keygen, encryption-at-rest & DNS invariants (`dkim_node.ts`, `dkim_shared.ts`, `dkimActions.ts`)
export const RUNTIME_DKIM_KEY_BITS = 2048 as const;
export const RUNTIME_MAX_DKIM_SELECTOR_LEN = 21 as const;
export const RUNTIME_MAX_DKIM_LABEL_LEN = 63 as const;
export const RUNTIME_MAX_DNS_FQDN_LEN = 253 as const;
export const RUNTIME_DKIM_ENVELOPE_VERSION = "v1" as const;
export const RUNTIME_DKIM_SALT_BYTES = 16 as const;
export const RUNTIME_DKIM_IV_BYTES = 12 as const;
export const RUNTIME_DKIM_AUTH_TAG_BYTES = 16 as const;
export const RUNTIME_DKIM_DERIVED_KEY_BYTES = 32 as const;
export const RUNTIME_DKIM_HKDF_INFO = "hustlemail:dkim-private-key:v1" as const;
export const RUNTIME_KEYGEN_RETRY_COOLDOWN_MS = 30_000 as const;
export const RUNTIME_ROTATION_PREPARE_COOLDOWN_MS = 30_000 as const;
export const RUNTIME_STALE_KEYGEN_MS = 2 * 60_000;
export const RUNTIME_MAX_KEYGEN_AUTO_ATTEMPTS = 3 as const;
export const RUNTIME_MAX_SELECTOR_COLLISION_TRIES = 3 as const;
export const RUNTIME_KEYGEN_RETRY_BASE_MS = 5000 as const;

// Domain, RBAC, invitation & bounded query limits (`domains.ts`, `limits.ts`, `invitations.ts`)
export const RUNTIME_MAX_DOMAIN_NAME_LEN = 220 as const;
export const RUNTIME_MAX_DOMAINS = 50 as const;
export const RUNTIME_MAX_MAILBOXES_PER_DOMAIN = 100 as const;
export const RUNTIME_MAX_MEMBERS_PER_MAILBOX = 25 as const;
export const RUNTIME_MAX_INVITATIONS_PER_DOMAIN = 100 as const;
export const RUNTIME_MAX_ACCESS_RECORDS = 100 as const;
export const RUNTIME_MAX_AUTH_HEADERS_BYTES = 4 * 1024;

// Pro feature gate invariants (`convex/lib/pro_gate.ts`)
export const RUNTIME_PRO_GATE_VERSION = "v1" as const;
export const RUNTIME_PRO_GATE_TOKEN_TTL_MS = 5 * 60 * 1000;
export const RUNTIME_PRO_GATE_CLOCK_SKEW_MS = 60 * 1000;
export const RUNTIME_PRO_GATE_DOMAIN_LABEL =
  "hustlemail:pro-feature-gate:v1" as const;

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

export type SecurityProGateAction = (typeof RUNTIME_PRO_GATE_ACTIONS)[number];

// Attachment safety & download hardening invariants (`convex/lib/attachments.ts`)
export const RUNTIME_MAX_OUTBOUND_ATTACHMENTS = 10 as const;
export const RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS = 10 as const;
export const RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const RUNTIME_MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS = 255 as const;
export const RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX = 25 as const;
export const RUNTIME_PENDING_ATTACHMENT_TTL_MS = 2 * 60 * 60 * 1000;
export const RUNTIME_UPLOAD_REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
export const RUNTIME_CLAIM_PENDING_EXTEND_MS = 30 * 60 * 1000;
export const RUNTIME_BLOCKED_ATTACHMENT_EXTENSION_COUNT = 58 as const;
export const RUNTIME_ALLOWED_ATTACHMENT_MIME_COUNT = 33 as const;
export const RUNTIME_EXTENSION_TO_SAFE_MIME_COUNT = 32 as const;

export const SECURITY_TRACE_LINE_COUNT = 16 as const;

/* -------------------------------------------------------------------------- */
/*  Closed-Allowlist Zero-PII Telemetry (mirrors apps/web/lib/analytics.ts)   */
/* -------------------------------------------------------------------------- */

export const SECURITY_ANALYTICS_CUSTOM_EVENT = "hustlemail:analytics" as const;

export const SECURITY_TELEMETRY_SURFACES = Object.freeze([
  "docs_security_inspector",
  "docs_security_page",
] as const);

export type SecurityTelemetrySurface =
  (typeof SECURITY_TELEMETRY_SURFACES)[number];

export const SECURITY_TELEMETRY_EVENTS = Object.freeze([
  "security_scenario_selected",
  "security_domain_changed",
  "security_role_changed",
  "security_posture_changed",
  "security_trace_copied",
  "security_link_copied",
  "security_markdown_copied",
  "security_inspector_reset",
  "security_cta_clicked",
] as const);

export type SecurityTelemetryEvent = (typeof SECURITY_TELEMETRY_EVENTS)[number];

export const ALLOWED_SECURITY_TELEMETRY_SURFACES: ReadonlySet<string> = new Set(
  SECURITY_TELEMETRY_SURFACES
);

export const ALLOWED_SECURITY_TELEMETRY_EVENTS: ReadonlySet<string> = new Set(
  SECURITY_TELEMETRY_EVENTS
);

export const ALLOWED_SECURITY_SURFACE_EVENTS: Readonly<
  Record<SecurityTelemetrySurface, readonly SecurityTelemetryEvent[]>
> = Object.freeze({
  docs_security_inspector: Object.freeze([
    "security_scenario_selected",
    "security_domain_changed",
    "security_role_changed",
    "security_posture_changed",
    "security_trace_copied",
    "security_link_copied",
    "security_markdown_copied",
    "security_inspector_reset",
    "security_cta_clicked",
  ] as const),
  docs_security_page: Object.freeze(["security_cta_clicked"] as const),
});

const ALLOWED_SECURITY_PAIR_SET: ReadonlySet<string> = new Set(
  Object.entries(ALLOWED_SECURITY_SURFACE_EVENTS).flatMap(([surface, events]) =>
    events.map((event) => `${surface}:${event}`)
  )
);

const EMPTY_TELEMETRY_ATTRS: Readonly<Record<string, never>> = Object.freeze(
  {}
);

export function isAllowedSecuritySurfaceEvent(
  surface: unknown,
  event: unknown
): boolean {
  if (typeof surface !== "string" || typeof event !== "string") return false;
  if (
    !ALLOWED_SECURITY_TELEMETRY_SURFACES.has(surface) ||
    !ALLOWED_SECURITY_TELEMETRY_EVENTS.has(event)
  ) {
    return false;
  }
  return ALLOWED_SECURITY_PAIR_SET.has(`${surface}:${event}`);
}

/**
 * Runtime-validated, prototype-safe zero-PII DOM telemetry attributes matching
 * `apps/web/lib/analytics.ts#buildActivationEventAttributes`.
 * Returns frozen `{}` when any input fails the closed `(surface, event)` allowlist.
 */
export function buildSecurityTelemetryAttributes(params: {
  readonly event: unknown;
  readonly surface: unknown;
}):
  | Readonly<{
      readonly "data-analytics-event": SecurityTelemetryEvent;
      readonly "data-analytics-surface": SecurityTelemetrySurface;
    }>
  | Readonly<Record<string, never>> {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedSecuritySurfaceEvent(params.surface, params.event)
  ) {
    return EMPTY_TELEMETRY_ATTRS;
  }
  return Object.freeze({
    "data-analytics-event": params.event as SecurityTelemetryEvent,
    "data-analytics-surface": params.surface as SecurityTelemetrySurface,
  });
}

/**
 * SSR-safe, zero-PII browser `CustomEvent("hustlemail:analytics")` dispatcher matching
 * `apps/web/lib/analytics.ts#emitClientAnalyticsEvent`. Never reads/writes storage or network.
 */
export function emitSecurityTelemetryEvent(params: {
  readonly event: unknown;
  readonly surface: unknown;
}): boolean {
  if (
    !params ||
    typeof params !== "object" ||
    !isAllowedSecuritySurfaceEvent(params.surface, params.event)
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
    category: "security_inspector" as const,
    event: params.event as SecurityTelemetryEvent,
    surface: params.surface as SecurityTelemetrySurface,
  });
  try {
    window.dispatchEvent(
      new CustomEvent(SECURITY_ANALYTICS_CUSTOM_EVENT, { detail })
    );
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  Pure-TS Synchronous SHA-256 & RFC-2104 HMAC-SHA256 (Zero crypto.subtle)   */
/* -------------------------------------------------------------------------- */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const utf8Encoder = new TextEncoder();

export function utf8ByteLengthMirror(str: string): number {
  return utf8Encoder.encode(str).byteLength;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeBase64UrlOrStd(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeStrictCanonicalBase64(raw: string): Uint8Array | null {
  if (
    typeof raw !== "string" ||
    raw.length === 0 ||
    raw.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
  ) {
    return null;
  }
  const padIdx = raw.indexOf("=");
  if (padIdx !== -1 && padIdx < raw.length - 2) {
    return null;
  }
  try {
    const binary = atob(raw);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    if (bytesToBase64(bytes) !== raw) {
      return null;
    }
    return bytes;
  } catch {
    return null;
  }
}

function rotr32(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256BytesSync(data: Uint8Array): Uint8Array {
  const len = data.byteLength;
  const totalLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(totalLen);
  padded.set(data);
  padded[len] = 0x80;

  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, bitLenHi, false);
  view.setUint32(totalLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function sha256HexSync(value: string): string {
  const bytes = sha256BytesSync(utf8Encoder.encode(value));
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function hmacSha256BytesSync(
  keyBytes: Uint8Array,
  messageBytes: Uint8Array
): Uint8Array {
  const blockSize = 64;
  const k = new Uint8Array(blockSize);
  const normalizedKey =
    keyBytes.byteLength > blockSize ? sha256BytesSync(keyBytes) : keyBytes;
  k.set(normalizedKey);

  const innerPad = new Uint8Array(blockSize + messageBytes.byteLength);
  const outerPad = new Uint8Array(blockSize + 32);
  for (let i = 0; i < blockSize; i++) {
    innerPad[i] = k[i] ^ 0x36;
    outerPad[i] = k[i] ^ 0x5c;
  }
  innerPad.set(messageBytes, blockSize);
  const innerHash = sha256BytesSync(innerPad);
  outerPad.set(innerHash, blockSize);
  return sha256BytesSync(outerPad);
}

/**
 * Constant-time UTF-8 byte comparison mirroring `convex/lib/svix.ts#constantTimeEqual`.
 */
export function constantTimeEqualSecurity(a: string, b: string): boolean {
  const bytesA = utf8Encoder.encode(a);
  const bytesB = utf8Encoder.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

/* -------------------------------------------------------------------------- */
/*  1. Svix Webhook Verification Mirrors (`convex/lib/svix.ts`)               */
/* -------------------------------------------------------------------------- */

const PRINTABLE_ASCII_RE = /^[\x21-\x7e]+$/;
const SVIX_PREFIX_MARKER = ["wh", "sec", "_"].join("");

export function computeSvixSignatureV1Sync(params: {
  readonly secret: string;
  readonly svixId: string;
  readonly svixTimestamp: string;
  readonly rawBody: string;
}): string {
  const trimmedSecret = params.secret.trim();
  const secretBody = trimmedSecret.startsWith(SVIX_PREFIX_MARKER)
    ? trimmedSecret.slice(SVIX_PREFIX_MARKER.length)
    : trimmedSecret;
  const keyBytes = decodeBase64UrlOrStd(secretBody);
  const signedPayload = `${params.svixId}.${params.svixTimestamp}.${params.rawBody}`;
  const mac = hmacSha256BytesSync(keyBytes, utf8Encoder.encode(signedPayload));
  return `v1,${bytesToBase64(mac)}`;
}

/**
 * Mirrors `convex/lib/svix.ts#verifySvixSignature` 1:1 (including exact trim behavior:
 * trims ONLY `secret` and `svixSignature`, NOT `svixId` or `svixTimestamp`).
 */
export function verifySecuritySvixSignature(params: {
  readonly secret: string;
  readonly svixId: string;
  readonly svixTimestamp: string;
  readonly svixSignature: string;
  readonly rawBody: string;
  readonly nowSeconds?: number;
}): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const { svixId, svixTimestamp, svixSignature, rawBody } = params;
  const trimmedSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";

  if (!trimmedSecret || !svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "Missing signature inputs" };
  }

  if (
    svixId.length > RUNTIME_SVIX_MAX_ID_CHARS ||
    !PRINTABLE_ASCII_RE.test(svixId)
  ) {
    return { ok: false, reason: "Invalid svix-id" };
  }

  if (
    svixTimestamp.length > RUNTIME_SVIX_MAX_TIMESTAMP_CHARS ||
    !/^\d+$/.test(svixTimestamp)
  ) {
    return { ok: false, reason: "Invalid timestamp" };
  }

  if (svixSignature.length > RUNTIME_SVIX_MAX_SIGNATURE_CHARS) {
    return { ok: false, reason: "Oversized signature header" };
  }

  const ts = Number.parseInt(svixTimestamp, 10);
  const now = params.nowSeconds ?? SECURITY_FIXTURE_NOW_SECONDS;
  if (
    !Number.isFinite(ts) ||
    Math.abs(now - ts) > RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS
  ) {
    return { ok: false, reason: "Timestamp outside tolerance window" };
  }

  const secretBody = trimmedSecret.startsWith(SVIX_PREFIX_MARKER)
    ? trimmedSecret.slice(SVIX_PREFIX_MARKER.length)
    : trimmedSecret;
  let keyBytes: Uint8Array;
  try {
    keyBytes = decodeBase64UrlOrStd(secretBody);
  } catch {
    return { ok: false, reason: "Malformed webhook secret" };
  }

  if (keyBytes.length === 0) {
    return { ok: false, reason: "Empty webhook secret" };
  }

  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const mac = hmacSha256BytesSync(keyBytes, utf8Encoder.encode(signedPayload));
  const expectedSig = bytesToBase64(mac);

  const candidates = svixSignature
    .trim()
    .split(/\s+/)
    .slice(0, RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES);
  for (const candidate of candidates) {
    const commaIdx = candidate.indexOf(",");
    if (commaIdx <= 0) continue;
    const version = candidate.slice(0, commaIdx);
    const sig = candidate.slice(commaIdx + 1);
    if (version === "v1" && constantTimeEqualSecurity(sig, expectedSig)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Signature mismatch" };
}

export interface EvaluatedWebhookResult {
  readonly status: 200 | 400 | 401 | 413 | 503;
  readonly ok: boolean;
  readonly error?: string;
  readonly internalReason?: string;
  readonly eventType?: string;
  readonly svixId?: string;
}

/**
 * Mirrors `convex/lib/svix.ts#handleResendWebhookRequest` 1:1 (exact HTTP status order:
 * 503 secret -> 400 missing headers -> 400 header bounds/ASCII -> 413 512 KiB body cap ->
 * 401 verifySvixSignature [including non-digit timestamp] -> 400 invalid JSON object -> 200).
 */
export function evaluateSecurityResendWebhook(params: {
  readonly secret: string | undefined;
  readonly svixId?: string | null;
  readonly svixTimestamp?: string | null;
  readonly svixSignature?: string | null;
  readonly contentLength?: string | number | null;
  readonly rawBody: string;
  readonly nowSeconds?: number;
  readonly maxBodyBytes?: number;
}): EvaluatedWebhookResult {
  const trimmedSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";
  if (!trimmedSecret) {
    return {
      status: 503,
      ok: false,
      error: "Webhook secret not configured",
    };
  }

  const svixId = typeof params.svixId === "string" ? params.svixId.trim() : "";
  const svixTimestamp =
    typeof params.svixTimestamp === "string" ? params.svixTimestamp.trim() : "";
  const svixSignature =
    typeof params.svixSignature === "string" ? params.svixSignature.trim() : "";

  if (!svixId || !svixTimestamp || !svixSignature) {
    return { status: 400, ok: false, error: "Missing Svix headers" };
  }

  if (
    svixId.length > RUNTIME_SVIX_MAX_ID_CHARS ||
    !PRINTABLE_ASCII_RE.test(svixId) ||
    svixTimestamp.length > RUNTIME_SVIX_MAX_TIMESTAMP_CHARS ||
    svixSignature.length > RUNTIME_SVIX_MAX_SIGNATURE_CHARS
  ) {
    return { status: 400, ok: false, error: "Invalid Svix headers" };
  }

  const maxBytes = params.maxBodyBytes ?? RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES;
  if (params.contentLength !== undefined && params.contentLength !== null) {
    const declared =
      typeof params.contentLength === "number"
        ? params.contentLength
        : Number.parseInt(String(params.contentLength).trim(), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { status: 413, ok: false, error: "Webhook payload too large" };
    }
  }
  if (utf8ByteLengthMirror(params.rawBody) > maxBytes) {
    return { status: 413, ok: false, error: "Webhook payload too large" };
  }

  const verified = verifySecuritySvixSignature({
    secret: trimmedSecret,
    svixId,
    svixTimestamp,
    svixSignature,
    rawBody: params.rawBody,
    nowSeconds: params.nowSeconds,
  });
  if (!verified.ok) {
    return {
      status: 401,
      ok: false,
      error: "Invalid webhook signature",
      internalReason: verified.reason,
    };
  }

  let body: unknown;
  try {
    body = JSON.parse(params.rawBody);
  } catch {
    return { status: 400, ok: false, error: "Invalid JSON payload" };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, ok: false, error: "Invalid JSON payload" };
  }

  const record = body as Record<string, unknown>;
  const eventType = typeof record.type === "string" ? record.type : "unknown";
  return { status: 200, ok: true, eventType, svixId };
}

/* -------------------------------------------------------------------------- */
/*  2. DKIM Key Lifecycle, Envelope & DNS Mirrors (`dkim_node` / `dkim_shared`) */
/* -------------------------------------------------------------------------- */

const HEX_ONLY_RE = /^[0-9a-f]+$/i;
const SELECTOR_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const RFC1035_DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const BARE_CRLF_RE = /\r|\n/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const DKIM_FWS_RE = /[ \t\r\n]+/g;

const RSA_ENCRYPTION_OID = new Uint8Array([
  0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
]);
const ASN1_NULL_BYTES = new Uint8Array([0x05, 0x00]);

/**
 * Mirrors `convex/lib/dkim_node.ts#parseMasterEncryptionKey` 1:1:
 * checks even-length hex BEFORE strict canonical base64 so 44–60 char hex keys
 * (176–240 bits) can never fall through into base64 decoding.
 */
export function parseSecurityMasterEncryptionKey(
  raw: string | undefined
): Uint8Array | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.length % 2 === 0 && HEX_ONLY_RE.test(trimmed)) {
    const byteLen = trimmed.length / 2;
    if (byteLen < RUNTIME_DKIM_DERIVED_KEY_BYTES) return null;
    const out = new Uint8Array(byteLen);
    for (let i = 0; i < byteLen; i++) {
      out[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  const decoded = decodeStrictCanonicalBase64(trimmed);
  if (decoded && decoded.byteLength >= RUNTIME_DKIM_DERIVED_KEY_BYTES) {
    return decoded;
  }
  return null;
}

export function buildSecurityDkimKeyAad(
  domainId: string,
  selector: string
): string {
  return `${domainId.trim()}:${selector.trim().toLowerCase()}:v1`;
}

export interface DkimEnvelopeInspection {
  readonly valid: boolean;
  readonly reason?: string;
  readonly saltBytes?: number;
  readonly ivBytes?: number;
  readonly authTagBytes?: number;
  readonly ciphertextBytes?: number;
}

/**
 * Validates the structural invariants of `v1:<b64salt16>:<b64iv12>:<b64tag16>:<b64ct>`
 * matching `convex/lib/dkim_node.ts#decryptDkimPrivateKey` and `domains.ts` storage guards.
 */
export function inspectSecurityDkimEnvelope(
  envelope: string
): DkimEnvelopeInspection {
  if (typeof envelope !== "string" || !envelope.trim()) {
    return { valid: false, reason: "Invalid encrypted DKIM key envelope" };
  }
  const trimmed = envelope.trim();
  if (trimmed.includes("PRIVATE KEY")) {
    return { valid: false, reason: "Unencrypted PEM rejected" };
  }
  const parts = trimmed.split(":");
  if (parts.length !== 5 || parts[0] !== RUNTIME_DKIM_ENVELOPE_VERSION) {
    return { valid: false, reason: "Malformed encrypted DKIM key envelope" };
  }

  const salt = decodeStrictCanonicalBase64(parts[1]);
  const iv = decodeStrictCanonicalBase64(parts[2]);
  const authTag = decodeStrictCanonicalBase64(parts[3]);
  const ciphertext = decodeStrictCanonicalBase64(parts[4]);

  if (
    !salt ||
    !iv ||
    !authTag ||
    !ciphertext ||
    salt.byteLength !== RUNTIME_DKIM_SALT_BYTES ||
    iv.byteLength !== RUNTIME_DKIM_IV_BYTES ||
    authTag.byteLength !== RUNTIME_DKIM_AUTH_TAG_BYTES ||
    ciphertext.byteLength === 0
  ) {
    return { valid: false, reason: "Invalid encrypted DKIM key parameters" };
  }

  return {
    valid: true,
    saltBytes: salt.byteLength,
    ivBytes: iv.byteLength,
    authTagBytes: authTag.byteLength,
    ciphertextBytes: ciphertext.byteLength,
  };
}

/**
 * Mirrors `convex/lib/dkim_shared.ts#normalizeDkimSelector` 1:1 (RFC 1035 label <= 63 chars).
 */
export function normalizeSecurityDkimSelector(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const selector = raw.trim().toLowerCase();
  if (
    !selector ||
    selector.length > RUNTIME_MAX_DKIM_LABEL_LEN ||
    !SELECTOR_LABEL_RE.test(selector)
  ) {
    return null;
  }
  return selector;
}

export function isValidSecurityDkimFqdn(
  selector: string,
  domain: string
): boolean {
  const normSel = normalizeSecurityDkimSelector(selector);
  if (!normSel) return false;
  const fqdn = `${normSel}._domainkey.${domain.trim().toLowerCase()}`;
  return fqdn.length <= RUNTIME_MAX_DNS_FQDN_LEN;
}

interface DerTlv {
  tag: number;
  valueStart: number;
  valueLen: number;
  nextOffset: number;
}

function readDerTlv(
  bytes: Uint8Array,
  offset: number,
  end: number
): DerTlv | null {
  if (offset + 2 > end) return null;
  const tag = bytes[offset];
  const lenByte = bytes[offset + 1];
  let valueLen = 0;
  let headerLen = 2;

  if ((lenByte & 0x80) === 0) {
    valueLen = lenByte;
  } else {
    const numOctets = lenByte & 0x7f;
    if (numOctets === 0 || numOctets > 3 || offset + 2 + numOctets > end) {
      return null;
    }
    headerLen = 2 + numOctets;
    for (let i = 0; i < numOctets; i++) {
      valueLen = (valueLen << 8) | bytes[offset + 2 + i];
    }
    if (valueLen < 128) return null;
    if (numOctets > 1 && bytes[offset + 2] === 0) return null;
  }

  const valueStart = offset + headerLen;
  const nextOffset = valueStart + valueLen;
  if (nextOffset > end) return null;
  return { tag, valueStart, valueLen, nextOffset };
}

function bytesEqualAt(
  a: Uint8Array,
  aStart: number,
  b: Uint8Array
): boolean {
  if (aStart + b.length > a.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[aStart + i] !== b[i]) return false;
  }
  return true;
}

/**
 * Strict ASN.1 DER SubjectPublicKeyInfo (SPKI) RSA validator mirroring
 * `convex/lib/dkim_shared.ts#parseRsaSpkiPublicKeyBits` 1:1.
 */
export function parseSecurityRsaSpkiPublicKeyBits(
  publicKeyBase64: string
): { readonly valid: true; readonly modulusBits: number } | { readonly valid: false } {
  if (typeof publicKeyBase64 !== "string") return { valid: false };
  const trimmed = publicKeyBase64.trim();
  if (
    !trimmed ||
    trimmed === "pending" ||
    trimmed.length < 300 ||
    trimmed.length > 4096
  ) {
    return { valid: false };
  }

  if (
    trimmed.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)
  ) {
    return { valid: false };
  }
  const padIdx = trimmed.indexOf("=");
  if (padIdx !== -1 && padIdx < trimmed.length - 2) {
    return { valid: false };
  }

  let der: Uint8Array;
  try {
    const binary = atob(trimmed);
    der = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      der[i] = binary.charCodeAt(i);
    }
  } catch {
    return { valid: false };
  }
  if (der.length < 250) return { valid: false };

  const outer = readDerTlv(der, 0, der.length);
  if (!outer || outer.tag !== 0x30 || outer.nextOffset !== der.length) {
    return { valid: false };
  }

  const algSeq = readDerTlv(der, outer.valueStart, outer.nextOffset);
  if (!algSeq || algSeq.tag !== 0x30) return { valid: false };

  if (
    algSeq.valueLen !== RSA_ENCRYPTION_OID.length + ASN1_NULL_BYTES.length ||
    !bytesEqualAt(der, algSeq.valueStart, RSA_ENCRYPTION_OID) ||
    !bytesEqualAt(
      der,
      algSeq.valueStart + RSA_ENCRYPTION_OID.length,
      ASN1_NULL_BYTES
    )
  ) {
    return { valid: false };
  }

  const bitStr = readDerTlv(der, algSeq.nextOffset, outer.nextOffset);
  if (
    !bitStr ||
    bitStr.tag !== 0x03 ||
    bitStr.nextOffset !== outer.nextOffset ||
    bitStr.valueLen < 10
  ) {
    return { valid: false };
  }
  if (der[bitStr.valueStart] !== 0x00) return { valid: false };

  const rsaSeq = readDerTlv(der, bitStr.valueStart + 1, bitStr.nextOffset);
  if (!rsaSeq || rsaSeq.tag !== 0x30 || rsaSeq.nextOffset !== bitStr.nextOffset) {
    return { valid: false };
  }

  const modInt = readDerTlv(der, rsaSeq.valueStart, rsaSeq.nextOffset);
  if (!modInt || modInt.tag !== 0x02 || modInt.valueLen < 2) {
    return { valid: false };
  }
  if ((der[modInt.valueStart] & 0x80) !== 0) return { valid: false };

  let modPos = modInt.valueStart;
  let modLen = modInt.valueLen;
  if (der[modPos] === 0x00) {
    if (modLen < 2 || (der[modPos + 1] & 0x80) === 0) return { valid: false };
    modPos += 1;
    modLen -= 1;
  }
  if (modLen <= 0 || der[modPos] === 0x00) return { valid: false };
  if ((der[modInt.nextOffset - 1] & 1) === 0) return { valid: false };

  let msbBits = 0;
  for (let b = der[modPos]; b > 0; b >>= 1) {
    msbBits += 1;
  }
  const modulusBits = (modLen - 1) * 8 + msbBits;

  const expInt = readDerTlv(der, modInt.nextOffset, rsaSeq.nextOffset);
  if (
    !expInt ||
    expInt.tag !== 0x02 ||
    expInt.nextOffset !== rsaSeq.nextOffset ||
    expInt.valueLen < 1 ||
    expInt.valueLen > 8 ||
    (der[expInt.valueStart] & 0x80) !== 0
  ) {
    return { valid: false };
  }
  let expPos = expInt.valueStart;
  let expLen = expInt.valueLen;
  if (der[expPos] === 0x00) {
    if (expLen < 2 || (der[expPos + 1] & 0x80) === 0) return { valid: false };
    expPos += 1;
    expLen -= 1;
  }
  if (expLen <= 0 || der[expPos] === 0x00) return { valid: false };
  const lastExpByte = der[expInt.nextOffset - 1];
  if ((lastExpByte & 1) === 0) return { valid: false };
  if (expLen === 1 && lastExpByte < 3) return { valid: false };

  return { valid: true, modulusBits };
}

export function isValidSecurityDkimPublicKey(
  raw: unknown,
  minBits: number = RUNTIME_DKIM_KEY_BITS
): boolean {
  if (typeof raw !== "string") return false;
  const parsed = parseSecurityRsaSpkiPublicKeyBits(raw);
  return parsed.valid && parsed.modulusBits >= minBits;
}

export function isSecurityDomainDkimVerified(domain: {
  readonly status?: string | null;
  readonly dkimStatus?: string | null;
  readonly dnsVerificationState?: string | null;
  readonly dnsVerifyPreviousState?: string | null;
  readonly dkimSelector?: string | null;
  readonly dkimPublicKey?: string | null;
}): boolean {
  const verifiedOrActiveRecheck =
    domain.dnsVerificationState === "verified" ||
    (domain.dnsVerificationState === "verifying" &&
      domain.dnsVerifyPreviousState === "verified" &&
      (domain.status === undefined || domain.status === "active"));

  return (
    domain.dkimStatus === "verified" &&
    verifiedOrActiveRecheck &&
    normalizeSecurityDkimSelector(domain.dkimSelector) !== null &&
    isValidSecurityDkimPublicKey(domain.dkimPublicKey)
  );
}

export function isSecurityDomainSendReady(domain: {
  readonly status?: string | null;
  readonly dkimStatus?: string | null;
  readonly dnsVerificationState?: string | null;
  readonly dnsVerifyPreviousState?: string | null;
  readonly dkimSelector?: string | null;
  readonly dkimPublicKey?: string | null;
}): boolean {
  return domain.status === "active" && isSecurityDomainDkimVerified(domain);
}

function truncateUtf8SafeMirror(
  str: string,
  maxBytes: number
): { value: string; truncated: boolean } {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  const len = str.length;
  let bytes = 0;
  let out = "";
  let chunkStart = 0;
  let endIdx = len;
  let truncated = false;

  for (let i = 0; i < len; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      if (bytes + 1 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 1;
    } else if (code <= 0x7ff) {
      if (bytes + 2 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < len) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          if (bytes + 4 > safeMax) {
            truncated = true;
            endIdx = i;
            break;
          }
          bytes += 4;
          i += 1;
          continue;
        }
      }
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      if (i > chunkStart) out += str.slice(chunkStart, i);
      out += "\ufffd";
      chunkStart = i + 1;
      bytes += 3;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      if (i > chunkStart) out += str.slice(chunkStart, i);
      out += "\ufffd";
      chunkStart = i + 1;
      bytes += 3;
    } else {
      if (bytes + 3 > safeMax) {
        truncated = true;
        endIdx = i;
        break;
      }
      bytes += 3;
    }
  }

  if (chunkStart === 0) {
    return {
      value: truncated ? str.slice(0, endIdx) : str,
      truncated,
    };
  }
  if (endIdx > chunkStart) {
    out += str.slice(chunkStart, endIdx);
  }
  return { value: out, truncated };
}

/**
 * Mirrors `convex/lib/dkim_shared.ts#sanitizeDnsText` 1:1 (UTF-8 byte budget reserving
 * 3 bytes for `"…"` when truncating).
 */
function sanitizeShortDnsText(raw: string, maxBytes: number): string {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  const cleaned = raw.replace(CONTROL_CHAR_RE, " ").trim();
  const full = truncateUtf8SafeMirror(cleaned, safeMax);
  if (!full.truncated) return full.value;
  if (safeMax <= 3) return full.value;
  const shortened = truncateUtf8SafeMirror(cleaned, safeMax - 3);
  return `${shortened.value}…`;
}

export interface SecurityParsedDkimTxtRecord {
  readonly version: string;
  readonly keyType: string;
  readonly publicKey: string;
  readonly hashes?: readonly string[];
  readonly services?: readonly string[];
  readonly raw: string;
}

/**
 * Mirrors `convex/lib/dkim_shared.ts#parseDkimTxtRecord` 1:1.
 */
export function parseSecurityDkimTxtRecord(
  raw: string
):
  | { readonly ok: true; readonly record: SecurityParsedDkimTxtRecord }
  | { readonly ok: false; readonly reason: string } {
  if (typeof raw !== "string") {
    return { ok: false, reason: "Invalid DKIM TXT record" };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Empty DKIM TXT record" };
  }

  const tags = new Map<string, string>();
  let firstTagName: string | null = null;
  const segments = trimmed.split(";");

  for (let i = 0; i < segments.length; i++) {
    const part = segments[i].trim();
    if (!part) {
      if (i === segments.length - 1) continue;
      return { ok: false, reason: "Malformed empty tag in DKIM TXT record" };
    }
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) {
      return {
        ok: false,
        reason: "Malformed tag=value syntax in DKIM TXT record",
      };
    }
    const name = part.slice(0, eqIdx).replace(/^[ \t]+|[ \t]+$/g, "");
    const val = part.slice(eqIdx + 1).replace(/^[ \t]+|[ \t]+$/g, "");
    if (!/^[a-z][a-z0-9_]*$/.test(name)) {
      return {
        ok: false,
        reason: `Invalid DKIM tag name "${sanitizeShortDnsText(name, 32)}" (tags must be lowercase)`,
      };
    }
    if (tags.has(name)) {
      return {
        ok: false,
        reason: `Duplicate DKIM tag "${sanitizeShortDnsText(name, 32)}" is not allowed`,
      };
    }
    if (firstTagName === null) firstTagName = name;
    tags.set(name, val);
  }

  const version = tags.get("v");
  if (firstTagName !== "v" || version !== "DKIM1") {
    return { ok: false, reason: 'DKIM TXT record must start with "v=DKIM1"' };
  }

  const keyType = tags.get("k") ?? "rsa";
  if (keyType !== "rsa") {
    return {
      ok: false,
      reason: `Unsupported DKIM key type "k=${sanitizeShortDnsText(keyType, 32)}" (expected rsa)`,
    };
  }

  let hashes: string[] | undefined;
  if (tags.has("h")) {
    hashes = (tags.get("h") ?? "")
      .split(":")
      .map((item) => item.replace(/^[ \t]+|[ \t]+$/g, ""))
      .filter(Boolean);
    if (!hashes.includes("sha256")) {
      return { ok: false, reason: 'DKIM "h=" tag must allow sha256' };
    }
  }

  let services: string[] | undefined;
  if (tags.has("s")) {
    services = (tags.get("s") ?? "")
      .split(":")
      .map((item) => item.replace(/^[ \t]+|[ \t]+$/g, ""))
      .filter(Boolean);
    if (!services.includes("*") && !services.includes("email")) {
      return {
        ok: false,
        reason: 'DKIM "s=" service tag must allow email or *',
      };
    }
  }

  if (!tags.has("p")) {
    return {
      ok: false,
      reason: 'Missing "p=" public key tag in DKIM TXT record',
    };
  }

  const publicKey = (tags.get("p") ?? "").replace(DKIM_FWS_RE, "");
  if (!publicKey) {
    return { ok: false, reason: 'DKIM key is revoked ("p=" is empty)' };
  }
  if (publicKey.toLowerCase() === "pending") {
    return {
      ok: false,
      reason: "DKIM TXT record contains placeholder p=pending",
    };
  }
  if (publicKey.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(publicKey)) {
    return {
      ok: false,
      reason: 'DKIM "p=" tag contains invalid base64 characters',
    };
  }

  return {
    ok: true,
    record: { version, keyType, publicKey, hashes, services, raw: trimmed },
  };
}

/**
 * Mirrors `convex/lib/dkim_shared.ts#evaluateDkimTxtLookup` 1:1.
 */
export function evaluateSecurityDkimTxtLookup(
  txtRecords: ReadonlyArray<ReadonlyArray<string>>,
  expectedPublicKeyBase64: string
): {
  readonly matched: boolean;
  readonly actualSummary: string;
  readonly failureReason?: string;
} {
  if (!isValidSecurityDkimPublicKey(expectedPublicKeyBase64)) {
    return {
      matched: false,
      actualSummary: "DKIM signing key not provisioned yet",
      failureReason: "DKIM signing key is not provisioned",
    };
  }

  const joined = txtRecords
    .map((parts) => parts.join("").trim())
    .filter((entry) => entry.length > 0);

  if (joined.length === 0) {
    return {
      matched: false,
      actualSummary: "Not set",
      failureReason: "DKIM TXT record not found in DNS",
    };
  }

  if (joined.length > 1) {
    return {
      matched: false,
      actualSummary: `Multiple TXT records found (${joined.length}) — keep only one DKIM TXT record at this host`,
      failureReason: "Multiple TXT records exist at the DKIM selector host",
    };
  }

  const candidate = joined[0];
  const parsed = parseSecurityDkimTxtRecord(candidate);
  if (!parsed.ok) {
    return {
      matched: false,
      actualSummary: `${parsed.reason}: ${sanitizeShortDnsText(candidate, 180)}`,
      failureReason: parsed.reason,
    };
  }

  if (parsed.record.publicKey !== expectedPublicKeyBase64.trim()) {
    return {
      matched: false,
      actualSummary:
        "DKIM TXT record found, but public key does not match the generated key for this domain",
      failureReason: "DKIM public key in DNS does not match the generated key",
    };
  }

  return {
    matched: true,
    actualSummary: sanitizeShortDnsText(candidate, 512),
  };
}

/**
 * Quoted-string-safe RFC 5322 `From` domain extraction mirroring
 * `convex/lib/dkim_node.ts#extractFromHeaderDomain` 1:1 (RFC 1035 domain regex, <= 253 chars).
 */
export function extractSecurityFromHeaderDomain(
  fromHeader: string
): string | null {
  if (typeof fromHeader !== "string") return null;
  const unfolded = fromHeader.replace(/\r?\n[ \t]+/g, " ");
  if (BARE_CRLF_RE.test(unfolded)) return null;
  const cleaned = unfolded.replace(/^[ \t]+|[ \t]+$/g, "");
  if (!cleaned) return null;

  let inQuotes = false;
  let escaped = false;
  let openAngle = -1;
  let closeAngle = -1;
  let openCount = 0;
  let closeCount = 0;
  let unquotedAtBeforeAngle = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (ch === "," || ch === ";" || ch === ":") return null;
      if (ch === "<") {
        openCount += 1;
        openAngle = i;
      } else if (ch === ">") {
        closeCount += 1;
        closeAngle = i;
      } else if (ch === "@" && openCount === 0) {
        unquotedAtBeforeAngle = true;
      }
    }
  }

  if (inQuotes || openCount > 1 || closeCount > 1 || openCount !== closeCount) {
    return null;
  }

  let addrSpec: string;
  if (openCount === 1) {
    if (unquotedAtBeforeAngle || closeAngle <= openAngle) return null;
    if (
      cleaned.slice(closeAngle + 1).replace(/^[ \t]+|[ \t]+$/g, "").length > 0
    ) {
      return null;
    }
    addrSpec = cleaned
      .slice(openAngle + 1, closeAngle)
      .replace(/^[ \t]+|[ \t]+$/g, "")
      .toLowerCase();
  } else {
    addrSpec = cleaned.toLowerCase();
  }

  const atIdx = addrSpec.lastIndexOf("@");
  if (atIdx <= 0 || atIdx >= addrSpec.length - 1) return null;
  if (addrSpec.indexOf("@") !== atIdx) return null;
  const local = addrSpec.slice(0, atIdx);
  const domain = addrSpec.slice(atIdx + 1);
  if (
    !local ||
    local.length > 64 ||
    !/^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]+$/.test(local) ||
    !RFC1035_DOMAIN_RE.test(domain)
  ) {
    return null;
  }
  return domain;
}

export function isSecurityDomainAligned(
  fromDomain: string,
  signingDomain: string
): boolean {
  const fromNorm = fromDomain.trim().toLowerCase();
  const signNorm = signingDomain.trim().toLowerCase();
  if (!RFC1035_DOMAIN_RE.test(fromNorm) || !RFC1035_DOMAIN_RE.test(signNorm)) {
    return false;
  }
  return fromNorm === signNorm || fromNorm.endsWith(`.${signNorm}`);
}

/* -------------------------------------------------------------------------- */
/*  3. Clerk Auth, RBAC, Invitations & Pro Gate Mirrors                       */
/* -------------------------------------------------------------------------- */

export type SecurityMailboxRole = "owner" | "member" | "readonly";

const ROLE_RANK: Readonly<Record<SecurityMailboxRole, number>> = Object.freeze({
  readonly: 1,
  member: 2,
  owner: 3,
});

export function normalizeSecurityClerkIssuerDomain(
  raw: string | undefined
): string {
  return (raw ?? "").trim().replace(/\/+$/, "");
}

export function resolveSecurityClerkIssuerDomain(
  getPrimary: () => string | undefined,
  getFallback: () => string | undefined
): string {
  try {
    const primary = normalizeSecurityClerkIssuerDomain(getPrimary());
    if (primary) return primary;
  } catch {
    // ignore primary getter errors
  }
  try {
    return normalizeSecurityClerkIssuerDomain(getFallback());
  } catch {
    return "";
  }
}

/**
 * Mirrors `convex/lib/auth.ts#getVerifiedIdentityEmail` 1:1.
 */
export function getSecurityVerifiedIdentityEmail(identity: {
  readonly email?: unknown;
  readonly emailVerified?: unknown;
}): string | null {
  if (
    typeof identity.email !== "string" ||
    identity.email.trim().length === 0 ||
    identity.emailVerified === false
  ) {
    return null;
  }
  return identity.email.trim().toLowerCase();
}

/**
 * Mirrors `convex/lib/auth.ts#resolveMailboxAccess` role precedence 1:1
 * (implicit domain owner precedence + bounded `.take(10)` highest role).
 */
export function resolveSecurityMailboxRole(params: {
  readonly isDomainOwner: boolean;
  readonly explicitRoles?: readonly SecurityMailboxRole[];
  readonly requiredRole?: SecurityMailboxRole;
}): { readonly allowed: boolean; readonly effectiveRole: SecurityMailboxRole | null } {
  const checkSufficient = (
    actual: SecurityMailboxRole,
    required?: SecurityMailboxRole
  ): boolean => {
    if (!required || required === "readonly") return true;
    if (required === "owner") return actual === "owner";
    return actual === "owner" || actual === "member";
  };

  if (params.isDomainOwner) {
    return {
      allowed: checkSufficient("owner", params.requiredRole),
      effectiveRole: "owner",
    };
  }

  const rows = (params.explicitRoles ?? []).slice(0, 10);
  if (rows.length === 0) {
    return { allowed: false, effectiveRole: null };
  }

  let effectiveRole: SecurityMailboxRole | null = null;
  for (const role of rows) {
    if (!effectiveRole || ROLE_RANK[role] > ROLE_RANK[effectiveRole]) {
      effectiveRole = role;
    }
  }
  if (!effectiveRole) {
    return { allowed: false, effectiveRole: null };
  }

  return {
    allowed: checkSufficient(effectiveRole, params.requiredRole),
    effectiveRole,
  };
}

export interface SecurityProGatePayload {
  readonly userId: string;
  readonly mailboxId: string;
  readonly action: SecurityProGateAction;
  readonly targetId: string;
}

export function buildSecurityBulkLabelTargetId(
  labelId: string,
  messageIds: readonly string[]
): string {
  const cleanLabelId = labelId.trim();
  const uniqueSortedIds = Array.from(
    new Set(messageIds.map((id) => String(id).trim()))
  ).sort();
  return JSON.stringify([cleanLabelId, uniqueSortedIds]);
}

export function buildSecurityDomainTestEmailTargetId(
  domainId: string,
  recipientEmail: string
): string {
  return JSON.stringify([domainId.trim(), recipientEmail.trim().toLowerCase()]);
}

function deriveSecurityProGateSubkeyBytes(rawSecret: string): Uint8Array {
  return hmacSha256BytesSync(
    utf8Encoder.encode(rawSecret),
    utf8Encoder.encode(RUNTIME_PRO_GATE_DOMAIN_LABEL)
  );
}

function buildCanonicalProGateBodySync(payload: SecurityProGatePayload): string {
  const targetDigest = sha256HexSync(payload.targetId.trim());
  return JSON.stringify({
    userId: payload.userId.trim(),
    mailboxId: payload.mailboxId.trim(),
    action: payload.action,
    targetDigest,
  });
}

/**
 * Mirrors `convex/lib/pro_gate.ts#signProGateToken` 1:1 synchronously.
 */
export function signSecurityProGateTokenSync(params: {
  readonly secret: string;
  readonly payload: SecurityProGatePayload;
  readonly nowMs?: number;
  readonly ttlMs?: number;
}): string {
  const cleanSecret = params.secret.trim();
  if (!cleanSecret) {
    throw new Error("Pro gate signing secret is not configured");
  }
  const now = params.nowMs ?? SECURITY_FIXTURE_NOW_MS;
  const safeTtl = Math.max(
    1000,
    Math.min(
      params.ttlMs ?? RUNTIME_PRO_GATE_TOKEN_TTL_MS,
      RUNTIME_PRO_GATE_TOKEN_TTL_MS
    )
  );
  const expMs = Math.floor(now + safeTtl);

  const canonicalBody = buildCanonicalProGateBodySync(params.payload);
  const signingInput = `${RUNTIME_PRO_GATE_VERSION}.${expMs}.${canonicalBody}`;
  const subkey = deriveSecurityProGateSubkeyBytes(cleanSecret);
  const mac = hmacSha256BytesSync(subkey, utf8Encoder.encode(signingInput));
  return `${RUNTIME_PRO_GATE_VERSION}.${expMs}.${bytesToBase64(mac)}`;
}

/**
 * Mirrors `convex/lib/pro_gate.ts#verifyProGateToken` 1:1 synchronously.
 */
export function verifySecurityProGateTokenSync(params: {
  readonly secret: string | null | undefined;
  readonly token: string;
  readonly payload: SecurityProGatePayload;
  readonly nowMs?: number;
}): { readonly ok: true } | { readonly ok: false; readonly reason: string } {
  const cleanSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";
  if (!cleanSecret) {
    return { ok: false, reason: "Pro feature verification unavailable" };
  }

  const raw = typeof params.token === "string" ? params.token.trim() : "";
  if (!raw || raw.length > 512) {
    return { ok: false, reason: "Invalid Pro authorization token" };
  }

  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { ok: false, reason: "Malformed Pro authorization token" };
  }
  const [version, expStr, providedSig] = parts;
  if (
    version !== RUNTIME_PRO_GATE_VERSION ||
    !/^\d{10,16}$/.test(expStr) ||
    !providedSig ||
    providedSig.length > 128
  ) {
    return { ok: false, reason: "Malformed Pro authorization token" };
  }

  const expMs = Number.parseInt(expStr, 10);
  const now = params.nowMs ?? SECURITY_FIXTURE_NOW_MS;
  if (!Number.isSafeInteger(expMs)) {
    return { ok: false, reason: "Invalid Pro authorization expiry" };
  }
  if (expMs < now) {
    return { ok: false, reason: "Pro authorization token expired" };
  }
  if (
    expMs >
    now + RUNTIME_PRO_GATE_TOKEN_TTL_MS + RUNTIME_PRO_GATE_CLOCK_SKEW_MS
  ) {
    return { ok: false, reason: "Pro authorization expiry out of bounds" };
  }

  const canonicalBody = buildCanonicalProGateBodySync(params.payload);
  const signingInput = `${RUNTIME_PRO_GATE_VERSION}.${expMs}.${canonicalBody}`;
  const subkey = deriveSecurityProGateSubkeyBytes(cleanSecret);
  const mac = hmacSha256BytesSync(subkey, utf8Encoder.encode(signingInput));
  const expectedSig = bytesToBase64(mac);

  if (!constantTimeEqualSecurity(providedSig, expectedSig)) {
    return { ok: false, reason: "Pro authorization token mismatch" };
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/*  4. Public Domain, Attachment Policy, Active Content & SSRF Mirrors        */
/* -------------------------------------------------------------------------- */

const RESERVED_PUBLIC_TLDS: ReadonlySet<string> = new Set([
  "localhost",
  "localdomain",
  "local",
  "internal",
  "corp",
  "intranet",
  "private",
  "arpa",
  "lan",
  "home",
  "invalid",
  "test",
  "example",
]);

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CONTROL_SINGLE_RE = /[\u0000-\u001f\u007f]/;
const BIDI_CONTROL_RE = /[\u202a-\u202e\u2066-\u2069\u200e\u200f]/g;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;

/**
 * Mirrors `convex/lib/domains.ts#isValidPublicDomainName` 1:1
 * (strictly separate from `RFC1035_DOMAIN_RE`: enforces <=220 chars and blocks 13 reserved TLDs).
 */
export function isValidSecurityPublicDomainName(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const domain = raw.trim().toLowerCase();
  if (!domain || domain.length > RUNTIME_MAX_DOMAIN_NAME_LEN) return false;
  if (CONTROL_SINGLE_RE.test(domain) || /\s/.test(domain)) return false;
  if (IPV4_RE.test(domain) || domain.includes(":")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld) || RESERVED_PUBLIC_TLDS.has(tld)) return false;

  return labels.every((label) => DOMAIN_LABEL_RE.test(label));
}

export const SECURITY_BLOCKED_ATTACHMENT_EXTENSIONS: ReadonlySet<string> =
  new Set([
    "exe",
    "dll",
    "bat",
    "cmd",
    "com",
    "msi",
    "msp",
    "scr",
    "pif",
    "vbs",
    "vbe",
    "js",
    "jse",
    "mjs",
    "cjs",
    "wsf",
    "wsh",
    "ps1",
    "psm1",
    "psd1",
    "sh",
    "bash",
    "zsh",
    "csh",
    "ksh",
    "app",
    "dmg",
    "pkg",
    "deb",
    "rpm",
    "jar",
    "war",
    "ear",
    "hta",
    "cpl",
    "reg",
    "lnk",
    "iso",
    "img",
    "html",
    "htm",
    "xhtml",
    "shtml",
    "mhtml",
    "svg",
    "svgz",
    "swf",
    "xml",
    "xsl",
    "xslt",
    "php",
    "phtml",
    "asp",
    "aspx",
    "jsp",
    "py",
    "rb",
    "pl",
  ]);

export const SECURITY_ALLOWED_ATTACHMENT_MIME_TYPES: ReadonlySet<string> =
  new Set([
    "application/pdf",
    "text/plain",
    "text/csv",
    "text/markdown",
    "text/calendar",
    "application/rtf",
    "text/rtf",
    "application/json",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.oasis.opendocument.spreadsheet",
    "application/vnd.oasis.opendocument.presentation",
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/bmp",
    "image/avif",
    "application/zip",
    "application/x-zip-compressed",
    "application/gzip",
    "application/x-gzip",
    "audio/mpeg",
    "audio/mp4",
    "audio/wav",
    "audio/ogg",
    "video/mp4",
    "video/webm",
  ]);

export const SECURITY_EXTENSION_TO_SAFE_MIME: Readonly<Record<string, string>> =
  Object.freeze({
    pdf: "application/pdf",
    txt: "text/plain",
    csv: "text/csv",
    md: "text/markdown",
    markdown: "text/markdown",
    ics: "text/calendar",
    rtf: "application/rtf",
    json: "application/json",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ppt: "application/vnd.ms-powerpoint",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    odt: "application/vnd.oasis.opendocument.text",
    ods: "application/vnd.oasis.opendocument.spreadsheet",
    odp: "application/vnd.oasis.opendocument.presentation",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    avif: "image/avif",
    zip: "application/zip",
    gz: "application/gzip",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
    mp4: "video/mp4",
    webm: "video/webm",
  });

const BLOCKED_SSRF_HOSTS: ReadonlySet<string> = new Set([
  "metadata.goog",
  "metadata.google.internal",
  "metadata.azure.com",
  "instance-data.ec2.internal",
]);

export function clampSecuritySingleAttachmentMax(
  domainMaxBytes?: number | null
): number {
  if (
    typeof domainMaxBytes === "number" &&
    Number.isFinite(domainMaxBytes) &&
    domainMaxBytes >= 1
  ) {
    return Math.min(
      RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES,
      Math.floor(domainMaxBytes)
    );
  }
  return RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES;
}

export function extractSecurityNormalizedExtension(filename: string): string {
  const stripped = filename.replace(/[\s.]+$/, "");
  const lastDot = stripped.lastIndexOf(".");
  if (lastDot <= 0 || lastDot >= stripped.length - 1) return "";
  return stripped.slice(lastDot + 1).toLowerCase();
}

export function sanitizeSecurityAttachmentFilename(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const noBidi = raw.replace(BIDI_CONTROL_RE, "");
  const trimmed = noBidi.trim();
  if (
    !trimmed ||
    trimmed.length > RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS ||
    UNSAFE_FILENAME_RE.test(trimmed) ||
    trimmed === "." ||
    trimmed === ".."
  ) {
    return null;
  }
  return trimmed;
}

export type SecurityAttachmentPolicyResult =
  | {
      readonly ok: true;
      readonly filename: string;
      readonly contentType: string;
      readonly size: number;
    }
  | {
      readonly ok: false;
      readonly code:
        | "invalid_filename"
        | "empty_file"
        | "exceeds_size_limit"
        | "disallowed_type";
      readonly error: string;
    };

/**
 * Mirrors `convex/lib/attachments.ts#validateAttachmentPolicy` 1:1.
 */
export function validateSecurityAttachmentPolicy(input: {
  readonly filename: string;
  readonly contentType?: string | null;
  readonly storageContentType?: string | null;
  readonly size: number;
  readonly maxSingleBytes?: number;
  readonly allowZeroBytes?: boolean;
}): SecurityAttachmentPolicyResult {
  const filename = sanitizeSecurityAttachmentFilename(input.filename);
  if (!filename) {
    return {
      ok: false,
      code: "invalid_filename",
      error: "Invalid attachment filename",
    };
  }

  if (
    typeof input.size !== "number" ||
    !Number.isFinite(input.size) ||
    !Number.isInteger(input.size) ||
    input.size < 0
  ) {
    return { ok: false, code: "empty_file", error: "Invalid attachment size" };
  }

  if (!input.allowZeroBytes && input.size <= 0) {
    return {
      ok: false,
      code: "empty_file",
      error: "Empty attachments are not allowed",
    };
  }

  const maxSingle = clampSecuritySingleAttachmentMax(input.maxSingleBytes);
  if (input.size > maxSingle) {
    const mb = (maxSingle / (1024 * 1024)).toFixed(
      maxSingle % (1024 * 1024) === 0 ? 0 : 1
    );
    return {
      ok: false,
      code: "exceeds_size_limit",
      error: `Attachment exceeds ${mb} MB per-file limit`,
    };
  }

  const ext = extractSecurityNormalizedExtension(filename);
  if (ext && SECURITY_BLOCKED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      code: "disallowed_type",
      error: `File type .${ext} is not allowed for security reasons`,
    };
  }

  const parseMime = (raw: string | null | undefined): string | null => {
    if (typeof raw !== "string") return "";
    if (CONTROL_SINGLE_RE.test(raw)) return null;
    const base = raw.split(";")[0].trim().toLowerCase();
    if (!base) return "";
    if (!MIME_TYPE_RE.test(base)) return null;
    return base;
  };

  const declaredMime = parseMime(input.contentType);
  const storageMime = parseMime(input.storageContentType);
  if (declaredMime === null || storageMime === null) {
    return {
      ok: false,
      code: "disallowed_type",
      error: "Invalid attachment contentType",
    };
  }

  for (const candidate of [declaredMime, storageMime]) {
    if (
      candidate &&
      candidate !== "application/octet-stream" &&
      !SECURITY_ALLOWED_ATTACHMENT_MIME_TYPES.has(candidate)
    ) {
      return {
        ok: false,
        code: "disallowed_type",
        error: `Attachment content type "${candidate}" is not allowed`,
      };
    }
  }

  let canonicalMime =
    (declaredMime && declaredMime !== "application/octet-stream"
      ? declaredMime
      : storageMime && storageMime !== "application/octet-stream"
        ? storageMime
        : "") || "";

  if (!canonicalMime) {
    if (
      ext &&
      Object.prototype.hasOwnProperty.call(SECURITY_EXTENSION_TO_SAFE_MIME, ext)
    ) {
      canonicalMime = SECURITY_EXTENSION_TO_SAFE_MIME[ext];
    } else {
      return {
        ok: false,
        code: "disallowed_type",
        error: "Unsupported attachment file type",
      };
    }
  }

  if (!SECURITY_ALLOWED_ATTACHMENT_MIME_TYPES.has(canonicalMime)) {
    return {
      ok: false,
      code: "disallowed_type",
      error: `Attachment content type "${canonicalMime}" is not allowed`,
    };
  }

  return { ok: true, filename, contentType: canonicalMime, size: input.size };
}

const latin1Decoder = new TextDecoder("latin1");

/**
 * Mirrors `convex/lib/attachments.ts#hasDisallowedActiveContentSignature` 1:1.
 */
export function hasSecurityActiveContentSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength === 0) return false;
  if (bytes.byteLength >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a) {
    return true;
  }
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x46
  ) {
    return true;
  }
  if (bytes.byteLength >= 4) {
    const b0 = bytes[0];
    const b1 = bytes[1];
    const b2 = bytes[2];
    const b3 = bytes[3];
    const isMachO =
      (b0 === 0xcf && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xce && b1 === 0xfa && b2 === 0xed && b3 === 0xfe) ||
      (b0 === 0xfe &&
        b1 === 0xed &&
        b2 === 0xfa &&
        (b3 === 0xcf || b3 === 0xce)) ||
      (b0 === 0xca && b1 === 0xfe && b2 === 0xba && b3 === 0xbe);
    if (isMachO) return true;
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0x23 && bytes[1] === 0x21) {
    return true;
  }

  const probeSlice = bytes.subarray(0, Math.min(bytes.byteLength, 512));
  const head = latin1Decoder
    .decode(probeSlice)
    .replace(/^\u00ef\u00bb\u00bf/, "")
    .trimStart()
    .toLowerCase();

  if (
    head.startsWith("<!doctype html") ||
    head.startsWith("<html") ||
    head.startsWith("<svg") ||
    head.startsWith("<script") ||
    (head.startsWith("<?xml") &&
      (head.includes("<svg") ||
        head.includes("<html") ||
        head.includes("<script")))
  ) {
    return true;
  }

  return false;
}

/**
 * Mirrors `convex/lib/attachments.ts#isSafeAttachmentFetchUrl` 1:1
 * (HTTPS-443 only, no userinfo, rejects cloud metadata hosts, `.nip.io`/`.sslip.io`/`.xip.io`
 * subdomains, IP literals, single-label hosts, and reserved TLDs).
 */
export function isSafeSecurityAttachmentFetchUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 4096 || CONTROL_SINGLE_RE.test(trimmed)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port !== "" && parsed.port !== "443") return false;

  const host = parsed.hostname.replace(/\.+$/, "").toLowerCase();
  if (!host || BLOCKED_SSRF_HOSTS.has(host)) return false;
  if (
    host.endsWith(".nip.io") ||
    host.endsWith(".sslip.io") ||
    host.endsWith(".xip.io")
  ) {
    return false;
  }

  return isValidSecurityPublicDomainName(host);
}

/**
 * Mirrors `convex/lib/attachments.ts#buildAttachmentContentDisposition` 1:1.
 */
export function buildSecurityAttachmentContentDisposition(
  rawFilename: string
): string {
  const cleaned =
    (typeof rawFilename === "string" ? rawFilename : "attachment")
      .replace(BIDI_CONTROL_RE, "")
      .replace(/[\u0000-\u001f\u007f"\\/;]/g, "_")
      .trim()
      .slice(0, RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS) || "attachment";

  const asciiFallback =
    cleaned
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\/;]/g, "_")
      .trim() || "attachment";

  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

/**
 * Mirrors `convex/lib/attachments.ts#buildHardenedAttachmentDownloadHeaders` 1:1.
 */
export function buildSecurityHardenedDownloadHeaders(params: {
  readonly filename: string;
  readonly contentType: string;
  readonly contentLength?: number;
  readonly includeVary?: boolean;
}): Record<string, string> {
  const baseMime =
    typeof params.contentType === "string" &&
    !CONTROL_SINGLE_RE.test(params.contentType)
      ? params.contentType.split(";")[0].trim().toLowerCase()
      : "";
  const safeContentType = SECURITY_ALLOWED_ATTACHMENT_MIME_TYPES.has(baseMime)
    ? baseMime
    : "application/octet-stream";

  const headers: Record<string, string> = {
    "Content-Type": safeContentType,
    "Content-Disposition": buildSecurityAttachmentContentDisposition(
      params.filename
    ),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
  };

  if (
    typeof params.contentLength === "number" &&
    Number.isFinite(params.contentLength) &&
    params.contentLength >= 0
  ) {
    headers["Content-Length"] = String(Math.floor(params.contentLength));
  }

  if (params.includeVary) {
    headers.Vary = "Cookie, Authorization";
  }

  return headers;
}

/* -------------------------------------------------------------------------- */
/*  Deterministic Synthetic RFC-2606 2048-Bit SPKI DER & Envelope Fixtures    */
/* -------------------------------------------------------------------------- */

function buildSyntheticRsa2048SpkiBase64(seedByte: number): string {
  // Deterministic ASN.1 DER SPKI: 256-byte odd positive modulus (MSB >= 0x80 => leading 0x00) + e=65537.
  const modulus = new Uint8Array(257);
  modulus[0] = 0x00;
  modulus[1] = 0x81 | (seedByte & 0x3f);
  for (let i = 2; i < 256; i++) {
    modulus[i] = (seedByte + i * 7) & 0xff;
  }
  modulus[256] = 0x01; // RSA modulus must be odd

  const expBytes = new Uint8Array([0x02, 0x03, 0x01, 0x00, 0x01]); // INTEGER 65537
  // INTEGER modulus: 0x02 0x82 0x01 0x01 (257 bytes)
  const modTlv = new Uint8Array(4 + modulus.length);
  modTlv[0] = 0x02;
  modTlv[1] = 0x82;
  modTlv[2] = 0x01;
  modTlv[3] = 0x01;
  modTlv.set(modulus, 4);

  const rsaSeqBodyLen = modTlv.length + expBytes.length; // 266
  const rsaSeq = new Uint8Array(4 + rsaSeqBodyLen);
  rsaSeq[0] = 0x30;
  rsaSeq[1] = 0x82;
  rsaSeq[2] = (rsaSeqBodyLen >> 8) & 0xff;
  rsaSeq[3] = rsaSeqBodyLen & 0xff;
  rsaSeq.set(modTlv, 4);
  rsaSeq.set(expBytes, 4 + modTlv.length);

  // BIT STRING: 0x03 0x82 <len> 0x00 <rsaSeq>
  const bitStrBodyLen = 1 + rsaSeq.length; // 271
  const bitStr = new Uint8Array(4 + bitStrBodyLen);
  bitStr[0] = 0x03;
  bitStr[1] = 0x82;
  bitStr[2] = (bitStrBodyLen >> 8) & 0xff;
  bitStr[3] = bitStrBodyLen & 0xff;
  bitStr[4] = 0x00;
  bitStr.set(rsaSeq, 5);

  // AlgorithmIdentifier SEQUENCE { rsaEncryption OID, NULL } (15 bytes)
  const algSeq = new Uint8Array([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01,
    0x01, 0x05, 0x00,
  ]);

  const outerBodyLen = algSeq.length + bitStr.length; // 290
  const outer = new Uint8Array(4 + outerBodyLen);
  outer[0] = 0x30;
  outer[1] = 0x82;
  outer[2] = (outerBodyLen >> 8) & 0xff;
  outer[3] = outerBodyLen & 0xff;
  outer.set(algSeq, 4);
  outer.set(bitStr, 4 + algSeq.length);

  return bytesToBase64(outer);
}

function buildSyntheticDkimEnvelope(seedByte: number): string {
  const mk = (len: number, offset: number): string => {
    const buf = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      buf[i] = (seedByte + offset + i * 11) & 0xff;
    }
    return bytesToBase64(buf);
  };
  return [
    RUNTIME_DKIM_ENVELOPE_VERSION,
    mk(RUNTIME_DKIM_SALT_BYTES, 1),
    mk(RUNTIME_DKIM_IV_BYTES, 19),
    mk(RUNTIME_DKIM_AUTH_TAG_BYTES, 37),
    mk(32, 61),
  ].join(":");
}

const SYNTHETIC_SPKI_EXAMPLE = buildSyntheticRsa2048SpkiBase64(0x13);
const SYNTHETIC_SPKI_OPS = buildSyntheticRsa2048SpkiBase64(0x29);
const SYNTHETIC_ENV_EXAMPLE = buildSyntheticDkimEnvelope(0x13);
const SYNTHETIC_ENV_OPS = buildSyntheticDkimEnvelope(0x29);

function getDeterministicDemoWebhookSecretBase64(): string {
  return bytesToBase64(utf8Encoder.encode(SECURITY_DEMO_KEY_SEED));
}

/* -------------------------------------------------------------------------- */
/*  Interactive 90-State Inspector Allowlists & Evaluation Engine             */
/* -------------------------------------------------------------------------- */

export const SECURITY_SCENARIO_IDS = Object.freeze([
  "clean-verified",
  "svix-replay",
  "dkim-fault",
  "tenant-probe",
  "attachment-ssrf",
] as const);

export type SecurityScenarioId = (typeof SECURITY_SCENARIO_IDS)[number];

export const SECURITY_DOMAIN_IDS = Object.freeze([
  "example.com",
  "ops.example.com",
] as const);

export type SecurityDomainId = (typeof SECURITY_DOMAIN_IDS)[number];

export const SECURITY_ROLE_IDS = Object.freeze([
  "owner",
  "member",
  "readonly",
] as const);

export type SecurityRoleId = (typeof SECURITY_ROLE_IDS)[number];

export const SECURITY_POSTURE_IDS = Object.freeze([
  "primary-active",
  "rollover-recheck",
  "secret-missing",
] as const);

export type SecurityPostureId = (typeof SECURITY_POSTURE_IDS)[number];

export type SecurityTraceTone = "ok" | "info" | "warning" | "danger";

export interface SecurityScenarioDefinition {
  readonly id: SecurityScenarioId;
  readonly shortLabel: string;
  readonly tabSublabel: string;
  readonly title: string;
  readonly eventType: string;
  readonly svixId: string;
  readonly timestampOffsetSec: number;
  readonly simulatedBodyBytes: number;
  readonly attachmentFilename: string;
  readonly attachmentMime: string;
  readonly attachmentBytes: number;
  readonly fetchUrl: string;
}

export const SECURITY_SCENARIOS: readonly SecurityScenarioDefinition[] =
  Object.freeze([
    Object.freeze({
      id: "clean-verified" as const,
      shortLabel: "Clean Verified",
      tabSublabel: "200 · All gates ok",
      title: "Verified Webhook, DKIM Vault & Hardened PDF Stream",
      eventType: "email.received",
      svixId: "msg_rfc2606_clean_01",
      timestampOffsetSec: -12,
      simulatedBodyBytes: 1840,
      attachmentFilename: "invoice-q4.pdf",
      attachmentMime: "application/pdf",
      attachmentBytes: 1_240_000,
      fetchUrl: "https://files.example.com/inbound/invoice-q4.pdf",
    }),
    Object.freeze({
      id: "svix-replay" as const,
      shortLabel: "Svix Replay",
      tabSublabel: "+360s · 512 KiB",
      title: "Svix Timestamp Replay Window & Payload Bound Enforcement",
      eventType: "email.received",
      svixId: "msg_rfc2606_replay_02",
      timestampOffsetSec: -360,
      simulatedBodyBytes: 614_400,
      attachmentFilename: "statement.pdf",
      attachmentMime: "application/pdf",
      attachmentBytes: 820_000,
      fetchUrl: "https://files.example.com/inbound/statement.pdf",
    }),
    Object.freeze({
      id: "dkim-fault" as const,
      shortLabel: "DKIM / DNS Fault",
      tabSublabel: "AAD · Multi-TXT",
      title: "DKIM Envelope AAD Mismatch, Multi-TXT & From Spoof Guard",
      eventType: "email.sent",
      svixId: "msg_rfc2606_dkim_03",
      timestampOffsetSec: -18,
      simulatedBodyBytes: 1420,
      attachmentFilename: "audit-report.txt",
      attachmentMime: "text/plain",
      attachmentBytes: 18_400,
      fetchUrl: "https://files.example.com/inbound/audit-report.txt",
    }),
    Object.freeze({
      id: "tenant-probe" as const,
      shortLabel: "Cross-Tenant",
      tabSublabel: "Oracle · Unverified",
      title: "Tenant Domain Ownership, Unverified JWT & Invite Isolation",
      eventType: "email.delivered",
      svixId: "msg_rfc2606_rbac_04",
      timestampOffsetSec: -24,
      simulatedBodyBytes: 1620,
      attachmentFilename: "contract.pdf",
      attachmentMime: "application/pdf",
      attachmentBytes: 940_000,
      fetchUrl: "https://files.example.com/inbound/contract.pdf",
    }),
    Object.freeze({
      id: "attachment-ssrf" as const,
      shortLabel: "Attach & SSRF",
      tabSublabel: "SVG/PE · Metadata",
      title: "Disguised Active Payload, Blocked Extension & SSRF Guard",
      eventType: "email.received",
      svixId: "msg_rfc2606_ssrf_05",
      timestampOffsetSec: -15,
      simulatedBodyBytes: 2150,
      attachmentFilename: "invoice.exe.",
      attachmentMime: "image/svg+xml",
      attachmentBytes: 420_000,
      fetchUrl: "https://metadata.google.internal/computeMetadata/v1/",
    }),
  ]);

export interface SecurityDomainOption {
  readonly id: SecurityDomainId;
  readonly label: string;
  readonly sublabel: string;
  readonly domainId: string;
  readonly selector: string;
  readonly mailboxName: string;
  readonly spkiBase64: string;
  readonly envelope: string;
}

export const SECURITY_DOMAIN_OPTIONS: readonly SecurityDomainOption[] =
  Object.freeze([
    Object.freeze({
      id: "example.com" as const,
      label: "example.com",
      sublabel: "Root tenant",
      domainId: "dom_example_01",
      selector: "hm202612a1b2c3d4",
      mailboxName: "security",
      spkiBase64: SYNTHETIC_SPKI_EXAMPLE,
      envelope: SYNTHETIC_ENV_EXAMPLE,
    }),
    Object.freeze({
      id: "ops.example.com" as const,
      label: "ops.example.com",
      sublabel: "Subdomain tenant",
      domainId: "dom_ops_02",
      selector: "hm202612e5f6a7b8",
      mailboxName: "ops",
      spkiBase64: SYNTHETIC_SPKI_OPS,
      envelope: SYNTHETIC_ENV_OPS,
    }),
  ]);

export interface SecurityRoleOption {
  readonly id: SecurityRoleId;
  readonly label: string;
  readonly sublabel: string;
}

export const SECURITY_ROLE_OPTIONS: readonly SecurityRoleOption[] =
  Object.freeze([
    Object.freeze({
      id: "owner" as const,
      label: "Owner",
      sublabel: "Domain owner JWT",
    }),
    Object.freeze({
      id: "member" as const,
      label: "Member",
      sublabel: "Mailbox write role",
    }),
    Object.freeze({
      id: "readonly" as const,
      label: "Readonly",
      sublabel: "Read / unverified",
    }),
  ]);

export interface SecurityPostureOption {
  readonly id: SecurityPostureId;
  readonly label: string;
  readonly sublabel: string;
}

export const SECURITY_POSTURE_OPTIONS: readonly SecurityPostureOption[] =
  Object.freeze([
    Object.freeze({
      id: "primary-active" as const,
      label: "Primary Active",
      sublabel: "Key + DNS verified",
    }),
    Object.freeze({
      id: "rollover-recheck" as const,
      label: "Key Rollover",
      sublabel: "Prev key + recheck",
    }),
    Object.freeze({
      id: "secret-missing" as const,
      label: "Secret Missing",
      sublabel: "Fail-closed 503",
    }),
  ]);

export interface SecurityInspectionSelection {
  readonly scenarioId: SecurityScenarioId;
  readonly domainId: SecurityDomainId;
  readonly roleId: SecurityRoleId;
  readonly postureId: SecurityPostureId;
}

export const DEFAULT_SECURITY_SELECTION: SecurityInspectionSelection =
  Object.freeze({
    scenarioId: "clean-verified" as const,
    domainId: "example.com" as const,
    roleId: "owner" as const,
    postureId: "primary-active" as const,
  });

const SCENARIO_MAP: ReadonlyMap<string, SecurityScenarioDefinition> = new Map(
  SECURITY_SCENARIOS.map((item) => [item.id, item])
);
const DOMAIN_MAP: ReadonlyMap<string, SecurityDomainOption> = new Map(
  SECURITY_DOMAIN_OPTIONS.map((item) => [item.id, item])
);
const ROLE_SET: ReadonlySet<string> = new Set(SECURITY_ROLE_IDS);
const POSTURE_SET: ReadonlySet<string> = new Set(SECURITY_POSTURE_IDS);

export function getSecurityScenario(
  raw: unknown
): SecurityScenarioDefinition | undefined {
  return typeof raw === "string" ? SCENARIO_MAP.get(raw) : undefined;
}

export function getSecurityDomainOption(
  raw: unknown
): SecurityDomainOption | undefined {
  return typeof raw === "string" ? DOMAIN_MAP.get(raw) : undefined;
}

export function normalizeSecurityScenarioId(raw: unknown): SecurityScenarioId {
  return typeof raw === "string" && SCENARIO_MAP.has(raw)
    ? (raw as SecurityScenarioId)
    : DEFAULT_SECURITY_SELECTION.scenarioId;
}

export function normalizeSecurityDomainId(raw: unknown): SecurityDomainId {
  return typeof raw === "string" && DOMAIN_MAP.has(raw)
    ? (raw as SecurityDomainId)
    : DEFAULT_SECURITY_SELECTION.domainId;
}

export function normalizeSecurityRoleId(raw: unknown): SecurityRoleId {
  return typeof raw === "string" && ROLE_SET.has(raw)
    ? (raw as SecurityRoleId)
    : DEFAULT_SECURITY_SELECTION.roleId;
}

export function normalizeSecurityPostureId(raw: unknown): SecurityPostureId {
  return typeof raw === "string" && POSTURE_SET.has(raw)
    ? (raw as SecurityPostureId)
    : DEFAULT_SECURITY_SELECTION.postureId;
}

function hasOwnSecurityProp(
  obj: Record<string, unknown>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Prototype-safe, fail-closed selection normalizer shared across all security
 * inspector builders (`evaluateSecurityInspection`, `formatSecurityTraceOutput`,
 * `buildSecurityInspectorShareUrl`, and `formatSecurityInspectionMarkdown`).
 * Safely handles `Object.create(null)` while rejecting inherited prototype
 * properties, prototype keys, `null`, `undefined`, primitives, and arrays.
 */
export function normalizeSecuritySelection(
  rawInput?: Partial<Record<keyof SecurityInspectionSelection, unknown>> | null
): SecurityInspectionSelection {
  const safe: Record<string, unknown> =
    rawInput !== null &&
    typeof rawInput === "object" &&
    !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  return Object.freeze({
    scenarioId: hasOwnSecurityProp(safe, "scenarioId")
      ? normalizeSecurityScenarioId(safe.scenarioId)
      : DEFAULT_SECURITY_SELECTION.scenarioId,
    domainId: hasOwnSecurityProp(safe, "domainId")
      ? normalizeSecurityDomainId(safe.domainId)
      : DEFAULT_SECURITY_SELECTION.domainId,
    roleId: hasOwnSecurityProp(safe, "roleId")
      ? normalizeSecurityRoleId(safe.roleId)
      : DEFAULT_SECURITY_SELECTION.roleId,
    postureId: hasOwnSecurityProp(safe, "postureId")
      ? normalizeSecurityPostureId(safe.postureId)
      : DEFAULT_SECURITY_SELECTION.postureId,
  });
}

export interface SecurityGateStep {
  readonly id: "svix" | "dkim" | "rbac" | "attachments";
  readonly stepTitle: string;
  readonly badge: string;
  readonly tone: SecurityTraceTone;
  readonly summary: string;
}

export interface SecurityInspectionSummary {
  readonly tenantLabel: string;
  readonly webhookLabel: string;
  readonly cryptoAuthLabel: string;
  readonly verdictLabel: string;
}

export interface SecurityInspectionTrace {
  readonly selection: SecurityInspectionSelection;
  readonly scenario: SecurityScenarioDefinition;
  readonly domain: SecurityDomainOption;
  readonly webhookStatus: 200 | 400 | 401 | 413 | 503;
  readonly dkimSendReady: boolean;
  readonly rbacAllowedWrite: boolean;
  readonly attachmentAllowed: boolean;
  readonly ssrfSafe: boolean;
  readonly verdictTone: SecurityTraceTone;
  readonly summary: SecurityInspectionSummary;
  readonly steps: readonly [
    SecurityGateStep,
    SecurityGateStep,
    SecurityGateStep,
    SecurityGateStep,
  ];
  readonly computedSignaturePreview: string;
  readonly aadBinding: string;
  readonly hardenedCsp: string;
}

/**
 * Evaluates all 4 live-mirrored Convex security boundaries synchronously for any of the
 * 90 closed RFC-2606 states (5 scenarios × 2 domains × 3 roles × 3 key/DNS postures).
 */
export function evaluateSecurityInspection(
  input?: Partial<Record<keyof SecurityInspectionSelection, unknown>> | null
): SecurityInspectionTrace {
  const selection = normalizeSecuritySelection(input);

  const scenario = SCENARIO_MAP.get(selection.scenarioId)!;
  const domain = DOMAIN_MAP.get(selection.domainId)!;
  const demoSecret = getDeterministicDemoWebhookSecretBase64();

  const rawBody = JSON.stringify({
    type: scenario.eventType,
    data: {
      domain: domain.id,
      to: [`${domain.mailboxName}@${domain.id}`],
      fixture: scenario.id,
    },
  });

  const tsSec = SECURITY_FIXTURE_NOW_SECONDS + scenario.timestampOffsetSec;
  const tsStr = String(tsSec);
  const validSig = computeSvixSignatureV1Sync({
    secret: demoSecret,
    svixId: scenario.svixId,
    svixTimestamp: tsStr,
    rawBody,
  });

  // 1) Svix Webhook Boundary (`convex/lib/svix.ts` + `convex/http.ts`)
  const webhookSecretForRun =
    selection.postureId === "secret-missing" ? undefined : demoSecret;
  const declaredContentLength =
    scenario.id === "svix-replay" && selection.postureId === "rollover-recheck"
      ? scenario.simulatedBodyBytes
      : utf8ByteLengthMirror(rawBody);

  const webhookResult = evaluateSecurityResendWebhook({
    secret: webhookSecretForRun,
    svixId: scenario.svixId,
    svixTimestamp: tsStr,
    svixSignature: validSig,
    contentLength: declaredContentLength,
    rawBody,
    nowSeconds: SECURITY_FIXTURE_NOW_SECONDS,
  });

  let svixStep: SecurityGateStep;
  if (webhookResult.status === 503) {
    svixStep = {
      id: "svix",
      stepTitle: "1 · Svix Webhook Gate (svix.ts)",
      badge: "503 · SECRET UNSET",
      tone: "danger",
      summary:
        "Webhook secret missing; handler fails closed with HTTP 503 before reading the body or running HMAC.",
    };
  } else if (webhookResult.status === 413) {
    svixStep = {
      id: "svix",
      stepTitle: "1 · Svix Webhook Gate (svix.ts)",
      badge: "413 · BODY > 512 KiB",
      tone: "danger",
      summary:
        "Streaming body cap cancels the 600 KiB payload at 512 KiB before HMAC verification runs.",
    };
  } else if (webhookResult.status === 401) {
    svixStep = {
      id: "svix",
      stepTitle: "1 · Svix Webhook Gate (svix.ts)",
      badge: "401 · REPLAY BLOCKED",
      tone: "danger",
      summary:
        "Timestamp drift (360s) exceeds the 300s replay window; WebCrypto HMAC rejects with HTTP 401.",
    };
  } else {
    svixStep = {
      id: "svix",
      stepTitle: "1 · Svix Webhook Gate (svix.ts)",
      badge: "200 · HMAC VERIFIED",
      tone: "ok",
      summary:
        "v1 HMAC-SHA256 matches via constant-time compare within 300s window and 512 KiB UTF-8 cap.",
    };
  }

  // 2) DKIM At-Rest Vault & DNS Verification (`dkim_node.ts`, `dkim_shared.ts`, `dkimActions.ts`)
  const aadBinding = buildSecurityDkimKeyAad(domain.domainId, domain.selector);
  const envelopeCheck = inspectSecurityDkimEnvelope(domain.envelope);

  const dnsTxtForCheck: ReadonlyArray<ReadonlyArray<string>> =
    scenario.id === "dkim-fault"
      ? [
          [`v=DKIM1; k=rsa; p=${domain.spkiBase64}`],
          ["v=DKIM1; k=rsa; p="],
        ]
      : [[`v=DKIM1; k=rsa; p=${domain.spkiBase64}`]];

  const dkimLookup = evaluateSecurityDkimTxtLookup(
    dnsTxtForCheck,
    domain.spkiBase64
  );

  const simulatedDomainState = {
    status: "active",
    dkimStatus:
      selection.postureId === "secret-missing" || scenario.id === "dkim-fault"
        ? "failed"
        : "verified",
    dnsVerificationState:
      selection.postureId === "rollover-recheck"
        ? "verifying"
        : selection.postureId === "secret-missing"
          ? "pending"
          : "verified",
    dnsVerifyPreviousState:
      selection.postureId === "rollover-recheck" ? "verified" : "pending",
    dkimSelector: domain.selector,
    dkimPublicKey: domain.spkiBase64,
  };

  const fromProbe =
    scenario.id === "dkim-fault"
      ? `"${domain.mailboxName}@${domain.id}" <spoof@evil.invalid>`
      : `${domain.mailboxName}@${domain.id}`;
  const extractedFrom = extractSecurityFromHeaderDomain(fromProbe);
  const fromAligned =
    extractedFrom !== null && isSecurityDomainAligned(extractedFrom, domain.id);

  const dkimSendReady =
    envelopeCheck.valid &&
    dkimLookup.matched &&
    fromAligned &&
    isSecurityDomainSendReady(simulatedDomainState);

  let dkimStep: SecurityGateStep;
  if (selection.postureId === "secret-missing") {
    dkimStep = {
      id: "dkim",
      stepTitle: "2 · DKIM Vault & DNS (dkim_node.ts)",
      badge: "FAIL-CLOSED · NO KEY",
      tone: "danger",
      summary:
        "Missing 256-bit master key halts keygen retries immediately and blocks RSA-2048 DKIM signing.",
    };
  } else if (scenario.id === "dkim-fault") {
    dkimStep = {
      id: "dkim",
      stepTitle: "2 · DKIM Vault & DNS (dkim_node.ts)",
      badge: "BLOCKED · DNS / FROM",
      tone: "danger",
      summary:
        "Duplicate DKIM TXT RRset fails lookup and spoofed From header fails RFC 5322 domain alignment.",
    };
  } else if (selection.postureId === "rollover-recheck") {
    dkimStep = {
      id: "dkim",
      stepTitle: "2 · DKIM Vault & DNS (dkim_node.ts)",
      badge: "READY · KEY ROLLOVER",
      tone: "info",
      summary:
        "Decrypt-only rollover key verifies AAD while in-flight DNS recheck stays send-ready with zero outage.",
    };
  } else {
    dkimStep = {
      id: "dkim",
      stepTitle: "2 · DKIM Vault & DNS (dkim_node.ts)",
      badge: "VERIFIED · RSA-2048",
      tone: "ok",
      summary:
        "AES-256-GCM v1 envelope AAD, 2048-bit SPKI key, single DNS TXT, and From alignment all pass.",
    };
  }

  // 3) Multi-Tenant Clerk Auth, Mailbox RBAC & Invitations (`auth.ts`, `invitations.ts`, `pro_gate.ts`)
  const identityEmail =
    selection.roleId === "readonly" && scenario.id === "tenant-probe"
      ? getSecurityVerifiedIdentityEmail({
          email: `audit@${domain.id}`,
          emailVerified: false,
        })
      : getSecurityVerifiedIdentityEmail({
          email: `${domain.mailboxName}@${domain.id}`,
          emailVerified: true,
        });

  const ownerCheck = resolveSecurityMailboxRole({
    isDomainOwner: selection.roleId === "owner",
    explicitRoles:
      selection.roleId === "member"
        ? ["member"]
        : selection.roleId === "readonly"
          ? ["readonly"]
          : [],
    requiredRole: "owner",
  });
  const memberCheck = resolveSecurityMailboxRole({
    isDomainOwner: selection.roleId === "owner",
    explicitRoles:
      selection.roleId === "member"
        ? ["member"]
        : selection.roleId === "readonly"
          ? ["readonly"]
          : [],
    requiredRole: "member",
  });

  const rbacAllowedWrite = memberCheck.allowed && identityEmail !== null;

  let rbacStep: SecurityGateStep;
  if (scenario.id === "tenant-probe") {
    if (identityEmail === null) {
      rbacStep = {
        id: "rbac",
        stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
        badge: "401 · UNVERIFIED JWT",
        tone: "danger",
        summary:
          "Unverified Clerk email claim fails closed; foreign invite probes return uniform Unauthorized.",
      };
    } else if (!ownerCheck.allowed) {
      rbacStep = {
        id: "rbac",
        stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
        badge: "403 · OWNER REQUIRED",
        tone: "warning",
        summary:
          "Non-owner cannot invite or rotate keys; missing foreign IDs return uniform Unauthorized (zero oracle).",
      };
    } else {
      rbacStep = {
        id: "rbac",
        stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
        badge: "ZERO ORACLE · SCOPED",
        tone: "info",
        summary:
          "Owner scope verified; foreign userId revokes return no-op { removedCount: 0 } without enumeration.",
      };
    }
  } else if (selection.roleId === "readonly") {
    rbacStep = {
      id: "rbac",
      stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
      badge: "READONLY · NO WRITE",
      tone: "warning",
      summary:
        "Readonly role can download bound attachments via Clerk JWT but cannot send, upload, or invite.",
    };
  } else if (selection.roleId === "member") {
    rbacStep = {
      id: "rbac",
      stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
      badge: "MEMBER · SCOPED OK",
      tone: "ok",
      summary:
        "Explicit mailboxAccess member role unlocks mailbox writes while domain rotation stays owner-only.",
    };
  } else {
    rbacStep = {
      id: "rbac",
      stepTitle: "3 · Tenant Auth & RBAC (auth.ts)",
      badge: "OWNER · FULL TENANT",
      tone: "ok",
      summary:
        "Domain owner holds implicit owner role across mailboxes, invites, key rotation, and Pro HMAC gates.",
    };
  }

  // 4) Attachment Safety, SSRF Guard & Route Boundaries (`attachments.ts`, `proxy.ts`)
  const attachmentPolicy = validateSecurityAttachmentPolicy({
    filename: scenario.attachmentFilename,
    contentType: scenario.attachmentMime,
    size: scenario.attachmentBytes,
    maxSingleBytes: RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES,
  });
  const magicProbeBytes =
    scenario.id === "attachment-ssrf"
      ? new Uint8Array([0x4d, 0x5a, 0x90, 0x00]) // Windows PE "MZ"
      : new Uint8Array([0x25, 0x50, 0x44, 0x46]); // "%PDF"
  const activeSignatureFound =
    hasSecurityActiveContentSignature(magicProbeBytes);
  const ssrfSafe = isSafeSecurityAttachmentFetchUrl(scenario.fetchUrl);
  const downloadHeaders = buildSecurityHardenedDownloadHeaders({
    filename: attachmentPolicy.ok ? attachmentPolicy.filename : "attachment",
    contentType: attachmentPolicy.ok
      ? attachmentPolicy.contentType
      : "application/octet-stream",
    contentLength: scenario.attachmentBytes,
    includeVary: true,
  });

  const attachmentAllowed =
    attachmentPolicy.ok && !activeSignatureFound && ssrfSafe;

  let attachmentStep: SecurityGateStep;
  if (scenario.id === "attachment-ssrf") {
    attachmentStep = {
      id: "attachments",
      stepTitle: "4 · Attachment & Route (attachments.ts)",
      badge: "BLOCKED · EXE + SSRF",
      tone: "danger",
      summary:
        "Trailing-dot .exe, PE MZ magic bytes, and cloud metadata SSRF URL are all rejected before storage.",
    };
  } else if (!dkimSendReady) {
    attachmentStep = {
      id: "attachments",
      stepTitle: "4 · Attachment & Route (attachments.ts)",
      badge: "403 · UPLOAD LOCKED",
      tone: "warning",
      summary:
        "Outbound uploads stay blocked until DKIM verifies; downloads still stream with sandbox CSP.",
    };
  } else if (selection.roleId === "readonly") {
    attachmentStep = {
      id: "attachments",
      stepTitle: "4 · Attachment & Route (attachments.ts)",
      badge: "200 · STREAM SANDBOX",
      tone: "info",
      summary:
        "Readonly downloads stream auth-scoped with nosniff + sandbox CSP (zero public storage URLs).",
    };
  } else {
    attachmentStep = {
      id: "attachments",
      stepTitle: "4 · Attachment & Route (attachments.ts)",
      badge: "200 · HARDENED OK",
      tone: "ok",
      summary:
        "Zero public URLs; PDF passes 5 MB cap + magic scan and streams with sandbox CSP and private no-store.",
    };
  }

  // Overall verdict synthesis (strictly <= 28-char single-line labels for 0.0000 CLS)
  const hasDanger =
    svixStep.tone === "danger" ||
    dkimStep.tone === "danger" ||
    rbacStep.tone === "danger" ||
    attachmentStep.tone === "danger";
  const hasWarning =
    svixStep.tone === "warning" ||
    dkimStep.tone === "warning" ||
    rbacStep.tone === "warning" ||
    attachmentStep.tone === "warning";

  const verdictTone: SecurityTraceTone = hasDanger
    ? "danger"
    : hasWarning
      ? "warning"
      : selection.postureId === "rollover-recheck" ||
          scenario.id === "tenant-probe"
        ? "info"
        : "ok";

  const verdictLabel =
    webhookResult.status === 503
      ? "FAIL-CLOSED · 503"
      : webhookResult.status === 413
        ? "BLOCKED · 413 CAP"
        : webhookResult.status === 401
          ? "BLOCKED · 401 REPLAY"
          : scenario.id === "dkim-fault"
            ? "BLOCKED · DKIM FAULT"
            : scenario.id === "attachment-ssrf"
              ? "BLOCKED · ACTIVE/SSRF"
              : scenario.id === "tenant-probe" && identityEmail === null
                ? "BLOCKED · 401 UNVERIF"
                : scenario.id === "tenant-probe" && !ownerCheck.allowed
                  ? "SCOPED · 403 OWNER"
                  : selection.roleId === "readonly"
                    ? "SCOPED · READONLY"
                    : selection.postureId === "rollover-recheck"
                      ? "PASS · ZERO-OUTAGE"
                      : "PASS · ALL GATES OK";

  const webhookLabel =
    webhookResult.status === 200
      ? "HTTP 200 · Svix v1 OK"
      : `HTTP ${webhookResult.status} · ${webhookResult.status === 503 ? "No secret" : webhookResult.status === 413 ? "Over 512 KiB" : "Sig rejected"}`;

  const cryptoAuthLabel =
    selection.postureId === "secret-missing"
      ? `No master key · ${selection.roleId}`
      : scenario.id === "dkim-fault"
        ? `TXT/From fail · ${selection.roleId}`
        : selection.postureId === "rollover-recheck"
          ? `Rollover GCM · ${selection.roleId}`
          : `AES-256-GCM · ${selection.roleId}`;

  return {
    selection,
    scenario,
    domain,
    webhookStatus: webhookResult.status,
    dkimSendReady,
    rbacAllowedWrite,
    attachmentAllowed,
    ssrfSafe,
    verdictTone,
    summary: {
      tenantLabel: `${domain.id} · ${domain.selector.slice(0, 10)}`,
      webhookLabel,
      cryptoAuthLabel,
      verdictLabel,
    },
    steps: [svixStep, dkimStep, rbacStep, attachmentStep],
    computedSignaturePreview: `${validSig.slice(0, 26)}…`,
    aadBinding,
    hardenedCsp: downloadHeaders["Content-Security-Policy"],
  };
}

/**
 * Formats an exact 16-line deterministic security audit trace for any of the 90 states.
 * Zero real secrets or secret prefixes (`[REDACTED: RESEND_WEBHOOK_SECRET]`).
 */
export function formatSecurityTraceOutput(
  input?: Partial<Record<keyof SecurityInspectionSelection, unknown>> | null
): string {
  const trace = evaluateSecurityInspection(input);
  const { selection, scenario, domain } = trace;
  const tsVal = SECURITY_FIXTURE_NOW_SECONDS + scenario.timestampOffsetSec;
  const driftSec = Math.abs(SECURITY_FIXTURE_NOW_SECONDS - tsVal);
  const postureMode =
    selection.postureId === "primary-active"
      ? "primary_key + dns_verified"
      : selection.postureId === "rollover-recheck"
        ? "previous_rollover_key + dns_verifying(prev=verified)"
        : "missing_env_secrets (fail-closed)";

  const lines: readonly string[] = [
    `# HustleMail Security Boundary Trace (RFC 2606 · zero-PII · offline)`,
    `tenant=${domain.id}  domain_id=${domain.domainId}  mailbox=${domain.mailboxName}@${domain.id}`,
    `scenario=${scenario.id}  caller_role=${selection.roleId}  posture=${postureMode}`,
    `route_boundary=public_force_static(/docs/security) | private_clerk(/mail,/dashboard) | http_router(/webhooks/resend)`,
    `svix_secret=${selection.postureId === "secret-missing" ? "UNSET -> HTTP 503" : "[REDACTED: RESEND_WEBHOOK_SECRET]"}`,
    `svix_headers=id:${scenario.svixId} ts:${tsVal} drift:${driftSec}s (window:<=300s) sig:${trace.computedSignaturePreview}`,
    `svix_decision=HTTP ${trace.webhookStatus} (${trace.steps[0].badge}) max_body=524288B max_candidates=10`,
    `dkim_vault=table:domainDkimKeys alg:rsa-2048 env:v1(salt16B:iv12B:tag16B:ct) info:${RUNTIME_DKIM_HKDF_INFO}`,
    `dkim_aad=${trace.aadBinding}  send_ready=${String(trace.dkimSendReady)}  keygen_attempts=1+2(5s,10s)`,
    `dkim_dns_check=${scenario.id === "dkim-fault" ? "FAIL(multi_txt_rrset + spoofed_from_unaligned)" : "PASS(single_txt_rrset + spki_2048_match)"}`,
    `rbac_boundary=role:${selection.roleId} write_allowed:${String(trace.rbacAllowedWrite)} email_verified:${String(!(selection.roleId === "readonly" && scenario.id === "tenant-probe"))}`,
    `anti_enumeration=uniform_unauthorized:true revoke_missing_user:noop(0) pro_gate:v1(5m_ttl,+60s_skew,9_actions)`,
    `attachment_policy=file:${scenario.attachmentFilename} mime:${scenario.attachmentMime} allowed:${String(trace.attachmentAllowed)} cap:5MB/10MB`,
    `attachment_ssrf=url:${scenario.fetchUrl} safe:${String(trace.ssrfSafe)} blocked_exts:58 allowed_mimes:33`,
    `download_headers=CSP:${trace.hardenedCsp} | nosniff | private,no-store | DENY | zero_public_urls`,
    `overall_verdict=${trace.summary.verdictLabel}  telemetry=closed_allowlist(hustlemail:analytics,zero_pii)`,
  ];

  return lines.join("\n");
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const SECURITY_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "sec_scenario",
  "sec_domain",
  "sec_role",
  "sec_posture",
] as const);

const SECURITY_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const SECURITY_TOKEN_RE = /^[a-z0-9-]{1,48}$/;
const SECURITY_DOMAIN_TOKEN_RE = /^[a-z0-9.-]{1,48}$/;

export interface ParsedSecurityInspectorParams
  extends SecurityInspectionSelection {
  readonly hasExplicitParams: boolean;
}

function getSingleSecuritySearchParam(
  params: URLSearchParams,
  key: string,
  allowDots = false
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  const tokenRe = allowDots ? SECURITY_DOMAIN_TOKEN_RE : SECURITY_TOKEN_RE;
  if (
    val.length === 0 ||
    val.length > MAX_SECURITY_TOKEN_LENGTH ||
    SECURITY_CONTROL_CHAR_RE.test(val) ||
    !tokenRe.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedSecurityParams(
  selection: SecurityInspectionSelection,
  hasExplicitParams: boolean
): ParsedSecurityInspectorParams {
  return Object.freeze({
    scenarioId: selection.scenarioId,
    domainId: selection.domainId,
    roleId: selection.roleId,
    postureId: selection.postureId,
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/security`
 * inspector query parameters (`sec_scenario`, `sec_domain`, `sec_role`,
 * `sec_posture`). Rejects overlong strings, raw or decoded control chars, `#`,
 * double-leading-`?` smuggling, prototype keys, unknown IDs, arbitrary
 * domains/headers/PEM/secrets, and HPP duplicate keys on any allowlisted
 * `sec_*` parameter — failing closed silently with zero arbitrary string echo.
 */
export function parseSecurityInspectorSearchParams(
  search: string
): ParsedSecurityInspectorParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_SECURITY_SEARCH_LENGTH ||
    SECURITY_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedSecurityParams(DEFAULT_SECURITY_SELECTION, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedSecurityParams(DEFAULT_SECURITY_SELECTION, false);
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection: any duplicated or
  // control-char-smuggled allowlisted key fails closed to defaults
  for (const key of SECURITY_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (
      values.length > 1 ||
      values.some((v) => SECURITY_CONTROL_CHAR_RE.test(v))
    ) {
      return freezeParsedSecurityParams(DEFAULT_SECURITY_SELECTION, false);
    }
  }

  let scenarioId: SecurityScenarioId = DEFAULT_SECURITY_SELECTION.scenarioId;
  let domainId: SecurityDomainId = DEFAULT_SECURITY_SELECTION.domainId;
  let roleId: SecurityRoleId = DEFAULT_SECURITY_SELECTION.roleId;
  let postureId: SecurityPostureId = DEFAULT_SECURITY_SELECTION.postureId;
  let hasExplicitParams = false;

  const rawScenario = getSingleSecuritySearchParam(params, "sec_scenario");
  if (rawScenario !== null && SCENARIO_MAP.has(rawScenario)) {
    scenarioId = rawScenario as SecurityScenarioId;
    hasExplicitParams = true;
  }

  const rawDomain = getSingleSecuritySearchParam(params, "sec_domain", true);
  if (rawDomain !== null && DOMAIN_MAP.has(rawDomain)) {
    domainId = rawDomain as SecurityDomainId;
    hasExplicitParams = true;
  }

  const rawRole = getSingleSecuritySearchParam(params, "sec_role");
  if (rawRole !== null && ROLE_SET.has(rawRole)) {
    roleId = rawRole as SecurityRoleId;
    hasExplicitParams = true;
  }

  const rawPosture = getSingleSecuritySearchParam(params, "sec_posture");
  if (rawPosture !== null && POSTURE_SET.has(rawPosture)) {
    postureId = rawPosture as SecurityPostureId;
    hasExplicitParams = true;
  }

  return freezeParsedSecurityParams(
    Object.freeze({ scenarioId, domainId, roleId, postureId }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/security#security-architecture-inspector`,
 * omitting default values so shared links stay compact and strictly allowlisted.
 */
export function buildSecurityInspectorShareUrl(
  rawInput?: Partial<Record<keyof SecurityInspectionSelection, unknown>> | null
): string {
  const { scenarioId, domainId, roleId, postureId } =
    normalizeSecuritySelection(rawInput);

  const queryParts: string[] = [];
  if (scenarioId !== DEFAULT_SECURITY_SELECTION.scenarioId) {
    queryParts.push(`sec_scenario=${scenarioId}`);
  }
  if (domainId !== DEFAULT_SECURITY_SELECTION.domainId) {
    queryParts.push(`sec_domain=${domainId}`);
  }
  if (roleId !== DEFAULT_SECURITY_SELECTION.roleId) {
    queryParts.push(`sec_role=${roleId}`);
  }
  if (postureId !== DEFAULT_SECURITY_SELECTION.postureId) {
    queryParts.push(`sec_posture=${postureId}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${SECURITY_SHARE_ORIGIN}${SECURITY_CANONICAL_PATH}${queryString}#${SECURITY_INSPECTOR_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown Security Inspection Brief Exporter          */
/* -------------------------------------------------------------------------- */

function escapeSecurityMarkdownTableCell(value: string): string {
  return value.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

/**
 * Generates a deterministic, zero-PII, RFC-2606 Markdown security brief for
 * the active `/docs/security#security-architecture-inspector` state:
 * - Always normalizes inputs via `normalizeSecuritySelection` (fail-closed on
 *   `null`, primitives, arrays, inherited prototype properties, and unknown keys).
 * - Always ignores untrusted `_shareUrl` and reconstructs the bare canonical
 *   reopen URL deterministically via `buildSecurityInspectorShareUrl(normalized)`.
 * - Reuses `evaluateSecurityInspection(normalized)` and
 *   `formatSecurityTraceOutput(normalized)` verbatim inside a single fenced
 *   `text` block (exact 2 triple-backtick delimiters).
 * - Uses mirrored pricing constants 1:1 parity-tested against `lib/pricing-tiers.ts`
 *   while preserving this engine's zero-import invariant.
 */
export function formatSecurityInspectionMarkdown(
  selection?: Partial<Record<keyof SecurityInspectionSelection, unknown>> | null,
  _shareUrl?: string
): string {
  void _shareUrl;
  const normalized = normalizeSecuritySelection(selection);
  const trace = evaluateSecurityInspection(normalized);
  const traceOutput = formatSecurityTraceOutput(normalized);
  const safeShareUrl = buildSecurityInspectorShareUrl(normalized);

  const roleOpt =
    SECURITY_ROLE_OPTIONS.find((opt) => opt.id === normalized.roleId) ??
    SECURITY_ROLE_OPTIONS[0];
  const postureOpt =
    SECURITY_POSTURE_OPTIONS.find((opt) => opt.id === normalized.postureId) ??
    SECURITY_POSTURE_OPTIONS[0];

  const gateTableLines = trace.steps.map(
    (step) =>
      `| ${escapeSecurityMarkdownTableCell(step.stepTitle)} | \`${escapeSecurityMarkdownTableCell(step.badge)}\` | ${escapeSecurityMarkdownTableCell(step.summary)} |`
  );

  return [
    `# HustleMail Security Architecture & Webhook Verification Brief (\`${trace.domain.id}\`)`,
    "",
    `> Generated locally in browser on deterministic RFC-2606 fixtures (\`${SECURITY_PRIMARY_DOMAIN}\`, \`${SECURITY_SUBDOMAIN}\`; zero PII, zero real secrets). Production signing secrets (\`RESEND_WEBHOOK_SECRET\`, \`DKIM_ENCRYPTION_KEY\`, \`DKIM_ENCRYPTION_KEY_PREVIOUS\`) stay strictly server-side and are never returned to browsers.`,
    "",
    "## Inspector Configuration",
    `- **Security Probe:** ${trace.scenario.shortLabel} (\`${trace.scenario.id}\` · ${trace.scenario.title})`,
    `- **Tenant Domain Fixture:** \`${trace.domain.id}\` (\`${trace.domain.domainId}\` · selector \`${trace.domain.selector}\` · mailbox \`${trace.domain.mailboxName}@${trace.domain.id}\`)`,
    `- **Caller Role & JWT Context:** ${roleOpt.label} (\`${roleOpt.id}\` · ${roleOpt.sublabel})`,
    `- **Runtime Key & DNS Posture:** ${postureOpt.label} (\`${postureOpt.id}\` · ${postureOpt.sublabel})`,
    `- **Webhook Gate Decision:** \`${trace.summary.webhookLabel}\` (HTTP \`${trace.webhookStatus}\`)`,
    `- **DKIM & Auth Summary:** \`${trace.summary.cryptoAuthLabel}\` · AAD \`${trace.aadBinding}\` · \`dkimSendReady=${String(trace.dkimSendReady)}\` · \`rbacAllowedWrite=${String(trace.rbacAllowedWrite)}\``,
    `- **Attachment & SSRF Fixture:** file \`${trace.scenario.attachmentFilename}\` (\`${trace.scenario.attachmentMime}\`) · fetch URL \`${trace.scenario.fetchUrl}\` · \`attachmentAllowed=${String(trace.attachmentAllowed)}\` · \`ssrfSafe=${String(trace.ssrfSafe)}\``,
    `- **Hardened Download CSP:** \`${trace.hardenedCsp}\``,
    `- **Overall Verdict:** \`${trace.summary.verdictLabel}\``,
    `- **Reopen in Security Inspector:** ${safeShareUrl}`,
    "",
    "## 4-Gate Security Evaluation Summary",
    "| Security Gate | Verdict | Detail |",
    "| --- | --- | --- |",
    ...gateTableLines,
    "",
    `## Exact 16-Line Security Boundary Trace (\`${trace.domain.id}\`)`,
    "```text",
    traceOutput,
    "```",
    "",
    "## Published HustleMail Pricing Tiers",
    "| Tier | Published Price | Scope |",
    "| --- | --- | --- |",
    `| Free Forever | $${SECURITY_FREE_MONTHLY_USD}/mo — forever | Bring your own API keys — unlimited domains, mailboxes, routes & rules |`,
    `| Pro | $${SECURITY_PRO_MONTHLY_USD}/month | Managed infrastructure (${SECURITY_PRO_INCLUDED_DOMAINS} managed domain) — unlimited mailboxes, routes & rules |`,
    `| Managed | $${SECURITY_MANAGED_PER_DOMAIN_MONTHLY_USD}/domain/month | White glove service — migration & DNS assistance, 1TB bandwidth/mo |`,
    `| Self-Hosted | Free (OSS) | Run it yourself — full MIT repository |`,
    "",
    `> ${SECURITY_OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    "## Architecture & Audit Notes",
    `- Webhook boundary (\`POST /webhooks/resend\`) enforces fail-closed \`503\` on unset secret, \`±${RUNTIME_SVIX_TIMESTAMP_TOLERANCE_SECONDS}s\` replay tolerance, streaming \`512 KiB\` body cap (\`413\`), and byte-wise constant-time WebCrypto HMAC-SHA256 verification across at most \`${RUNTIME_SVIX_MAX_SIGNATURE_CANDIDATES}\` v1 candidates.`,
    `- Node-only RSA-${RUNTIME_DKIM_KEY_BITS} DKIM private keys live exclusively in internal \`domainDkimKeys\` encrypted at rest with HKDF-SHA256 (\`${RUNTIME_DKIM_HKDF_INFO}\`) + AES-256-GCM bound to per-domain AAD, supporting decrypt-only master key rollover.`,
    "- Multi-tenant access enforces verified Clerk JWT email claims, domain-owner / bounded mailbox RBAC (`owner > member > readonly`), anti-enumeration consent invitations, and 5-minute domain-separated HMAC Pro gates.",
    `- Attachments stream exclusively through auth-scoped Convex HTTP downloads (zero \`ctx.storage.getUrl\` public URLs) with \`${RUNTIME_BLOCKED_ATTACHMENT_EXTENSION_COUNT}\` blocked extensions, \`${RUNTIME_ALLOWED_ATTACHMENT_MIME_COUNT}\` allowed MIME types, 512-byte active-content magic scans, and HTTPS-443 SSRF guards.`,
    "- All technical controls above are open-source and directly inspectable in the MIT repository.",
  ].join("\n");
}
