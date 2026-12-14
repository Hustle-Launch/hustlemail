/**
 * Injectable handler for GET /api/dns/[domain].
 * Requires authenticated Clerk session, enforces strict RFC 1035 domain & selector
 * validation (rejecting local/internal/IP hostnames and >253-char FQDNs), and performs
 * anchored MX / SPF / strict RFC 6376 RSA-2048 DKIM / DMARC / CNAME checks aligned
 * with DEPLOY.md and Convex domains.
 */

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import dns from "dns/promises";
import { isValidPublicDomain, validateDnsSelector } from "@/lib/domains";

export { isValidPublicDomain };

interface MxRecord {
  exchange: string;
  priority: number;
}

interface DnsRecordCheck {
  type: string;
  host: string;
  expectedValue: string;
  actualValue?: string;
  status: "pass" | "fail" | "pending";
}

const DNS_PER_QUERY_TIMEOUT_MS = 3000;
const DNS_OVERALL_TIMEOUT_MS = 5000;
const MIN_DKIM_RSA_BITS = 2048;

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  Vary: "Cookie, Authorization",
};

export interface DnsHandlerDeps {
  getAuth?: () => Promise<{ userId: string | null }>;
  resolver?: {
    resolveMx: (host: string) => Promise<MxRecord[]>;
    resolveTxt: (host: string) => Promise<string[][]>;
    resolveCname: (host: string) => Promise<string[]>;
  };
}

function validateStrictDkimTxtRecord(raw: string): {
  valid: boolean;
  reason?: string;
  publicKey?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, reason: "Empty DKIM TXT record" };

  const tags = new Map<string, string>();
  let firstTag: string | null = null;
  const segments = trimmed.split(";");
  for (let i = 0; i < segments.length; i++) {
    const part = segments[i].trim();
    if (!part) {
      if (i === segments.length - 1) continue;
      return { valid: false, reason: "Malformed DKIM TXT tag syntax" };
    }
    const eq = part.indexOf("=");
    if (eq <= 0) return { valid: false, reason: "Malformed DKIM TXT tag syntax" };
    const key = part.slice(0, eq).replace(/^[ \t]+|[ \t]+$/g, "");
    const value = part.slice(eq + 1).replace(/^[ \t]+|[ \t]+$/g, "");
    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      return { valid: false, reason: "Invalid DKIM tag name (must be lowercase)" };
    }
    if (tags.has(key)) {
      return { valid: false, reason: `Duplicate DKIM tag "${key}"` };
    }
    if (firstTag === null) firstTag = key;
    tags.set(key, value);
  }

  if (firstTag !== "v" || tags.get("v") !== "DKIM1") {
    return { valid: false, reason: 'DKIM TXT record must start with "v=DKIM1"' };
  }

  const keyType = tags.get("k") ?? "rsa";
  if (keyType !== "rsa") {
    return { valid: false, reason: "Unsupported DKIM key type (expected rsa)" };
  }

  if (tags.has("h")) {
    const hashes = (tags.get("h") ?? "")
      .split(":")
      .map((s) => s.replace(/^[ \t]+|[ \t]+$/g, ""))
      .filter(Boolean);
    if (!hashes.includes("sha256")) {
      return { valid: false, reason: 'DKIM "h=" must allow sha256' };
    }
  }

  if (tags.has("s")) {
    const services = (tags.get("s") ?? "")
      .split(":")
      .map((s) => s.replace(/^[ \t]+|[ \t]+$/g, ""))
      .filter(Boolean);
    if (!services.includes("*") && !services.includes("email")) {
      return { valid: false, reason: 'DKIM "s=" must allow email or *' };
    }
  }

  const pVal = (tags.get("p") ?? "").replace(/[ \t\r\n]+/g, "");
  if (!pVal || pVal.toLowerCase() === "pending") {
    return { valid: false, reason: "Missing or revoked DKIM public key" };
  }
  if (pVal.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(pVal)) {
    return { valid: false, reason: "Malformed DKIM base64 public key" };
  }

  try {
    const keyObj = crypto.createPublicKey({
      key: Buffer.from(pVal, "base64"),
      format: "der",
      type: "spki",
    });
    if (
      keyObj.asymmetricKeyType !== "rsa" ||
      (keyObj.asymmetricKeyDetails?.modulusLength ?? 0) < MIN_DKIM_RSA_BITS
    ) {
      return {
        valid: false,
        reason: "DKIM public key must be at least 2048-bit RSA",
      };
    }
  } catch {
    return { valid: false, reason: "Invalid RSA SPKI DKIM public key" };
  }

  return { valid: true, publicKey: pVal };
}

export async function handleDnsGet(
  request: NextRequest,
  rawDomain: string,
  deps: DnsHandlerDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId };
    });

  const { userId } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: PRIVATE_HEADERS }
    );
  }

  const domain = rawDomain.trim().toLowerCase();
  if (!isValidPublicDomain(domain)) {
    return NextResponse.json(
      { error: "Invalid domain" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  const selectorParam = request.nextUrl?.searchParams.get("selector") ?? null;
  const selectorValidation = validateDnsSelector(selectorParam, domain);
  if (!selectorValidation.valid) {
    return NextResponse.json(
      { error: selectorValidation.error ?? "Invalid DKIM selector" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }
  const dkimSelector = selectorValidation.selector;
  const dkimHost = `${dkimSelector}._domainkey.${domain}`;

  const ownedResolver = deps.resolver
    ? null
    : new dns.Resolver({ timeout: DNS_PER_QUERY_TIMEOUT_MS, tries: 1 });
  const resolver = deps.resolver ?? ownedResolver!;

  const records = {
    mx: {
      type: "MX",
      host: "@",
      value: `10 mail.${domain}`,
      priority: 10,
      purpose: "Routes incoming email to HustleMail servers",
    },
    spf: {
      type: "TXT",
      host: "@",
      value: "v=spf1 include:_spf.resend.com ~all",
      purpose: "Authorizes HustleMail to send email on your behalf",
    },
    dkim: {
      type: "TXT",
      host: `${dkimSelector}._domainkey`,
      value: "v=DKIM1; k=rsa; p=<generated-per-domain>",
      purpose: "Signs outgoing emails with a 2048-bit RSA key to prevent spoofing",
    },
    dmarc: {
      type: "TXT",
      host: "_dmarc",
      value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
      purpose: "Sets email authentication policy (recommended)",
    },
    webmail: {
      type: "CNAME",
      host: "app",
      value: "mail.hustlelaunch.com",
      purpose: `Enables optional custom web mail address at app.${domain}`,
    },
  };

  async function resolveDns<T>(
    fn: () => Promise<T>,
    fallback: T
  ): Promise<{ data: T; error?: { code: string; message: string } }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const data = await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const err = new Error("DNS lookup timed out") as NodeJS.ErrnoException;
            err.code = "ETIMEOUT";
            reject(err);
          }, DNS_OVERALL_TIMEOUT_MS);
        }),
      ]);
      return { data };
    } catch (err: unknown) {
      const code = String((err as NodeJS.ErrnoException).code ?? "UNKNOWN").toUpperCase();
      if (
        code === "ENODATA" ||
        code === "ENOTFOUND" ||
        code === "NODATA" ||
        code === "NOTFOUND"
      ) {
        return { data: fallback };
      }
      const messages: Record<string, string> = {
        SERVFAIL: "DNS server failed to respond — try again shortly",
        ESERVFAIL: "DNS server failed to respond — try again shortly",
        TIMEOUT: "DNS lookup timed out — try again shortly",
        ETIMEOUT: "DNS lookup timed out — try again shortly",
        ECANCELLED: "DNS lookup timed out — try again shortly",
        CONNREFUSED: "Could not reach DNS server",
        ECONNREFUSED: "Could not reach DNS server",
        EREFUSED: "DNS server refused query — try again shortly",
        FORMERR: "Malformed DNS query — check domain format",
        EFORMERR: "Malformed DNS query — check domain format",
      };
      return {
        data: fallback,
        error: { code, message: messages[code] ?? `DNS error: ${code}` },
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Run all DNS checks in parallel under a hard overall timeout to prevent sequential DoS
  let overallTimer: ReturnType<typeof setTimeout> | undefined;
  if (ownedResolver) {
    overallTimer = setTimeout(() => {
      try {
        ownedResolver.cancel();
      } catch {
        // ignore cancel errors
      }
    }, DNS_OVERALL_TIMEOUT_MS);
  }

  let mx: { data: MxRecord[]; error?: { code: string; message: string } };
  let txt: { data: string[][]; error?: { code: string; message: string } };
  let dkim: { data: string[][]; error?: { code: string; message: string } };
  let dmarc: { data: string[][]; error?: { code: string; message: string } };
  let cname: { data: string[]; error?: { code: string; message: string } };

  try {
    [mx, txt, dkim, dmarc, cname] = await Promise.all([
      resolveDns(() => resolver.resolveMx(domain), [] as MxRecord[]),
      resolveDns(() => resolver.resolveTxt(domain), [] as string[][]),
      resolveDns(() => resolver.resolveTxt(dkimHost), [] as string[][]),
      resolveDns(() => resolver.resolveTxt(`_dmarc.${domain}`), [] as string[][]),
      resolveDns(() => resolver.resolveCname(`app.${domain}`), [] as string[]),
    ]);
  } finally {
    if (overallTimer) clearTimeout(overallTimer);
  }

  const checks: DnsRecordCheck[] = [];

  // Exact anchored MX check
  const expectedMx = `mail.${domain}`;
  const hasMx = mx.data.some(
    (r) => r.exchange.replace(/\.$/, "").toLowerCase() === expectedMx
  );
  checks.push({
    type: "MX",
    host: domain,
    expectedValue: records.mx.value,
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
    expectedValue: records.spf.value,
    actualValue: txt.error?.message ?? spfRecord ?? "Not set",
    status: txt.error ? "fail" : hasSpf ? "pass" : "fail",
  });

  // Strict RFC 6376 RSA-2048 DKIM check (always required; no dkimPending bypass)
  const joinedDkim = dkim.data
    .map((parts) => parts.join("").trim())
    .filter((entry) => entry.length > 0);
  let dkimStatus: "pass" | "fail" = "fail";
  let dkimActual = "Not set";

  if (dkim.error) {
    dkimActual = dkim.error.message;
  } else if (joinedDkim.length > 1) {
    dkimActual = `Multiple TXT records found (${joinedDkim.length}) — keep only one DKIM TXT record`;
  } else if (joinedDkim.length === 1) {
    const checkResult = validateStrictDkimTxtRecord(joinedDkim[0]);
    if (checkResult.valid) {
      dkimStatus = "pass";
      dkimActual = joinedDkim[0];
    } else {
      dkimActual = checkResult.reason ?? "Invalid DKIM TXT record";
    }
  }

  checks.push({
    type: "TXT (DKIM)",
    host: dkimHost,
    expectedValue: records.dkim.value,
    actualValue: dkimActual,
    status: dkimStatus,
  });

  // Optional DMARC check
  const dmarcRecord = dmarc.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=DMARC1;/i.test(r));
  checks.push({
    type: "TXT (DMARC)",
    host: `_dmarc.${domain}`,
    expectedValue: records.dmarc.value,
    actualValue: dmarc.error?.message ?? dmarcRecord ?? "Not set",
    status: dmarc.error ? "fail" : dmarcRecord ? "pass" : "pending",
  });

  // Optional anchored CNAME check on `app.<domain>` (distinct from `mail.<domain>` MX host)
  const allowedCnames = new Set([
    "mail.hustlelaunch.com",
    "codemail-web.vercel.app",
  ]);
  const hasCname = cname.data.some((r) =>
    allowedCnames.has(r.replace(/\.$/, "").toLowerCase())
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
    expectedValue: records.webmail.value,
    actualValue: cname.error?.message ?? cname.data[0] ?? "Not set",
    status: cnameStatus,
  });

  // All 3 required records gate verification: MX, TXT (SPF), and TXT (DKIM)
  const requiredTypes = new Set(["MX", "TXT (SPF)", "TXT (DKIM)"]);
  const allPassing = checks
    .filter((c) => requiredTypes.has(c.type))
    .every((c) => c.status === "pass");

  return NextResponse.json(
    {
      domain,
      records,
      checks,
      verified: allPassing,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: PRIVATE_HEADERS }
  );
}
