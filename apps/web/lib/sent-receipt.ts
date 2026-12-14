/**
 * Client/Next.js mirror of `convex/lib/sent_receipt.ts` so `apps/web` stays
 * self-contained (zero `../../convex/*` imports under Vercel Root Directory `apps/web`).
 * Cross-runtime parity is verified by unit tests in `tests/convex.test.js`.
 */

export const SENT_RECEIPT_VERSION = "v1";
export const SENT_RECEIPT_TTL_MS = 10 * 60 * 1000;
export const SENT_RECEIPT_CLOCK_SKEW_MS = 60 * 1000;
const RECEIPT_DOMAIN_LABEL = "hustlemail:sent-receipt:v1";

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

async function deriveReceiptSubkey(rawSecret: string): Promise<CryptoKey> {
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
    encoder.encode(RECEIPT_DOMAIN_LABEL)
  );
  return await crypto.subtle.importKey(
    "raw",
    subkeyMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

export function resolveSentReceiptSecret(
  env: Record<string, string | undefined>
): string | null {
  const explicit = env.SENT_RECEIPT_SECRET?.trim();
  if (explicit) return explicit;
  const resend = env.RESEND_API_KEY?.trim();
  if (resend) return resend;
  return null;
}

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
