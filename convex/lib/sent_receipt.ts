/**
 * Shared WebCrypto HMAC-SHA256 delivery receipt verification & signing for
 * outbound Sent-folder persistence (`POST /api/send` -> `mutations:recordSentMessage`).
 *
 * Security invariants:
 * - Zero Node-only dependencies (works identically in Convex V8 isolates and Next.js).
 * - Domain-separated subkey derived via HMAC-SHA256(trimmedSecret, "hustlemail:sent-receipt:v1").
 * - Token format: `v1.<expMs>.<base64Sig>`, where HMAC signs `v1.${expMs}.${canonicalJson}`
 *   so neither version nor expiry can be tampered with.
 * - Constant-time byte comparison + 10-minute TTL with 60-second clock-skew tolerance.
 */

export const SENT_RECEIPT_VERSION = "v1";
export const SENT_RECEIPT_TTL_MS = 10 * 60 * 1000;
export const OUTBOUND_TOKEN_TTL_MS = 5 * 60 * 1000;
export const SENT_RECEIPT_CLOCK_SKEW_MS = 60 * 1000;
const RECEIPT_DOMAIN_LABEL = "hustlemail:sent-receipt:v1";
const OUTBOUND_ENQUEUE_DOMAIN_LABEL = "hustlemail:outbound-enqueue:v1";
const OUTBOUND_RETRY_DOMAIN_LABEL = "hustlemail:outbound-retry:v1";

const encoder = new TextEncoder();

export interface SentReceiptAttachment {
  filename: string;
  contentType?: string;
  size: number;
  storageId?: string;
}

export interface SentReceiptPayloadInput {
  userId: string;
  mailboxId: string;
  providerMessageId: string;
  to: string[];
  cc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  inReplyTo?: string | null;
  attachments?: SentReceiptAttachment[];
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

function canonicalizeRecipientList(list: string[] | undefined): string[] {
  if (!list || list.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const clean = typeof item === "string" ? item.trim().toLowerCase() : "";
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  out.sort();
  return out;
}

function canonicalizeAttachments(
  attachments: SentReceiptAttachment[] | undefined
): Array<{
  filename: string;
  contentType: string;
  size: number;
  storageId?: string;
}> {
  if (!attachments || attachments.length === 0) return [];
  return attachments.map((att) => {
    const rawMime =
      typeof att.contentType === "string"
        ? att.contentType.split(";")[0].trim().toLowerCase()
        : "";
    const cleanStorageId =
      typeof att.storageId === "string" && att.storageId.trim().length > 0
        ? att.storageId.trim()
        : undefined;
    const base: {
      filename: string;
      contentType: string;
      size: number;
      storageId?: string;
    } = {
      filename: typeof att.filename === "string" ? att.filename.trim() : "",
      contentType: rawMime || "application/octet-stream",
      size:
        typeof att.size === "number" && Number.isFinite(att.size)
          ? Math.max(0, Math.floor(att.size))
          : 0,
    };
    if (cleanStorageId) {
      base.storageId = cleanStorageId;
    }
    return base;
  });
}

async function buildCanonicalReceiptBody(
  input: SentReceiptPayloadInput
): Promise<string> {
  const [bodyTextHash, bodyHtmlHash] = await Promise.all([
    sha256Hex(input.bodyText ?? ""),
    sha256Hex(input.bodyHtml ?? ""),
  ]);
  const cleanInReplyTo =
    typeof input.inReplyTo === "string" && input.inReplyTo.trim().length > 0
      ? input.inReplyTo.trim()
      : null;

  return JSON.stringify({
    userId: input.userId.trim(),
    mailboxId: input.mailboxId.trim(),
    providerMessageId: input.providerMessageId.trim(),
    to: canonicalizeRecipientList(input.to),
    cc: canonicalizeRecipientList(input.cc),
    subject: input.subject.trim(),
    bodyTextHash,
    bodyHtmlHash,
    inReplyTo: cleanInReplyTo,
    attachments: canonicalizeAttachments(input.attachments),
  });
}

async function deriveDomainSubkey(
  rawSecret: string,
  domainLabel: string
): Promise<CryptoKey> {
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
    encoder.encode(domainLabel)
  );
  return await crypto.subtle.importKey(
    "raw",
    subkeyMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function deriveReceiptSubkey(rawSecret: string): Promise<CryptoKey> {
  return await deriveDomainSubkey(rawSecret, RECEIPT_DOMAIN_LABEL);
}

/**
 * Resolves the active receipt secret from environment variables (primary `SENT_RECEIPT_SECRET`,
 * fallback `RESEND_API_KEY`). Returns null when unset so callers fail closed.
 */
export function resolveSentReceiptSecret(
  env: Record<string, string | undefined>
): string | null {
  const explicit = env.SENT_RECEIPT_SECRET?.trim();
  if (explicit) return explicit;
  const resend = env.RESEND_API_KEY?.trim();
  if (resend) return resend;
  return null;
}

/**
 * Signs a short-lived Sent-folder delivery receipt bound to `v1.<expMs>.<canonicalJson>`.
 */
export async function signSentDeliveryReceipt(params: {
  secret: string;
  payload: SentReceiptPayloadInput;
  nowMs?: number;
  ttlMs?: number;
}): Promise<string> {
  const cleanSecret = params.secret.trim();
  if (!cleanSecret) {
    throw new Error("Sent delivery receipt secret is not configured");
  }
  const now = params.nowMs ?? Date.now();
  const ttl = params.ttlMs ?? SENT_RECEIPT_TTL_MS;
  const expMs = Math.floor(now + ttl);

  const canonical = await buildCanonicalReceiptBody(params.payload);
  const signingInput = `${SENT_RECEIPT_VERSION}.${expMs}.${canonical}`;
  const subkey = await deriveReceiptSubkey(cleanSecret);
  const mac = await crypto.subtle.sign("HMAC", subkey, encoder.encode(signingInput));
  const sig = encodeBase64(new Uint8Array(mac));

  return `${SENT_RECEIPT_VERSION}.${expMs}.${sig}`;
}

/**
 * Verifies a Sent-folder delivery receipt against the authenticated user + normalized payload.
 * Fails closed on missing secret, malformed token, expired or excessive-future exp, or HMAC mismatch.
 */
export async function verifySentDeliveryReceipt(params: {
  secret: string | null | undefined;
  receipt: string;
  payload: SentReceiptPayloadInput;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const cleanSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";
  if (!cleanSecret) {
    return { ok: false, reason: "Delivery receipt verification unavailable" };
  }

  const raw = typeof params.receipt === "string" ? params.receipt.trim() : "";
  if (!raw || raw.length > 512) {
    return { ok: false, reason: "Invalid delivery receipt" };
  }

  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { ok: false, reason: "Malformed delivery receipt" };
  }
  const [version, expStr, providedSig] = parts;
  if (
    version !== SENT_RECEIPT_VERSION ||
    !/^\d{10,16}$/.test(expStr) ||
    !providedSig ||
    providedSig.length > 128
  ) {
    return { ok: false, reason: "Malformed delivery receipt" };
  }

  const expMs = Number.parseInt(expStr, 10);
  const now = params.nowMs ?? Date.now();
  if (!Number.isSafeInteger(expMs)) {
    return { ok: false, reason: "Invalid receipt expiry" };
  }
  if (expMs < now) {
    return { ok: false, reason: "Delivery receipt expired" };
  }
  if (expMs > now + SENT_RECEIPT_TTL_MS + SENT_RECEIPT_CLOCK_SKEW_MS) {
    return { ok: false, reason: "Delivery receipt expiry out of bounds" };
  }

  const canonical = await buildCanonicalReceiptBody(params.payload);
  const signingInput = `${SENT_RECEIPT_VERSION}.${expMs}.${canonical}`;
  const subkey = await deriveReceiptSubkey(cleanSecret);
  const mac = await crypto.subtle.sign("HMAC", subkey, encoder.encode(signingInput));
  const expectedSig = encodeBase64(new Uint8Array(mac));

  if (!constantTimeEqualStrings(providedSig, expectedSig)) {
    return { ok: false, reason: "Delivery receipt signature mismatch" };
  }

  return { ok: true };
}

export interface OutboundEnqueueTokenPayloadInput {
  userId: string;
  mailboxId: string;
  idempotencyKey: string;
  fromAddress: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  bodyText?: string;
  bodyHtml?: string;
  inReplyTo?: string | null;
  references?: string[];
  attachmentStorageIds?: string[];
  draftId?: string | null;
  composeKey?: string | null;
}

function canonicalizeOrderedIds(list: string[] | undefined): string[] {
  if (!list || list.length === 0) return [];
  const out: string[] = [];
  for (const item of list) {
    const clean = typeof item === "string" ? item.trim() : "";
    if (clean) out.push(clean);
  }
  return out;
}

/**
 * Computes a deterministic SHA-256 hash over the canonical outbound delivery payload
 * (used to detect idempotency-key reuse with mismatched content).
 */
export async function computeOutboundPayloadHash(
  input: Pick<
    OutboundEnqueueTokenPayloadInput,
    | "mailboxId"
    | "fromAddress"
    | "to"
    | "cc"
    | "bcc"
    | "subject"
    | "bodyText"
    | "bodyHtml"
    | "inReplyTo"
    | "references"
    | "attachmentStorageIds"
  >
): Promise<string> {
  const [bodyTextHash, bodyHtmlHash] = await Promise.all([
    sha256Hex(input.bodyText ?? ""),
    sha256Hex(input.bodyHtml ?? ""),
  ]);
  const cleanInReplyTo =
    typeof input.inReplyTo === "string" && input.inReplyTo.trim().length > 0
      ? input.inReplyTo.trim()
      : null;

  const canonical = JSON.stringify({
    mailboxId: input.mailboxId.trim(),
    fromAddress: input.fromAddress.trim(),
    to: canonicalizeRecipientList(input.to),
    cc: canonicalizeRecipientList(input.cc),
    bcc: canonicalizeRecipientList(input.bcc),
    subject: input.subject.trim(),
    bodyTextHash,
    bodyHtmlHash,
    inReplyTo: cleanInReplyTo,
    references: canonicalizeOrderedIds(input.references),
    attachmentStorageIds: canonicalizeOrderedIds(input.attachmentStorageIds),
  });
  return await sha256Hex(canonical);
}

async function buildCanonicalOutboundEnqueueBody(
  input: OutboundEnqueueTokenPayloadInput
): Promise<string> {
  const payloadHash = await computeOutboundPayloadHash(input);
  const cleanDraftId =
    typeof input.draftId === "string" && input.draftId.trim().length > 0
      ? input.draftId.trim()
      : null;
  const cleanComposeKey =
    typeof input.composeKey === "string" && input.composeKey.trim().length > 0
      ? input.composeKey.trim()
      : null;

  return JSON.stringify({
    userId: input.userId.trim(),
    mailboxId: input.mailboxId.trim(),
    idempotencyKey: input.idempotencyKey.trim(),
    fromAddress: input.fromAddress.trim(),
    payloadHash,
    draftId: cleanDraftId,
    composeKey: cleanComposeKey,
  });
}

async function signDomainToken(params: {
  secret: string;
  domainLabel: string;
  canonicalBody: string;
  nowMs?: number;
  ttlMs: number;
  maxTtlMs: number;
}): Promise<string> {
  const cleanSecret = params.secret.trim();
  if (!cleanSecret) {
    throw new Error("Outbound authorization signing secret is not configured");
  }
  const now = params.nowMs ?? Date.now();
  const safeTtl = Math.max(1000, Math.min(params.ttlMs, params.maxTtlMs));
  const expMs = Math.floor(now + safeTtl);

  const signingInput = `${SENT_RECEIPT_VERSION}.${expMs}.${params.canonicalBody}`;
  const subkey = await deriveDomainSubkey(cleanSecret, params.domainLabel);
  const mac = await crypto.subtle.sign("HMAC", subkey, encoder.encode(signingInput));
  const sig = encodeBase64(new Uint8Array(mac));
  return `${SENT_RECEIPT_VERSION}.${expMs}.${sig}`;
}

async function verifyDomainToken(params: {
  secret: string | null | undefined;
  domainLabel: string;
  token: string;
  canonicalBody: string;
  maxTtlMs: number;
  nowMs?: number;
  labelName: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const cleanSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";
  if (!cleanSecret) {
    return { ok: false, reason: `${params.labelName} verification unavailable` };
  }

  const raw = typeof params.token === "string" ? params.token.trim() : "";
  if (!raw || raw.length > 512) {
    return { ok: false, reason: `Invalid ${params.labelName.toLowerCase()}` };
  }

  const parts = raw.split(".");
  if (parts.length !== 3) {
    return { ok: false, reason: `Malformed ${params.labelName.toLowerCase()}` };
  }
  const [version, expStr, providedSig] = parts;
  if (
    version !== SENT_RECEIPT_VERSION ||
    !/^\d{10,16}$/.test(expStr) ||
    !providedSig ||
    providedSig.length > 128
  ) {
    return { ok: false, reason: `Malformed ${params.labelName.toLowerCase()}` };
  }

  const expMs = Number.parseInt(expStr, 10);
  const now = params.nowMs ?? Date.now();
  if (!Number.isSafeInteger(expMs)) {
    return { ok: false, reason: `Invalid ${params.labelName.toLowerCase()} expiry` };
  }
  if (expMs < now) {
    return { ok: false, reason: `${params.labelName} expired` };
  }
  if (expMs > now + params.maxTtlMs + SENT_RECEIPT_CLOCK_SKEW_MS) {
    return { ok: false, reason: `${params.labelName} expiry out of bounds` };
  }

  const signingInput = `${SENT_RECEIPT_VERSION}.${expMs}.${params.canonicalBody}`;
  const subkey = await deriveDomainSubkey(cleanSecret, params.domainLabel);
  const mac = await crypto.subtle.sign("HMAC", subkey, encoder.encode(signingInput));
  const expectedSig = encodeBase64(new Uint8Array(mac));

  if (!constantTimeEqualStrings(providedSig, expectedSig)) {
    return { ok: false, reason: `${params.labelName} signature mismatch` };
  }

  return { ok: true };
}

/**
 * Signs a short-lived (5m) server-to-server HMAC token authorizing `outbound:enqueue`
 * after Next.js verifies Clerk Pro `managed_outbound` entitlement + non-test-mode guard.
 */
export async function signOutboundEnqueueToken(params: {
  secret: string;
  payload: OutboundEnqueueTokenPayloadInput;
  nowMs?: number;
  ttlMs?: number;
}): Promise<string> {
  const canonicalBody = await buildCanonicalOutboundEnqueueBody(params.payload);
  return await signDomainToken({
    secret: params.secret,
    domainLabel: OUTBOUND_ENQUEUE_DOMAIN_LABEL,
    canonicalBody,
    nowMs: params.nowMs,
    ttlMs: params.ttlMs ?? OUTBOUND_TOKEN_TTL_MS,
    maxTtlMs: OUTBOUND_TOKEN_TTL_MS,
  });
}

/**
 * Verifies the server-to-server `outbound:enqueue` HMAC token (5m max TTL).
 */
export async function verifyOutboundEnqueueToken(params: {
  secret: string | null | undefined;
  token: string;
  payload: OutboundEnqueueTokenPayloadInput;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const canonicalBody = await buildCanonicalOutboundEnqueueBody(params.payload);
  return await verifyDomainToken({
    secret: params.secret,
    domainLabel: OUTBOUND_ENQUEUE_DOMAIN_LABEL,
    token: params.token,
    canonicalBody,
    maxTtlMs: OUTBOUND_TOKEN_TTL_MS,
    nowMs: params.nowMs,
    labelName: "Outbound enqueue token",
  });
}

export interface OutboundRetryTokenPayloadInput {
  userId: string;
  queueId: string;
  expectedManualRetryCount: number;
}

function buildCanonicalOutboundRetryBody(
  input: OutboundRetryTokenPayloadInput
): string {
  const count =
    typeof input.expectedManualRetryCount === "number" &&
    Number.isFinite(input.expectedManualRetryCount) &&
    input.expectedManualRetryCount >= 0
      ? Math.floor(input.expectedManualRetryCount)
      : 0;
  return JSON.stringify({
    userId: input.userId.trim(),
    queueId: input.queueId.trim(),
    expectedManualRetryCount: count,
  });
}

/**
 * Signs a short-lived (5m) server-to-server HMAC token authorizing `outbound:retryFailed`
 * bound to `(userId, queueId, expectedManualRetryCount)` to prevent 5m replay.
 */
export async function signOutboundRetryToken(params: {
  secret: string;
  payload: OutboundRetryTokenPayloadInput;
  nowMs?: number;
  ttlMs?: number;
}): Promise<string> {
  const canonicalBody = buildCanonicalOutboundRetryBody(params.payload);
  return await signDomainToken({
    secret: params.secret,
    domainLabel: OUTBOUND_RETRY_DOMAIN_LABEL,
    canonicalBody,
    nowMs: params.nowMs,
    ttlMs: params.ttlMs ?? OUTBOUND_TOKEN_TTL_MS,
    maxTtlMs: OUTBOUND_TOKEN_TTL_MS,
  });
}

/**
 * Verifies the server-to-server `outbound:retryFailed` HMAC token (5m max TTL).
 */
export async function verifyOutboundRetryToken(params: {
  secret: string | null | undefined;
  token: string;
  payload: OutboundRetryTokenPayloadInput;
  nowMs?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const canonicalBody = buildCanonicalOutboundRetryBody(params.payload);
  return await verifyDomainToken({
    secret: params.secret,
    domainLabel: OUTBOUND_RETRY_DOMAIN_LABEL,
    token: params.token,
    canonicalBody,
    maxTtlMs: OUTBOUND_TOKEN_TTL_MS,
    nowMs: params.nowMs,
    labelName: "Outbound retry token",
  });
}
