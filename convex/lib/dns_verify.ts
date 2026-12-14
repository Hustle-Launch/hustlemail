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
} from "./dkim_shared";
import {
  isValidPublicDomainName,
  type ClaimedVerificationDomain,
  type PersistedDnsCheck,
} from "./domains";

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
}

const DNS_OVERALL_TIMEOUT_MS = 5000;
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
  }) => Promise<{
    applied: boolean;
    status: DomainStatus;
    dkimStatus: DkimStatus;
    dnsVerificationState: DnsVerificationState;
    attempts: number;
    nextCheckAt?: number;
  }>;
  releaseLock: (args: { domainId: Id<"domains">; lockId: string }) => Promise<void>;
  resolver?: DnsResolverLike;
  createResolver?: () => { resolver: DnsResolverLike; cleanup: () => void };
  timeoutMs?: number;
}

/**
 * Pure testable orchestration for owner-authenticated on-demand `domainActions:verify`.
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

  const created = deps.createResolver ? deps.createResolver() : null;
  const resolver = created?.resolver ?? deps.resolver;
  if (!resolver) {
    throw new Error("DNS resolver is not configured");
  }

  try {
    const result = await runDomainDnsChecks({
      domain: claim.domainName,
      dkimSelector: claim.dkimSelector,
      expectedDkimPublicKey: claim.dkimPublicKey,
      resolver,
      timeoutMs: deps.timeoutMs,
    });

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
  listDue: (args: { nowMs: number; limit: number }) => Promise<{
    staleVerifyingIds: Id<"domains">[];
    duePendingIds: Id<"domains">[];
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
  }) => Promise<{
    applied: boolean;
    status: DomainStatus;
    dkimStatus: DkimStatus;
    dnsVerificationState: DnsVerificationState;
    attempts: number;
    nextCheckAt?: number;
  }>;
  releaseLock: (args: { domainId: Id<"domains">; lockId: string }) => Promise<void>;
  createResolver: () => { resolver: DnsResolverLike; cleanup: () => void };
  nowMs?: number;
  limit?: number;
  timeoutMs?: number;
}

/**
 * Pure testable orchestration for scheduled cron `domainActions:runScheduledVerificationBatch`.
 * Recovers stale `"verifying"` locks first, then verifies due `"pending"` domains within a
 * single combined cap (`<= 10`) using per-domain `try/catch/finally` isolation.
 */
export async function runScheduledVerificationBatchHandler(
  deps: ScheduledBatchDeps
): Promise<{
  recoveredStale: number;
  checked: number;
  verified: number;
  failed: number;
  rescheduled: number;
  errors: number;
}> {
  const nowMs = deps.nowMs ?? Date.now();
  const limit = deps.limit ?? 10;
  const due = await deps.listDue({ nowMs, limit });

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

  let checked = 0;
  let verified = 0;
  let failed = 0;
  let rescheduled = 0;
  let errors = 0;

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

  return {
    recoveredStale,
    checked,
    verified,
    failed,
    rescheduled,
    errors,
  };
}
