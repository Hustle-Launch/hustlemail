/**
 * Pure, injectable server-side DNS verification engine for Convex Node.js actions.
 * Performs bounded-timeout anchored MX / SPF / exact-DKIM / DMARC / CNAME checks aligned
 * with RFC 1035 / RFC 2181 / RFC 6376, enforces CAS fencing tokens, and handles both
 * on-demand and scheduled bounded-retry verification cleanly.
 */

import type { Id } from "../_generated/dataModel";
import {
  MAX_DNS_CHECK_VALUE_BYTES,
  MAX_DNS_ERROR_BYTES,
  evaluateDkimTxtLookup,
  formatDkimTxtValue,
  isValidDkimFqdn,
  isValidDkimPublicKey,
  normalizeDkimSelector,
  sanitizeDnsText,
  type DkimStatus,
  type DnsVerificationState,
  type DomainStatus,
  type ResendDnsRecord,
  type ResendDomainStatus,
} from "./dkim_shared";
import {
  isValidPublicDomainName,
  type ClaimedResendVerification,
  type ClaimedVerificationDomain,
  type PersistedDnsCheck,
  type PersistedResendOutcome,
} from "./domains";
import {
  verifyAndFetchResendDomain,
  type ResendVerifyApiResult,
} from "./resend_domains";

export interface MxRecord {
  exchange: string;
  priority: number;
}

export interface DnsResolverLike {
  resolveMx: (host: string) => Promise<MxRecord[]>;
  resolveTxt: (host: string) => Promise<string[][]>;
  resolveCname: (host: string) => Promise<string[]>;
}

export type DnsRecordCheck = PersistedDnsCheck;

export interface DomainVerificationResult {
  domain: string;
  verified: boolean;
  status: DomainStatus;
  dkimStatus: DkimStatus;
  dnsVerificationState: DnsVerificationState;
  attempts: number;
  nextCheckAt?: number;
  checks: DnsRecordCheck[];
  timestamp: string;
  resendStatus?: ResendDomainStatus;
  resendRawStatus?: string;
  resendRecords?: ResendDnsRecord[];
  resendVerifyAttempts?: number;
  resendNextCheckAt?: number;
  resendLastError?: string;
}

const DNS_OVERALL_TIMEOUT_MS = 5000;
export const SCHEDULED_RESEND_SPACING_MS = 600;

function toPersistedResendOutcome(
  result: ResendVerifyApiResult
): PersistedResendOutcome {
  if (result.ok) {
    return {
      kind: "ok",
      status: result.domain.status,
      rawStatus: result.domain.rawStatus,
      region: result.domain.region,
      returnPath: result.domain.returnPath,
      records: result.domain.records,
      verifyTriggered: result.verifyTriggered,
    };
  }
  if (result.code === "not_found") {
    return { kind: "not_found", errorMessage: result.safeMessage };
  }
  if (
    result.code === "auth_error" ||
    result.code === "restricted_api_key" ||
    result.code === "invalid_api_key" ||
    result.code === "missing_api_key"
  ) {
    return { kind: "auth_error", errorMessage: result.safeMessage };
  }
  if (result.code === "rate_limited") {
    return {
      kind: "rate_limited",
      retryAfterMs: result.retryAfterMs,
      errorMessage: result.safeMessage,
    };
  }
  return { kind: "transient_error", errorMessage: result.safeMessage };
}
const ALLOWED_WEBMAIL_CNAMES = new Set([
  "mail.hustlelaunch.com",
  "codemail-web.vercel.app",
]);

function formatDnsResolverError(code: string): string {
  const messages: Record<string, string> = {
    SERVFAIL: "DNS server failed to respond — try again shortly",
    ESERVFAIL: "DNS server failed to respond — try again shortly",
    TIMEOUT: "DNS lookup timed out — try again shortly",
    ETIMEOUT: "DNS lookup timed out — try again shortly",
    ECANCELLED: "DNS lookup timed out — try again shortly",
    CANCELLED: "DNS lookup timed out — try again shortly",
    CONNREFUSED: "Could not reach DNS server",
    ECONNREFUSED: "Could not reach DNS server",
    REFUSED: "DNS server refused query — try again shortly",
    EREFUSED: "DNS server refused query — try again shortly",
    FORMERR: "Malformed DNS query — check domain format",
    EFORMERR: "Malformed DNS query — check domain format",
  };
  return messages[code] ?? `DNS error: ${code}`;
}

async function resolveWithTimeout<T>(
  fn: () => Promise<T>,
  fallback: T,
  timeoutMs: number
): Promise<{ data: T; error?: { code: string; message: string } }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const data = await Promise.race([
      fn(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error("DNS lookup timed out") as Error & {
            code?: string;
          };
          err.code = "ETIMEOUT";
          reject(err);
        }, timeoutMs);
      }),
    ]);
    return { data };
  } catch (err: unknown) {
    const code = String((err as { code?: string })?.code ?? "UNKNOWN").toUpperCase();
    // ENODATA / ENOTFOUND / NODATA / NOTFOUND are authoritative empty responses, NOT transient errors
    if (
      code === "ENODATA" ||
      code === "ENOTFOUND" ||
      code === "NODATA" ||
      code === "NOTFOUND"
    ) {
      return { data: fallback };
    }
    return {
      data: fallback,
      error: { code, message: formatDnsResolverError(code) },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface RunDomainDnsChecksOutput {
  verified: boolean;
  mxPassed: boolean;
  spfPassed: boolean;
  dkimPassed: boolean;
  hadTransientRequiredError: boolean;
  errorSummary?: string;
  checks: DnsRecordCheck[];
  timestamp: string;
}

/**
 * Executes parallel bounded-timeout DNS checks for MX, SPF, exact 2048-bit RSA DKIM,
 * advisory DMARC, and optional webmail CNAME.
 * DKIM is ALWAYS required (never skipped).
 */
export async function runDomainDnsChecks(params: {
  domain: string;
  dkimSelector: string;
  expectedDkimPublicKey: string;
  resolver: DnsResolverLike;
  timeoutMs?: number;
}): Promise<RunDomainDnsChecksOutput> {
  const domain = params.domain.trim().toLowerCase();
  if (!isValidPublicDomainName(domain)) {
    throw new Error("Invalid domain name");
  }

  const selector = normalizeDkimSelector(params.dkimSelector);
  if (!selector || !isValidDkimFqdn(selector, domain)) {
    throw new Error("Invalid DKIM selector");
  }
  const dkimHost = `${selector}._domainkey.${domain}`;
  const hasValidExpectedKey = isValidDkimPublicKey(params.expectedDkimPublicKey);

  const timeoutMs = params.timeoutMs ?? DNS_OVERALL_TIMEOUT_MS;
  const { resolver } = params;

  const [mx, txt, dkim, dmarc, cname] = await Promise.all([
    resolveWithTimeout(
      () => resolver.resolveMx(domain),
      [] as MxRecord[],
      timeoutMs
    ),
    resolveWithTimeout(
      () => resolver.resolveTxt(domain),
      [] as string[][],
      timeoutMs
    ),
    hasValidExpectedKey
      ? resolveWithTimeout(
          () => resolver.resolveTxt(dkimHost),
          [] as string[][],
          timeoutMs
        )
      : Promise.resolve<{
          data: string[][];
          error?: { code: string; message: string };
        }>({ data: [] }),
    resolveWithTimeout(
      () => resolver.resolveTxt(`_dmarc.${domain}`),
      [] as string[][],
      timeoutMs
    ),
    resolveWithTimeout(
      () => resolver.resolveCname(`app.${domain}`),
      [] as string[],
      timeoutMs
    ),
  ]);

  const checks: DnsRecordCheck[] = [];

  // 1. Exact anchored MX check
  const expectedMx = `mail.${domain}`;
  const hasMx = mx.data.some(
    (r) => r.exchange.replace(/\.$/, "").toLowerCase() === expectedMx
  );
  const mxPassed = !mx.error && hasMx;
  checks.push({
    type: "MX",
    host: domain,
    expectedValue: `10 ${expectedMx}`,
    actualValue: sanitizeDnsText(
      mx.error?.message ??
        (mx.data.map((r) => `${r.priority} ${r.exchange}`).join(", ") || "Not set"),
      MAX_DNS_CHECK_VALUE_BYTES
    ),
    status: mxPassed ? "pass" : "fail",
  });

  // 2. Exact token SPF check
  const spfRecord = txt.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=spf1(?:\s|$)/i.test(r));
  const spfTokens = spfRecord ? spfRecord.toLowerCase().split(/\s+/) : [];
  const hasSpf = spfTokens.includes("include:_spf.resend.com");
  const spfPassed = !txt.error && hasSpf;
  checks.push({
    type: "TXT (SPF)",
    host: domain,
    expectedValue: "v=spf1 include:_spf.resend.com ~all",
    actualValue: sanitizeDnsText(
      txt.error?.message ?? spfRecord ?? "Not set",
      MAX_DNS_CHECK_VALUE_BYTES
    ),
    status: spfPassed ? "pass" : "fail",
  });

  // 3. Exact RFC 6376 DKIM TXT check (ALWAYS required)
  const expectedDkimTxt = hasValidExpectedKey
    ? formatDkimTxtValue(params.expectedDkimPublicKey)
    : "2048-bit RSA DKIM key not provisioned";
  let dkimPassed = false;
  let dkimActual: string;
  let dkimFailReason: string | undefined;

  if (!hasValidExpectedKey) {
    dkimActual = "DKIM signing key not provisioned yet";
    dkimFailReason = "DKIM signing key is not provisioned";
  } else if (dkim.error) {
    dkimActual = dkim.error.message;
    dkimFailReason = dkim.error.message;
  } else {
    const evalResult = evaluateDkimTxtLookup(
      dkim.data,
      params.expectedDkimPublicKey
    );
    dkimPassed = evalResult.matched;
    dkimActual = evalResult.actualSummary;
    dkimFailReason = evalResult.failureReason;
  }

  checks.push({
    type: "TXT (DKIM)",
    host: dkimHost,
    expectedValue: sanitizeDnsText(expectedDkimTxt, MAX_DNS_CHECK_VALUE_BYTES),
    actualValue: sanitizeDnsText(dkimActual, MAX_DNS_CHECK_VALUE_BYTES),
    status: dkimPassed ? "pass" : "fail",
  });

  // 4. Optional DMARC check
  const dmarcRecord = dmarc.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=DMARC1;/i.test(r));
  checks.push({
    type: "TXT (DMARC)",
    host: `_dmarc.${domain}`,
    expectedValue: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
    actualValue: sanitizeDnsText(
      dmarc.error?.message ?? dmarcRecord ?? "Not set",
      MAX_DNS_CHECK_VALUE_BYTES
    ),
    status: dmarc.error ? "fail" : dmarcRecord ? "pass" : "pending",
  });

  // 5. Optional custom webmail CNAME on `app.<domain>`
  const hasCname = cname.data.some((r) =>
    ALLOWED_WEBMAIL_CNAMES.has(r.replace(/\.$/, "").toLowerCase())
  );
  const cnameStatus: "pass" | "fail" | "pending" = cname.error
    ? "fail"
    : hasCname
      ? "pass"
      : cname.data.length > 0
        ? "fail"
        : "pending";
  checks.push({
    type: "CNAME",
    host: `app.${domain}`,
    expectedValue: "mail.hustlelaunch.com",
    actualValue: sanitizeDnsText(
      cname.error?.message ?? cname.data[0] ?? "Not set (optional)",
      MAX_DNS_CHECK_VALUE_BYTES
    ),
    status: cnameStatus,
  });

  // All 3 required records MUST pass: MX, TXT (SPF), and TXT (DKIM)
  const verified = mxPassed && spfPassed && dkimPassed;
  const hadTransientRequiredError = Boolean(mx.error || txt.error || dkim.error);

  let errorSummary: string | undefined;
  if (!verified) {
    const missing: string[] = [];
    if (!mxPassed) missing.push(mx.error ? `MX (${mx.error.code})` : "MX");
    if (!spfPassed) missing.push(txt.error ? `SPF (${txt.error.code})` : "SPF");
    if (!dkimPassed) {
      missing.push(
        dkim.error
          ? `DKIM (${dkim.error.code})`
          : dkimFailReason
            ? `DKIM (${dkimFailReason})`
            : "DKIM"
      );
    }
    errorSummary = sanitizeDnsText(
      `Pending or failed records: ${missing.join(", ")}`,
      MAX_DNS_ERROR_BYTES
    );
  }

  return {
    verified,
    mxPassed,
    spfPassed,
    dkimPassed,
    hadTransientRequiredError,
    errorSummary,
    checks,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Verifies ONLY a specific DKIM selector TXT record (used by `completeDkimRotation`
 * to confirm a staged 2048-bit RSA rotation key is live in DNS before promotion).
 */
export async function verifyDkimSelectorOnly(params: {
  domain: string;
  selector: string;
  expectedPublicKey: string;
  resolver: Pick<DnsResolverLike, "resolveTxt">;
  timeoutMs?: number;
}): Promise<{
  verified: boolean;
  host: string;
  actualValue: string;
  failureReason?: string;
  hadTransientError: boolean;
}> {
  const domain = params.domain.trim().toLowerCase();
  if (!isValidPublicDomainName(domain)) {
    throw new Error("Invalid domain name");
  }
  const selector = normalizeDkimSelector(params.selector);
  if (!selector || !isValidDkimFqdn(selector, domain)) {
    throw new Error("Invalid DKIM selector");
  }
  const host = `${selector}._domainkey.${domain}`;
  const timeoutMs = params.timeoutMs ?? DNS_OVERALL_TIMEOUT_MS;

  const lookup = await resolveWithTimeout(
    () => params.resolver.resolveTxt(host),
    [] as string[][],
    timeoutMs
  );

  if (lookup.error) {
    return {
      verified: false,
      host,
      actualValue: lookup.error.message,
      failureReason: lookup.error.message,
      hadTransientError: true,
    };
  }

  const evalResult = evaluateDkimTxtLookup(lookup.data, params.expectedPublicKey);
  return {
    verified: evalResult.matched,
    host,
    actualValue: sanitizeDnsText(evalResult.actualSummary, MAX_DNS_CHECK_VALUE_BYTES),
    ...(evalResult.failureReason
      ? {
          failureReason: sanitizeDnsText(
            evalResult.failureReason,
            MAX_DNS_ERROR_BYTES
          ),
        }
      : {}),
    hadTransientError: false,
  };
}

export interface VerifyActionDeps {
  getIdentity: () => Promise<{ subject: string } | null>;
  claimVerification: (args: {
    domainId: Id<"domains">;
    mode: "manual";
    ownerClerkId: string;
  }) => Promise<
    ClaimedVerificationDomain | { claimed: false; skipReason: string }
  >;
  applyResult: (args: {
    domainId: Id<"domains">;
    mode: "manual";
    lockId: string;
    checkedSelector: string;
    checkedPublicKey: string;
    verified: boolean;
    mxPassed: boolean;
    dkimPassed: boolean;
    hadTransientError: boolean;
    checks: DnsRecordCheck[];
    errorSummary?: string;
    resendLockId?: string;
    checkedResendDomainId?: string;
    resendOutcome?: PersistedResendOutcome;
  }) => Promise<{
    applied: boolean;
    status: DomainStatus;
    dkimStatus: DkimStatus;
    dnsVerificationState: DnsVerificationState;
    attempts: number;
    nextCheckAt?: number;
    resendStatus?: ResendDomainStatus;
    resendRawStatus?: string;
    resendVerifyAttempts?: number;
    resendNextCheckAt?: number;
    resendLastError?: string;
  }>;
  releaseLock: (args: { domainId: Id<"domains">; lockId: string }) => Promise<void>;
  resolver?: DnsResolverLike;
  createResolver?: () => { resolver: DnsResolverLike; cleanup: () => void };
  timeoutMs?: number;
  resendApiKey?: string | null;
  resendEnv?: Record<string, string | undefined>;
  verifyResendDomain?: (params: {
    apiKey: string | null | undefined;
    resendDomainId: string;
    expectedDomainName: string;
    currentResendStatus?: ResendDomainStatus | null;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    interRequestDelayMs?: number;
    sleepMs?: (ms: number) => Promise<void>;
  }) => Promise<ResendVerifyApiResult>;
  fetchImpl?: typeof fetch;
}

/**
 * Pure testable orchestration for owner-authenticated on-demand `domainActions:verify`.
 * Runs live DNS verification AND (when `claim.resendLockId && claim.resendDomainId`)
 * bounded Resend `POST /domains/:id/verify` + `GET /domains/:id` in parallel, ensuring a
 * transient Resend failure never aborts or degrades local DNS verification.
 */
export async function verifyOwnedDomainActionHandler(
  domainId: Id<"domains">,
  deps: VerifyActionDeps
): Promise<DomainVerificationResult> {
  const identity = await deps.getIdentity();
  if (!identity) {
    throw new Error("Unauthorized: Must be logged in");
  }

  const claim = await deps.claimVerification({
    domainId,
    mode: "manual",
    ownerClerkId: identity.subject,
  });

  if (!claim.claimed) {
    throw new Error("DNS verification is already in progress for this domain");
  }

  const verifyResendFn = deps.verifyResendDomain ?? verifyAndFetchResendDomain;
  const shouldCheckResend = Boolean(
    claim.resendLockId &&
      claim.resendDomainId &&
      (deps.verifyResendDomain ||
        (typeof deps.resendApiKey === "string" && deps.resendApiKey.trim().length > 0))
  );

  let created: { resolver: DnsResolverLike; cleanup: () => void } | null = null;
  try {
    created = deps.createResolver ? deps.createResolver() : null;
    const resolver = created?.resolver ?? deps.resolver;
    if (!resolver) {
      throw new Error("DNS resolver is not configured");
    }

    const dnsPromise = runDomainDnsChecks({
      domain: claim.domainName,
      dkimSelector: claim.dkimSelector,
      expectedDkimPublicKey: claim.dkimPublicKey,
      resolver,
      timeoutMs: deps.timeoutMs,
    });

    const resendPromise: Promise<ResendVerifyApiResult | null> = shouldCheckResend
      ? verifyResendFn({
          apiKey: deps.resendApiKey,
          resendDomainId: claim.resendDomainId!,
          expectedDomainName: claim.domainName,
          currentResendStatus: claim.resendStatus,
          env: deps.resendEnv,
          fetchImpl: deps.fetchImpl,
        }).catch(() => ({
          ok: false as const,
          code: "transient_error" as const,
          retryable: true,
          safeMessage:
            "Could not reach Resend right now — please try again shortly.",
        }))
      : Promise.resolve(null);

    const [result, resendResult] = await Promise.all([dnsPromise, resendPromise]);
    const resendOutcome = resendResult
      ? toPersistedResendOutcome(resendResult)
      : undefined;

    const applied = await deps.applyResult({
      domainId: claim.domainId,
      mode: "manual",
      lockId: claim.lockId,
      checkedSelector: claim.dkimSelector,
      checkedPublicKey: claim.dkimPublicKey,
      verified: result.verified,
      mxPassed: result.mxPassed,
      dkimPassed: result.dkimPassed,
      hadTransientError: result.hadTransientRequiredError,
      checks: result.checks,
      errorSummary: result.errorSummary,
      ...(claim.resendLockId ? { resendLockId: claim.resendLockId } : {}),
      ...(claim.resendDomainId
        ? { checkedResendDomainId: claim.resendDomainId }
        : {}),
      ...(resendOutcome ? { resendOutcome } : {}),
    });

    return {
      domain: claim.domainName,
      verified: applied.applied
        ? result.verified
        : applied.dnsVerificationState === "verified",
      status: applied.status,
      dkimStatus: applied.dkimStatus,
      dnsVerificationState: applied.dnsVerificationState,
      attempts: applied.attempts,
      nextCheckAt: applied.nextCheckAt,
      checks: result.checks,
      timestamp: result.timestamp,
      ...(applied.resendStatus ? { resendStatus: applied.resendStatus } : {}),
      ...(applied.resendRawStatus
        ? { resendRawStatus: applied.resendRawStatus }
        : {}),
      ...(applied.applied && resendResult?.ok
        ? { resendRecords: resendResult.domain.records }
        : {}),
      ...(applied.resendVerifyAttempts !== undefined
        ? { resendVerifyAttempts: applied.resendVerifyAttempts }
        : {}),
      ...(applied.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: applied.resendNextCheckAt }
        : {}),
      ...(applied.resendLastError
        ? { resendLastError: applied.resendLastError }
        : {}),
    };
  } catch (err) {
    try {
      await deps.releaseLock({ domainId: claim.domainId, lockId: claim.lockId });
    } catch {
      // ignore secondary release errors; lease expires automatically in 5m
    }
    throw err;
  } finally {
    created?.cleanup();
  }
}

export interface ScheduledBatchDeps {
  listDue: (args: {
    nowMs: number;
    limit: number;
    includeResendOnly?: boolean;
  }) => Promise<{
    staleVerifyingIds: Id<"domains">[];
    duePendingIds: Id<"domains">[];
    dueResendOnlyIds?: Id<"domains">[];
  }>;
  recoverStale: (args: {
    domainId: Id<"domains">;
  }) => Promise<{ recovered: boolean; nextState?: DnsVerificationState }>;
  claimVerification: (args: {
    domainId: Id<"domains">;
    mode: "scheduled";
  }) => Promise<
    ClaimedVerificationDomain | { claimed: false; skipReason: string }
  >;
  applyResult: (args: {
    domainId: Id<"domains">;
    mode: "scheduled";
    lockId: string;
    checkedSelector: string;
    checkedPublicKey: string;
    verified: boolean;
    mxPassed: boolean;
    dkimPassed: boolean;
    hadTransientError: boolean;
    checks: DnsRecordCheck[];
    errorSummary?: string;
    resendLockId?: string;
    checkedResendDomainId?: string;
    resendOutcome?: PersistedResendOutcome;
  }) => Promise<{
    applied: boolean;
    status: DomainStatus;
    dkimStatus: DkimStatus;
    dnsVerificationState: DnsVerificationState;
    attempts: number;
    nextCheckAt?: number;
    resendStatus?: ResendDomainStatus;
  }>;
  releaseLock: (args: { domainId: Id<"domains">; lockId: string }) => Promise<void>;
  claimResendVerification?: (args: {
    domainId: Id<"domains">;
  }) => Promise<ClaimedResendVerification | { claimed: false; skipReason: string }>;
  applyResendResult?: (args: {
    domainId: Id<"domains">;
    lockId: string;
    checkedResendDomainId: string;
    outcome: PersistedResendOutcome;
  }) => Promise<{
    applied: boolean;
    resendStatus: ResendDomainStatus;
    resendRawStatus?: string;
    resendVerifyAttempts: number;
    resendNextCheckAt?: number;
  }>;
  releaseResendLock?: (args: {
    domainId: Id<"domains">;
    lockId: string;
    errorMessage?: string;
  }) => Promise<void>;
  createResolver: () => { resolver: DnsResolverLike; cleanup: () => void };
  resendApiKey?: string | null;
  resendEnv?: Record<string, string | undefined>;
  verifyResendDomain?: (params: {
    apiKey: string | null | undefined;
    resendDomainId: string;
    expectedDomainName: string;
    currentResendStatus?: ResendDomainStatus | null;
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
    interRequestDelayMs?: number;
    sleepMs?: (ms: number) => Promise<void>;
  }) => Promise<ResendVerifyApiResult>;
  fetchImpl?: typeof fetch;
  sleepMs?: (ms: number) => Promise<void>;
  resendSpacingMs?: number;
  nowMs?: number;
  limit?: number;
  timeoutMs?: number;
}

/**
 * Pure testable orchestration for scheduled cron `domainActions:runScheduledVerificationBatch`.
 * Recovers stale `"verifying"` locks first, verifies due `"pending"` DNS domains (plus due
 * Resend sub-checks), and verifies Resend-only pending domains within a SINGLE combined cap
 * (`<= 10`). Paces scheduled Resend calls to stay under Resend's 2 req/s limit and
 * short-circuits remaining Resend HTTP calls in the same tick on 401/403 or 429 while
 * still completing all local DNS checks.
 */
export async function runScheduledVerificationBatchHandler(
  deps: ScheduledBatchDeps
): Promise<{
  recoveredStale: number;
  checked: number;
  verified: number;
  failed: number;
  rescheduled: number;
  resendChecked: number;
  resendVerified: number;
  resendFailed: number;
  errors: number;
}> {
  const nowMs = deps.nowMs ?? Date.now();
  const limit = deps.limit ?? 10;
  const hasResendConfigured = Boolean(
    deps.verifyResendDomain ||
      (typeof deps.resendApiKey === "string" && deps.resendApiKey.trim().length > 0)
  );
  const due = await deps.listDue({
    nowMs,
    limit,
    includeResendOnly: hasResendConfigured,
  });

  let recoveredStale = 0;
  const candidateIds: Id<"domains">[] = [];
  const seen = new Set<string>();

  for (const staleId of due.staleVerifyingIds) {
    try {
      const rec = await deps.recoverStale({ domainId: staleId });
      if (rec.recovered) {
        recoveredStale += 1;
        if (rec.nextState === "pending" && !seen.has(String(staleId))) {
          seen.add(String(staleId));
          candidateIds.push(staleId);
        }
      }
    } catch {
      // Isolate per-domain errors so one broken row never blocks the batch
    }
  }

  for (const pendingId of due.duePendingIds) {
    if (!seen.has(String(pendingId))) {
      seen.add(String(pendingId));
      candidateIds.push(pendingId);
    }
  }

  const resendOnlyIds: Id<"domains">[] = [];
  for (const rId of due.dueResendOnlyIds ?? []) {
    if (!seen.has(String(rId))) {
      seen.add(String(rId));
      resendOnlyIds.push(rId);
    }
  }

  let checked = 0;
  let verified = 0;
  let failed = 0;
  let rescheduled = 0;
  let resendChecked = 0;
  let resendVerified = 0;
  let resendFailed = 0;
  let errors = 0;

  const verifyResendFn = deps.verifyResendDomain ?? verifyAndFetchResendDomain;
  const sleepFn =
    deps.sleepMs ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const spacingMs = deps.resendSpacingMs ?? SCHEDULED_RESEND_SPACING_MS;

  let resendHttpCalls = 0;
  let resendShortCircuited = false;

  const invokeScheduledResendVerify = async (params: {
    resendDomainId: string;
    domainName: string;
    resendStatus?: ResendDomainStatus;
  }): Promise<PersistedResendOutcome | null> => {
    if (!hasResendConfigured || resendShortCircuited) {
      return null;
    }
    if (resendHttpCalls > 0 && spacingMs > 0) {
      await sleepFn(spacingMs);
    }
    resendHttpCalls += 1;
    let res: ResendVerifyApiResult;
    try {
      res = await verifyResendFn({
        apiKey: deps.resendApiKey,
        resendDomainId: params.resendDomainId,
        expectedDomainName: params.domainName,
        currentResendStatus: params.resendStatus,
        env: deps.resendEnv,
        fetchImpl: deps.fetchImpl,
        interRequestDelayMs: spacingMs,
        sleepMs: sleepFn,
      });
    } catch {
      res = {
        ok: false,
        code: "transient_error",
        retryable: true,
        safeMessage:
          "Could not reach Resend right now — please try again shortly.",
      };
    }

    if (
      !res.ok &&
      (res.code === "auth_error" ||
        res.code === "restricted_api_key" ||
        res.code === "invalid_api_key" ||
        res.code === "missing_api_key" ||
        res.code === "rate_limited")
    ) {
      resendShortCircuited = true;
    }

    return toPersistedResendOutcome(res);
  };

  for (const domainId of candidateIds) {
    let activeLockId: string | null = null;
    let cleanupResolver: (() => void) | null = null;
    try {
      const claim = await deps.claimVerification({
        domainId,
        mode: "scheduled",
      });
      if (!claim.claimed) {
        continue;
      }
      activeLockId = claim.lockId;

      const created = deps.createResolver();
      cleanupResolver = created.cleanup;

      const result = await runDomainDnsChecks({
        domain: claim.domainName,
        dkimSelector: claim.dkimSelector,
        expectedDkimPublicKey: claim.dkimPublicKey,
        resolver: created.resolver,
        timeoutMs: deps.timeoutMs,
      });

      let resendOutcome: PersistedResendOutcome | undefined;
      if (claim.resendLockId && claim.resendDomainId) {
        const out = await invokeScheduledResendVerify({
          resendDomainId: claim.resendDomainId,
          domainName: claim.domainName,
          resendStatus: claim.resendStatus,
        });
        if (out) {
          resendOutcome = out;
        }
      }

      const applied = await deps.applyResult({
        domainId: claim.domainId,
        mode: "scheduled",
        lockId: claim.lockId,
        checkedSelector: claim.dkimSelector,
        checkedPublicKey: claim.dkimPublicKey,
        verified: result.verified,
        mxPassed: result.mxPassed,
        dkimPassed: result.dkimPassed,
        hadTransientError: result.hadTransientRequiredError,
        checks: result.checks,
        errorSummary: result.errorSummary,
        ...(claim.resendLockId ? { resendLockId: claim.resendLockId } : {}),
        ...(claim.resendDomainId
          ? { checkedResendDomainId: claim.resendDomainId }
          : {}),
        ...(resendOutcome ? { resendOutcome } : {}),
      });

      activeLockId = null;
      checked += 1;
      if (applied.dnsVerificationState === "verified") {
        verified += 1;
      } else if (applied.dnsVerificationState === "failed") {
        failed += 1;
      } else {
        rescheduled += 1;
      }

      if (resendOutcome) {
        resendChecked += 1;
        if (applied.resendStatus === "verified") {
          resendVerified += 1;
        } else if (applied.resendStatus === "failed") {
          resendFailed += 1;
        }
      }
    } catch {
      errors += 1;
      if (activeLockId) {
        try {
          await deps.releaseLock({ domainId, lockId: activeLockId });
        } catch {
          // ignore secondary release errors
        }
      }
    } finally {
      cleanupResolver?.();
    }
  }

  // Process Resend-only pending domains (skip cleanly when RESEND_API_KEY is unset or short-circuited)
  if (
    hasResendConfigured &&
    !resendShortCircuited &&
    deps.claimResendVerification &&
    deps.applyResendResult
  ) {
    for (const domainId of resendOnlyIds) {
      if (resendShortCircuited) break;
      let activeResendLockId: string | null = null;
      try {
        const claim = await deps.claimResendVerification({ domainId });
        if (!claim.claimed) {
          continue;
        }
        activeResendLockId = claim.lockId;

        const outcome = await invokeScheduledResendVerify({
          resendDomainId: claim.resendDomainId,
          domainName: claim.domainName,
          resendStatus: claim.resendStatus,
        });
        if (!outcome) {
          if (deps.releaseResendLock) {
            await deps.releaseResendLock({
              domainId: claim.domainId,
              lockId: claim.lockId,
            });
          }
          activeResendLockId = null;
          continue;
        }

        const applied = await deps.applyResendResult({
          domainId: claim.domainId,
          lockId: claim.lockId,
          checkedResendDomainId: claim.resendDomainId,
          outcome,
        });
        activeResendLockId = null;
        resendChecked += 1;
        if (applied.resendStatus === "verified") {
          resendVerified += 1;
        } else if (applied.resendStatus === "failed") {
          resendFailed += 1;
        }
      } catch {
        errors += 1;
        if (activeResendLockId && deps.releaseResendLock) {
          try {
            await deps.releaseResendLock({
              domainId,
              lockId: activeResendLockId,
            });
          } catch {
            // ignore secondary release errors
          }
        }
      }
    }
  }

  return {
    recoveredStale,
    checked,
    verified,
    failed,
    rescheduled,
    resendChecked,
    resendVerified,
    resendFailed,
    errors,
  };
}
