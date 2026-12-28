/**
 * Pure, testable security and reliability helpers for `@hustlemail/cli`.
 *
 * Security invariants:
 * - Zero `execSync`, zero `exec`, zero `shell: true`, zero `curl` subprocesses.
 * - All subprocesses use `execFileSync` with explicit argv arrays, least-privilege `env`,
 *   bounded `timeout`, and `maxBuffer`.
 * - All Cloudflare v4 API requests use native `fetch` with `AbortSignal.timeout`,
 *   `redirect: "error"`, `URLSearchParams` / `encodeURIComponent`, and scoped Bearer token
 *   auth preferred over legacy Global API Key fallback.
 * - All caught errors and untrusted remote strings are redacted/sanitized before display.
 * - `.env` writes reject symlinks/newlines, enforce `0o600` via `fchmodSync`, and check `.gitignore`.
 * @module @hustlemail/cli/helpers
 */

import {
  execFileSync,
  type ExecFileSyncOptionsWithStringEncoding,
} from "child_process";
import {
  closeSync,
  constants as fsConstants,
  existsSync,
  fchmodSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  writeSync,
} from "fs";
import { dirname, join, resolve } from "path";

export const DEFAULT_SUBPROCESS_TIMEOUT_MS = 30_000;
export const NPM_INSTALL_TIMEOUT_MS = 120_000;
export const DEFAULT_SUBPROCESS_MAX_BUFFER = 4 * 1024 * 1024;
export const DEFAULT_CLOUDFLARE_TIMEOUT_MS = 15_000;

export const ALLOWED_DNS_PROVIDERS = [
  "cloudflare",
  "dnsimple",
  "godaddy",
  "vercel",
  "manual",
] as const;

export type DnsProvider = (typeof ALLOWED_DNS_PROVIDERS)[number];

export const ALLOWED_CLOUDFLARE_RECORD_TYPES = [
  "TXT",
  "MX",
  "CNAME",
  "A",
  "AAAA",
] as const;

export type CloudflareRecordType =
  (typeof ALLOWED_CLOUDFLARE_RECORD_TYPES)[number];

const ALLOWED_DNS_PROVIDER_SET: ReadonlySet<string> = new Set(
  ALLOWED_DNS_PROVIDERS
);
const ALLOWED_CF_RECORD_TYPE_SET: ReadonlySet<string> = new Set(
  ALLOWED_CLOUDFLARE_RECORD_TYPES
);

const CLOUDFLARE_SECRET_ENV_KEYS: readonly string[] = [
  "CLOUDFLARE_API_TOKEN",
  "CF_API_TOKEN",
  "CLOUDFLARE_EMAIL",
  "CF_EMAIL",
  "CLOUDFLARE_GLOBAL_API_KEY",
  "CLOUDFLARE_API_KEY",
  "CF_API_KEY",
];

const ALL_SUBPROCESS_SECRET_ENV_KEYS: readonly string[] = [
  "RESEND_API_KEY",
  ...CLOUDFLARE_SECRET_ENV_KEYS,
];

const ANSI_ESCAPE_RE =
  /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
const UNSAFE_TERMINAL_CONTROL_RE =
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f-\u009f]/;
const WHITESPACE_OR_CONTROL_RE = /[\s\u0000-\u001f\u007f-\u009f]/;
const HOSTNAME_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const TLD_LABEL_RE =
  /^(?:[a-z]{2,63}|xn--[a-z0-9](?:[a-z0-9-]{0,57}[a-z0-9])?)$/i;
const MAILBOX_LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/i;
const STRICT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const RESEND_API_KEY_RE = /^re_[A-Za-z0-9_-]{4,256}$/;
const ENV_KEY_RE = /^[A-Z_][A-Z0-9_]*$/;
const PROVIDER_OPTION_RE = /^[a-z0-9_-]{1,32}$/i;

/* -------------------------------------------------------------------------- */
/*  CI / Non-Interactive Detection                                            */
/* -------------------------------------------------------------------------- */

/**
 * Treats CI as active only when `CI` is non-empty and not `"false"` or `"0"`.
 */
export function isCiEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  const raw = env.CI;
  if (typeof raw !== "string") return false;
  const normalized = raw.trim().toLowerCase();
  return normalized.length > 0 && normalized !== "false" && normalized !== "0";
}

export function isNonInteractive(
  env: Readonly<Record<string, string | undefined>> = process.env,
  stdinIsTTY: boolean | undefined = process.stdin.isTTY
): boolean {
  return !stdinIsTTY || isCiEnvironment(env);
}

/* -------------------------------------------------------------------------- */
/*  Terminal Sanitization & Secret Redaction                                  */
/* -------------------------------------------------------------------------- */

export function sanitizeTerminalText(raw: unknown): string {
  return String(raw ?? "")
    .replace(ANSI_ESCAPE_RE, "")
    .replace(UNSAFE_TERMINAL_CONTROL_RE, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function decodeProcessOutput(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Buffer.isBuffer(value)) return value.toString("utf-8").trim();
  return "";
}

function extractRawErrorText(input: unknown): string {
  if (typeof input === "string") return input;
  if (input && typeof input === "object") {
    const errObj = input as {
      message?: unknown;
      stderr?: unknown;
      stdout?: unknown;
    };
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const candidate of [
      typeof errObj.message === "string" ? errObj.message.trim() : "",
      decodeProcessOutput(errObj.stderr),
      decodeProcessOutput(errObj.stdout),
    ]) {
      if (candidate && !seen.has(candidate)) {
        seen.add(candidate);
        parts.push(candidate);
      }
    }
    if (parts.length > 0) {
      return parts.join(" | ");
    }
  }
  return String(input ?? "Unknown error");
}

/**
 * Scrubs explicit secret values (raw + URL-encoded, longest-first) and known
 * credential patterns (Bearer tokens, X-Auth-Key, Resend keys, 37-hex CF keys,
 * env/JSON assignments) from error messages and subprocess output.
 */
export function redactSecrets(
  input: unknown,
  extraSecrets?: readonly (string | undefined)[]
): string {
  let text = extractRawErrorText(input);

  if (extraSecrets && extraSecrets.length > 0) {
    const secretVariants = new Set<string>();
    for (const candidate of extraSecrets) {
      if (typeof candidate !== "string") continue;
      const trimmed = candidate.trim();
      if (trimmed.length < 6) continue;
      secretVariants.add(trimmed);
      const encoded = encodeURIComponent(trimmed);
      if (encoded.length >= 6) {
        secretVariants.add(encoded);
      }
    }

    const ordered = Array.from(secretVariants).sort(
      (a, b) => b.length - a.length
    );
    for (const secret of ordered) {
      text = text.replace(new RegExp(escapeRegExp(secret), "g"), "[REDACTED]");
    }
  }

  text = text
    .replace(/Authorization\s*:\s*Bearer\s+\S+/gi, "Authorization: Bearer [REDACTED]")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]")
    .replace(/X-Auth-Key\s*:\s*\S+/gi, "X-Auth-Key: [REDACTED]")
    .replace(
      /\b(RESEND_API_KEY|CLOUDFLARE_API_TOKEN|CF_API_TOKEN|CLOUDFLARE_GLOBAL_API_KEY|CLOUDFLARE_API_KEY|CF_API_KEY)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"';&|]+)/g,
      "$1=[REDACTED]"
    )
    .replace(
      /("(?:RESEND_API_KEY|CLOUDFLARE_API_TOKEN|CF_API_TOKEN|CLOUDFLARE_GLOBAL_API_KEY|CLOUDFLARE_API_KEY|CF_API_KEY|apiKey|apiToken|token|authorization|x-auth-key)"\s*:\s*")[^"]+(")/gi,
      "$1[REDACTED]$2"
    )
    .replace(/\bre_[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_RESEND_KEY]")
    .replace(/\b[a-f0-9]{37}\b/gi, "[REDACTED_CF_KEY]");

  return sanitizeTerminalText(text);
}

/* -------------------------------------------------------------------------- */
/*  Strict Input Validators                                                   */
/* -------------------------------------------------------------------------- */

export type ValidationResult<T> =
  | { readonly valid: true; readonly value: T }
  | { readonly valid: false; readonly error: string };

export function validateDomainName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, error: "Domain is required" };
  }
  if (raw.length > 253) {
    return { valid: false, error: "Domain exceeds 253 characters" };
  }
  if (WHITESPACE_OR_CONTROL_RE.test(raw)) {
    return {
      valid: false,
      error: "Domain must not contain whitespace or control characters",
    };
  }
  if (raw.includes("..") || raw.startsWith(".") || raw.endsWith(".") || raw.startsWith("-")) {
    return { valid: false, error: "Invalid domain format" };
  }

  const labels = raw.split(".");
  if (labels.length < 2) {
    return {
      valid: false,
      error: "Domain must include at least one dot (e.g. example.com)",
    };
  }

  for (const label of labels) {
    if (!HOSTNAME_LABEL_RE.test(label)) {
      return {
        valid: false,
        error: "Domain contains invalid hostname characters",
      };
    }
  }

  const tld = labels[labels.length - 1];
  if (!TLD_LABEL_RE.test(tld)) {
    return { valid: false, error: "Invalid top-level domain" };
  }

  return { valid: true, value: raw.toLowerCase() };
}

export interface ValidatedSubdomainHost {
  readonly normalized: string;
  readonly recordName: string;
}

export function validateSubdomainHost(
  raw: unknown,
  rootDomain: string
): ValidationResult<ValidatedSubdomainHost> {
  const rootCheck = validateDomainName(rootDomain);
  if (!rootCheck.valid) {
    return { valid: false, error: `Invalid root domain: ${rootCheck.error}` };
  }
  const normalizedRoot = rootCheck.value;

  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, error: "Webmail subdomain is required" };
  }
  if (WHITESPACE_OR_CONTROL_RE.test(raw)) {
    return {
      valid: false,
      error: "Webmail subdomain must not contain whitespace or control characters",
    };
  }

  const lower = raw.toLowerCase();
  if (lower === "@" || lower === normalizedRoot) {
    return {
      valid: false,
      error: `Webmail subdomain cannot be the root domain (${normalizedRoot}); use a subdomain like mail.${normalizedRoot}`,
    };
  }
  if (lower.includes("..") || lower.includes("*") || lower.startsWith(".") || lower.endsWith(".") || lower.startsWith("-")) {
    return { valid: false, error: "Invalid webmail subdomain format" };
  }

  const suffix = `.${normalizedRoot}`;
  if (lower.endsWith(suffix)) {
    if (lower.length > 253) {
      return { valid: false, error: "Webmail subdomain exceeds 253 characters" };
    }
    const prefix = lower.slice(0, -suffix.length);
    if (!prefix) {
      return { valid: false, error: "Webmail subdomain label is required" };
    }
    const labels = prefix.split(".");
    for (const label of labels) {
      if (!HOSTNAME_LABEL_RE.test(label)) {
        return {
          valid: false,
          error: "Webmail subdomain contains invalid hostname characters",
        };
      }
    }
    return {
      valid: true,
      value: { normalized: lower, recordName: prefix },
    };
  }

  // Single-label relative host (e.g. "mail" -> "mail.example.com")
  if (!lower.includes(".") && HOSTNAME_LABEL_RE.test(lower)) {
    const fqdn = `${lower}.${normalizedRoot}`;
    if (fqdn.length > 253) {
      return { valid: false, error: "Webmail subdomain exceeds 253 characters" };
    }
    return {
      valid: true,
      value: { normalized: fqdn, recordName: lower },
    };
  }

  return {
    valid: false,
    error: `Webmail subdomain must be a single label (e.g. mail) or a child host under ${normalizedRoot}`,
  };
}

export function validateMailboxLocalPart(
  raw: unknown
): ValidationResult<string> {
  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, error: "Mailbox name is required" };
  }
  if (raw.length > 64) {
    return { valid: false, error: "Mailbox name exceeds 64 characters" };
  }
  if (WHITESPACE_OR_CONTROL_RE.test(raw) || raw.includes("..") || raw.includes("@")) {
    return { valid: false, error: "Invalid mailbox name" };
  }
  if (!MAILBOX_LOCAL_PART_RE.test(raw)) {
    return {
      valid: false,
      error: "Mailbox name must start and end with a letter or digit and use only letters, digits, ., _, +, or -",
    };
  }
  return { valid: true, value: raw.toLowerCase() };
}

export interface ValidatedEmail {
  readonly normalized: string;
  readonly localPart: string;
  readonly domain: string;
}

export function validateEmailAddress(
  raw: unknown
): ValidationResult<ValidatedEmail> {
  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, error: "Email address is required" };
  }
  if (raw.length > 254 || WHITESPACE_OR_CONTROL_RE.test(raw)) {
    return { valid: false, error: "Invalid email address format" };
  }
  const parts = raw.split("@");
  if (parts.length !== 2) {
    return { valid: false, error: "Invalid email address format" };
  }
  const localCheck = validateMailboxLocalPart(parts[0]);
  if (!localCheck.valid) {
    return { valid: false, error: `Invalid email local-part: ${localCheck.error}` };
  }
  const domainCheck = validateDomainName(parts[1]);
  if (!domainCheck.valid) {
    return { valid: false, error: `Invalid email domain: ${domainCheck.error}` };
  }
  return {
    valid: true,
    value: {
      normalized: `${localCheck.value}@${domainCheck.value}`,
      localPart: localCheck.value,
      domain: domainCheck.value,
    },
  };
}

export function validateResendDomainId(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string" || !STRICT_ID_RE.test(raw)) {
    return {
      valid: false,
      error: "Invalid Resend domain ID format",
    };
  }
  return { valid: true, value: raw };
}

export function validateCloudflareZoneId(
  raw: unknown
): ValidationResult<string> {
  if (typeof raw !== "string" || !STRICT_ID_RE.test(raw)) {
    return {
      valid: false,
      error: "Invalid Cloudflare zone ID format",
    };
  }
  return { valid: true, value: raw };
}

export function validateDnsProvider(
  raw: unknown
): ValidationResult<DnsProvider> {
  if (typeof raw !== "string" || CONTROL_CHAR_RE.test(raw)) {
    return {
      valid: false,
      error: `Invalid DNS provider. Allowed values: ${ALLOWED_DNS_PROVIDERS.join(", ")}`,
    };
  }
  const normalized = raw.trim().toLowerCase();
  if (!ALLOWED_DNS_PROVIDER_SET.has(normalized)) {
    return {
      valid: false,
      error: `Unsupported DNS provider "${sanitizeTerminalText(normalized)}". Allowed values: ${ALLOWED_DNS_PROVIDERS.join(", ")}`,
    };
  }
  return { valid: true, value: normalized as DnsProvider };
}

export function validateResendApiKey(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string" || raw.length === 0) {
    return { valid: false, error: "Resend API key is required" };
  }
  if (WHITESPACE_OR_CONTROL_RE.test(raw)) {
    return {
      valid: false,
      error: "Resend API key must not contain whitespace or control characters",
    };
  }
  if (!RESEND_API_KEY_RE.test(raw)) {
    return {
      valid: false,
      error: "Invalid Resend API key format (expected Resend key prefix and alphanumeric/underscore characters)",
    };
  }
  return { valid: true, value: raw };
}

export function validateDkimRecordValue(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string") {
    return { valid: false, error: "DKIM value is missing" };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 4096) {
    return { valid: false, error: "DKIM value is empty or too long" };
  }
  if (CONTROL_CHAR_RE.test(trimmed) || /[^\u0020-\u007e]/.test(trimmed)) {
    return { valid: false, error: "DKIM value contains non-printable characters" };
  }
  if (/\(get from resend/i.test(trimmed)) {
    return { valid: false, error: "DKIM value is a placeholder" };
  }
  const hasDkimMarker =
    /v=DKIM1/i.test(trimmed) || /(?:^|;\s*)p=[A-Za-z0-9+/=]{8,}/.test(trimmed);
  if (!hasDkimMarker) {
    return { valid: false, error: "DKIM value does not match expected DKIM TXT format" };
  }
  return { valid: true, value: trimmed };
}

export function validateDisplayName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { valid: false, error: "Display name cannot be empty" };
  }
  if (CONTROL_CHAR_RE.test(raw)) {
    return {
      valid: false,
      error: "Display name must not contain control characters",
    };
  }
  const trimmed = raw.trim();
  if (trimmed.length > 120) {
    return { valid: false, error: "Display name exceeds 120 characters" };
  }
  return { valid: true, value: trimmed };
}

export function validateProviderOption(raw: unknown): ValidationResult<string> {
  if (typeof raw !== "string" || CONTROL_CHAR_RE.test(raw)) {
    return { valid: false, error: "Invalid --provider value" };
  }
  const normalized = raw.trim().toLowerCase();
  if (!PROVIDER_OPTION_RE.test(normalized)) {
    return {
      valid: false,
      error: "Invalid --provider value (use alphanumeric characters, hyphens, or underscores)",
    };
  }
  return { valid: true, value: normalized };
}

/**
 * Extracts and strictly validates `domain` from `mail.config.ts` after stripping
 * block comments and URL-safe line comments so commented lines cannot hijack extraction.
 */
export function extractDomainFromMailConfig(
  configContent: string
): ValidationResult<string> {
  if (typeof configContent !== "string" || configContent.length === 0) {
    return { valid: false, error: "mail.config.ts is empty" };
  }
  const stripped = configContent
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const match = stripped.match(/\bdomain\s*:\s*["']([^"'\r\n]+)["']/);
  if (!match?.[1]) {
    return {
      valid: false,
      error: "Could not parse domain from mail.config.ts",
    };
  }
  return validateDomainName(match[1]);
}

/* -------------------------------------------------------------------------- */
/*  Cloudflare Scoped Bearer Auth (Preferred) + Legacy Global Key Fallback    */
/* -------------------------------------------------------------------------- */

export type CloudflareAuthConfig =
  | { readonly mode: "token"; readonly apiToken: string }
  | {
      readonly mode: "legacy_global_key";
      readonly email: string;
      readonly apiKey: string;
    };

export type ResolveCloudflareAuthResult =
  | { readonly ok: true; readonly auth: CloudflareAuthConfig }
  | {
      readonly ok: false;
      readonly error: string;
      readonly partialEmail?: string;
      readonly partialApiKey?: string;
    };

function trimOptional(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Resolves Cloudflare credentials from environment variables.
 * Prefers scoped `CLOUDFLARE_API_TOKEN` (or `CF_API_TOKEN`) with Bearer auth,
 * falling back to legacy `CLOUDFLARE_EMAIL`/`CF_EMAIL` +
 * `CLOUDFLARE_GLOBAL_API_KEY`/`CLOUDFLARE_API_KEY`/`CF_API_KEY` only when no token is set.
 */
export function resolveCloudflareAuth(
  env: Readonly<Record<string, string | undefined>> = process.env
): ResolveCloudflareAuthResult {
  const rawToken = trimOptional(env.CLOUDFLARE_API_TOKEN) || trimOptional(env.CF_API_TOKEN);
  if (rawToken) {
    if (WHITESPACE_OR_CONTROL_RE.test(rawToken) || rawToken.length < 10) {
      return {
        ok: false,
        error:
          "CLOUDFLARE_API_TOKEN is malformed (must be at least 10 characters with no whitespace or control characters)",
      };
    }
    return { ok: true, auth: { mode: "token", apiToken: rawToken } };
  }

  const rawEmail = trimOptional(env.CLOUDFLARE_EMAIL) || trimOptional(env.CF_EMAIL);
  const rawKey =
    trimOptional(env.CLOUDFLARE_GLOBAL_API_KEY) ||
    trimOptional(env.CLOUDFLARE_API_KEY) ||
    trimOptional(env.CF_API_KEY);

  if (rawEmail && rawKey) {
    const emailCheck = validateEmailAddress(rawEmail);
    if (!emailCheck.valid) {
      return {
        ok: false,
        error: `CLOUDFLARE_EMAIL is invalid: ${emailCheck.error}`,
      };
    }
    if (WHITESPACE_OR_CONTROL_RE.test(rawKey) || rawKey.length < 20) {
      return {
        ok: false,
        error:
          "CLOUDFLARE_GLOBAL_API_KEY is malformed (must be at least 20 characters with no whitespace or control characters)",
      };
    }
    return {
      ok: true,
      auth: {
        mode: "legacy_global_key",
        email: emailCheck.value.normalized,
        apiKey: rawKey,
      },
    };
  }

  return {
    ok: false,
    error:
      "Missing Cloudflare credentials. Set CLOUDFLARE_API_TOKEN (scoped Zone:Read + DNS:Edit, preferred) or legacy CLOUDFLARE_EMAIL + CLOUDFLARE_GLOBAL_API_KEY.",
    ...(rawEmail ? { partialEmail: rawEmail } : {}),
    ...(rawKey ? { partialApiKey: rawKey } : {}),
  };
}

/**
 * Builds mutually exclusive Cloudflare v4 API headers.
 * Never combines `Authorization: Bearer` with legacy `X-Auth-*` headers,
 * and rejects CR/LF, whitespace, or control characters in credential headers.
 */
export function buildCloudflareAuthHeaders(
  auth: CloudflareAuthConfig
): Record<string, string> {
  if (auth.mode === "token") {
    if (
      typeof auth.apiToken !== "string" ||
      auth.apiToken.length < 10 ||
      WHITESPACE_OR_CONTROL_RE.test(auth.apiToken)
    ) {
      throw new Error("Invalid Cloudflare API token header value");
    }
    return {
      Authorization: `Bearer ${auth.apiToken}`,
      "Content-Type": "application/json",
    };
  }

  const emailCheck = validateEmailAddress(auth.email);
  if (!emailCheck.valid) {
    throw new Error(`Invalid Cloudflare email header value: ${emailCheck.error}`);
  }
  if (
    typeof auth.apiKey !== "string" ||
    auth.apiKey.length < 20 ||
    WHITESPACE_OR_CONTROL_RE.test(auth.apiKey)
  ) {
    throw new Error("Invalid Cloudflare API key header value");
  }
  return {
    "X-Auth-Email": emailCheck.value.normalized,
    "X-Auth-Key": auth.apiKey,
    "Content-Type": "application/json",
  };
}

function getAuthSecretsForRedaction(auth: CloudflareAuthConfig): string[] {
  return auth.mode === "token" ? [auth.apiToken] : [auth.apiKey];
}

export interface CloudflareApiOptions {
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

export interface CloudflareZoneResult {
  readonly success: boolean;
  readonly zoneId?: string;
  readonly error?: string;
  readonly errorCode?: number;
}

export interface CloudflareRecordInput {
  readonly type: CloudflareRecordType;
  readonly name: string;
  readonly content: string;
  readonly priority?: number;
  readonly proxied?: boolean;
}

export interface CloudflareRecordResult {
  readonly success: boolean;
  readonly id?: string;
  readonly alreadyExists?: boolean;
  readonly errorCode?: number;
  readonly error?: string;
}

interface CloudflareErrorItem {
  readonly code?: number;
  readonly message?: string;
}

interface CloudflareResponseShape {
  readonly success?: boolean;
  readonly result?: unknown;
  readonly errors?: readonly CloudflareErrorItem[];
}

async function parseCloudflareJson(
  response: Response
): Promise<{ parsed?: CloudflareResponseShape; rawError?: string }> {
  try {
    const parsed = (await response.json()) as CloudflareResponseShape;
    if (parsed && typeof parsed === "object") {
      return { parsed };
    }
    return { rawError: `Unexpected Cloudflare API response (HTTP ${response.status})` };
  } catch {
    return { rawError: `Cloudflare API returned non-JSON response (HTTP ${response.status})` };
  }
}

const CLOUDFLARE_AUTH_ERROR_CODES = new Set([6003, 9103, 9109, 10000]);

/**
 * Looks up a Cloudflare zone ID using native `fetch`, `URLSearchParams`,
 * `redirect: "error"`, and `AbortSignal.timeout`.
 */
export async function getCloudflareZoneId(
  domain: string,
  auth: CloudflareAuthConfig,
  options: CloudflareApiOptions = {}
): Promise<CloudflareZoneResult> {
  const domainCheck = validateDomainName(domain);
  if (!domainCheck.valid) {
    return { success: false, error: domainCheck.error };
  }

  const secrets = getAuthSecretsForRedaction(auth);
  let headers: Record<string, string>;
  try {
    headers = buildCloudflareAuthHeaders(auth);
  } catch (err) {
    return { success: false, error: redactSecrets(err, secrets) };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLOUDFLARE_TIMEOUT_MS;
  const query = new URLSearchParams({ name: domainCheck.value });
  const url = `https://api.cloudflare.com/client/v4/zones?${query.toString()}`;

  try {
    const response = await fetchFn(url, {
      method: "GET",
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });

    const { parsed, rawError } = await parseCloudflareJson(response);
    if (!parsed) {
      return { success: false, error: redactSecrets(rawError, secrets) };
    }

    const firstError = Array.isArray(parsed.errors) ? parsed.errors[0] : undefined;
    const errorCode =
      typeof firstError?.code === "number" ? firstError.code : undefined;

    if (
      response.status === 401 ||
      response.status === 403 ||
      (errorCode !== undefined && CLOUDFLARE_AUTH_ERROR_CODES.has(errorCode))
    ) {
      const hint =
        auth.mode === "token"
          ? "Invalid or insufficiently scoped Cloudflare API token (requires Zone:Read + DNS:Edit)"
          : "Invalid Cloudflare email or Global API Key";
      return {
        success: false,
        errorCode,
        error: hint,
      };
    }

    if (parsed.success && Array.isArray(parsed.result)) {
      const matchedZone = parsed.result.find(
        (z): z is { id?: unknown; name?: unknown } =>
          !!z &&
          typeof z === "object" &&
          typeof (z as { name?: unknown }).name === "string" &&
          (z as { name: string }).name.toLowerCase() === domainCheck.value
      );
      if (matchedZone) {
        const idCheck = validateCloudflareZoneId(matchedZone.id);
        if (idCheck.valid) {
          return { success: true, zoneId: idCheck.value };
        }
        return {
          success: false,
          error: "Cloudflare returned an invalid zone ID format",
        };
      }
      return {
        success: false,
        error: `Zone not found for ${domainCheck.value}`,
      };
    }

    const msg =
      typeof firstError?.message === "string" && firstError.message.trim()
        ? firstError.message
        : `Zone lookup failed (HTTP ${response.status})`;
    return {
      success: false,
      errorCode,
      error: redactSecrets(msg, secrets),
    };
  } catch (err) {
    return { success: false, error: redactSecrets(err, secrets) };
  }
}

/**
 * Creates a Cloudflare DNS record using native `fetch`, `encodeURIComponent(zoneId)`,
 * `redirect: "error"`, and `AbortSignal.timeout`.
 */
export async function createCloudflareRecord(
  zoneId: string,
  auth: CloudflareAuthConfig,
  record: CloudflareRecordInput,
  options: CloudflareApiOptions = {}
): Promise<CloudflareRecordResult> {
  const zoneCheck = validateCloudflareZoneId(zoneId);
  if (!zoneCheck.valid) {
    return { success: false, error: zoneCheck.error };
  }
  if (!ALLOWED_CF_RECORD_TYPE_SET.has(record.type)) {
    return { success: false, error: `Unsupported DNS record type: ${sanitizeTerminalText(record.type)}` };
  }
  if (
    typeof record.name !== "string" ||
    record.name.trim().length === 0 ||
    WHITESPACE_OR_CONTROL_RE.test(record.name)
  ) {
    return { success: false, error: "Invalid DNS record name" };
  }
  if (
    typeof record.content !== "string" ||
    record.content.trim().length === 0 ||
    CONTROL_CHAR_RE.test(record.content)
  ) {
    return { success: false, error: "Invalid DNS record content" };
  }
  if (record.name === "resend._domainkey" && record.type === "TXT") {
    const dkimCheck = validateDkimRecordValue(record.content);
    if (!dkimCheck.valid) {
      return { success: false, error: dkimCheck.error };
    }
  }

  const secrets = getAuthSecretsForRedaction(auth);
  let headers: Record<string, string>;
  try {
    headers = buildCloudflareAuthHeaders(auth);
  } catch (err) {
    return { success: false, error: redactSecrets(err, secrets) };
  }

  const payload: Record<string, unknown> = {
    type: record.type,
    name: record.name,
    content: record.content,
    ttl: 1,
    proxied: record.proxied ?? false,
  };
  if (record.priority !== undefined) {
    payload.priority = record.priority;
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLOUDFLARE_TIMEOUT_MS;
  const url = `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneCheck.value)}/dns_records`;

  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });

    const { parsed, rawError } = await parseCloudflareJson(response);
    if (!parsed) {
      return { success: false, error: redactSecrets(rawError, secrets) };
    }

    if (parsed.success) {
      const id =
        parsed.result &&
        typeof parsed.result === "object" &&
        typeof (parsed.result as { id?: unknown }).id === "string"
          ? (parsed.result as { id: string }).id
          : undefined;
      return { success: true, id };
    }

    const errors = Array.isArray(parsed.errors) ? parsed.errors : [];
    const firstError = errors[0];
    const errorCode =
      typeof firstError?.code === "number" ? firstError.code : undefined;
    const alreadyExists = errors.some(
      (e) =>
        e?.code === 81057 ||
        e?.code === 81058 ||
        (typeof e?.message === "string" && /already exists/i.test(e.message))
    );
    const msg =
      typeof firstError?.message === "string" && firstError.message.trim()
        ? firstError.message
        : `Cloudflare record creation failed (HTTP ${response.status})`;

    return {
      success: false,
      alreadyExists,
      errorCode,
      error: redactSecrets(msg, secrets),
    };
  } catch (err) {
    return { success: false, error: redactSecrets(err, secrets) };
  }
}

/* -------------------------------------------------------------------------- */
/*  Safe Subprocess Wrappers (execFileSync Only — Zero Shell Interpolation)   */
/* -------------------------------------------------------------------------- */

export type ExecFileSyncFn = (
  file: string,
  args: readonly string[],
  options: ExecFileSyncOptionsWithStringEncoding
) => string;

export interface SubprocessOptions {
  readonly timeoutMs?: number;
  readonly maxBuffer?: number;
  readonly execFileSyncImpl?: ExecFileSyncFn;
}

function buildSanitizedChildEnv(
  keysToStrip: readonly string[],
  resendApiKey?: string
): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  for (const key of keysToStrip) {
    delete childEnv[key];
  }
  if (resendApiKey !== undefined && resendApiKey.length > 0) {
    childEnv["RESEND_API_KEY"] = resendApiKey;
  } else {
    delete childEnv["RESEND_API_KEY"];
  }
  return childEnv;
}

/**
 * Runs the `resend` CLI via `execFileSync` (no shell) with `RESEND_API_KEY`
 * passed exclusively via child `env` and Cloudflare secrets stripped.
 */
export function runResendCli(
  args: readonly string[],
  resendApiKey?: string,
  options: SubprocessOptions = {}
): string {
  const execFn = options.execFileSyncImpl ?? execFileSync;
  const childEnv = buildSanitizedChildEnv(
    CLOUDFLARE_SECRET_ENV_KEYS,
    resendApiKey
  );

  try {
    return execFn("resend", [...args], {
      env: childEnv,
      stdio: "pipe",
      encoding: "utf-8",
      timeout: options.timeoutMs ?? DEFAULT_SUBPROCESS_TIMEOUT_MS,
      maxBuffer: options.maxBuffer ?? DEFAULT_SUBPROCESS_MAX_BUFFER,
    });
  } catch (err) {
    throw new Error(redactSecrets(err, [resendApiKey]));
  }
}

/**
 * Runs `npm install -g resend` via `execFileSync` (no shell) with ALL
 * HustleMail/Resend/Cloudflare credentials stripped from child `env`.
 */
export function installResendCli(options: SubprocessOptions = {}): string {
  const execFn = options.execFileSyncImpl ?? execFileSync;
  const childEnv = buildSanitizedChildEnv(ALL_SUBPROCESS_SECRET_ENV_KEYS);

  try {
    return execFn("npm", ["install", "-g", "resend"], {
      env: childEnv,
      stdio: "pipe",
      encoding: "utf-8",
      timeout: options.timeoutMs ?? NPM_INSTALL_TIMEOUT_MS,
      maxBuffer: options.maxBuffer ?? DEFAULT_SUBPROCESS_MAX_BUFFER,
    });
  } catch (err) {
    throw new Error(redactSecrets(err));
  }
}

/* -------------------------------------------------------------------------- */
/*  Defensive Resend CLI JSON Response Parsers                                */
/* -------------------------------------------------------------------------- */

export interface ResendDomainSummary {
  readonly id?: string;
  readonly name: string;
  readonly status?: string;
}

export interface ResendDomainDetail {
  readonly id?: string;
  readonly dkimValue?: string;
  readonly errorMessage?: string;
}

export function parseResendDomainList(rawJson: string): ResendDomainSummary[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }

  let items: unknown[] = [];
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === "object") {
    const data = (parsed as { data?: unknown }).data;
    if (Array.isArray(data)) {
      items = data;
    } else if (
      data &&
      typeof data === "object" &&
      Array.isArray((data as { data?: unknown }).data)
    ) {
      items = (data as { data: unknown[] }).data;
    }
  }

  const normalized: ResendDomainSummary[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { id?: unknown; name?: unknown; status?: unknown };
    if (typeof obj.name !== "string" || obj.name.trim().length === 0) continue;
    normalized.push({
      id: typeof obj.id === "string" ? obj.id : undefined,
      name: obj.name.trim(),
      status: typeof obj.status === "string" ? obj.status.trim() : undefined,
    });
  }
  return normalized;
}

export function findResendDomain(
  domains: readonly ResendDomainSummary[],
  domain: string
): ResendDomainSummary | undefined {
  const target = domain.trim().toLowerCase();
  return domains.find((d) => d.name.toLowerCase() === target);
}

export function parseResendDomainDetail(rawJson: string): ResendDomainDetail {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") {
    return {};
  }

  const root = parsed as {
    id?: unknown;
    records?: unknown;
    error?: { message?: unknown } | unknown;
    data?: unknown;
  };

  const payload =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as { id?: unknown; records?: unknown })
      : root;

  const id = typeof payload.id === "string" ? payload.id : undefined;

  let dkimValue: string | undefined;
  if (Array.isArray(payload.records)) {
    const dkimRecord = payload.records.find(
      (r): r is { record?: unknown; value?: unknown } =>
        !!r &&
        typeof r === "object" &&
        typeof (r as { record?: unknown }).record === "string" &&
        (r as { record: string }).record.toUpperCase() === "DKIM" &&
        typeof (r as { value?: unknown }).value === "string"
    );
    if (dkimRecord && typeof dkimRecord.value === "string") {
      dkimValue = dkimRecord.value;
    }
  }

  const errorMessage =
    root.error &&
    typeof root.error === "object" &&
    typeof (root.error as { message?: unknown }).message === "string"
      ? (root.error as { message: string }).message
      : undefined;

  return { id, dkimValue, errorMessage };
}

/* -------------------------------------------------------------------------- */
/*  Safe `.env` Writer (`0o600`, `O_NOFOLLOW`, Newline Guard) & `.gitignore`  */
/* -------------------------------------------------------------------------- */

function matchesDotEnvIgnorePattern(
  pattern: string,
  sameDirectoryAsEnv: boolean
): boolean {
  const normalized = pattern.trim();
  if (!normalized) return false;
  if (normalized === "*" || normalized === "**/*" || normalized === "**/.env" || normalized === "**/.env*" || normalized === "**/*.env") {
    return true;
  }
  if (normalized === ".env" || normalized === ".env*" || normalized === "*.env") {
    return true;
  }
  if (
    sameDirectoryAsEnv &&
    (normalized === "/.env" || normalized === "/.env*" || normalized === "/*.env")
  ) {
    return true;
  }
  return false;
}

/**
 * Checks `.gitignore` files from the enclosing `.git` root down to `cwd`
 * (falling back to `cwd` alone if outside a git repo). Handles CRLF, comments,
 * negations (`!.env`), and avoids false positives on `.env.local` / `.env.*`.
 */
export function isEnvFileGitignored(cwd: string): boolean {
  const targetDir = resolve(cwd);
  const dirsToCheck: string[] = [];

  let cursor = targetDir;
  let foundGitRoot = false;
  while (true) {
    dirsToCheck.push(cursor);
    if (existsSync(join(cursor, ".git"))) {
      foundGitRoot = true;
      break;
    }
    const parent = dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }

  const orderedDirs = foundGitRoot ? dirsToCheck.reverse() : [targetDir];
  let ignored = false;

  for (const dir of orderedDirs) {
    const gitignorePath = join(dir, ".gitignore");
    if (!existsSync(gitignorePath)) continue;
    let content: string;
    try {
      content = readFileSync(gitignorePath, "utf-8");
    } catch {
      continue;
    }
    const sameDir = dir === targetDir;
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.startsWith("!")) {
        const negatedPattern = line.slice(1);
        if (matchesDotEnvIgnorePattern(negatedPattern, sameDir)) {
          ignored = false;
        }
      } else if (matchesDotEnvIgnorePattern(line, sameDir)) {
        ignored = true;
      }
    }
  }

  return ignored;
}

export interface AppendSecretEnvResult {
  readonly written: boolean;
  readonly alreadyPresent: boolean;
  readonly gitignored: boolean;
  readonly envPath: string;
}

/**
 * Safely appends `KEY="escapedValue"` to `./.env` with strict newline/control
 * rejection, symlink rejection (`lstatSync` + `O_NOFOLLOW`), anchored duplicate
 * detection, and `0o600` permission enforcement via `fchmodSync`.
 */
export function appendSecretToEnvFile(
  cwd: string,
  key: string,
  value: string
): AppendSecretEnvResult {
  if (!ENV_KEY_RE.test(key)) {
    throw new Error("Invalid environment variable name");
  }
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Secret value cannot be empty");
  }
  if (/[\r\n\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(
      "Secret value contains disallowed newline or control characters"
    );
  }

  const envPath = join(cwd, ".env");
  const gitignored = isEnvFileGitignored(cwd);

  let needsLeadingNewline = false;
  let existingExists = false;
  try {
    const stats = lstatSync(envPath);
    existingExists = true;
    if (stats.isSymbolicLink() || !stats.isFile()) {
      throw new Error(
        "Refusing to write secret to symlink or non-regular file: .env"
      );
    }
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") {
      throw err;
    }
  }

  if (existingExists) {
    const existing = readFileSync(envPath, "utf-8");
    const anchoredKeyRe = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`, "m");
    if (anchoredKeyRe.test(existing)) {
      return {
        written: false,
        alreadyPresent: true,
        gitignored,
        envPath,
      };
    }
    needsLeadingNewline = existing.length > 0 && !existing.endsWith("\n");
  }

  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\$/g, "\\$")
    .replace(/`/g, "\\`");

  const line = `${needsLeadingNewline ? "\n" : ""}${key}="${escaped}"\n`;
  const flags =
    fsConstants.O_WRONLY |
    fsConstants.O_CREAT |
    fsConstants.O_APPEND |
    (fsConstants.O_NOFOLLOW ?? 0);

  const fd = openSync(envPath, flags, 0o600);
  try {
    const fdStats = fstatSync(fd);
    if (!fdStats.isFile()) {
      throw new Error("Refusing to write secret to non-regular file: .env");
    }
    fchmodSync(fd, 0o600);
    writeSync(fd, line, undefined, "utf-8");
  } finally {
    closeSync(fd);
  }

  return {
    written: true,
    alreadyPresent: false,
    gitignored,
    envPath,
  };
}
