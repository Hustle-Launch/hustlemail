/**
 * Pure, injectable server-side DNS verification engine for Convex actions.
 * Performs bounded-timeout anchored MX/SPF/DKIM/DMARC/CNAME checks aligned
 * with RFC 1035 / RFC 2181 and gates `internal.domains.markVerified`.
 */

import type { Id } from "../_generated/dataModel";
import { isValidPublicDomainName } from "./domains";

export interface MxRecord {
  exchange: string;
  priority: number;
}

export interface DnsResolverLike {
  resolveMx: (host: string) => Promise<MxRecord[]>;
  resolveTxt: (host: string) => Promise<string[][]>;
  resolveCname: (host: string) => Promise<string[]>;
}

export interface DnsRecordCheck {
  type: string;
  host: string;
  expectedValue: string;
  actualValue?: string;
  status: "pass" | "fail" | "pending";
}

export interface DomainVerificationResult {
  domain: string;
  verified: boolean;
  status: "pending" | "verifying" | "active" | "suspended";
  checks: DnsRecordCheck[];
  timestamp: string;
}

const DNS_OVERALL_TIMEOUT_MS = 5000;
const SELECTOR_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const MAX_FQDN_LEN = 253;
const ALLOWED_WEBMAIL_CNAMES = new Set([
  "mail.hustlelaunch.com",
  "codemail-web.vercel.app",
]);

function normalizeSelector(raw: string): string | null {
  const selector = raw.trim().toLowerCase();
  if (!SELECTOR_LABEL_RE.test(selector)) return null;
  return selector;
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
          err.code = "TIMEOUT";
          reject(err);
        }, timeoutMs);
      }),
    ]);
    return { data };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? "UNKNOWN";
    if (code === "ENODATA" || code === "ENOTFOUND") {
      return { data: fallback };
    }
    const messages: Record<string, string> = {
      SERVFAIL: "DNS server failed to respond — try again shortly",
      TIMEOUT: "DNS lookup timed out — try again shortly",
      ECANCELLED: "DNS lookup timed out — try again shortly",
      CONNREFUSED: "Could not reach DNS server",
      FORMERR: "Malformed DNS query — check domain format",
    };
    return {
      data: fallback,
      error: { code, message: messages[code] ?? `DNS error: ${code}` },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runDomainDnsChecks(params: {
  domain: string;
  dkimSelector: string;
  dkimPending: boolean;
  resolver: DnsResolverLike;
  timeoutMs?: number;
}): Promise<{ verified: boolean; checks: DnsRecordCheck[]; timestamp: string }> {
  const domain = params.domain.trim().toLowerCase();
  if (!isValidPublicDomainName(domain)) {
    throw new Error("Invalid domain name");
  }

  const selector = normalizeSelector(params.dkimSelector);
  const dkimHost = selector ? `${selector}._domainkey.${domain}` : "";
  if (!selector || dkimHost.length > MAX_FQDN_LEN) {
    throw new Error("Invalid DKIM selector");
  }

  const timeoutMs = params.timeoutMs ?? DNS_OVERALL_TIMEOUT_MS;
  const { resolver } = params;

  const [mx, txt, dkim, dmarc, cname] = await Promise.all([
    resolveWithTimeout(() => resolver.resolveMx(domain), [] as MxRecord[], timeoutMs),
    resolveWithTimeout(() => resolver.resolveTxt(domain), [] as string[][], timeoutMs),
    params.dkimPending
      ? Promise.resolve<{
          data: string[][];
          error?: { code: string; message: string };
        }>({ data: [] })
      : resolveWithTimeout(() => resolver.resolveTxt(dkimHost), [] as string[][], timeoutMs),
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

  // Exact anchored MX check
  const expectedMx = `mail.${domain}`;
  const hasMx = mx.data.some(
    (r) => r.exchange.replace(/\.$/, "").toLowerCase() === expectedMx
  );
  checks.push({
    type: "MX",
    host: domain,
    expectedValue: `10 ${expectedMx}`,
    actualValue:
      mx.error?.message ??
      (mx.data.map((r) => `${r.priority} ${r.exchange}`).join(", ") || "Not set"),
    status: mx.error ? "fail" : hasMx ? "pass" : "fail",
  });

  // Exact token SPF check
  const spfRecord = txt.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=spf1(?:\s|$)/i.test(r));
  const spfTokens = spfRecord ? spfRecord.toLowerCase().split(/\s+/) : [];
  const hasSpf = spfTokens.includes("include:_spf.resend.com");
  checks.push({
    type: "TXT (SPF)",
    host: domain,
    expectedValue: "v=spf1 include:_spf.resend.com ~all",
    actualValue: txt.error?.message ?? spfRecord ?? "Not set",
    status: txt.error ? "fail" : hasSpf ? "pass" : "fail",
  });

  // DKIM check: non-blocking when key provisioning is still pending; rejects literal `p=pending` otherwise
  if (params.dkimPending) {
    checks.push({
      type: "TXT (DKIM)",
      host: dkimHost,
      expectedValue: "Provisioned after domain activation",
      actualValue: "DKIM key provisioning pending (not required yet)",
      status: "pending",
    });
  } else {
    const dkimRecord = dkim.data
      .map((parts) => parts.join(""))
      .find(
        (r) =>
          /^v=DKIM1;/i.test(r) &&
          /(?:^|;\s*)p=[a-z0-9+/=]{8,}/i.test(r) &&
          !/(?:^|;\s*)p=pending(?:;|\s|$)/i.test(r)
      );
    checks.push({
      type: "TXT (DKIM)",
      host: dkimHost,
      expectedValue: `v=DKIM1; k=rsa; p=<generated-per-domain>`,
      actualValue: dkim.error?.message ?? dkimRecord ?? "Not set",
      status: dkim.error ? "fail" : dkimRecord ? "pass" : "fail",
    });
  }

  // Optional DMARC check
  const dmarcRecord = dmarc.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=DMARC1;/i.test(r));
  checks.push({
    type: "TXT (DMARC)",
    host: `_dmarc.${domain}`,
    expectedValue: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
    actualValue: dmarc.error?.message ?? dmarcRecord ?? "Not set",
    status: dmarc.error ? "fail" : dmarcRecord ? "pass" : "pending",
  });

  // Optional custom webmail CNAME on `app.<domain>` (distinct from `mail.<domain>` MX target)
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
    actualValue: cname.error?.message ?? cname.data[0] ?? "Not set (optional)",
    status: cnameStatus,
  });

  // Only required records gate domain activation: MX, TXT (SPF), and non-pending TXT (DKIM).
  // Optional DMARC and `app.<domain>` CNAME retain their diagnostic status without blocking activation.
  const requiredTypes = new Set(["MX", "TXT (SPF)"]);
  if (!params.dkimPending) {
    requiredTypes.add("TXT (DKIM)");
  }
  const verified = checks
    .filter((c) => requiredTypes.has(c.type))
    .every((c) => c.status === "pass");

  return {
    verified,
    checks,
    timestamp: new Date().toISOString(),
  };
}

export interface VerifyActionDeps {
  getIdentity: () => Promise<{ subject: string } | null>;
  loadDomain: (id: Id<"domains">) => Promise<{
    _id: Id<"domains">;
    name: string;
    ownerId: string;
    status: "pending" | "verifying" | "active" | "suspended";
    dkimSelector: string;
    dkimPublicKey: string;
  } | null>;
  markVerified: (id: Id<"domains">) => Promise<void>;
  resolver: DnsResolverLike;
}

/**
 * Pure testable orchestration for `domainActions:verify`.
 * Enforces auth + domain ownership, runs server-side DNS checks, and calls
 * `internal.domains.markVerified` ONLY when all required checks pass.
 */
export async function verifyOwnedDomainActionHandler(
  domainId: Id<"domains">,
  deps: VerifyActionDeps
): Promise<DomainVerificationResult> {
  const identity = await deps.getIdentity();
  if (!identity) {
    throw new Error("Unauthorized: Must be logged in");
  }

  const domain = await deps.loadDomain(domainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }

  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot be verified");
  }

  const dkimPending =
    !domain.dkimPublicKey || domain.dkimPublicKey === "pending";

  const result = await runDomainDnsChecks({
    domain: domain.name,
    dkimSelector: domain.dkimSelector,
    dkimPending,
    resolver: deps.resolver,
  });

  if (result.verified && domain.status !== "active") {
    await deps.markVerified(domain._id);
  }

  return {
    domain: domain.name,
    verified: result.verified,
    status: result.verified ? "active" : domain.status,
    checks: result.checks,
    timestamp: result.timestamp,
  };
}
