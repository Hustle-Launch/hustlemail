/**
 * V8-safe (zero Node.js imports) DKIM validation, ASN.1 DER SPKI RSA-2048 inspection,
 * RFC 6376 DNS TXT parsing/matching, DNS TXT 255-byte chunking, and retry backoff helpers.
 * Safe to import from Convex V8 queries, mutations, and pure unit tests.
 */

import { truncateUtf8Safe } from "./limits";

export const DKIM_KEY_BITS = 2048;
export const MAX_DKIM_SELECTOR_LEN = 21;
export const MAX_DNS_FQDN_LEN = 253;
export const MAX_DNS_CHECK_VALUE_BYTES = 512;
export const MAX_DNS_ERROR_BYTES = 256;

export const MAX_SCHEDULED_DNS_RETRIES = 12;
export const MAX_SCHEDULED_RESEND_RETRIES = 12;
export const FIRST_AUTO_CHECK_DELAY_MS = 2 * 60_000;
export const DNS_VERIFY_LEASE_MS = 5 * 60_000;
export const MANUAL_VERIFY_COOLDOWN_MS = 10_000;
export const RESEND_SYNC_COOLDOWN_MS = 10_000;
export const MAX_DAILY_RESEND_SYNCS_PER_OWNER = 20;
export const KEYGEN_RETRY_COOLDOWN_MS = 30_000;
export const ROTATION_PREPARE_COOLDOWN_MS = 30_000;
export const STALE_KEYGEN_MS = 2 * 60_000;
export const MAX_KEYGEN_AUTO_ATTEMPTS = 3;
export const MAX_SCHEDULED_VERIFY_BATCH = 10;
export const MAX_RESEND_RECORDS_STORED = 20;
export const MAX_RESEND_RECORD_VALUE_BYTES = 2048;
export const MAX_RESEND_RECORD_HOST_BYTES = 256;
export const MAX_RESEND_META_FIELD_BYTES = 64;
export const MAX_RESEND_DOMAIN_ID_BYTES = 128;
export const RESEND_DOMAIN_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Stepped retry backoff across 12 scheduled attempts (~48 hours total propagation window).
 */
export const DNS_RETRY_BACKOFF_MS: readonly number[] = [
  2 * 60_000, // attempt 1 -> +2m
  5 * 60_000, // attempt 2 -> +5m
  10 * 60_000, // attempt 3 -> +10m
  15 * 60_000, // attempt 4 -> +15m
  30 * 60_000, // attempt 5 -> +30m
  60 * 60_000, // attempt 6 -> +1h
  2 * 60 * 60_000, // attempt 7 -> +2h
  4 * 60 * 60_000, // attempt 8 -> +4h
  6 * 60 * 60_000, // attempt 9 -> +6h
  8 * 60 * 60_000, // attempt 10 -> +8h
  12 * 60 * 60_000, // attempt 11 -> +12h
  12 * 60 * 60_000, // attempt 12 -> terminal
];

export type DkimStatus = "generating" | "pending" | "verified" | "failed";
export type DnsVerificationState = "pending" | "verifying" | "verified" | "failed";
export type DomainStatus = "pending" | "verifying" | "active" | "failed" | "suspended";
export type ResendDomainStatus = "pending" | "verified" | "failed";

export interface ResendDnsRecord {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl?: string;
  priority?: number;
  status?: string;
}

const SELECTOR_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const RSA_ENCRYPTION_OID = new Uint8Array([
  0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
]);
const ASN1_NULL_BYTES = new Uint8Array([0x05, 0x00]);
const DKIM_FWS_RE = /[ \t\r\n]+/g;

export function getNextDnsRetryDelayMs(completedAttempts: number): number {
  const idx = Math.max(
    0,
    Math.min(DNS_RETRY_BACKOFF_MS.length - 1, Math.floor(completedAttempts) - 1)
  );
  return DNS_RETRY_BACKOFF_MS[idx];
}

export function normalizeDkimSelector(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const selector = raw.trim().toLowerCase();
  if (!selector || selector.length > 63 || !SELECTOR_LABEL_RE.test(selector)) {
    return null;
  }
  return selector;
}

export function isValidDkimSelector(raw: unknown): boolean {
  return normalizeDkimSelector(raw) !== null;
}

export function isValidDkimFqdn(selector: string, domain: string): boolean {
  const normSel = normalizeDkimSelector(selector);
  if (!normSel) return false;
  const fqdn = `${normSel}._domainkey.${domain.trim().toLowerCase()}`;
  return fqdn.length <= MAX_DNS_FQDN_LEN;
}

/**
 * Generates a V8-safe deterministic-format nonce for keygen CAS fencing
 * (not secret cryptographic key material; purely a collision-resistant run token).
 */
export function createGenerationNonce(nowMs: number = Date.now()): string {
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  return `kg_${nowMs.toString(36)}_${rand}`;
}

export function createVerifyLockId(nowMs: number = Date.now()): string {
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  return `vl_${nowMs.toString(36)}_${rand}`;
}

export function createResendLockId(nowMs: number = Date.now()): string {
  const rand = Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, "0");
  return `rl_${nowMs.toString(36)}_${rand}`;
}

/**
 * Non-ellipsis DNS field sanitizer for copyable DNS record fields (host, value, type, ttl).
 * Strips ASCII control characters and trims; returns `null` when empty or exceeding `maxBytes`
 * UTF-8 bytes so copyable DKIM/SPF/MX values are NEVER silently corrupted with a trailing "…".
 */
export function sanitizeCopyableDnsField(
  raw: unknown,
  maxBytes: number
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(CONTROL_CHAR_RE, "").trim();
  if (!cleaned) return null;
  const check = truncateUtf8Safe(cleaned, maxBytes);
  if (check.truncated) return null;
  return check.value;
}

/**
 * Formats the full canonical lowercase FQDN for a relative DNS record host under `domainName`,
 * safely handling root `@`/empty hosts, trailing dots, and already-qualified FQDNs.
 *
 * When `options.apexRelative === true` (for Resend `records[].name`, which returns subdomain
 * labels relative to the registrable apex zone, e.g. `send.mail` under `mail.acme.com` or
 * `mail.acme.co.uk`), matches ONLY strict sub-labels ending in `.${prefix}` (never bare
 * `host === prefix`) so apex domains on multi-label TLDs (`send.co.uk`) and domain-relative
 * records (`app` under `app.acme.com`, `custom_return_path: "send"` under `send.acme.com`)
 * never lose a label.
 */
export function formatFullDnsHost(
  host: string,
  domainName: string,
  options?: { apexRelative?: boolean }
): string {
  const cleanDomain = domainName.trim().replace(/\.+$/, "").toLowerCase();
  const cleanHost = host.trim().replace(/\.+$/, "").toLowerCase();
  if (!cleanHost || cleanHost === "@") return cleanDomain;
  if (cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`)) {
    return cleanHost;
  }

  if (options?.apexRelative) {
    const domainLabels = cleanDomain.split(".");
    // For multi-level subdomains (e.g. `mail.acme.com`, `mail.acme.co.uk`, `a.b.acme.com`),
    // Resend returns hosts relative to the parent zone (e.g. `send.mail` or `resend._domainkey.a.b`).
    // Check longest leading subdomain prefix first, requiring a sub-label before `.${prefix}`
    // and at least 2 labels remaining in `parentZone`.
    if (domainLabels.length >= 3) {
      for (let prefixLen = domainLabels.length - 2; prefixLen >= 1; prefixLen--) {
        const prefix = domainLabels.slice(0, prefixLen).join(".");
        const parentZone = domainLabels.slice(prefixLen).join(".");
        if (cleanHost.endsWith(`.${prefix}`)) {
          return `${cleanHost}.${parentZone}`;
        }
      }
    }
  }

  return `${cleanHost}.${cleanDomain}`;
}

function decodeStrictBase64ToBytes(raw: string): Uint8Array | null {
  if (
    typeof raw !== "string" ||
    raw.length === 0 ||
    raw.length % 4 !== 0 ||
    !STRICT_BASE64_RE.test(raw)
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
    return bytes;
  } catch {
    return null;
  }
}

interface DerTlv {
  tag: number;
  headerLen: number;
  valueStart: number;
  valueLen: number;
  nextOffset: number;
}

function readDerTlv(bytes: Uint8Array, offset: number, end: number): DerTlv | null {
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
    // Reject non-minimal DER length encodings
    if (valueLen < 128) return null;
    if (numOctets > 1 && bytes[offset + 2] === 0) return null;
  }

  const valueStart = offset + headerLen;
  const nextOffset = valueStart + valueLen;
  if (nextOffset > end) return null;

  return { tag, headerLen, valueStart, valueLen, nextOffset };
}

function bytesEqual(a: Uint8Array, aStart: number, b: Uint8Array): boolean {
  if (aStart + b.length > a.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[aStart + i] !== b[i]) return false;
  }
  return true;
}

/**
 * Minimal strict ASN.1 DER SubjectPublicKeyInfo (SPKI) validator for RSA keys (V8-safe).
 * Verifies exact SPKI SEQUENCE -> AlgorithmIdentifier(rsaEncryption OID 1.2.840.113549.1.1.1)
 * -> BIT STRING -> RSAPublicKey SEQUENCE { INTEGER modulus (>= minBits), INTEGER exponent (>= 3, odd) }.
 */
export function parseRsaSpkiPublicKeyBits(
  publicKeyBase64: string
): { valid: true; modulusBits: number } | { valid: false } {
  if (typeof publicKeyBase64 !== "string") return { valid: false };
  const trimmed = publicKeyBase64.trim();
  if (!trimmed || trimmed === "pending" || trimmed.length < 300 || trimmed.length > 4096) {
    return { valid: false };
  }

  const der = decodeStrictBase64ToBytes(trimmed);
  if (!der || der.length < 250) return { valid: false };

  // Outer SPKI SEQUENCE
  const outer = readDerTlv(der, 0, der.length);
  if (!outer || outer.tag !== 0x30 || outer.nextOffset !== der.length) {
    return { valid: false };
  }

  // AlgorithmIdentifier SEQUENCE
  const algSeq = readDerTlv(der, outer.valueStart, outer.nextOffset);
  if (!algSeq || algSeq.tag !== 0x30) return { valid: false };

  // AlgorithmIdentifier MUST be exact rsaEncryption OID followed by ASN.1 NULL (0x05 0x00)
  if (
    algSeq.valueLen !== RSA_ENCRYPTION_OID.length + ASN1_NULL_BYTES.length ||
    !bytesEqual(der, algSeq.valueStart, RSA_ENCRYPTION_OID) ||
    !bytesEqual(der, algSeq.valueStart + RSA_ENCRYPTION_OID.length, ASN1_NULL_BYTES)
  ) {
    return { valid: false };
  }

  // SubjectPublicKey BIT STRING
  const bitStr = readDerTlv(der, algSeq.nextOffset, outer.nextOffset);
  if (
    !bitStr ||
    bitStr.tag !== 0x03 ||
    bitStr.nextOffset !== outer.nextOffset ||
    bitStr.valueLen < 10
  ) {
    return { valid: false };
  }
  // Unused bits octet must be 0
  if (der[bitStr.valueStart] !== 0x00) return { valid: false };

  const keyStart = bitStr.valueStart + 1;
  const keyEnd = bitStr.nextOffset;

  // Inner RSAPublicKey SEQUENCE { modulus INTEGER, publicExponent INTEGER }
  const rsaSeq = readDerTlv(der, keyStart, keyEnd);
  if (!rsaSeq || rsaSeq.tag !== 0x30 || rsaSeq.nextOffset !== keyEnd) {
    return { valid: false };
  }

  const modInt = readDerTlv(der, rsaSeq.valueStart, rsaSeq.nextOffset);
  if (!modInt || modInt.tag !== 0x02 || modInt.valueLen < 2) {
    return { valid: false };
  }
  // Minimal DER positive integer: high bit cannot be set without leading 0x00,
  // and a leading 0x00 is ONLY permitted when the next octet has bit 7 set.
  if ((der[modInt.valueStart] & 0x80) !== 0) return { valid: false };

  let modPos = modInt.valueStart;
  let modLen = modInt.valueLen;
  if (der[modPos] === 0x00) {
    if (modLen < 2 || (der[modPos + 1] & 0x80) === 0) return { valid: false };
    modPos += 1;
    modLen -= 1;
  }
  if (modLen <= 0 || der[modPos] === 0x00) return { valid: false };
  // RSA modulus must be odd
  if ((der[modInt.nextOffset - 1] & 1) === 0) return { valid: false };

  // Compute exact bit length of positive modulus
  const firstByte = der[modPos];
  let msbBits = 0;
  for (let b = firstByte; b > 0; b >>= 1) {
    msbBits += 1;
  }
  const modulusBits = (modLen - 1) * 8 + msbBits;

  // Validate publicExponent INTEGER: minimal DER positive integer, odd, >= 3 (rejects e=1 / 02 02 00 01)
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

export function isValidDkimPublicKey(
  raw: unknown,
  minBits: number = DKIM_KEY_BITS
): boolean {
  if (typeof raw !== "string") return false;
  const parsed = parseRsaSpkiPublicKeyBits(raw);
  return parsed.valid && parsed.modulusBits >= minBits;
}

/**
 * Single authoritative predicate gating DKIM signing, outbound sending, and attachment upload.
 * Keeps healthy active domains send-ready during in-flight DNS re-checks (`verifying` with
 * `dnsVerifyPreviousState === "verified"`), while remaining fail-closed for SPF-failed or
 * unverified domains.
 */
export function isDomainDkimVerified(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
}): boolean {
  const verifiedOrActiveRecheck =
    domain.dnsVerificationState === "verified" ||
    (domain.dnsVerificationState === "verifying" &&
      domain.dnsVerifyPreviousState === "verified" &&
      (domain.status === undefined || domain.status === "active"));

  return (
    domain.dkimStatus === "verified" &&
    verifiedOrActiveRecheck &&
    isValidDkimSelector(domain.dkimSelector) &&
    isValidDkimPublicKey(domain.dkimPublicKey)
  );
}

/**
 * Single authoritative predicate indicating a domain is active AND DKIM-verified for outbound mail.
 */
export function isDomainSendReady(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
}): boolean {
  return domain.status === "active" && isDomainDkimVerified(domain);
}

/**
 * Single authoritative predicate indicating a custom domain is synced AND verified in Resend
 * for direct custom-domain outbound sending (`from: mailbox@customdomain.com`).
 */
export function isDomainResendVerified(domain: {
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

export function formatDkimTxtValue(publicKeyBase64: string): string {
  return `v=DKIM1; k=rsa; p=${publicKeyBase64.trim()}`;
}

/**
 * Splits a DNS TXT record value into <=255-byte chunks (RFC 1035 §3.3.14) for DNS providers
 * such as Route 53 or BIND zone files that require explicit multi-string quoting.
 */
export function splitDnsTxtChunks(
  value: string,
  maxChunkLen: number = 255
): string[] {
  const safeMax = Math.max(1, Math.min(255, Math.floor(maxChunkLen)));
  if (!value) return [];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += safeMax) {
    chunks.push(value.slice(i, i + safeMax));
  }
  return chunks;
}

export function formatZoneFileTxtValue(
  value: string,
  maxChunkLen: number = 255
): string {
  return splitDnsTxtChunks(value, maxChunkLen)
    .map((chunk) => `"${chunk.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(" ");
}

export interface ParsedDkimTxtRecord {
  version: string;
  keyType: string;
  publicKey: string;
  hashes?: string[];
  services?: string[];
  raw: string;
}

export type ParseDkimTxtResult =
  | { ok: true; record: ParsedDkimTxtRecord }
  | { ok: false; reason: string };

/**
 * Strict RFC 6376 §3.2 / §3.6.1 DKIM TXT tag-list parser.
 * - Rejects duplicate tag names (e.g., `p=<valid>; p=`).
 * - Requires `v=DKIM1` when checking HustleMail-provisioned records.
 * - Defaults omitted `k=` to `"rsa"` per RFC 6376 §3.6.1; rejects non-RSA key types.
 * - If `h=` is present, requires `sha256`.
 * - If `s=` is present, requires `*` or `email`.
 * - Strips internal FWS/whitespace inside `p=` and rejects empty (revoked) keys.
 */
export function parseDkimTxtRecord(raw: string): ParseDkimTxtResult {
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
      // Allow trailing semicolon only
      if (i === segments.length - 1) continue;
      return { ok: false, reason: "Malformed empty tag in DKIM TXT record" };
    }

    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) {
      return { ok: false, reason: "Malformed tag=value syntax in DKIM TXT record" };
    }
    // RFC 6376 §3.2: tag names are case-sensitive lowercase (V=/K=/P= fail at receiving MTAs)
    const name = part.slice(0, eqIdx).replace(/^[ \t]+|[ \t]+$/g, "");
    const val = part.slice(eqIdx + 1).replace(/^[ \t]+|[ \t]+$/g, "");
    if (!/^[a-z][a-z0-9_]*$/.test(name)) {
      return {
        ok: false,
        reason: `Invalid DKIM tag name "${sanitizeDnsText(name, 32)}" (tags must be lowercase)`,
      };
    }
    if (tags.has(name)) {
      return {
        ok: false,
        reason: `Duplicate DKIM tag "${sanitizeDnsText(name, 32)}" is not allowed`,
      };
    }
    if (firstTagName === null) {
      firstTagName = name;
    }
    tags.set(name, val);
  }

  const version = tags.get("v");
  if (firstTagName !== "v" || version !== "DKIM1") {
    return { ok: false, reason: 'DKIM TXT record must start with "v=DKIM1"' };
  }

  // RFC 6376 §3.6.1: `k=` defaults to lowercase `"rsa"` if omitted
  const keyType = tags.get("k") ?? "rsa";
  if (keyType !== "rsa") {
    return {
      ok: false,
      reason: `Unsupported DKIM key type "k=${sanitizeDnsText(keyType, 32)}" (expected rsa)`,
    };
  }

  let hashes: string[] | undefined;
  if (tags.has("h")) {
    hashes = (tags.get("h") ?? "")
      .split(":")
      .map((item) => item.replace(/^[ \t]+|[ \t]+$/g, ""))
      .filter(Boolean);
    if (!hashes.includes("sha256")) {
      return {
        ok: false,
        reason: 'DKIM "h=" tag must allow sha256',
      };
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
    return { ok: false, reason: 'Missing "p=" public key tag in DKIM TXT record' };
  }
  // RFC 6376 §3.6.1: strip ASCII FWS only (never silently strip non-ASCII Unicode spaces like U+00A0)
  const publicKey = (tags.get("p") ?? "").replace(DKIM_FWS_RE, "");
  if (!publicKey) {
    return {
      ok: false,
      reason: 'DKIM key is revoked ("p=" is empty)',
    };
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
    record: {
      version,
      keyType,
      publicKey,
      hashes,
      services,
      raw: trimmed,
    },
  };
}

/**
 * Evaluates a DNS TXT RRset at `<selector>._domainkey.<domain>` against an exact expected
 * RSA-2048 SPKI base64 public key per RFC 6376 §3.6.2.2.
 * Rejects multiple TXT records at the selector host (permerror at receiving MTAs).
 */
export function evaluateDkimTxtLookup(
  txtRecords: ReadonlyArray<ReadonlyArray<string>>,
  expectedPublicKeyBase64: string
): {
  matched: boolean;
  actualSummary: string;
  failureReason?: string;
} {
  if (!isValidDkimPublicKey(expectedPublicKeyBase64)) {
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

  // RFC 6376 §3.6.2.2: selector RRset MUST contain a single TXT record
  if (joined.length > 1) {
    return {
      matched: false,
      actualSummary: `Multiple TXT records found (${joined.length}) — keep only one DKIM TXT record at this host`,
      failureReason: "Multiple TXT records exist at the DKIM selector host",
    };
  }

  const candidate = joined[0];
  const parsed = parseDkimTxtRecord(candidate);
  if (!parsed.ok) {
    return {
      matched: false,
      actualSummary: `${parsed.reason}: ${sanitizeDnsText(candidate, 180)}`,
      failureReason: parsed.reason,
    };
  }

  const expectedClean = expectedPublicKeyBase64.trim();
  if (parsed.record.publicKey !== expectedClean) {
    return {
      matched: false,
      actualSummary:
        "DKIM TXT record found, but public key does not match the generated key for this domain",
      failureReason: "DKIM public key in DNS does not match the generated key",
    };
  }

  return {
    matched: true,
    actualSummary: sanitizeDnsText(candidate, MAX_DNS_CHECK_VALUE_BYTES),
  };
}

/**
 * Strips control characters and enforces strict `<= maxBytes` UTF-8 bounds on untrusted
 * external DNS strings before persisting them into Convex `domains` documents.
 */
export function sanitizeDnsText(raw: string, maxBytes: number): string {
  const safeMax = Math.max(0, Math.floor(maxBytes));
  const cleaned = raw.replace(CONTROL_CHAR_RE, " ").trim();
  const full = truncateUtf8Safe(cleaned, safeMax);
  if (!full.truncated) return full.value;
  if (safeMax <= 3) return full.value;
  const shortened = truncateUtf8Safe(cleaned, safeMax - 3);
  return `${shortened.value}…`;
}
