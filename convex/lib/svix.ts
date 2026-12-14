/**
 * Fail-closed Svix webhook signature verification using Web Crypto (crypto.subtle).
 * Safe for Convex V8 isolates with zero Node-only dependencies.
 * Enforces streaming 512 KB UTF-8 body cap before HMAC verification and strict header bounds.
 */

const TIMESTAMP_TOLERANCE_SECONDS = 300;
export const MAX_WEBHOOK_BODY_BYTES = 512 * 1024;
const MAX_SVIX_ID_CHARS = 256;
const MAX_SVIX_TIMESTAMP_CHARS = 20;
const MAX_SVIX_SIGNATURE_CHARS = 2048;
const MAX_SVIX_SIGNATURE_CANDIDATES = 10;
const PRINTABLE_ASCII_RE = /^[\x21-\x7e]+$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function decodeBase64(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, "+").replace(/_/g, "/");
  const padded =
    normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Constant-time string comparison over UTF-8 byte buffers.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

/**
 * Reads a Request/Response body with a hard UTF-8 byte limit using streaming chunks
 * so multi-MB payloads are aborted early instead of buffering into V8 memory.
 */
export async function readBoundedText(
  source: Pick<Request, "headers" | "body" | "text">,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; reason: "too_large" }> {
  const contentLengthRaw = source.headers.get("content-length");
  if (contentLengthRaw !== null) {
    const declared = Number.parseInt(contentLengthRaw.trim(), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await source.body?.cancel();
      } catch {
        // ignore stream cancel errors
      }
      return { ok: false, reason: "too_large" };
    }
  }

  if (source.body && typeof source.body.getReader === "function") {
    const reader = source.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel errors
          }
          return { ok: false, reason: "too_large" };
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore lock release errors
      }
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: decoder.decode(merged) };
  }

  const rawText = await source.text();
  if (encoder.encode(rawText).byteLength > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  return { ok: true, text: rawText };
}

/**
 * Verifies a Svix v1 HMAC-SHA256 webhook signature over `${svixId}.${svixTimestamp}.${rawBody}`.
 */
export async function verifySvixSignature(params: {
  secret: string;
  svixId: string;
  svixTimestamp: string;
  svixSignature: string;
  rawBody: string;
  nowSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { svixId, svixTimestamp, svixSignature, rawBody } = params;
  const trimmedSecret =
    typeof params.secret === "string" ? params.secret.trim() : "";

  if (!trimmedSecret || !svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "Missing signature inputs" };
  }

  if (
    svixId.length > MAX_SVIX_ID_CHARS ||
    !PRINTABLE_ASCII_RE.test(svixId)
  ) {
    return { ok: false, reason: "Invalid svix-id" };
  }

  if (
    svixTimestamp.length > MAX_SVIX_TIMESTAMP_CHARS ||
    !/^\d+$/.test(svixTimestamp)
  ) {
    return { ok: false, reason: "Invalid timestamp" };
  }

  if (svixSignature.length > MAX_SVIX_SIGNATURE_CHARS) {
    return { ok: false, reason: "Oversized signature header" };
  }

  const ts = Number.parseInt(svixTimestamp, 10);
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_TOLERANCE_SECONDS) {
    return { ok: false, reason: "Timestamp outside tolerance window" };
  }

  const secretBody = trimmedSecret.startsWith("whsec_")
    ? trimmedSecret.slice(6)
    : trimmedSecret;
  let keyBytes: Uint8Array;
  try {
    keyBytes = decodeBase64(secretBody);
  } catch {
    return { ok: false, reason: "Malformed webhook secret" };
  }

  if (keyBytes.length === 0) {
    return { ok: false, reason: "Empty webhook secret" };
  }

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const macBuffer = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(signedPayload)
  );
  const expectedSig = encodeBase64(new Uint8Array(macBuffer));

  // Svix supports space-delimited multiple signatures: "v1,<b64> v1,<b64>"
  const candidates = svixSignature
    .trim()
    .split(/\s+/)
    .slice(0, MAX_SVIX_SIGNATURE_CANDIDATES);
  for (const candidate of candidates) {
    const commaIdx = candidate.indexOf(",");
    if (commaIdx <= 0) continue;
    const version = candidate.slice(0, commaIdx);
    const sig = candidate.slice(commaIdx + 1);
    if (version === "v1" && constantTimeEqual(sig, expectedSig)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Signature mismatch" };
}

export interface VerifiedWebhookEventContext {
  svixId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

export interface HandleResendWebhookOptions {
  nowSeconds?: number;
  maxBodyBytes?: number;
  onEvent?: (event: VerifiedWebhookEventContext) => Promise<Response>;
}

/**
 * Pure Resend webhook HTTP handler used by convex/http.ts.
 * Fails closed when RESEND_WEBHOOK_SECRET is unset, enforces streaming byte cap
 * before signature verification, and never logs PII.
 */
export async function handleResendWebhookRequest(
  request: Request,
  secret: string | undefined,
  optionsOrNow?: number | HandleResendWebhookOptions
): Promise<Response> {
  const options: HandleResendWebhookOptions =
    typeof optionsOrNow === "number"
      ? { nowSeconds: optionsOrNow }
      : (optionsOrNow ?? {});

  const trimmedSecret = typeof secret === "string" ? secret.trim() : "";
  if (!trimmedSecret) {
    return new Response(
      JSON.stringify({ error: "Webhook secret not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  const svixId = request.headers.get("svix-id")?.trim() ?? "";
  const svixTimestamp = request.headers.get("svix-timestamp")?.trim() ?? "";
  const svixSignature = request.headers.get("svix-signature")?.trim() ?? "";

  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response(
      JSON.stringify({ error: "Missing Svix headers" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (
    svixId.length > MAX_SVIX_ID_CHARS ||
    !PRINTABLE_ASCII_RE.test(svixId) ||
    svixTimestamp.length > MAX_SVIX_TIMESTAMP_CHARS ||
    svixSignature.length > MAX_SVIX_SIGNATURE_CHARS
  ) {
    return new Response(
      JSON.stringify({ error: "Invalid Svix headers" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const maxBytes = options.maxBodyBytes ?? MAX_WEBHOOK_BODY_BYTES;
  const bounded = await readBoundedText(request, maxBytes);
  if (!bounded.ok) {
    return new Response(
      JSON.stringify({ error: "Webhook payload too large" }),
      { status: 413, headers: { "Content-Type": "application/json" } }
    );
  }

  const rawBody = bounded.text;
  const verified = await verifySvixSignature({
    secret: trimmedSecret,
    svixId,
    svixTimestamp,
    svixSignature,
    rawBody,
    nowSeconds: options.nowSeconds,
  });

  if (!verified.ok) {
    return new Response(
      JSON.stringify({ error: "Invalid webhook signature" }),
      { status: 401, headers: { "Content-Type": "application/json" } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON payload" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return new Response(
      JSON.stringify({ error: "Invalid JSON payload" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const payload = body as Record<string, unknown>;
  const eventType =
    typeof payload.type === "string" ? payload.type : "unknown";

  if (options.onEvent) {
    return await options.onEvent({ svixId, eventType, payload });
  }

  return new Response(
    JSON.stringify({ received: true, eventType, svixId }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
