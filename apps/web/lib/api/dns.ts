/**
 * Injectable handler for GET /api/dns/[domain].
 * Requires authenticated Clerk session, enforces strict RFC 1035 domain validation
 * (rejecting local/internal/IP hostnames), and performs anchored MX/SPF/CNAME checks.
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import dns from "dns/promises";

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

const RESERVED_TLDS = new Set([
  "localhost",
  "localdomain",
  "local",
  "internal",
  "corp",
  "intranet",
  "private",
  "arpa",
  "lan",
  "home",
  "invalid",
  "test",
  "example",
]);

/** 253 RFC 1035 max minus "hustlemail._domainkey." (22 chars) = 231 max domain length. */
const MAX_PUBLIC_DOMAIN_LEN = 231;
const DNS_PER_QUERY_TIMEOUT_MS = 3000;
const DNS_OVERALL_TIMEOUT_MS = 5000;

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  Vary: "Cookie, Authorization",
};

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function isValidPublicDomain(raw: string): boolean {
  if (!raw || raw.length > MAX_PUBLIC_DOMAIN_LEN) return false;
  const domain = raw.toLowerCase();
  if (IPV4_RE.test(domain) || domain.includes(":")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (tld.length < 2 || !/^[a-z]{2,63}$/.test(tld)) return false;
  if (RESERVED_TLDS.has(tld)) return false;

  return labels.every((label) => LABEL_RE.test(label));
}

export interface DnsHandlerDeps {
  getAuth?: () => Promise<{ userId: string | null }>;
  resolver?: {
    resolveMx: (host: string) => Promise<MxRecord[]>;
    resolveTxt: (host: string) => Promise<string[][]>;
    resolveCname: (host: string) => Promise<string[]>;
  };
}

export async function handleDnsGet(
  _request: NextRequest,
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
      host: "hustlemail._domainkey",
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
      host: "mail",
      value: "mail.hustlelaunch.com",
      purpose: `Enables web mail access at mail.${domain}`,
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

  // Run all 5 DNS checks in parallel under a hard overall timeout to prevent sequential DoS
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
      resolveDns(
        () => resolver.resolveTxt(`hustlemail._domainkey.${domain}`),
        [] as string[][]
      ),
      resolveDns(() => resolver.resolveTxt(`_dmarc.${domain}`), [] as string[][]),
      resolveDns(() => resolver.resolveCname(`mail.${domain}`), [] as string[]),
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

  // DKIM check
  const dkimRecord = dkim.data
    .map((parts) => parts.join(""))
    .find((r) => /^v=DKIM1;/i.test(r));
  checks.push({
    type: "TXT (DKIM)",
    host: `hustlemail._domainkey.${domain}`,
    expectedValue: records.dkim.value,
    actualValue: dkim.error?.message ?? dkimRecord ?? "Not set",
    status: dkim.error ? "fail" : dkimRecord ? "pass" : "fail",
  });

  // DMARC check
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

  // Exact anchored CNAME check
  const allowedCnames = new Set([
    "mail.hustlelaunch.com",
    "codemail-web.vercel.app",
  ]);
  const hasCname = cname.data.some((r) =>
    allowedCnames.has(r.replace(/\.$/, "").toLowerCase())
  );
  checks.push({
    type: "CNAME",
    host: `mail.${domain}`,
    expectedValue: records.webmail.value,
    actualValue: cname.error?.message ?? cname.data[0] ?? "Not set",
    status: cname.error ? "fail" : hasCname ? "pass" : "fail",
  });

  const allPassing = checks
    .filter((c) => c.status !== "pending")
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
