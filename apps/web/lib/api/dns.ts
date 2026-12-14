/**
 * Injectable handler for GET /api/dns/[domain].
 * Requires authenticated Clerk session, enforces strict RFC 1035 domain & selector
 * validation (rejecting local/internal/IP hostnames and >253-char FQDNs), and performs
 * anchored MX/SPF/DKIM/DMARC/CNAME checks aligned with DEPLOY.md and Convex domains.
 */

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
  const dkimPending =
    request.nextUrl?.searchParams.get("dkimPending") === "1";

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
      purpose: "Signs outgoing emails to prevent spoofing",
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
            err.code = "TIMEOUT";
            reject(err);
          }, DNS_OVERALL_TIMEOUT_MS);
        }),
      ]);
      return { data };
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException).code ?? "UNKNOWN";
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
      dkimPending
        ? Promise.resolve({ data: [] as string[][] })
        : resolveDns(() => resolver.resolveTxt(dkimHost), [] as string[][]),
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

  // DKIM check (non-blocking when dkimPending=1; rejects literal p=pending otherwise)
  if (dkimPending) {
    checks.push({
      type: "TXT (DKIM)",
      host: dkimHost,
      expectedValue: "Provisioned after domain activation",
      actualValue: "DKIM key provisioning pending",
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
      expectedValue: records.dkim.value,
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

  // Only required records gate verification: MX, TXT (SPF), and non-pending TXT (DKIM).
  // Optional DMARC and `app.<domain>` CNAME keep their diagnostic status without blocking verified.
  const requiredTypes = new Set(["MX", "TXT (SPF)"]);
  if (!dkimPending) {
    requiredTypes.add("TXT (DKIM)");
  }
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
