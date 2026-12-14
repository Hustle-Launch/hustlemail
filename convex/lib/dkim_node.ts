"use node";

/**
 * Node.js-only DKIM cryptographic operations:
 * - 2048-bit RSA keypair generation (`spki` DER base64 + `pkcs8` PEM)
 * - CSPRNG per-domain selector generation (`hm<YYYYMM><8-hex>`, <= 16 chars)
 * - Authenticated at-rest private-key encryption (HKDF-SHA256 + random 16-byte salt +
 *   AES-256-GCM with 12-byte IV, explicit 16-byte auth tag, and AAD `${domainId}:${selector}:v1`)
 * - RFC 6376 `relaxed/relaxed` RSA-SHA256 `DKIM-Signature` header generation and verification
 *
 * IMPORTANT: Contains zero Convex queries or mutations and MUST keep `"use node";` at line 1
 * so Convex bundles it exclusively in the Node.js runtime.
 */

import crypto from "node:crypto";
import { DKIM_KEY_BITS, normalizeDkimSelector } from "./dkim_shared";

const HKDF_INFO = Buffer.from("hustlemail:dkim-private-key:v1", "utf8");
const ENVELOPE_VERSION = "v1";
const SALT_BYTES = 16;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const DERIVED_KEY_BYTES = 32;

const HEX_ONLY_RE = /^[0-9a-f]+$/i;
const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const HEADER_NAME_FTEXT_RE = /^[\x21-\x39\x3b-\x7e]+$/;
const RFC1035_DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const BARE_CRLF_RE = /\r|\n/;
const SINGLETON_OVERSIGN_HEADERS = [
  "from",
  "subject",
  "to",
  "date",
  "message-id",
] as const;

export interface GeneratedDkimKeyPair {
  selector: string;
  publicKeyBase64: string;
  privateKeyPem: string;
}

export interface ResolvedDkimEncryptionKeys {
  primary: Buffer;
  previous?: Buffer;
}

/**
 * Generates a unique, RFC 1035 / RFC 6376 compliant selector <= 16 characters:
 * `hm<YYYYMM><8-hex-csprng>` (fits within the 21-char budget for 220-char domains).
 */
export function generateDkimSelector(nowMs: number = Date.now()): string {
  const date = new Date(nowMs);
  const yyyy = String(date.getUTCFullYear());
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const suffix = crypto.randomBytes(4).toString("hex");
  return `hm${yyyy}${mm}${suffix}`;
}

/**
 * Generates a real 2048-bit RSA keypair for per-domain DKIM signing.
 * Public key is base64-encoded ASN.1 DER SubjectPublicKeyInfo (RFC 6376 §3.6.1 `p=`).
 */
export function generateDkimKeyPair(
  nowMs: number = Date.now()
): GeneratedDkimKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: DKIM_KEY_BITS,
    publicExponent: 0x10001,
    publicKeyEncoding: {
      type: "spki",
      format: "der",
    },
    privateKeyEncoding: {
      type: "pkcs8",
      format: "pem",
    },
  });

  return {
    selector: generateDkimSelector(nowMs),
    publicKeyBase64: publicKey.toString("base64"),
    privateKeyPem: privateKey,
  };
}

function decodeStrictBase64Buffer(raw: string): Buffer | null {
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
  const buf = Buffer.from(raw, "base64");
  if (buf.toString("base64") !== raw) {
    return null;
  }
  return buf;
}

/**
 * Parses a >=256-bit master encryption key from env string.
 * Precedence: even-length pure hex checked BEFORE length gating so 44–60 char hex keys
 * (176–240 bits) can NEVER fall through into base64 decoding.
 */
export function parseMasterEncryptionKey(raw: string | undefined): Buffer | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.length % 2 === 0 && HEX_ONLY_RE.test(trimmed)) {
    const buf = Buffer.from(trimmed, "hex");
    return buf.length >= DERIVED_KEY_BYTES ? buf : null;
  }

  const buf = decodeStrictBase64Buffer(trimmed);
  if (buf && buf.length >= DERIVED_KEY_BYTES) {
    return buf;
  }

  return null;
}

/**
 * Resolves `DKIM_ENCRYPTION_KEY` (required) and optional `DKIM_ENCRYPTION_KEY_PREVIOUS`
 * (decrypt-only rollover key). Fails closed if primary is absent/weak or previous is malformed.
 */
export function resolveDkimEncryptionKeys(
  env: Record<string, string | undefined> = process.env
): ResolvedDkimEncryptionKeys {
  const primary = parseMasterEncryptionKey(env.DKIM_ENCRYPTION_KEY);
  if (!primary) {
    throw new Error(
      "DKIM_ENCRYPTION_KEY is not configured or is weaker than 256 bits"
    );
  }

  const rawPrevious = env.DKIM_ENCRYPTION_KEY_PREVIOUS?.trim();
  if (!rawPrevious) {
    return { primary };
  }

  const previous = parseMasterEncryptionKey(rawPrevious);
  if (!previous) {
    throw new Error(
      "DKIM_ENCRYPTION_KEY_PREVIOUS is malformed or weaker than 256 bits"
    );
  }

  return { primary, previous };
}

function deriveRecordEncryptionKey(masterKey: Buffer, salt: Buffer): Buffer {
  return Buffer.from(
    crypto.hkdfSync("sha256", masterKey, salt, HKDF_INFO, DERIVED_KEY_BYTES)
  );
}

export function buildDkimKeyAad(domainId: string, selector: string): string {
  return `${domainId.trim()}:${selector.trim().toLowerCase()}:v1`;
}

/**
 * Encrypts a DKIM private key PEM with HKDF-SHA256 (per-record 16-byte CSPRNG salt)
 * + AES-256-GCM (12-byte CSPRNG IV, explicit 16-byte auth tag, domain+selector AAD).
 * Envelope format: `v1:<b64salt16>:<b64iv12>:<b64tag16>:<b64ct>`.
 */
export function encryptDkimPrivateKey(
  privateKeyPem: string,
  aad: string,
  primaryKey: Buffer
): string {
  if (!privateKeyPem || !aad || primaryKey.length < DERIVED_KEY_BYTES) {
    throw new Error("Invalid DKIM encryption inputs");
  }

  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const derivedKey = deriveRecordEncryptionKey(primaryKey, salt);

  try {
    const cipher = crypto.createCipheriv("aes-256-gcm", derivedKey, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    cipher.setAAD(Buffer.from(aad, "utf8"));
    const ciphertext = Buffer.concat([
      cipher.update(Buffer.from(privateKeyPem, "utf8")),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    if (authTag.length !== AUTH_TAG_BYTES) {
      throw new Error("Unexpected AES-GCM authentication tag length");
    }

    return [
      ENVELOPE_VERSION,
      salt.toString("base64"),
      iv.toString("base64"),
      authTag.toString("base64"),
      ciphertext.toString("base64"),
    ].join(":");
  } finally {
    derivedKey.fill(0);
  }
}

function decryptWithSingleMasterKey(params: {
  salt: Buffer;
  iv: Buffer;
  authTag: Buffer;
  ciphertext: Buffer;
  aad: string;
  masterKey: Buffer;
}): string {
  const derivedKey = deriveRecordEncryptionKey(params.masterKey, params.salt);
  try {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      derivedKey,
      params.iv,
      { authTagLength: AUTH_TAG_BYTES }
    );
    decipher.setAAD(Buffer.from(params.aad, "utf8"));
    decipher.setAuthTag(params.authTag);
    const plaintext = Buffer.concat([
      decipher.update(params.ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } finally {
    derivedKey.fill(0);
  }
}

/**
 * Decrypts a `v1:<b64salt16>:<b64iv12>:<b64tag16>:<b64ct>` envelope with strict tag/IV/salt
 * length assertions and AAD verification. Tries `primary`, then optional `previous` rollover key.
 */
export function decryptDkimPrivateKey(
  envelope: string,
  aad: string,
  keys: ResolvedDkimEncryptionKeys
): string {
  if (
    typeof envelope !== "string" ||
    !aad ||
    !keys?.primary ||
    keys.primary.length < DERIVED_KEY_BYTES ||
    (keys.previous && keys.previous.length < DERIVED_KEY_BYTES)
  ) {
    throw new Error("Invalid encrypted DKIM key envelope");
  }

  const parts = envelope.trim().split(":");
  if (parts.length !== 5 || parts[0] !== ENVELOPE_VERSION) {
    throw new Error("Malformed encrypted DKIM key envelope");
  }

  const salt = decodeStrictBase64Buffer(parts[1]);
  const iv = decodeStrictBase64Buffer(parts[2]);
  const authTag = decodeStrictBase64Buffer(parts[3]);
  const ciphertext = decodeStrictBase64Buffer(parts[4]);

  if (
    !salt ||
    !iv ||
    !authTag ||
    !ciphertext ||
    salt.length !== SALT_BYTES ||
    iv.length !== IV_BYTES ||
    authTag.length !== AUTH_TAG_BYTES ||
    ciphertext.length === 0
  ) {
    throw new Error("Invalid encrypted DKIM key parameters");
  }

  try {
    return decryptWithSingleMasterKey({
      salt,
      iv,
      authTag,
      ciphertext,
      aad,
      masterKey: keys.primary,
    });
  } catch {
    if (keys.previous) {
      try {
        return decryptWithSingleMasterKey({
          salt,
          iv,
          authTag,
          ciphertext,
          aad,
          masterKey: keys.previous,
        });
      } catch {
        throw new Error("Failed to decrypt DKIM private key");
      }
    }
    throw new Error("Failed to decrypt DKIM private key");
  }
}

/**
 * Quoted-string-safe RFC 5322 `From` domain extraction:
 * - Unfolds valid RFC 5322 header folding first; rejects bare CR/LF.
 * - Rejects multi-mailbox `From` headers (unquoted `,`, `;`, `:`, `@` before `<`, multiple `<` or `>`).
 * - Validates extracted domain strictly against RFC 1035 domain syntax so inputs like
 *   `"user@allowed.com" <spoof@evil.com>` or `attacker@evil.com, <ok@allowed.com>` cannot pass.
 */
export function extractFromHeaderDomain(fromHeader: string): string | null {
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
      if (ch === "," || ch === ";" || ch === ":") {
        return null;
      }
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
    if (unquotedAtBeforeAngle) return null;
    if (closeAngle <= openAngle) return null;
    if (cleaned.slice(closeAngle + 1).replace(/^[ \t]+|[ \t]+$/g, "").length > 0) {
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

export function isDomainAligned(fromDomain: string, signingDomain: string): boolean {
  const fromNorm = fromDomain.trim().toLowerCase();
  const signNorm = signingDomain.trim().toLowerCase();
  if (!RFC1035_DOMAIN_RE.test(fromNorm) || !RFC1035_DOMAIN_RE.test(signNorm)) {
    return false;
  }
  return fromNorm === signNorm || fromNorm.endsWith(`.${signNorm}`);
}

/**
 * RFC 6376 §3.4.4 relaxed body canonicalization.
 * - Normalizes line endings to CRLF.
 * - Reduces every WSP sequence (`[ \t]+`) within a line to a single SP.
 * - Strips trailing WSP before CRLF on every line.
 * - Ignores all empty lines at the end of the message body.
 * - Empty body canonicalizes to `""` (SHA-256 = `47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=`),
 *   NOT `"\r\n"`.
 */
export function canonicalizeBodyRelaxed(body: string): string {
  if (!body) return "";
  const normalized = body.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n").map((line) =>
    line.replace(/[ \t]+$/g, "").replace(/[ \t]+/g, " ")
  );

  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  if (lines.length === 0) return "";
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * RFC 6376 §3.4.2 relaxed header canonicalization.
 * Uses RFC 5234 ASCII WSP (`SP`/`HTAB`) trimming only so Unicode whitespace in UTF-8
 * headers is preserved intact. Returns `lowercase-name:canonicalized-value` (no CRLF).
 */
export function canonicalizeHeaderRelaxed(name: string, value: string): string {
  const lowerName = name.replace(/^[ \t]+|[ \t]+$/g, "").toLowerCase();
  const unfolded = value.replace(/\r?\n[ \t]+/g, " ");
  const collapsed = unfolded
    .replace(/[ \t]+/g, " ")
    .replace(/^[ \t]+|[ \t]+$/g, "");
  return `${lowerName}:${collapsed}`;
}

function validateAndNormalizeHeaders(
  headers: Record<string, string>
): Array<{ name: string; lowerName: string; value: string }> {
  const entries: Array<{ name: string; lowerName: string; value: string }> = [];
  const seenLower = new Set<string>();

  for (const [rawName, rawValue] of Object.entries(headers)) {
    if (BARE_CRLF_RE.test(rawName)) {
      throw new Error("Header injection detected in header name");
    }
    const name = rawName.replace(/^[ \t]+|[ \t]+$/g, "");
    if (!name || !HEADER_NAME_FTEXT_RE.test(name)) {
      throw new Error(`Invalid email header name: "${rawName}"`);
    }
    if (typeof rawValue !== "string") {
      throw new Error(`Invalid email header value for "${name}"`);
    }
    // Allow folded lines (`\r\n ` or `\r\n\t`) while rejecting bare CR/LF injection
    const withoutValidFolding = rawValue.replace(/\r?\n[ \t]+/g, " ");
    if (BARE_CRLF_RE.test(withoutValidFolding)) {
      throw new Error(`Header injection detected in "${name}"`);
    }

    const lowerName = name.toLowerCase();
    if (lowerName === "dkim-signature") {
      continue; // RFC 6376 §5.4: never include DKIM-Signature in h=
    }
    if (seenLower.has(lowerName)) {
      throw new Error(`Duplicate header "${lowerName}" in signing map`);
    }
    seenLower.add(lowerName);
    entries.push({ name, lowerName, value: rawValue });
  }

  return entries;
}

/**
 * Signs an email message using RFC 6376 `rsa-sha256` with `relaxed/relaxed` canonicalization.
 * - Requires a valid `From` header aligned with `domain` (exact or subdomain).
 * - Always includes `from` in `h=` and oversigns singleton headers (`from`, `subject`, `to`,
 *   `date`, `message-id`) per RFC 6376 §5.4.1 to block transit header-prepending attacks.
 * - Hashes the `dkim-signature:` header with empty `b=` and NO trailing CRLF (RFC 6376 §3.7).
 */
export function signDkimHeader(params: {
  privateKeyPem: string;
  domain: string;
  selector: string;
  headers: Record<string, string>;
  body: string;
  timestampSec?: number;
}): string {
  const signingDomain = params.domain.trim().toLowerCase();
  const selector = normalizeDkimSelector(params.selector);
  if (!RFC1035_DOMAIN_RE.test(signingDomain) || !selector) {
    throw new Error("Invalid DKIM signing domain or selector");
  }

  const normalizedHeaders = validateAndNormalizeHeaders(params.headers);
  const headerByLower = new Map(
    normalizedHeaders.map((entry) => [entry.lowerName, entry])
  );

  const fromEntry = headerByLower.get("from");
  if (!fromEntry) {
    throw new Error('DKIM signing requires a "From" header');
  }
  const fromDomain = extractFromHeaderDomain(fromEntry.value);
  if (!fromDomain || !isDomainAligned(fromDomain, signingDomain)) {
    throw new Error(
      `DKIM signing rejected: From domain does not align with ${signingDomain}`
    );
  }

  // Build deterministic h= list: present headers first (starting with from), plus oversign
  // entries for critical singleton headers per RFC 6376 §5.4.1.
  const signedOrder: string[] = [];
  const presentNames = normalizedHeaders.map((h) => h.lowerName);
  presentNames.sort((a, b) => {
    if (a === "from") return -1;
    if (b === "from") return 1;
    return a.localeCompare(b);
  });
  for (const name of presentNames) {
    signedOrder.push(name);
  }
  for (const singleton of SINGLETON_OVERSIGN_HEADERS) {
    signedOrder.push(singleton);
  }

  const canonBody = canonicalizeBodyRelaxed(params.body);
  const bodyHash = crypto
    .createHash("sha256")
    .update(canonBody, "utf8")
    .digest("base64");

  const timestampSec =
    typeof params.timestampSec === "number" &&
    Number.isFinite(params.timestampSec)
      ? Math.floor(params.timestampSec)
      : Math.floor(Date.now() / 1000);

  const dkimHeaderPrefix =
    `v=1; a=rsa-sha256; c=relaxed/relaxed; d=${signingDomain}; s=${selector}; ` +
    `t=${timestampSec}; h=${signedOrder.join(":")}; bh=${bodyHash}; b=`;

  // Assemble signing input: each present header in order followed by CRLF, then
  // canonicalized `dkim-signature:<prefix>` with NO trailing CRLF (RFC 6376 §3.7).
  // Oversigned second occurrences of singleton headers do not add duplicate lines when only
  // one copy is present in the message (per RFC 6376 §5.4.1 / §3.7 bottom-up consumption).
  const consumed = new Set<string>();
  const headerLines: string[] = [];
  for (const name of signedOrder) {
    if (consumed.has(name)) continue;
    const entry = headerByLower.get(name);
    if (entry) {
      consumed.add(name);
      headerLines.push(canonicalizeHeaderRelaxed(entry.name, entry.value));
    }
  }

  const canonDkimHeader = canonicalizeHeaderRelaxed(
    "dkim-signature",
    dkimHeaderPrefix
  );
  const signingInput =
    headerLines.length > 0
      ? `${headerLines.join("\r\n")}\r\n${canonDkimHeader}`
      : canonDkimHeader;

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput, "utf8");
  signer.end();
  const signatureBase64 = signer.sign(params.privateKeyPem, "base64");

  return `${dkimHeaderPrefix}${signatureBase64}`;
}

/**
 * Cryptographically verifies an RFC 6376 `DKIM-Signature` header against an SPKI DER base64
 * RSA public key (>= 2048 bits) using constant-time `bh=` comparison.
 */
export function verifyDkimSignature(params: {
  publicKeyBase64: string;
  dkimSignatureHeader: string;
  headers: Record<string, string>;
  body: string;
}): { valid: boolean; reason?: string } {
  let publicKeyObj: crypto.KeyObject;
  try {
    publicKeyObj = crypto.createPublicKey({
      key: Buffer.from(params.publicKeyBase64.trim(), "base64"),
      format: "der",
      type: "spki",
    });
  } catch {
    return { valid: false, reason: "Invalid SPKI public key" };
  }

  if (
    publicKeyObj.asymmetricKeyType !== "rsa" ||
    (publicKeyObj.asymmetricKeyDetails?.modulusLength ?? 0) < DKIM_KEY_BITS
  ) {
    return { valid: false, reason: "Public key must be RSA >= 2048 bits" };
  }

  const rawSig = params.dkimSignatureHeader
    .replace(/^dkim-signature:[ \t]*/i, "")
    .replace(/^[ \t]+|[ \t]+$/g, "");

  const tags = new Map<string, string>();
  const segments = rawSig.split(";");
  for (let i = 0; i < segments.length; i++) {
    const part = segments[i].replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
    if (!part) {
      if (i === segments.length - 1) continue;
      return { valid: false, reason: "Malformed empty DKIM-Signature tag" };
    }
    const eq = part.indexOf("=");
    if (eq <= 0) return { valid: false, reason: "Malformed DKIM-Signature tag" };
    const k = part.slice(0, eq).replace(/^[ \t]+|[ \t]+$/g, "");
    const v = part.slice(eq + 1).replace(/^[ \t]+|[ \t]+$/g, "");
    if (!/^[a-z][a-z0-9_]*$/.test(k)) {
      return { valid: false, reason: `Invalid DKIM-Signature tag "${k}"` };
    }
    if (tags.has(k)) return { valid: false, reason: `Duplicate tag "${k}"` };
    tags.set(k, v);
  }

  if (tags.get("v") !== "1" || tags.get("a") !== "rsa-sha256") {
    return { valid: false, reason: "Unsupported DKIM version or algorithm" };
  }
  if (tags.get("c") !== "relaxed/relaxed") {
    return { valid: false, reason: "Unsupported DKIM canonicalization" };
  }
  const dVal = tags.get("d") ?? "";
  const sVal = tags.get("s") ?? "";
  if (!RFC1035_DOMAIN_RE.test(dVal.toLowerCase()) || !normalizeDkimSelector(sVal)) {
    return { valid: false, reason: "Missing or invalid DKIM d=/s= tags" };
  }
  const bVal = (tags.get("b") ?? "").replace(/[ \t\r\n]+/g, "");
  const bhVal = (tags.get("bh") ?? "").replace(/[ \t\r\n]+/g, "");
  const hVal = tags.get("h") ?? "";
  if (!bVal || !bhVal || !hVal) {
    return { valid: false, reason: "Missing required DKIM tags (h/bh/b)" };
  }
  const actualBh = decodeStrictBase64Buffer(bhVal);
  const actualSigBytes = decodeStrictBase64Buffer(bVal);
  if (!actualBh || !actualSigBytes) {
    return { valid: false, reason: "Invalid base64 encoding in DKIM bh=/b=" };
  }

  const canonBody = canonicalizeBodyRelaxed(params.body);
  const expectedBh = crypto
    .createHash("sha256")
    .update(canonBody, "utf8")
    .digest();
  if (
    actualBh.length !== expectedBh.length ||
    !crypto.timingSafeEqual(actualBh, expectedBh)
  ) {
    return { valid: false, reason: "Body hash (bh) mismatch" };
  }

  const headerMap = new Map<string, { name: string; value: string }>();
  for (const [k, v] of Object.entries(params.headers)) {
    const lower = k.replace(/^[ \t]+|[ \t]+$/g, "").toLowerCase();
    if (lower !== "dkim-signature") {
      headerMap.set(lower, { name: k, value: v });
    }
  }

  const hList = hVal
    .split(":")
    .map((s) => s.replace(/^[ \t]+|[ \t]+$/g, "").toLowerCase())
    .filter(Boolean);
  if (!hList.includes("from")) {
    return { valid: false, reason: 'DKIM "h=" must include from' };
  }

  const consumed = new Set<string>();
  const lines: string[] = [];
  for (const name of hList) {
    if (consumed.has(name)) continue;
    const found = headerMap.get(name);
    if (found) {
      consumed.add(name);
      lines.push(canonicalizeHeaderRelaxed(found.name, found.value));
    }
  }

  // Strip ONLY the top-level `b=` tag value (anchored at start or `;`, never matching `x-b=` or `z=...:b=`)
  const strippedDkim = rawSig.replace(/(^|;)([ \t\r\n]*b[ \t\r\n]*=)[^;]*/, "$1$2");
  const canonDkimHeader = canonicalizeHeaderRelaxed(
    "dkim-signature",
    strippedDkim
  );
  const signingInput =
    lines.length > 0
      ? `${lines.join("\r\n")}\r\n${canonDkimHeader}`
      : canonDkimHeader;

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(signingInput, "utf8");
  verifier.end();
  const ok = verifier.verify(publicKeyObj, actualSigBytes);
  return ok ? { valid: true } : { valid: false, reason: "RSA signature invalid" };
}
