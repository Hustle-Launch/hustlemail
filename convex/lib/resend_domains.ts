/**
 * Pure, injectable Resend Domains REST API client for Convex Node.js actions.
 * Zero external SDK dependencies (direct `fetch` matching `outbound_worker.ts` & `inbound.ts`).
 *
 * Security & Reliability invariants:
 * - Never prints, logs, or returns `apiKey` or raw upstream headers.
 * - Rejects reserved platform domains (`hustlelaunch.com`, `*.hustlelaunch.com`, `resend.dev`,
 *   `*.resend.dev`, configured `HUSTLEMAIL_DOMAIN`, optional `RESERVED_PLATFORM_DOMAINS`) BEFORE
 *   any network request.
 * - Validates `apiKey` (no control chars), `resendDomainId` (`RESEND_DOMAIN_ID_RE`), and pagination
 *   `after` cursors before building URLs or headers.
 * - Uses `redirect: "error"`, overall deadline budgets (20s sync / 8s verify), `Content-Length`
 *   pre-check, and bounded streaming body reads (`<= 256 KiB`) with `body?.cancel()` on abort.
 * - Refuses adopting already-verified / partially-verified domains from shared Resend lookup
 *   unless local per-domain RSA-2048 DKIM/DNS ownership is already verified (`dns_ownership_required`).
 * - Sanitizes copyable DNS record fields without silent `"…"` truncation (drops malformed/oversized).
 */

import {
  MAX_RESEND_DOMAIN_ID_BYTES,
  MAX_RESEND_META_FIELD_BYTES,
  MAX_RESEND_RECORDS_STORED,
  MAX_RESEND_RECORD_HOST_BYTES,
  MAX_RESEND_RECORD_VALUE_BYTES,
  RESEND_DOMAIN_ID_RE,
  formatFullDnsHost,
  sanitizeCopyableDnsField,
  type ResendDnsRecord,
  type ResendDomainStatus,
} from "./dkim_shared";

export const RESEND_DOMAINS_API_BASE = "https://api.resend.com/domains";
export const RESEND_SYNC_DEADLINE_MS = 20_000;
export const RESEND_VERIFY_DEADLINE_MS = 8_000;
export const RESEND_PER_REQUEST_TIMEOUT_MS = 8_000;
export const MAX_RESEND_DOMAIN_RESPONSE_BYTES = 256 * 1024;
export const MAX_RESEND_LIST_PAGES = 10;
export const RESEND_LIST_PAGE_LIMIT = 100;
export const RESEND_RETRY_AFTER_MIN_MS = 5_000;
export const RESEND_RETRY_AFTER_MAX_MS = 60 * 60_000; // 1 hour max clamp

const HAS_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const STRIP_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/g;
const NON_PRINTABLE_ASCII_RE = /[^\x21-\x7e]/;
const STRICT_ASCII_DOMAIN_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const COMMON_TWO_LABEL_PUBLIC_SUFFIX_SECOND = new Set([
  "co",
  "com",
  "org",
  "net",
  "gov",
  "edu",
  "ac",
  "sch",
  "ltd",
  "plc",
  "me",
  "or",
  "ne",
  "go",
  "mil",
]);
const DUPLICATE_DOMAIN_RE =
  /\b(?:already\s+(?:exists|registered|been\s+registered|added)|(?:exists|registered|added)\s+already|duplicate)\b/i;
const RESTRICTED_KEY_MSG_RE =
  /restricted\s+to\s+only\s+send|sending\s+only|insufficient\s+permission|not\s+authorized\s+to\s+manage\s+domains/i;

const BUILTIN_RESERVED_PLATFORM_DOMAINS = [
  "hustlelaunch.com",
  "resend.dev",
] as const;

export interface NormalizedResendDomain {
  id: string;
  name: string;
  status: ResendDomainStatus;
  rawStatus: string;
  region?: string;
  returnPath?: string;
  records: ResendDnsRecord[];
}

export type ResendDomainErrorCode =
  | "missing_api_key"
  | "invalid_api_key"
  | "reserved_platform_domain"
  | "invalid_domain_id"
  | "restricted_api_key"
  | "auth_error"
  | "not_found"
  | "dns_ownership_required"
  | "registered_elsewhere"
  | "lookup_limit_exceeded"
  | "domain_mismatch"
  | "rate_limited"
  | "transient_error"
  | "invalid_response";

export type ResendSyncApiResult =
  | {
      ok: true;
      domain: NormalizedResendDomain;
      source: "get" | "created" | "lookup";
    }
  | {
      ok: false;
      code: ResendDomainErrorCode;
      retryable: boolean;
      safeMessage: string;
      retryAfterMs?: number;
    };

export type ResendVerifyApiResult =
  | {
      ok: true;
      domain: NormalizedResendDomain;
      verifyTriggered: boolean;
    }
  | {
      ok: false;
      code: ResendDomainErrorCode;
      retryable: boolean;
      safeMessage: string;
      retryAfterMs?: number;
    };

function normalizeDomainHost(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\.+$/, "").toLowerCase();
}

function normalizeConfiguredReservedEntry(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const stripped = raw
    .trim()
    .replace(/^\*\./, "")
    .replace(/^\.+/, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  if (!stripped || !STRICT_ASCII_DOMAIN_RE.test(stripped)) return "";
  return stripped;
}

function isTwoLabelPublicSuffix(lastTwoLabels: [string, string]): boolean {
  const [second, tld] = lastTwoLabels;
  return tld.length === 2 && COMMON_TWO_LABEL_PUBLIC_SUFFIX_SECOND.has(second);
}

function matchesDomainOrSubdomain(candidate: string, base: string): boolean {
  if (!candidate || !base) return false;
  return candidate === base || candidate.endsWith(`.${base}`);
}

/**
 * Checks whether `domainName` is a reserved platform sender domain or subdomain
 * (`hustlelaunch.com`, `*.hustlelaunch.com`, `resend.dev`, `*.resend.dev`, configured
 * `HUSTLEMAIL_DOMAIN`/`hustlemail_DOMAIN` + its registrable apex & subdomains, plus optional
 * comma-separated `RESERVED_PLATFORM_DOMAINS`).
 * Strictly fail-closed: rejects empty, whitespace-padded, control-char, non-ASCII/IDN,
 * or malformed hostnames (`return true`).
 */
export function isReservedPlatformResendDomain(
  domainName: string,
  env: Record<string, string | undefined> = {}
): boolean {
  const normalized = normalizeDomainHost(domainName);
  // Fail closed on empty, interior whitespace ("hustlelaunch.com ."), control chars,
  // zero-width / fullwidth / Unicode dots, or any non-ASCII / invalid DNS label syntax.
  if (
    !normalized ||
    normalized.length > 253 ||
    !STRICT_ASCII_DOMAIN_RE.test(normalized)
  ) {
    return true;
  }

  const reservedBases = new Set<string>(BUILTIN_RESERVED_PLATFORM_DOMAINS);

  const addBaseAndApex = (raw: string | undefined) => {
    const clean = normalizeConfiguredReservedEntry(raw);
    if (!clean) return;
    reservedBases.add(clean);
    const labels = clean.split(".");
    if (labels.length >= 3) {
      const lastTwo: [string, string] = [
        labels[labels.length - 2],
        labels[labels.length - 1],
      ];
      if (isTwoLabelPublicSuffix(lastTwo)) {
        // e.g. `mail.platform.co.uk` -> protect `platform.co.uk`, NEVER `co.uk`
        if (labels.length >= 4) {
          reservedBases.add(labels.slice(-3).join("."));
        }
      } else {
        // e.g. `mail.custom-platform.com` -> protect `custom-platform.com`
        reservedBases.add(lastTwo.join("."));
      }
    }
  };

  addBaseAndApex(env.HUSTLEMAIL_DOMAIN);
  addBaseAndApex(env.hustlemail_DOMAIN);

  if (typeof env.RESERVED_PLATFORM_DOMAINS === "string") {
    for (const part of env.RESERVED_PLATFORM_DOMAINS.split(",")) {
      const clean = normalizeConfiguredReservedEntry(part);
      if (clean) reservedBases.add(clean);
    }
  }

  for (const base of reservedBases) {
    if (matchesDomainOrSubdomain(normalized, base)) {
      return true;
    }
  }
  return false;
}

/**
 * Parses HTTP `Retry-After` (delta-seconds or HTTP-date) and clamps strictly into
 * `[RESEND_RETRY_AFTER_MIN_MS, RESEND_RETRY_AFTER_MAX_MS]` (5s..1h).
 */
export function parseResendRetryAfterMs(
  rawHeader: string | null | undefined,
  nowMs: number = Date.now()
): number | undefined {
  if (typeof rawHeader !== "string") return undefined;
  const trimmed = rawHeader.trim();
  if (!trimmed) return undefined;

  let rawMs: number | undefined;
  if (/^\d+$/.test(trimmed)) {
    const secs = Number.parseInt(trimmed, 10);
    if (Number.isFinite(secs) && secs >= 0) {
      rawMs = secs * 1000;
    }
  } else {
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
      rawMs = Math.max(0, parsedDate - nowMs);
    }
  }

  if (rawMs === undefined || !Number.isFinite(rawMs)) return undefined;
  return Math.max(
    RESEND_RETRY_AFTER_MIN_MS,
    Math.min(RESEND_RETRY_AFTER_MAX_MS, Math.round(rawMs))
  );
}

/**
 * Maps Resend domain status strings into our 3-value canonical `ResendDomainStatus`
 * (`pending` | `verified` | `failed`) while preserving the sanitized `rawStatus`.
 * Strictly fail-closed: ONLY exact `"verified"` maps to `"verified"`.
 */
export function normalizeResendDomainStatus(raw: unknown): {
  status: ResendDomainStatus;
  rawStatus: string;
} {
  const cleaned =
    typeof raw === "string"
      ? raw.replace(STRIP_CONTROL_CHAR_RE, "").trim().toLowerCase()
      : "";

  switch (cleaned) {
    case "verified":
      return { status: "verified", rawStatus: "verified" };
    case "not_started":
    case "pending":
    case "partially_verified":
    case "temporary_failure":
      return { status: "pending", rawStatus: cleaned };
    case "failed":
    case "partially_failed":
      return { status: "failed", rawStatus: cleaned };
    default:
      return { status: "pending", rawStatus: "unknown" };
  }
}

/**
 * Validates and sanitizes Resend DNS records without silent ellipsis truncation.
 * Normalizes empty `name` to `"@"`, coerces numeric `ttl`, validates integer `priority`
 * in `[0, 65535]`, and drops malformed/oversized entries cleanly.
 */
export function sanitizeResendRecords(rawRecords: unknown): ResendDnsRecord[] {
  if (!Array.isArray(rawRecords)) return [];

  const out: ResendDnsRecord[] = [];
  for (const item of rawRecords) {
    if (out.length >= MAX_RESEND_RECORDS_STORED) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;

    const type = sanitizeCopyableDnsField(
      typeof rec.type === "string" ? rec.type.toUpperCase() : "",
      MAX_RESEND_META_FIELD_BYTES
    );
    const value = sanitizeCopyableDnsField(
      rec.value,
      MAX_RESEND_RECORD_VALUE_BYTES
    );
    if (!type || !value) continue;

    if (rec.name !== undefined && rec.name !== null && typeof rec.name !== "string") {
      continue;
    }
    const rawName = typeof rec.name === "string" ? rec.name.trim() : "";
    const name = rawName
      ? sanitizeCopyableDnsField(rawName, MAX_RESEND_RECORD_HOST_BYTES)
      : "@";
    if (!name) continue;

    const recordCategory =
      sanitizeCopyableDnsField(rec.record, MAX_RESEND_META_FIELD_BYTES) ?? type;

    let ttl: string | undefined;
    if (typeof rec.ttl === "number" && Number.isFinite(rec.ttl) && rec.ttl >= 0) {
      ttl = String(Math.floor(rec.ttl));
    } else if (typeof rec.ttl === "string") {
      ttl =
        sanitizeCopyableDnsField(rec.ttl, MAX_RESEND_META_FIELD_BYTES) ??
        undefined;
    }

    let priority: number | undefined;
    if (
      typeof rec.priority === "number" &&
      Number.isInteger(rec.priority) &&
      rec.priority >= 0 &&
      rec.priority <= 65535
    ) {
      priority = rec.priority;
    } else if (
      typeof rec.priority === "string" &&
      /^\d+$/.test(rec.priority.trim())
    ) {
      const parsedPriority = Number.parseInt(rec.priority.trim(), 10);
      if (parsedPriority >= 0 && parsedPriority <= 65535) {
        priority = parsedPriority;
      }
    }

    const status =
      typeof rec.status === "string"
        ? (sanitizeCopyableDnsField(
            rec.status.toLowerCase(),
            MAX_RESEND_META_FIELD_BYTES
          ) ?? undefined)
        : undefined;

    out.push({
      record: recordCategory,
      name,
      type,
      value,
      ...(ttl !== undefined ? { ttl } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(status !== undefined ? { status } : {}),
    });
  }

  return out;
}

function deriveResendReturnPath(
  raw: Record<string, unknown>,
  domainName: string,
  records: readonly ResendDnsRecord[]
): string | undefined {
  const explicit =
    typeof raw.custom_return_path === "string"
      ? raw.custom_return_path
      : typeof raw.return_path === "string"
        ? raw.return_path
        : "";
  const cleanExplicit = sanitizeCopyableDnsField(
    explicit,
    MAX_RESEND_RECORD_HOST_BYTES
  );
  if (cleanExplicit) {
    const formatted = formatFullDnsHost(cleanExplicit, domainName);
    return (
      sanitizeCopyableDnsField(formatted, MAX_RESEND_RECORD_HOST_BYTES) ??
      undefined
    );
  }

  const spfRecord = records.find(
    (r) =>
      r.record.toUpperCase() === "SPF" &&
      r.name.trim() !== "" &&
      r.name.trim() !== "@"
  );
  if (spfRecord) {
    const formatted = formatFullDnsHost(spfRecord.name, domainName, {
      apexRelative: true,
    });
    return (
      sanitizeCopyableDnsField(formatted, MAX_RESEND_RECORD_HOST_BYTES) ??
      undefined
    );
  }
  return undefined;
}

function parseNormalizedResendDomain(
  raw: unknown,
  expectedDomainName: string
):
  | { ok: true; domain: NormalizedResendDomain }
  | { ok: false; code: "domain_mismatch" | "invalid_response"; safeMessage: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      code: "invalid_response",
      safeMessage: "Resend returned an unexpected domain payload.",
    };
  }
  const obj = raw as Record<string, unknown>;
  const id = sanitizeCopyableDnsField(obj.id, MAX_RESEND_DOMAIN_ID_BYTES);
  if (!id || !RESEND_DOMAIN_ID_RE.test(id)) {
    return {
      ok: false,
      code: "invalid_response",
      safeMessage: "Resend returned an invalid domain identifier.",
    };
  }

  const normalizedName = normalizeDomainHost(obj.name);
  const expected = normalizeDomainHost(expectedDomainName);
  if (!normalizedName || normalizedName !== expected) {
    return {
      ok: false,
      code: "domain_mismatch",
      safeMessage: "Resend domain response did not match the requested domain.",
    };
  }

  const { status, rawStatus } = normalizeResendDomainStatus(obj.status);
  const region =
    sanitizeCopyableDnsField(obj.region, MAX_RESEND_META_FIELD_BYTES) ??
    undefined;
  const records = sanitizeResendRecords(obj.records);
  const returnPath = deriveResendReturnPath(obj, expected, records);

  return {
    ok: true,
    domain: {
      id,
      name: expected,
      status,
      rawStatus,
      ...(region ? { region } : {}),
      ...(returnPath ? { returnPath } : {}),
      records,
    },
  };
}

function validateApiKey(
  rawApiKey: string | null | undefined
): { ok: true; apiKey: string } | { ok: false; code: "missing_api_key" | "invalid_api_key"; safeMessage: string } {
  const trimmed = typeof rawApiKey === "string" ? rawApiKey.trim() : "";
  if (!trimmed) {
    return {
      ok: false,
      code: "missing_api_key",
      safeMessage: "Resend API key is not configured for this environment.",
    };
  }
  if (HAS_CONTROL_CHAR_RE.test(trimmed) || NON_PRINTABLE_ASCII_RE.test(trimmed)) {
    return {
      ok: false,
      code: "invalid_api_key",
      safeMessage: "Resend API key configuration is invalid.",
    };
  }
  return { ok: true, apiKey: trimmed };
}

interface BoundedJsonFetchResult {
  ok: true;
  status: number;
  headers: Headers;
  json: Record<string, unknown> | null;
}

interface BoundedJsonFetchFailure {
  ok: false;
  code: "transient_error";
  safeMessage: string;
}

async function readBoundedResponseText(
  response: Response,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; oversized: true }> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number.parseInt(contentLengthHeader.trim(), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
        // ignore cancel errors
      }
      return { ok: false, oversized: true };
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      return { ok: false, oversized: true };
    }
    return { ok: true, text };
  }

  const reader = response.body.getReader();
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
        return { ok: false, oversized: true };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore release errors
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

async function fetchResendJson(params: {
  url: string;
  method: "GET" | "POST";
  apiKey: string;
  body?: Record<string, unknown>;
  deadlineAtMs: number;
  fetchImpl: typeof fetch;
  nowMs: () => number;
}): Promise<BoundedJsonFetchResult | BoundedJsonFetchFailure> {
  const remainingMs = params.deadlineAtMs - params.nowMs();
  if (remainingMs <= 0) {
    return {
      ok: false,
      code: "transient_error",
      safeMessage: "Resend request timed out — please try again shortly.",
    };
  }

  const requestTimeoutMs = Math.min(RESEND_PER_REQUEST_TIMEOUT_MS, remainingMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);

  let response: Response | null = null;
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${params.apiKey}`,
      Accept: "application/json",
    };
    if (params.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    response = await params.fetchImpl(params.url, {
      method: params.method,
      headers,
      ...(params.body !== undefined ? { body: JSON.stringify(params.body) } : {}),
      redirect: "error",
      signal: controller.signal,
    });

    const bodyRead = await readBoundedResponseText(
      response,
      MAX_RESEND_DOMAIN_RESPONSE_BYTES
    );
    if (!bodyRead.ok) {
      return {
        ok: false,
        code: "transient_error",
        safeMessage: "Resend returned an unexpectedly large response.",
      };
    }

    const isSuccessStatus = response.status >= 200 && response.status < 300;
    let parsedJson: Record<string, unknown> | null = null;
    if (bodyRead.text.trim().length > 0) {
      try {
        const parsed = JSON.parse(bodyRead.text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          parsedJson = parsed as Record<string, unknown>;
        } else if (isSuccessStatus) {
          return {
            ok: false,
            code: "transient_error",
            safeMessage: "Resend returned a malformed JSON response.",
          };
        }
      } catch {
        // For non-2xx responses (e.g. Cloudflare/proxy HTML 429/401/404/502), preserve
        // response.status and response.headers (including Retry-After) instead of discarding them.
        if (isSuccessStatus) {
          return {
            ok: false,
            code: "transient_error",
            safeMessage: "Resend returned an unreadable response.",
          };
        }
      }
    }

    return {
      ok: true,
      status: response.status,
      headers: response.headers,
      json: parsedJson,
    };
  } catch (err: unknown) {
    try {
      await response?.body?.cancel();
    } catch {
      // ignore cancel errors
    }
    const isTimeout =
      controller.signal.aborted ||
      (err instanceof Error && err.name === "AbortError");
    return {
      ok: false,
      code: "transient_error",
      safeMessage: isTimeout
        ? "Resend request timed out — please try again shortly."
        : "Could not reach Resend right now — please try again shortly.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function classifyResendHttpError(
  status: number,
  json: Record<string, unknown> | null,
  headers: Headers,
  nowMs: number,
  options: { allowDuplicateDomain?: boolean } = {}
): {
  code: ResendDomainErrorCode;
  retryable: boolean;
  safeMessage: string;
  retryAfterMs?: number;
  isDuplicateDomain: boolean;
} {
  const errName =
    typeof json?.name === "string" ? json.name.trim().toLowerCase() : "";
  const errMessage = typeof json?.message === "string" ? json.message.trim() : "";

  const isRestrictedKey =
    errName === "restricted_api_key" || RESTRICTED_KEY_MSG_RE.test(errMessage);

  // Scope duplicate-domain detection STRICTLY to POST /domains so 409 on GET/verify
  // never gets misreported as "registered in another Resend account".
  const isDuplicateDomain =
    options.allowDuplicateDomain === true &&
    !isRestrictedKey &&
    (status === 409 ||
      ((status === 400 || status === 403 || status === 422) &&
        DUPLICATE_DOMAIN_RE.test(errMessage)));

  if (status === 404) {
    return {
      code: "not_found",
      retryable: false,
      safeMessage:
        "Domain was not found in Resend — click Re-sync with Resend to reconnect it.",
      isDuplicateDomain: false,
    };
  }

  if (status === 429) {
    const retryAfterMs = parseResendRetryAfterMs(
      headers.get("retry-after"),
      nowMs
    );
    return {
      code: "rate_limited",
      retryable: true,
      safeMessage: "Resend rate limit reached temporarily — please try again shortly.",
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      isDuplicateDomain: false,
    };
  }

  if (isRestrictedKey) {
    return {
      code: "restricted_api_key",
      retryable: false,
      safeMessage:
        "Configured Resend API key lacks domain management permission (full-access key required).",
      isDuplicateDomain: false,
    };
  }

  if (status === 401 || status === 403) {
    return {
      code: "auth_error",
      retryable: false,
      safeMessage: "Resend API authentication failed for domain management.",
      isDuplicateDomain,
    };
  }

  if (status >= 500 && status <= 599) {
    return {
      code: "transient_error",
      retryable: true,
      safeMessage: `Resend is temporarily unavailable (HTTP ${status}) — please try again shortly.`,
      isDuplicateDomain: false,
    };
  }

  const isRetryable4xx = status === 408 || status === 409;
  return {
    code: isDuplicateDomain ? "registered_elsewhere" : "transient_error",
    retryable: !isDuplicateDomain && isRetryable4xx,
    safeMessage: isDuplicateDomain
      ? "This domain is already registered in another Resend account."
      : `Resend rejected the domain request (HTTP ${status}).`,
    isDuplicateDomain,
  };
}

/**
 * Creates a custom sending domain in Resend or looks it up in the configured Resend account
 * (with bounded cursor pagination and shared-account ownership guard), returning exact
 * sanitized DNS records (`MX`/`SPF`/`DKIM`/return-path/etc.).
 */
export async function createOrLookupResendDomain(params: {
  apiKey: string | null | undefined;
  domainName: string;
  existingResendDomainId?: string | null;
  isLocallySendReady: boolean;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  deadlineMs?: number;
}): Promise<ResendSyncApiResult> {
  const domainName = normalizeDomainHost(params.domainName);
  if (isReservedPlatformResendDomain(domainName, params.env)) {
    return {
      ok: false,
      code: "reserved_platform_domain",
      retryable: false,
      safeMessage:
        "This reserved platform domain cannot be synced as a custom sending domain.",
    };
  }

  const keyCheck = validateApiKey(params.apiKey);
  if (!keyCheck.ok) {
    return {
      ok: false,
      code: keyCheck.code,
      retryable: false,
      safeMessage: keyCheck.safeMessage,
    };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const nowFn = params.nowMs ?? (() => Date.now());
  const deadlineAtMs = nowFn() + (params.deadlineMs ?? RESEND_SYNC_DEADLINE_MS);

  // Step 1: If already linked to a valid Resend domain ID, refresh via GET /domains/:id
  const cleanExistingId =
    typeof params.existingResendDomainId === "string"
      ? params.existingResendDomainId.trim()
      : "";
  if (cleanExistingId) {
    if (!RESEND_DOMAIN_ID_RE.test(cleanExistingId)) {
      return {
        ok: false,
        code: "invalid_domain_id",
        retryable: false,
        safeMessage: "Stored Resend domain identifier is invalid.",
      };
    }

    const existingRes = await fetchResendJson({
      url: `${RESEND_DOMAINS_API_BASE}/${encodeURIComponent(cleanExistingId)}`,
      method: "GET",
      apiKey: keyCheck.apiKey,
      deadlineAtMs,
      fetchImpl,
      nowMs: nowFn,
    });

    if (!existingRes.ok) {
      return {
        ok: false,
        code: existingRes.code,
        retryable: true,
        safeMessage: existingRes.safeMessage,
      };
    }

    if (existingRes.status >= 200 && existingRes.status < 300) {
      const parsed = parseNormalizedResendDomain(existingRes.json, domainName);
      if (!parsed.ok) {
        return {
          ok: false,
          code: parsed.code,
          retryable: false,
          safeMessage: parsed.safeMessage,
        };
      }
      return { ok: true, domain: parsed.domain, source: "get" };
    }

    if (existingRes.status !== 404) {
      const err = classifyResendHttpError(
        existingRes.status,
        existingRes.json,
        existingRes.headers,
        nowFn()
      );
      return {
        ok: false,
        code: err.code,
        retryable: err.retryable,
        safeMessage: err.safeMessage,
        ...(err.retryAfterMs !== undefined
          ? { retryAfterMs: err.retryAfterMs }
          : {}),
      };
    }
    // 404: domain was deleted externally in Resend; fall through to create/lookup
  }

  // Step 2: Create domain in Resend (`POST /domains`)
  const createRes = await fetchResendJson({
    url: RESEND_DOMAINS_API_BASE,
    method: "POST",
    apiKey: keyCheck.apiKey,
    body: { name: domainName },
    deadlineAtMs,
    fetchImpl,
    nowMs: nowFn,
  });

  if (!createRes.ok) {
    return {
      ok: false,
      code: createRes.code,
      retryable: true,
      safeMessage: createRes.safeMessage,
    };
  }

  if (createRes.status >= 200 && createRes.status < 300) {
    const parsed = parseNormalizedResendDomain(createRes.json, domainName);
    if (!parsed.ok) {
      return {
        ok: false,
        code: parsed.code,
        retryable: false,
        safeMessage: parsed.safeMessage,
      };
    }
    return { ok: true, domain: parsed.domain, source: "created" };
  }

  const createErr = classifyResendHttpError(
    createRes.status,
    createRes.json,
    createRes.headers,
    nowFn(),
    { allowDuplicateDomain: true }
  );

  if (!createErr.isDuplicateDomain) {
    return {
      ok: false,
      code: createErr.code,
      retryable: createErr.retryable,
      safeMessage: createErr.safeMessage,
      ...(createErr.retryAfterMs !== undefined
        ? { retryAfterMs: createErr.retryAfterMs }
        : {}),
    };
  }

  // Step 3: Domain already exists — bounded paginated lookup in THIS Resend account (`GET /domains`)
  const seenCursors = new Set<string>();
  let afterCursor: string | undefined;
  let matchedId: string | null = null;
  let hitPageCapWithMore = false;
  let abortedIncompletePagination = false;

  for (let page = 0; page < MAX_RESEND_LIST_PAGES; page++) {
    const query = new URLSearchParams({ limit: String(RESEND_LIST_PAGE_LIMIT) });
    if (afterCursor) {
      query.set("after", afterCursor);
    }

    const listRes = await fetchResendJson({
      url: `${RESEND_DOMAINS_API_BASE}?${query.toString()}`,
      method: "GET",
      apiKey: keyCheck.apiKey,
      deadlineAtMs,
      fetchImpl,
      nowMs: nowFn,
    });

    if (!listRes.ok) {
      return {
        ok: false,
        code: listRes.code,
        retryable: true,
        safeMessage: listRes.safeMessage,
      };
    }

    if (listRes.status < 200 || listRes.status >= 300) {
      const listErr = classifyResendHttpError(
        listRes.status,
        listRes.json,
        listRes.headers,
        nowFn()
      );
      return {
        ok: false,
        code: listErr.code,
        retryable: listErr.retryable,
        safeMessage: listErr.safeMessage,
        ...(listErr.retryAfterMs !== undefined
          ? { retryAfterMs: listErr.retryAfterMs }
          : {}),
      };
    }

    if (!Array.isArray(listRes.json?.data)) {
      return {
        ok: false,
        code: "invalid_response",
        retryable: true,
        safeMessage: "Resend returned a malformed domain list response.",
      };
    }
    const items = listRes.json.data as unknown[];

    let lastValidId: string | undefined;
    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const itemId = sanitizeCopyableDnsField(
        item.id,
        MAX_RESEND_DOMAIN_ID_BYTES
      );
      if (itemId && RESEND_DOMAIN_ID_RE.test(itemId)) {
        lastValidId = itemId;
      }
      if (
        itemId &&
        RESEND_DOMAIN_ID_RE.test(itemId) &&
        normalizeDomainHost(item.name) === domainName
      ) {
        matchedId = itemId;
        break;
      }
    }

    if (matchedId) break;

    const rawHasMore = listRes.json?.has_more;
    const hasMore =
      typeof rawHasMore === "boolean"
        ? rawHasMore
        : items.length >= RESEND_LIST_PAGE_LIMIT;

    if (!hasMore) {
      break;
    }

    if (!lastValidId || seenCursors.has(lastValidId)) {
      abortedIncompletePagination = true;
      break;
    }

    if (page + 1 >= MAX_RESEND_LIST_PAGES) {
      hitPageCapWithMore = true;
      break;
    }

    seenCursors.add(lastValidId);
    afterCursor = lastValidId;
  }

  if (!matchedId) {
    if (abortedIncompletePagination) {
      return {
        ok: false,
        code: "invalid_response",
        retryable: true,
        safeMessage:
          "Resend pagination returned an invalid or repeating cursor while looking up this domain.",
      };
    }
    if (hitPageCapWithMore) {
      return {
        ok: false,
        code: "lookup_limit_exceeded",
        retryable: false,
        safeMessage:
          "Could not locate this domain in Resend within the bounded lookup limit. Contact support to link it.",
      };
    }
    return {
      ok: false,
      code: "registered_elsewhere",
      retryable: false,
      safeMessage:
        "This domain is already registered in another Resend account. Remove it there or verify ownership before syncing.",
    };
  }

  // Shared-account takeover defense (unconditional fail-closed): refuse adopting ANY
  // pre-existing Resend domain from shared-account lookup (whether verified, partially_verified,
  // temporary_failure, partially_failed, or mid-setup pending) until the caller has proven
  // live DNS ownership locally via HustleMail's unique per-domain RSA-2048 DKIM/MX/SPF checks.
  if (!params.isLocallySendReady) {
    return {
      ok: false,
      code: "dns_ownership_required",
      retryable: false,
      safeMessage:
        "This domain already exists in Resend. Verify your HustleMail MX, SPF, and 2048-bit DKIM DNS records first to prove domain ownership before syncing.",
    };
  }

  // Step 4: Hydrate full DNS records via `GET /domains/:id`
  const detailRes = await fetchResendJson({
    url: `${RESEND_DOMAINS_API_BASE}/${encodeURIComponent(matchedId)}`,
    method: "GET",
    apiKey: keyCheck.apiKey,
    deadlineAtMs,
    fetchImpl,
    nowMs: nowFn,
  });

  if (!detailRes.ok) {
    return {
      ok: false,
      code: detailRes.code,
      retryable: true,
      safeMessage: detailRes.safeMessage,
    };
  }

  if (detailRes.status < 200 || detailRes.status >= 300) {
    const detailErr = classifyResendHttpError(
      detailRes.status,
      detailRes.json,
      detailRes.headers,
      nowFn()
    );
    return {
      ok: false,
      code: detailErr.code,
      retryable: detailErr.retryable,
      safeMessage: detailErr.safeMessage,
      ...(detailErr.retryAfterMs !== undefined
        ? { retryAfterMs: detailErr.retryAfterMs }
        : {}),
    };
  }

  const parsed = parseNormalizedResendDomain(detailRes.json, domainName);
  if (!parsed.ok) {
    return {
      ok: false,
      code: parsed.code,
      retryable: false,
      safeMessage: parsed.safeMessage,
    };
  }

  return { ok: true, domain: parsed.domain, source: "lookup" };
}

/**
 * Triggers Resend verification (`POST /domains/:id/verify`, only when not already verified)
 * and retrieves authoritative live status + exact DNS records (`GET /domains/:id`) within
 * a single bounded 8s deadline budget.
 */
export async function verifyAndFetchResendDomain(params: {
  apiKey: string | null | undefined;
  resendDomainId: string;
  expectedDomainName: string;
  currentResendStatus?: ResendDomainStatus | null;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  deadlineMs?: number;
  interRequestDelayMs?: number;
  sleepMs?: (ms: number) => Promise<void>;
}): Promise<ResendVerifyApiResult> {
  const domainName = normalizeDomainHost(params.expectedDomainName);
  if (isReservedPlatformResendDomain(domainName, params.env)) {
    return {
      ok: false,
      code: "reserved_platform_domain",
      retryable: false,
      safeMessage:
        "This reserved platform domain cannot be verified as a custom sending domain.",
    };
  }

  const cleanId =
    typeof params.resendDomainId === "string" ? params.resendDomainId.trim() : "";
  if (!cleanId || !RESEND_DOMAIN_ID_RE.test(cleanId)) {
    return {
      ok: false,
      code: "invalid_domain_id",
      retryable: false,
      safeMessage: "Stored Resend domain identifier is invalid.",
    };
  }

  const keyCheck = validateApiKey(params.apiKey);
  if (!keyCheck.ok) {
    return {
      ok: false,
      code: keyCheck.code,
      retryable: false,
      safeMessage: keyCheck.safeMessage,
    };
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const nowFn = params.nowMs ?? (() => Date.now());
  const deadlineAtMs = nowFn() + (params.deadlineMs ?? RESEND_VERIFY_DEADLINE_MS);

  let verifyTriggered = false;

  // Trigger POST /domains/:id/verify ONLY when not already verified
  if (params.currentResendStatus !== "verified") {
    const verifyRes = await fetchResendJson({
      url: `${RESEND_DOMAINS_API_BASE}/${encodeURIComponent(cleanId)}/verify`,
      method: "POST",
      apiKey: keyCheck.apiKey,
      deadlineAtMs,
      fetchImpl,
      nowMs: nowFn,
    });

    if (!verifyRes.ok) {
      return {
        ok: false,
        code: verifyRes.code,
        retryable: true,
        safeMessage: verifyRes.safeMessage,
      };
    }

    if (verifyRes.status >= 200 && verifyRes.status < 300) {
      verifyTriggered = true;
    } else if (verifyRes.status === 400 || verifyRes.status === 422) {
      // Domain may already be verifying/verified; still proceed to GET for authoritative status
      verifyTriggered = false;
    } else {
      const err = classifyResendHttpError(
        verifyRes.status,
        verifyRes.json,
        verifyRes.headers,
        nowFn()
      );
      return {
        ok: false,
        code: err.code,
        retryable: err.retryable,
        safeMessage: err.safeMessage,
        ...(err.retryAfterMs !== undefined
          ? { retryAfterMs: err.retryAfterMs }
          : {}),
      };
    }
  }

  // Pace between POST /verify and GET /domains/:id when scheduled spacing is requested,
  // staying strictly under Resend's 2 req/s limit while respecting the overall deadline budget.
  if (
    params.currentResendStatus !== "verified" &&
    typeof params.interRequestDelayMs === "number" &&
    params.interRequestDelayMs > 0
  ) {
    const remainingBeforeGet = deadlineAtMs - nowFn();
    if (remainingBeforeGet > params.interRequestDelayMs + 500) {
      const sleepFn =
        params.sleepMs ??
        ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
      await sleepFn(params.interRequestDelayMs);
    }
  }

  // Fetch authoritative live status & DNS records via GET /domains/:id
  const getRes = await fetchResendJson({
    url: `${RESEND_DOMAINS_API_BASE}/${encodeURIComponent(cleanId)}`,
    method: "GET",
    apiKey: keyCheck.apiKey,
    deadlineAtMs,
    fetchImpl,
    nowMs: nowFn,
  });

  if (!getRes.ok) {
    return {
      ok: false,
      code: getRes.code,
      retryable: true,
      safeMessage: getRes.safeMessage,
    };
  }

  if (getRes.status < 200 || getRes.status >= 300) {
    const err = classifyResendHttpError(
      getRes.status,
      getRes.json,
      getRes.headers,
      nowFn()
    );
    return {
      ok: false,
      code: err.code,
      retryable: err.retryable,
      safeMessage: err.safeMessage,
      ...(err.retryAfterMs !== undefined
        ? { retryAfterMs: err.retryAfterMs }
        : {}),
    };
  }

  const parsed = parseNormalizedResendDomain(getRes.json, domainName);
  if (!parsed.ok) {
    return {
      ok: false,
      code: parsed.code,
      retryable: false,
      safeMessage: parsed.safeMessage,
    };
  }

  return {
    ok: true,
    domain: parsed.domain,
    verifyTriggered,
  };
}
