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
  readSync,
  writeSync,
} from "fs";
import { dirname, join, resolve } from "path";
import {
  normalizeBox,
  parseMailConfig,
  parseSize,
  type MailConfig,
} from "@hustlemail/config";

export const DEFAULT_SUBPROCESS_TIMEOUT_MS = 30_000;
export const NPM_INSTALL_TIMEOUT_MS = 120_000;
export const DEFAULT_SUBPROCESS_MAX_BUFFER = 4 * 1024 * 1024;
export const DEFAULT_CLOUDFLARE_TIMEOUT_MS = 15_000;

export const MAX_MAIL_CONFIG_BYTES = 128 * 1024;
export const MAX_MAIL_CONFIG_TOKENS = 10_000;
export const MAX_MAIL_CONFIG_NESTING_DEPTH = 16;

/* -------------------------------------------------------------------------- */
/*  Single-Source Canonical DNS Defaults & Record Builders                    */
/* -------------------------------------------------------------------------- */

export const CANONICAL_INBOUND_MX_HOST =
  "inbound-smtp.us-east-1.amazonaws.com" as const;
export const CANONICAL_RESEND_SEND_MX_HOST =
  "feedback-smtp.us-east-1.amazonses.com" as const;
export const CANONICAL_MX_PRIORITY = 10 as const;
export const CANONICAL_RESEND_SEND_SPF_VALUE =
  "v=spf1 include:amazonses.com ~all" as const;
export const CANONICAL_ROOT_SPF_VALUE =
  "v=spf1 include:amazonses.com include:_spf.resend.com ~all" as const;
export const CANONICAL_DKIM_HOST = "resend._domainkey" as const;
export const CANONICAL_DKIM_SELECTORS = ["resend", "hustlemail"] as const;
export const CANONICAL_DKIM_PLACEHOLDER = "(get from Resend dashboard)" as const;
export const CANONICAL_DMARC_HOST = "_dmarc" as const;
export const CANONICAL_WEBMAIL_SUBDOMAIN_LABEL = "mail" as const;
export const CANONICAL_WEBMAIL_CNAME_TARGET = "mail.hustlelaunch.com" as const;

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
  const hasNonEmptyPublicKey = /(?:^|;\s*)p=[A-Za-z0-9+/=]{8,}(?:\s*;|\s*$)/.test(
    trimmed
  );
  if (!hasNonEmptyPublicKey) {
    return {
      valid: false,
      error: "DKIM value must contain a non-empty base64 p= public key",
    };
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

export interface CanonicalDnsRecord {
  readonly type: CloudflareRecordType;
  readonly name: string;
  readonly content: string;
  readonly priority?: number;
  readonly proxied?: boolean;
  readonly description: string;
  readonly purpose: string;
  readonly requiresLiveValue?: boolean;
}

export interface BuildCanonicalDnsOptions {
  readonly dkimValue?: string;
  readonly sendMxHost?: string;
  readonly sendMxPriority?: number;
  readonly sendSpfValue?: string;
  readonly webmailRecordName?: string;
}

/**
 * Builds the canonical DMARC TXT value for a strictly validated domain.
 */
export function buildDmarcRecordValue(domain: string): string {
  const checked = validateDomainName(domain);
  if (!checked.valid) {
    throw new Error(`Invalid domain for DMARC record: ${checked.error}`);
  }
  return `v=DMARC1; p=none; rua=mailto:dmarc@${checked.value}`;
}

/**
 * Builds the canonical Webmail CNAME record targeting `mail.hustlelaunch.com`.
 */
export function buildWebmailCnameRecord(
  recordName: string = CANONICAL_WEBMAIL_SUBDOMAIN_LABEL
): CanonicalDnsRecord {
  if (
    typeof recordName !== "string" ||
    recordName.trim().length === 0 ||
    WHITESPACE_OR_CONTROL_RE.test(recordName)
  ) {
    throw new Error("Invalid webmail CNAME record name");
  }
  return {
    type: "CNAME",
    name: recordName.trim().toLowerCase(),
    content: CANONICAL_WEBMAIL_CNAME_TARGET,
    proxied: false,
    description: "Webmail CNAME",
    purpose: "web mail interface",
  };
}

/**
 * Builds the 6 canonical email DNS records (DKIM, Resend send MX/SPF, root MX,
 * unified root SPF with `include:_spf.resend.com`, and DMARC) from a single
 * source of truth shared across `setup`, `deploy`, and `dns`.
 */
export function buildCanonicalEmailDnsRecords(
  domain: string,
  options: BuildCanonicalDnsOptions = {}
): CanonicalDnsRecord[] {
  const checkedDomain = validateDomainName(domain);
  if (!checkedDomain.valid) {
    throw new Error(`Invalid domain for DNS records: ${checkedDomain.error}`);
  }
  const normalizedDomain = checkedDomain.value;

  const dkimCheck = validateDkimRecordValue(options.dkimValue);
  const dkimContent = dkimCheck.valid
    ? dkimCheck.value
    : CANONICAL_DKIM_PLACEHOLDER;

  const sendMxCheck =
    options.sendMxHost !== undefined
      ? validateDomainName(options.sendMxHost)
      : null;
  const sendMxHost =
    sendMxCheck && sendMxCheck.valid
      ? sendMxCheck.value
      : CANONICAL_RESEND_SEND_MX_HOST;

  const sendMxPriority =
    typeof options.sendMxPriority === "number" &&
    Number.isInteger(options.sendMxPriority) &&
    options.sendMxPriority >= 0 &&
    options.sendMxPriority <= 65535
      ? options.sendMxPriority
      : CANONICAL_MX_PRIORITY;

  const sendSpfValue =
    typeof options.sendSpfValue === "string" &&
    /^v=spf1(?:\s|$)/i.test(options.sendSpfValue.trim()) &&
    !CONTROL_CHAR_RE.test(options.sendSpfValue)
      ? options.sendSpfValue.trim()
      : CANONICAL_RESEND_SEND_SPF_VALUE;

  return [
    {
      type: "TXT",
      name: CANONICAL_DKIM_HOST,
      content: dkimContent,
      description: "DKIM Record",
      purpose: "email signing",
      requiresLiveValue: true,
    },
    {
      type: "MX",
      name: "send",
      content: sendMxHost,
      priority: sendMxPriority,
      description: "SPF MX Record",
      purpose: "Resend bounce handling",
    },
    {
      type: "TXT",
      name: "send",
      content: sendSpfValue,
      description: "SPF TXT Record",
      purpose: "authorizes Resend bounce subdomain",
    },
    {
      type: "MX",
      name: "@",
      content: CANONICAL_INBOUND_MX_HOST,
      priority: CANONICAL_MX_PRIORITY,
      description: "Root MX Record",
      purpose: "routes incoming email",
    },
    {
      type: "TXT",
      name: "@",
      content: CANONICAL_ROOT_SPF_VALUE,
      description: "Root SPF Record",
      purpose: "authorizes sending from root domain",
    },
    {
      type: "TXT",
      name: CANONICAL_DMARC_HOST,
      content: buildDmarcRecordValue(normalizedDomain),
      description: "DMARC Record",
      purpose: "recommended",
    },
  ];
}

/**
 * Builds all 7 canonical DNS records (6 email records + Webmail CNAME).
 */
export function buildCanonicalDnsRecords(
  domain: string,
  options: BuildCanonicalDnsOptions = {}
): CanonicalDnsRecord[] {
  return [
    ...buildCanonicalEmailDnsRecords(domain, options),
    buildWebmailCnameRecord(options.webmailRecordName),
  ];
}

/* -------------------------------------------------------------------------- */
/*  Shared DNS Verification Helpers (`status` & `test`)                       */
/* -------------------------------------------------------------------------- */

export function joinTxtRecords(
  txtRecords: readonly (readonly string[])[]
): string[] {
  return txtRecords.map((chunks) => chunks.join(""));
}

export function findSpfRecords(txtRows: readonly string[]): string[] {
  return txtRows.filter((row) => /^v=spf1(?:\s|$)/i.test(row.trim()));
}

const AUTHORIZED_SPF_INCLUDE_TOKEN_RE =
  /^\+?include:(?:amazonses\.com|_spf\.resend\.com|resend\.com)$/i;

/**
 * Checks whether an anchored `v=spf1` record authorizes Resend or Amazon SES
 * via an exact whitespace-delimited positive `include:` mechanism.
 */
export function hasAuthorizedSpfInclude(spfRecord: string): boolean {
  const trimmed = spfRecord.trim();
  if (!/^v=spf1(?:\s|$)/i.test(trimmed)) return false;
  const tokens = trimmed.split(/\s+/);
  return tokens.slice(1).some((token) => AUTHORIZED_SPF_INCLUDE_TOKEN_RE.test(token));
}

export function isValidDkimTxtRecord(txtRow: string): boolean {
  return validateDkimRecordValue(txtRow).valid;
}

export function findDmarcRecords(txtRows: readonly string[]): string[] {
  return txtRows.filter((row) => /^v=DMARC1\s*;/i.test(row.trim()));
}

export function isValidDmarcTxtRecord(txtRow: string): boolean {
  const trimmed = txtRow.trim();
  return (
    /^v=DMARC1\s*;/i.test(trimmed) &&
    /(?:^|;\s*)p=(?:none|quarantine|reject)(?:\s*;|\s*$)/i.test(trimmed)
  );
}

/* -------------------------------------------------------------------------- */
/*  Zero-Code-Execution `mail.config.ts` Parser & `parseMailConfig()` Loader  */
/* -------------------------------------------------------------------------- */

const FORBIDDEN_OBJECT_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const STATIC_CONFIG_EXPORT_NAMES: ReadonlySet<string> = new Set([
  "config",
  "mail",
]);

type StaticTokenKind = "ident" | "string" | "number" | "punct" | "eof";

interface StaticToken {
  readonly kind: StaticTokenKind;
  readonly value: string;
  readonly line: number;
  readonly col: number;
}

function isIdentStartChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 || // _
    code === 36 // $
  );
}

function isIdentPartChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return isIdentStartChar(ch) || (code >= 48 && code <= 57);
}

function isDigitChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

function isHexDigitChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) ||
    (code >= 97 && code <= 102)
  );
}

function extractPotentialInlineSecrets(source: string): string[] {
  const secrets: string[] = [];
  const matches = source.matchAll(
    /\bapiKey\s*:\s*(?:"([^"\\\r\n]{6,})"|'([^'\\\r\n]{6,})'|`([^`\\$\r\n]{6,})`)/g
  );
  for (const m of matches) {
    const val = m[1] ?? m[2] ?? m[3];
    if (val) secrets.push(val);
  }
  return secrets;
}

function tokenizeStaticMailConfig(rawSource: string): StaticToken[] {
  if (rawSource.includes("\u0000")) {
    throw new Error("mail.config.ts contains disallowed NUL bytes");
  }
  const source = rawSource.startsWith("\uFEFF")
    ? rawSource.slice(1)
    : rawSource;
  const len = source.length;
  const tokens: StaticToken[] = [];

  let pos = 0;
  let line = 1;
  let col = 1;

  const pushToken = (
    kind: StaticTokenKind,
    value: string,
    tokLine: number,
    tokCol: number
  ) => {
    if (tokens.length >= MAX_MAIL_CONFIG_TOKENS) {
      throw new Error(
        `mail.config.ts exceeds maximum static token limit (${MAX_MAIL_CONFIG_TOKENS})`
      );
    }
    tokens.push({ kind, value, line: tokLine, col: tokCol });
  };

  const advance = (): string => {
    const ch = source[pos++];
    if (ch === "\n") {
      line++;
      col = 1;
    } else {
      col++;
    }
    return ch;
  };

  while (pos < len) {
    const ch = source[pos];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // Comments
    if (ch === "/" && pos + 1 < len && source[pos + 1] === "/") {
      advance();
      advance();
      while (pos < len && source[pos] !== "\n") {
        advance();
      }
      continue;
    }
    if (ch === "/" && pos + 1 < len && source[pos + 1] === "*") {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      let closed = false;
      while (pos < len) {
        if (source[pos] === "*" && pos + 1 < len && source[pos + 1] === "/") {
          advance();
          advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        throw new Error(
          `Unterminated block comment at line ${startLine}:${startCol}`
        );
      }
      continue;
    }

    // String literals (single, double, or plain non-interpolated backtick)
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      const startLine = line;
      const startCol = col;
      advance();
      let out = "";
      let closed = false;

      while (pos < len) {
        const cur = source[pos];
        if (cur === quote) {
          advance();
          closed = true;
          break;
        }
        if (quote !== "`" && (cur === "\n" || cur === "\r")) {
          throw new Error(
            `Unterminated string literal at line ${startLine}:${startCol}`
          );
        }
        if (quote === "`" && cur === "$" && pos + 1 < len && source[pos + 1] === "{") {
          throw new Error(
            `Template literal interpolation is not allowed in mail.config.ts at line ${line}:${col}`
          );
        }
        if (cur === "\\") {
          const escLine = line;
          const escCol = col;
          advance();
          if (pos >= len) {
            throw new Error(
              `Unterminated escape sequence at line ${escLine}:${escCol}`
            );
          }
          const esc = advance();
          if (esc === "\n") {
            continue;
          }
          if (esc === "\r") {
            if (pos < len && source[pos] === "\n") advance();
            continue;
          }
          if (esc === "n") out += "\n";
          else if (esc === "r") out += "\r";
          else if (esc === "t") out += "\t";
          else if (esc === "b") out += "\b";
          else if (esc === "f") out += "\f";
          else if (esc === "v") out += "\v";
          else if (esc === "\\" || esc === "'" || esc === '"' || esc === "`" || esc === "$") {
            out += esc;
          } else if (esc === "0") {
            throw new Error(
              `Disallowed NUL or octal escape sequence at line ${escLine}:${escCol}`
            );
          } else if (esc === "x") {
            if (pos + 2 > len) {
              throw new Error(
                `Invalid hex escape sequence at line ${escLine}:${escCol}`
              );
            }
            const h1 = advance();
            const h2 = advance();
            if (!isHexDigitChar(h1) || !isHexDigitChar(h2)) {
              throw new Error(
                `Invalid hex escape sequence at line ${escLine}:${escCol}`
              );
            }
            const codePoint = parseInt(h1 + h2, 16);
            if (codePoint === 0) {
              throw new Error(
                `Disallowed NUL escape sequence at line ${escLine}:${escCol}`
              );
            }
            out += String.fromCharCode(codePoint);
          } else if (esc === "u") {
            if (pos < len && source[pos] === "{") {
              advance();
              let hex = "";
              while (pos < len && source[pos] !== "}") {
                const hc = advance();
                if (!isHexDigitChar(hc) || hex.length >= 6) {
                  throw new Error(
                    `Invalid unicode escape sequence at line ${escLine}:${escCol}`
                  );
                }
                hex += hc;
              }
              if (pos >= len || source[pos] !== "}" || hex.length === 0) {
                throw new Error(
                  `Invalid unicode escape sequence at line ${escLine}:${escCol}`
                );
              }
              advance();
              const codePoint = parseInt(hex, 16);
              if (codePoint === 0 || codePoint > 0x10ffff) {
                throw new Error(
                  `Disallowed unicode code point at line ${escLine}:${escCol}`
                );
              }
              out += String.fromCodePoint(codePoint);
            } else {
              if (pos + 4 > len) {
                throw new Error(
                  `Invalid unicode escape sequence at line ${escLine}:${escCol}`
                );
              }
              let hex = "";
              for (let i = 0; i < 4; i++) {
                const hc = advance();
                if (!isHexDigitChar(hc)) {
                  throw new Error(
                    `Invalid unicode escape sequence at line ${escLine}:${escCol}`
                  );
                }
                hex += hc;
              }
              const codePoint = parseInt(hex, 16);
              if (codePoint === 0) {
                throw new Error(
                  `Disallowed NUL escape sequence at line ${escLine}:${escCol}`
                );
              }
              out += String.fromCharCode(codePoint);
            }
          } else {
            out += esc;
          }
          continue;
        }

        out += advance();
      }

      if (!closed) {
        throw new Error(
          `Unterminated string literal at line ${startLine}:${startCol}`
        );
      }
      pushToken("string", out, startLine, startCol);
      continue;
    }

    // Numeric literals (supports decimals, leading-dot floats, exponents, and _ separators)
    if (
      isDigitChar(ch) ||
      (ch === "." && pos + 1 < len && isDigitChar(source[pos + 1]))
    ) {
      const startLine = line;
      const startCol = col;
      let rawNum = "";
      let prevWasSep = false;

      const readDigitRun = (): boolean => {
        let count = 0;
        prevWasSep = false;
        while (pos < len) {
          const c = source[pos];
          if (isDigitChar(c)) {
            rawNum += advance();
            count++;
            prevWasSep = false;
          } else if (c === "_" && count > 0 && !prevWasSep) {
            rawNum += advance();
            prevWasSep = true;
          } else {
            break;
          }
        }
        if (prevWasSep) {
          throw new Error(
            `Invalid numeric separator at line ${startLine}:${startCol}`
          );
        }
        return count > 0;
      };

      const hasIntPart = isDigitChar(ch) ? readDigitRun() : false;

      if (pos < len && source[pos] === ".") {
        rawNum += advance();
        const hasFracPart = readDigitRun();
        if (!hasIntPart && !hasFracPart) {
          throw new Error(
            `Invalid numeric literal at line ${startLine}:${startCol}`
          );
        }
      }

      if (pos < len && (source[pos] === "e" || source[pos] === "E")) {
        rawNum += advance();
        if (pos < len && (source[pos] === "+" || source[pos] === "-")) {
          rawNum += advance();
        }
        if (!readDigitRun()) {
          throw new Error(
            `Invalid numeric exponent at line ${startLine}:${startCol}`
          );
        }
      }

      if (pos < len && isIdentStartChar(source[pos])) {
        throw new Error(
          `Invalid numeric literal suffix at line ${startLine}:${startCol}`
        );
      }

      const cleaned = rawNum.replace(/_/g, "");
      const parsedNum = Number(cleaned);
      if (!Number.isFinite(parsedNum)) {
        throw new Error(
          `Numeric literal out of finite range at line ${startLine}:${startCol}`
        );
      }

      pushToken("number", cleaned, startLine, startCol);
      continue;
    }

    // Identifiers (keywords handled contextually in parser so keys like `type:` work)
    if (isIdentStartChar(ch)) {
      const startLine = line;
      const startCol = col;
      let ident = "";
      while (pos < len && isIdentPartChar(source[pos])) {
        ident += advance();
      }
      pushToken("ident", ident, startLine, startCol);
      continue;
    }

    // Single-character punctuators
    if ("{}[]():,;=.*-+<>|&?".includes(ch)) {
      const startLine = line;
      const startCol = col;
      pushToken("punct", advance(), startLine, startCol);
      continue;
    }

    throw new Error(`Unexpected character in mail.config.ts at line ${line}:${col}`);
  }

  pushToken("eof", "", line, col);
  return tokens;
}

/**
 * Pure recursive-descent parser for static `mail.config.ts` configuration files.
 * Zero code execution: rejects function calls (except top-level `defineMailConfig`),
 * dynamic expressions, template interpolation, spreads, computed keys, prototype-
 * polluting keys, duplicate object keys, and any extra top-level statements.
 */
export function parseStaticMailConfigSource(
  source: string
): Record<string, unknown> {
  const tokens = tokenizeStaticMailConfig(source);
  let idx = 0;

  const peek = (offset = 0): StaticToken =>
    tokens[Math.min(idx + offset, tokens.length - 1)];

  const consume = (): StaticToken => {
    const tok = peek();
    if (idx < tokens.length - 1) idx++;
    return tok;
  };

  const isIdent = (tok: StaticToken, expected: string): boolean =>
    tok.kind === "ident" && tok.value === expected;

  const isPunct = (tok: StaticToken, expected: string): boolean =>
    tok.kind === "punct" && tok.value === expected;

  const expectIdent = (expected?: string): StaticToken => {
    const tok = peek();
    if (tok.kind !== "ident" || (expected !== undefined && tok.value !== expected)) {
      const hint = expected ? `'${expected}'` : "an identifier";
      throw new Error(
        `Expected ${hint} in mail.config.ts at line ${tok.line}:${tok.col}`
      );
    }
    return consume();
  };

  const expectPunct = (expected: string): StaticToken => {
    const tok = peek();
    if (!isPunct(tok, expected)) {
      throw new Error(
        `Expected '${expected}' in mail.config.ts at line ${tok.line}:${tok.col}`
      );
    }
    return consume();
  };

  const skipOptionalSemicolon = () => {
    if (isPunct(peek(), ";")) consume();
  };

  const parseTypeReference = (depth: number): void => {
    if (depth > 4) {
      const tok = peek();
      throw new Error(
        `Type annotation exceeds maximum depth at line ${tok.line}:${tok.col}`
      );
    }
    expectIdent();
    while (isPunct(peek(), ".")) {
      consume();
      expectIdent();
    }
    if (isPunct(peek(), "<")) {
      consume();
      parseTypeReference(depth + 1);
      while (isPunct(peek(), ",")) {
        consume();
        parseTypeReference(depth + 1);
      }
      expectPunct(">");
    }
    while (isPunct(peek(), "[") && isPunct(peek(1), "]")) {
      consume();
      consume();
    }
    if (isPunct(peek(), "|") || isPunct(peek(), "&")) {
      consume();
      parseTypeReference(depth + 1);
    }
  };

  const parsePostfixTypeAssertions = (): void => {
    let count = 0;
    while (
      count < 2 &&
      (isIdent(peek(), "as") || isIdent(peek(), "satisfies"))
    ) {
      const kw = consume();
      if (kw.value === "as" && isIdent(peek(), "const")) {
        consume();
      } else {
        parseTypeReference(0);
      }
      count++;
    }
  };

  const parseNamedImportList = (): void => {
    expectPunct("{");
    while (!isPunct(peek(), "}")) {
      if (isIdent(peek(), "type") && peek(1).kind === "ident") {
        consume();
      }
      expectIdent();
      if (isIdent(peek(), "as")) {
        consume();
        expectIdent();
      }
      if (isPunct(peek(), ",")) {
        consume();
      } else {
        break;
      }
    }
    expectPunct("}");
  };

  const parseImportStatement = (): void => {
    expectIdent("import");
    if (isIdent(peek(), "type")) {
      consume();
    }
    const next = peek();
    if (next.kind === "string") {
      throw new Error(
        `Side-effect imports are not allowed in mail.config.ts at line ${next.line}:${next.col}`
      );
    }
    if (isPunct(next, "*")) {
      consume();
      expectIdent("as");
      expectIdent();
    } else if (isPunct(next, "{")) {
      parseNamedImportList();
    } else {
      expectIdent();
      if (isPunct(peek(), ",")) {
        consume();
        if (isPunct(peek(), "{")) {
          parseNamedImportList();
        } else if (isPunct(peek(), "*")) {
          consume();
          expectIdent("as");
          expectIdent();
        } else {
          const bad = peek();
          throw new Error(
            `Invalid import clause in mail.config.ts at line ${bad.line}:${bad.col}`
          );
        }
      }
    }
    expectIdent("from");
    const modTok = peek();
    if (modTok.kind !== "string") {
      throw new Error(
        `Expected module string in import statement at line ${modTok.line}:${modTok.col}`
      );
    }
    consume();
    skipOptionalSemicolon();
  };

  const parseObject = (depth: number): Record<string, unknown> => {
    if (depth >= MAX_MAIL_CONFIG_NESTING_DEPTH) {
      const tok = peek();
      throw new Error(
        `mail.config.ts exceeds maximum nesting depth (${MAX_MAIL_CONFIG_NESTING_DEPTH}) at line ${tok.line}:${tok.col}`
      );
    }
    expectPunct("{");
    const obj = Object.create(null) as Record<string, unknown>;

    while (!isPunct(peek(), "}")) {
      const keyTok = peek();
      if (
        keyTok.kind !== "ident" &&
        keyTok.kind !== "string" &&
        keyTok.kind !== "number"
      ) {
        throw new Error(
          `Expected static property key in mail.config.ts at line ${keyTok.line}:${keyTok.col}`
        );
      }
      consume();
      const key = keyTok.value;

      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        throw new Error(
          `Disallowed object property key in mail.config.ts at line ${keyTok.line}:${keyTok.col}`
        );
      }
      if (Object.hasOwn(obj, key)) {
        throw new Error(
          `Duplicate object property key in mail.config.ts at line ${keyTok.line}:${keyTok.col}`
        );
      }

      if (!isPunct(peek(), ":")) {
        const bad = peek();
        throw new Error(
          `Expected ':' after property key in mail.config.ts (shorthand properties and methods are not allowed) at line ${bad.line}:${bad.col}`
        );
      }
      consume();

      const val = parseValue(depth + 1);
      Object.defineProperty(obj, key, {
        value: val,
        enumerable: true,
        writable: true,
        configurable: true,
      });

      if (isPunct(peek(), ",")) {
        consume();
      } else if (!isPunct(peek(), "}")) {
        const bad = peek();
        throw new Error(
          `Expected ',' or '}' in object literal at line ${bad.line}:${bad.col}`
        );
      }
    }

    expectPunct("}");
    parsePostfixTypeAssertions();
    return obj;
  };

  const parseArray = (depth: number): unknown[] => {
    if (depth >= MAX_MAIL_CONFIG_NESTING_DEPTH) {
      const tok = peek();
      throw new Error(
        `mail.config.ts exceeds maximum nesting depth (${MAX_MAIL_CONFIG_NESTING_DEPTH}) at line ${tok.line}:${tok.col}`
      );
    }
    expectPunct("[");
    const arr: unknown[] = [];

    while (!isPunct(peek(), "]")) {
      if (isPunct(peek(), ",")) {
        const bad = peek();
        throw new Error(
          `Sparse array elements are not allowed in mail.config.ts at line ${bad.line}:${bad.col}`
        );
      }
      arr.push(parseValue(depth + 1));
      if (isPunct(peek(), ",")) {
        consume();
      } else if (!isPunct(peek(), "]")) {
        const bad = peek();
        throw new Error(
          `Expected ',' or ']' in array literal at line ${bad.line}:${bad.col}`
        );
      }
    }

    expectPunct("]");
    parsePostfixTypeAssertions();
    return arr;
  };

  const parseValue = (depth: number): unknown => {
    const tok = peek();
    if (isPunct(tok, "{")) {
      return parseObject(depth);
    }
    if (isPunct(tok, "[")) {
      return parseArray(depth);
    }
    if (tok.kind === "string") {
      consume();
      parsePostfixTypeAssertions();
      return tok.value;
    }
    if (tok.kind === "number") {
      consume();
      parsePostfixTypeAssertions();
      return Number(tok.value);
    }
    if (isPunct(tok, "-") && peek(1).kind === "number") {
      consume();
      const numTok = consume();
      parsePostfixTypeAssertions();
      const neg = -Number(numTok.value);
      return Object.is(neg, -0) ? 0 : neg;
    }
    if (tok.kind === "ident") {
      if (tok.value === "true") {
        consume();
        parsePostfixTypeAssertions();
        return true;
      }
      if (tok.value === "false") {
        consume();
        parsePostfixTypeAssertions();
        return false;
      }
      if (tok.value === "null") {
        consume();
        parsePostfixTypeAssertions();
        return null;
      }
      if (tok.value === "undefined") {
        consume();
        parsePostfixTypeAssertions();
        return undefined;
      }
      throw new Error(
        `Unsupported dynamic expression in mail.config.ts at line ${tok.line}:${tok.col} (use static literals only and supply secrets via runtime environment variables)`
      );
    }
    if (isPunct(tok, "(")) {
      throw new Error(
        `Parenthesized or callable expressions are not allowed in mail.config.ts at line ${tok.line}:${tok.col}`
      );
    }
    throw new Error(
      `Unexpected token in mail.config.ts at line ${tok.line}:${tok.col}`
    );
  };

  const parseConfigRootObject = (): Record<string, unknown> => {
    const tok = peek();
    if (isIdent(tok, "defineMailConfig") && isPunct(peek(1), "(")) {
      consume();
      consume();
      const obj = parseObject(0);
      if (isPunct(peek(), ",")) {
        consume();
      }
      expectPunct(")");
      parsePostfixTypeAssertions();
      return obj;
    }
    if (isPunct(tok, "{")) {
      return parseObject(0);
    }
    throw new Error(
      `Expected object literal or defineMailConfig({...}) in mail.config.ts at line ${tok.line}:${tok.col}`
    );
  };

  // 1. Parse optional leading static import declarations
  while (isIdent(peek(), "import")) {
    parseImportStatement();
  }

  // 2. Parse single static config export
  let configObject: Record<string, unknown>;
  const head = peek();

  if (isIdent(head, "export") && isIdent(peek(1), "default")) {
    consume();
    consume();
    configObject = parseConfigRootObject();
    skipOptionalSemicolon();
  } else if (isIdent(head, "export") && isIdent(peek(1), "const")) {
    consume();
    consume();
    const binding = expectIdent();
    if (isPunct(peek(), ":")) {
      consume();
      parseTypeReference(0);
    }
    expectPunct("=");
    configObject = parseConfigRootObject();
    skipOptionalSemicolon();

    if (isIdent(peek(), "export")) {
      consume();
      expectIdent("default");
      if (isIdent(peek(), "defineMailConfig") && isPunct(peek(1), "(")) {
        consume();
        consume();
        expectIdent(binding.value);
        if (isPunct(peek(), ",")) consume();
        expectPunct(")");
      } else {
        expectIdent(binding.value);
      }
      parsePostfixTypeAssertions();
      skipOptionalSemicolon();
    } else if (!STATIC_CONFIG_EXPORT_NAMES.has(binding.value)) {
      throw new Error(
        `Named export in mail.config.ts must be 'config' or 'mail' (or re-exported as default) at line ${binding.line}:${binding.col}`
      );
    }
  } else if (isIdent(head, "const")) {
    consume();
    const binding = expectIdent();
    if (isPunct(peek(), ":")) {
      consume();
      parseTypeReference(0);
    }
    expectPunct("=");
    configObject = parseConfigRootObject();
    skipOptionalSemicolon();

    expectIdent("export");
    expectIdent("default");
    if (isIdent(peek(), "defineMailConfig") && isPunct(peek(1), "(")) {
      consume();
      consume();
      expectIdent(binding.value);
      if (isPunct(peek(), ",")) consume();
      expectPunct(")");
    } else {
      expectIdent(binding.value);
    }
    parsePostfixTypeAssertions();
    skipOptionalSemicolon();
  } else {
    throw new Error(
      `Unsupported top-level statement in mail.config.ts at line ${head.line}:${head.col} (expected static config export)`
    );
  }

  // 3. Strictly enforce EOF — no trailing statements or IIFEs allowed
  const eofTok = peek();
  if (eofTok.kind !== "eof") {
    throw new Error(
      `Unexpected trailing statement in mail.config.ts at line ${eofTok.line}:${eofTok.col}`
    );
  }

  return configObject;
}

export interface LoadedMailConfig {
  readonly config: MailConfig;
  readonly domain: string;
  readonly boxNames: readonly string[];
  readonly boxCount: number;
  readonly hasInlineOutboundApiKey: boolean;
}

export type LoadMailConfigErrorCode =
  | "not_found"
  | "io_error"
  | "parse_error"
  | "validation_error";

export type LoadMailConfigResult =
  | { readonly ok: true; readonly value: LoadedMailConfig }
  | {
      readonly ok: false;
      readonly code: LoadMailConfigErrorCode;
      readonly error: string;
    };

function formatZodIssues(
  err: unknown,
  extraSecrets: readonly (string | undefined)[]
): string {
  if (
    err &&
    typeof err === "object" &&
    Array.isArray((err as { issues?: unknown }).issues)
  ) {
    const issues = (
      err as {
        issues: ReadonlyArray<{ path?: readonly unknown[]; message?: unknown }>;
      }
    ).issues;
    const formatted = issues.slice(0, 8).map((issue) => {
      const pathStr = Array.isArray(issue.path) && issue.path.length > 0
        ? issue.path.map((seg) => String(seg)).join(".")
        : "config";
      const msg =
        typeof issue.message === "string" && issue.message.trim().length > 0
          ? issue.message.trim()
          : "Invalid value";
      return `${pathStr}: ${msg}`;
    });
    if (issues.length > 8) {
      formatted.push(`(+${issues.length - 8} more issues)`);
    }
    return redactSecrets(formatted.join("; "), extraSecrets);
  }
  return redactSecrets(err, extraSecrets);
}

/**
 * Parses `mail.config.ts` source with zero code execution, validates it via
 * `@hustlemail/config`'s `parseMailConfig()`, and enforces strict CLI domain,
 * mailbox local-part/email, duplicate-box, `forwardTo`, `replyTo`, and
 * `attachments.maxSize` invariants.
 */
export function parseAndValidateMailConfigSource(
  source: string
): LoadMailConfigResult {
  if (typeof source !== "string" || source.trim().length === 0) {
    return {
      ok: false,
      code: "parse_error",
      error: "mail.config.ts is empty",
    };
  }

  const extraSecrets = extractPotentialInlineSecrets(source);

  let rawConfig: Record<string, unknown>;
  try {
    rawConfig = parseStaticMailConfigSource(source);
  } catch (err) {
    return {
      ok: false,
      code: "parse_error",
      error: redactSecrets(err, extraSecrets),
    };
  }

  const rawOutbound = rawConfig["outbound"];
  if (
    rawOutbound &&
    typeof rawOutbound === "object" &&
    typeof (rawOutbound as Record<string, unknown>)["apiKey"] === "string"
  ) {
    extraSecrets.push((rawOutbound as Record<string, unknown>)["apiKey"] as string);
  }

  let parsed: MailConfig;
  try {
    parsed = parseMailConfig(rawConfig);
  } catch (err) {
    return {
      ok: false,
      code: "validation_error",
      error: formatZodIssues(err, extraSecrets),
    };
  }

  const domainCheck = validateDomainName(parsed.domain);
  if (!domainCheck.valid) {
    return {
      ok: false,
      code: "validation_error",
      error: `domain: ${domainCheck.error}`,
    };
  }
  const normalizedDomain = domainCheck.value;

  if (!Array.isArray(parsed.boxes) || parsed.boxes.length === 0) {
    return {
      ok: false,
      code: "validation_error",
      error: "boxes: must define at least one mailbox",
    };
  }

  const seenBoxes = new Set<string>();
  const boxNames: string[] = [];

  for (let i = 0; i < parsed.boxes.length; i++) {
    const normalizedBox = normalizeBox(parsed.boxes[i]);
    const rawName = normalizedBox.name;
    let canonicalLocal: string;

    if (rawName.includes("@")) {
      const emailCheck = validateEmailAddress(rawName);
      if (!emailCheck.valid) {
        return {
          ok: false,
          code: "validation_error",
          error: `boxes[${i}]: ${emailCheck.error}`,
        };
      }
      if (emailCheck.value.domain !== normalizedDomain) {
        return {
          ok: false,
          code: "validation_error",
          error: `boxes[${i}]: mailbox domain "${emailCheck.value.domain}" does not match config domain "${normalizedDomain}"`,
        };
      }
      canonicalLocal = emailCheck.value.localPart;
    } else {
      const localCheck = validateMailboxLocalPart(rawName);
      if (!localCheck.valid) {
        return {
          ok: false,
          code: "validation_error",
          error: `boxes[${i}]: ${localCheck.error}`,
        };
      }
      canonicalLocal = localCheck.value;
    }

    if (seenBoxes.has(canonicalLocal)) {
      return {
        ok: false,
        code: "validation_error",
        error: `boxes[${i}]: duplicate mailbox "${canonicalLocal}"`,
      };
    }
    seenBoxes.add(canonicalLocal);
    boxNames.push(canonicalLocal);

    if (normalizedBox.displayName !== undefined) {
      const nameCheck = validateDisplayName(normalizedBox.displayName);
      if (!nameCheck.valid) {
        return {
          ok: false,
          code: "validation_error",
          error: `boxes[${i}].displayName: ${nameCheck.error}`,
        };
      }
    }

    if (normalizedBox.forwardTo !== undefined) {
      for (let j = 0; j < normalizedBox.forwardTo.length; j++) {
        const target = normalizedBox.forwardTo[j];
        const targetCheck = target.includes("@")
          ? validateEmailAddress(target)
          : validateMailboxLocalPart(target);
        if (!targetCheck.valid) {
          return {
            ok: false,
            code: "validation_error",
            error: `boxes[${i}].forwardTo[${j}]: ${targetCheck.error}`,
          };
        }
      }
    }
  }

  if (parsed.outbound?.replyTo !== undefined) {
    const replyToCheck = validateEmailAddress(parsed.outbound.replyTo);
    if (!replyToCheck.valid) {
      return {
        ok: false,
        code: "validation_error",
        error: `outbound.replyTo: ${replyToCheck.error}`,
      };
    }
  }

  if (parsed.attachments?.maxSize !== undefined) {
    try {
      const maxBytes = parseSize(parsed.attachments.maxSize);
      if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
        return {
          ok: false,
          code: "validation_error",
          error: "attachments.maxSize: must be a positive size",
        };
      }
    } catch {
      return {
        ok: false,
        code: "validation_error",
        error: "attachments.maxSize: invalid size format (e.g. '10mb')",
      };
    }
  }

  const hasInlineOutboundApiKey =
    typeof parsed.outbound?.apiKey === "string" &&
    parsed.outbound.apiKey.trim().length > 0;

  return {
    ok: true,
    value: {
      config: {
        ...parsed,
        domain: normalizedDomain,
      },
      domain: normalizedDomain,
      boxNames,
      boxCount: boxNames.length,
      hasInlineOutboundApiKey,
    },
  };
}

/**
 * Safely reads `mail.config.ts` from disk with symlink rejection (`lstatSync` +
 * `O_NOFOLLOW`), FIFO protection (`O_NONBLOCK`), regular-file check, bounded
 * `128 KiB` read cap, and zero-code-execution `parseMailConfig()` validation.
 */
export function loadAndValidateMailConfig(
  configPath: string
): LoadMailConfigResult {
  try {
    const lstats = lstatSync(configPath);
    if (lstats.isSymbolicLink()) {
      return {
        ok: false,
        code: "io_error",
        error: "Refusing to read symlinked mail.config.ts",
      };
    }
    if (!lstats.isFile()) {
      return {
        ok: false,
        code: "io_error",
        error: "mail.config.ts is not a regular file",
      };
    }
  } catch (err: unknown) {
    const errCode = (err as NodeJS.ErrnoException)?.code;
    if (errCode === "ENOENT") {
      return {
        ok: false,
        code: "not_found",
        error: "mail.config.ts not found",
      };
    }
    return {
      ok: false,
      code: "io_error",
      error: redactSecrets(err),
    };
  }

  const openFlags =
    fsConstants.O_RDONLY |
    (fsConstants.O_NOFOLLOW ?? 0) |
    (fsConstants.O_NONBLOCK ?? 0);

  let fd: number;
  try {
    fd = openSync(configPath, openFlags);
  } catch (err: unknown) {
    const errCode = (err as NodeJS.ErrnoException)?.code;
    if (errCode === "ENOENT") {
      return {
        ok: false,
        code: "not_found",
        error: "mail.config.ts not found",
      };
    }
    if (errCode === "ELOOP") {
      return {
        ok: false,
        code: "io_error",
        error: "Refusing to read symlinked mail.config.ts",
      };
    }
    return {
      ok: false,
      code: "io_error",
      error: redactSecrets(err),
    };
  }

  let rawBuffer: Buffer;
  try {
    const fstats = fstatSync(fd);
    if (!fstats.isFile()) {
      return {
        ok: false,
        code: "io_error",
        error: "mail.config.ts is not a regular file",
      };
    }
    if (fstats.size > MAX_MAIL_CONFIG_BYTES) {
      return {
        ok: false,
        code: "io_error",
        error: `mail.config.ts exceeds maximum size limit (${MAX_MAIL_CONFIG_BYTES} bytes)`,
      };
    }

    const buf = Buffer.allocUnsafe(MAX_MAIL_CONFIG_BYTES + 1);
    let totalRead = 0;
    while (totalRead <= MAX_MAIL_CONFIG_BYTES) {
      const n = readSync(
        fd,
        buf,
        totalRead,
        MAX_MAIL_CONFIG_BYTES + 1 - totalRead,
        null
      );
      if (n === 0) break;
      totalRead += n;
    }

    if (totalRead > MAX_MAIL_CONFIG_BYTES) {
      return {
        ok: false,
        code: "io_error",
        error: `mail.config.ts exceeds maximum size limit (${MAX_MAIL_CONFIG_BYTES} bytes)`,
      };
    }

    rawBuffer = buf.subarray(0, totalRead);
  } catch (err) {
    return {
      ok: false,
      code: "io_error",
      error: redactSecrets(err),
    };
  } finally {
    closeSync(fd);
  }

  if (rawBuffer.includes(0)) {
    return {
      ok: false,
      code: "parse_error",
      error: "mail.config.ts contains disallowed NUL bytes",
    };
  }

  return parseAndValidateMailConfigSource(rawBuffer.toString("utf-8"));
}

/**
 * Safely writes `mail.config.ts` while refusing symlinks (`lstatSync` + `O_NOFOLLOW`)
 * and non-regular files so `setup` and `deploy` never follow a dangling symlink.
 */
export function writeMailConfigFileSafe(
  configPath: string,
  content: string
): void {
  try {
    const lstats = lstatSync(configPath);
    if (lstats.isSymbolicLink() || !lstats.isFile()) {
      throw new Error(
        "Refusing to write mail.config.ts to symlink or non-regular file"
      );
    }
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== "ENOENT") {
      throw err;
    }
  }

  const flags =
    fsConstants.O_WRONLY |
    fsConstants.O_CREAT |
    fsConstants.O_TRUNC |
    (fsConstants.O_NOFOLLOW ?? 0) |
    (fsConstants.O_NONBLOCK ?? 0);

  const fd = openSync(configPath, flags, 0o644);
  try {
    const fstats = fstatSync(fd);
    if (!fstats.isFile()) {
      throw new Error("Refusing to write mail.config.ts to non-regular file");
    }
    writeSync(fd, content, undefined, "utf-8");
  } finally {
    closeSync(fd);
  }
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
  readonly conflict?: boolean;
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
  if (
    record.type === "TXT" &&
    (record.name === CANONICAL_DKIM_HOST || record.name.endsWith("._domainkey"))
  ) {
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
    const conflict = errors.some((e) => e?.code === 81053);
    const alreadyExists =
      !conflict &&
      errors.some(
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
      ...(conflict ? { conflict: true } : {}),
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
  readonly sendMxHost?: string;
  readonly sendMxPriority?: number;
  readonly sendSpfValue?: string;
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
  let sendMxHost: string | undefined;
  let sendMxPriority: number | undefined;
  let sendSpfValue: string | undefined;

  if (Array.isArray(payload.records)) {
    for (const rawRecord of payload.records) {
      if (!rawRecord || typeof rawRecord !== "object") continue;
      const r = rawRecord as {
        record?: unknown;
        type?: unknown;
        value?: unknown;
        priority?: unknown;
      };
      const recordKind =
        typeof r.record === "string" ? r.record.trim().toUpperCase() : "";
      const recordType =
        typeof r.type === "string" ? r.type.trim().toUpperCase() : "";
      const value = typeof r.value === "string" ? r.value.trim() : "";

      if (!value) continue;

      if (recordKind === "DKIM" && !dkimValue) {
        dkimValue = value;
      } else if (recordKind === "SPF" && recordType === "MX" && !sendMxHost) {
        const hostCheck = validateDomainName(value);
        if (hostCheck.valid) {
          sendMxHost = hostCheck.value;
          const rawPrio =
            typeof r.priority === "number"
              ? r.priority
              : typeof r.priority === "string" && /^\d{1,5}$/.test(r.priority.trim())
                ? Number(r.priority.trim())
                : undefined;
          if (
            rawPrio !== undefined &&
            Number.isInteger(rawPrio) &&
            rawPrio >= 0 &&
            rawPrio <= 65535
          ) {
            sendMxPriority = rawPrio;
          }
        }
      } else if (recordKind === "SPF" && recordType === "TXT" && !sendSpfValue) {
        if (/^v=spf1(?:\s|$)/i.test(value) && !CONTROL_CHAR_RE.test(value)) {
          sendSpfValue = value;
        }
      }
    }
  }

  const errorMessage =
    root.error &&
    typeof root.error === "object" &&
    typeof (root.error as { message?: unknown }).message === "string"
      ? (root.error as { message: string }).message
      : undefined;

  return {
    id,
    dkimValue,
    ...(sendMxHost ? { sendMxHost } : {}),
    ...(sendMxPriority !== undefined ? { sendMxPriority } : {}),
    ...(sendSpfValue ? { sendSpfValue } : {}),
    errorMessage,
  };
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
