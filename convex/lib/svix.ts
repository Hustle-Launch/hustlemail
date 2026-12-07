/**
 * Fail-closed Svix webhook signature verification using Web Crypto (crypto.subtle).
 * Safe for Convex V8 isolates with zero Node-only dependencies.
 */

const TIMESTAMP_TOLERANCE_SECONDS = 300;
const encoder = new TextEncoder();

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
  const { secret, svixId, svixTimestamp, svixSignature, rawBody } = params;
  if (!secret || !svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "Missing signature inputs" };
  }

  if (!/^\d+$/.test(svixTimestamp)) {
    return { ok: false, reason: "Invalid timestamp" };
  }

  const ts = Number.parseInt(svixTimestamp, 10);
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(now - ts) > TIMESTAMP_TOLERANCE_SECONDS) {
    return { ok: false, reason: "Timestamp outside tolerance window" };
  }

  const secretBody = secret.startsWith("whsec_") ? secret.slice(6) : secret;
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
  const candidates = svixSignature.trim().split(/\s+/);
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

/**
 * Pure Resend webhook HTTP handler used by convex/http.ts.
 * Fails closed when RESEND_WEBHOOK_SECRET is unset and never logs PII.
 */
export async function handleResendWebhookRequest(
  request: Request,
  secret: string | undefined,
  nowSeconds?: number
): Promise<Response> {
  if (!secret) {
    return new Response(
      JSON.stringify({ error: "Webhook secret not configured" }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }

  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response(
      JSON.stringify({ error: "Missing Svix headers" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const rawBody = await request.text();
  const verified = await verifySvixSignature({
    secret,
    svixId,
    svixTimestamp,
    svixSignature,
    rawBody,
    nowSeconds,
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

  const parsed = body as { type?: unknown };
  const eventType = typeof parsed.type === "string" ? parsed.type : "unknown";
  return new Response(
    JSON.stringify({ received: true, eventType, svixId }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
