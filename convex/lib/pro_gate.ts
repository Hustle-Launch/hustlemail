/**
 * Domain-separated HMAC-SHA256 Pro feature gate token signing & verification
 * for server-to-server Next.js -> Convex Pro-gated mutations (custom labels, inbox rules, & Resend domain sync).
 *
 * Security invariants:
 * - Zero `node:*` imports (pure Web Crypto `crypto.subtle`, Convex V8 compatible).
 * - Uses identical `SENT_RECEIPT_SECRET || RESEND_API_KEY` precedence as `sent_receipt.ts`
 *   to prevent secret drift between Vercel prod and Convex prod, while deriving an isolated
 *   HMAC subkey under domain label `"hustlemail:pro-feature-gate:v1"`.
 * - Strictly binds `(userId, mailboxId, action, targetDigest)` with <= 5 min TTL & 60s skew.
 * - Constant-time signature comparison; never returned to the browser.
 */

export const PRO_GATE_VERSION = "v1";
export const PRO_GATE_TOKEN_TTL_MS = 5 * 60 * 1000;
export const PRO_GATE_CLOCK_SKEW_MS = 60 * 1000;
const PRO_GATE_DOMAIN_LABEL = "hustlemail:pro-feature-gate:v1";

const encoder = new TextEncoder();

export type ProGateAction =
  | "labels:create"
  | "labels:rename"
  | "labels:apply"
  | "labels:bulkApply"
  | "rules:create"
  | "rules:update"
  | "rules:reorder"
  | "domains:resendSync"
  | "domains:testEmail";

/**
 * Collision-proof structured JSON canonical target identifier for bulk label application.
 * Trims entries, deduplicates, and sorts `messageIds` deterministically without dropping empty strings.
 */
export function buildBulkLabelTargetId(
  labelId: string,
  messageIds: readonly string[]
): string {
  const cleanLabelId = labelId.trim();
  const uniqueSortedIds = Array.from(
    new Set(messageIds.map((id) => String(id).trim()))
  ).sort();
  return JSON.stringify([cleanLabelId, uniqueSortedIds]);
}

/**
 * Collision-proof structured JSON canonical target identifier for domain test emails.
 * Strictly binds both `domainId` and normalized `recipientEmail` inside `proGateToken`.
 */
export function buildDomainTestEmailTargetId(
  domainId: string,
  recipientEmail: string
): string {
  return JSON.stringify([domainId.trim(), recipientEmail.trim().toLowerCase()]);
}

export interface ProGatePayloadInput {
  userId: string;
  mailboxId: string;
  action: ProGateAction;
  targetId: string;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

async function deriveProGateSubkey(rawSecret: string): Promise<CryptoKey> {
  const masterKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(rawSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const subkeyMaterial = await crypto.subtle.sign(
    "HMAC",
    masterKey,
    encoder.encode(PRO_GATE_DOMAIN_LABEL)
  );
  return await crypto.subtle.importKey(
    "raw",
    subkeyMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

export function resolveProGateSecret(
  env: Record<string, string | undefined>
): string | null {
  const explicit = env.SENT_RECEIPT_SECRET?.trim();
  if (explicit) return explicit;
  const resend = env.RESEND_API_KEY?.trim();
  if (resend) return resend;
  return null;
}

async function buildCanonicalProGateBody(
  input: ProGatePayloadInput
): Promise<string> {
  const targetDigest = await sha256Hex(input.targetId.trim());
  return JSON.stringify({
    userId: input.userId.trim(),
    mailboxId: input.mailboxId.trim(),
    action: input.action,
    targetDigest,
  });
}

export async function signProGateToken(params: {
  secret: string;
  payload: ProGatePayloadInput;
  nowMs?: number;
  ttlMs?: number;
}): Promise<string> {
  const cleanSecret = params.secret.trim();
  if (!cleanSecret) {
    throw new Error("Pro gate signing secret is not configured");
  }
  const now = params.nowMs ?? Date.now();
  const safeTtl = Math.max(
    1000,
    Math.min(params.ttlMs ?? PRO_GATE_TOKEN_TTL_MS, PRO_GATE_TOKEN_TTL_MS)
  );
  const expMs = Math.floor(now + safeTtl);

  const canonicalBody = await buildCanonicalProGateBody(params.payload);
  const signingInput = `${PRO_GATE_VERSION}.${expMs}.${canonicalBody}`;
  const subkey = await deriveProGateSubkey(cleanSecret);
  const mac = await crypto.subtle.sign(
    "HMAC",
    subkey,
    encoder.encode(signingInput)
  );
  const sig = encodeBase64(new Uint8Array(mac));
  return `${PRO_GATE_VERSION}.${expMs}.${sig}`;
}

export async function verifyProGateToken(params: {
  secret: string | null | undefined;
  token: string;
  payload: ProGatePayloadInput;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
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
    version !== PRO_GATE_VERSION ||
    !/^\d{10,16}$/.test(expStr) ||
    !providedSig ||
    providedSig.length > 128
  ) {
    return { ok: false, reason: "Malformed Pro authorization token" };
  }

  const expMs = Number.parseInt(expStr, 10);
  const now = params.nowMs ?? Date.now();
  if (!Number.isSafeInteger(expMs)) {
    return { ok: false, reason: "Invalid Pro authorization expiry" };
  }
  if (expMs < now) {
    return { ok: false, reason: "Pro authorization token expired" };
  }
  if (expMs > now + PRO_GATE_TOKEN_TTL_MS + PRO_GATE_CLOCK_SKEW_MS) {
    return { ok: false, reason: "Pro authorization expiry out of bounds" };
  }

  const canonicalBody = await buildCanonicalProGateBody(params.payload);
  const signingInput = `${PRO_GATE_VERSION}.${expMs}.${canonicalBody}`;
  const subkey = await deriveProGateSubkey(cleanSecret);
  const mac = await crypto.subtle.sign(
    "HMAC",
    subkey,
    encoder.encode(signingInput)
  );
  const expectedSig = encodeBase64(new Uint8Array(mac));

  if (!constantTimeEqualStrings(providedSig, expectedSig)) {
    return { ok: false, reason: "Pro authorization token mismatch" };
  }

  return { ok: true };
}
