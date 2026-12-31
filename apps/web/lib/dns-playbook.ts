/**
 * Pure, self-contained data and RFC 1035 §3.3.14 / §5.1 formatting helpers for the public
 * `/docs/dns` Custom-Domain Migration & DNS Troubleshooting Playbook and the pure-client
 * interactive `DnsRecordFormatter` widget (`components/marketing/dns-record-formatter.tsx`).
 *
 * Security, Isolation & Zero-CLS invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `@/lib/domains`, `../../packages/*`,
 *   or `next/*` runtime imports (safe under Vercel Root Directory `apps/web` and prevents
 *   authenticated dashboard/Convex error internals from entering public bundles).
 * - Scalar constants (`DNS_FALLBACK_SENDER_EMAIL`, `DNS_MAX_SCHEDULED_DNS_RETRIES`,
 *   `DNS_MAX_SCHEDULED_RESEND_RETRIES`) and RFC 1035 splitting helpers are unit-tested for
 *   strict 1:1 parity against `apps/web/lib/domains.ts` and `convex/lib/dkim_shared.ts`.
 * - ZERO network calls, ZERO browser storage, ZERO free-text PII inputs; strictly closed
 *   2-label RFC 2606 apex domain allowlist (`example.com`, `acme-studio.example`, `example.org`)
 *   and RFC 5737 TEST-NET-3 illustrative SMTP IP (`203.0.113.10`).
 * - Synthetic 410-octet DKIM placeholder uses low-entropy repeating ASCII padding after a
 *   clear non-base64 stopword prefix (gitleaks-clean, splits cleanly into 255 + 155 octets).
 * - Prototype-key-safe `ReadonlyMap`/`ReadonlySet` lookups across all 4 selector axes.
 * @module lib/dns-playbook
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

export const DNS_SHARE_ORIGIN = "https://mail.hustlelaunch.com" as const;
export const DNS_DOCS_CANONICAL_PATH = "/docs/dns" as const;
export const DNS_FORMATTER_ANCHOR_ID = "formatter" as const;
export const MAX_DNS_SEARCH_LENGTH = 512 as const;
export const MAX_DNS_TOKEN_LENGTH = 48 as const;

export const DNS_FALLBACK_SENDER_EMAIL = "noreply@mail.hustlelaunch.com" as const;
export const DNS_MAX_SCHEDULED_DNS_RETRIES = 12 as const;
export const DNS_MAX_SCHEDULED_RESEND_RETRIES = 12 as const;
export const DNS_ILLUSTRATIVE_SMTP_IP = "203.0.113.10" as const;
export const DNS_ILLUSTRATIVE_DKIM_SELECTOR = "hustlemail" as const;
export const DNS_WEBMAIL_CNAME_TARGET = "mail.hustlelaunch.com" as const;

/**
 * Exact 410-octet synthetic DKIM TXT value (18-octet prefix + 392-octet synthetic placeholder),
 * matching the byte length of a real 2048-bit RSA SPKI DER base64 public key (294 DER bytes ->
 * 392 base64 chars -> 255 + 155 RFC 1035 split) while staying strictly non-secret, non-base64
 * (`_` prevents accidental real publication), and low-entropy (`gitleaks`-clean across both chunks).
 */
export const DNS_ILLUSTRATIVE_DKIM_VALUE =
  `v=DKIM1; k=rsa; p=EXAMPLE_ILLUSTRATIVE_2048_BIT_RSA_PUBLIC_KEY_PLACEHOLDER_${"A".repeat(335)}` as const;

export const DNS_DOCS_OG_ALT =
  "HustleMail DNS Playbook — Provider Setup, Migration Runbook & 255-Char DKIM Formatter" as const;

export const DNS_DOCS_PAGE_META = Object.freeze({
  title: "DNS Setup, 255-Char DKIM & Migration Guide",
  headline: "HustleMail DNS Setup, 255-Char DKIM & Custom-Domain Migration Guide",
  description:
    "Configure MX, SPF, 2048-bit DKIM, and DMARC on Cloudflare, Route 53, Namecheap, or Vercel DNS with a zero-downtime migration guide and 255-char formatter.",
  path: DNS_DOCS_CANONICAL_PATH,
  ogImagePath: "/docs/dns/opengraph-image",
  alt: DNS_DOCS_OG_ALT,
});

export const DNS_DOCS_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "DNS & Migration Playbook",
  title: "Custom-Domain DNS & 255-Char DKIM Guide.",
  subtitle:
    "Provider playbooks for Cloudflare, Route 53, Namecheap, and Vercel DNS, zero-downtime MX cutover, and a client-side RFC 1035 DKIM splitter.",
  badges: Object.freeze([
    "Cloudflare · Route 53",
    "RFC 1035 255-Char DKIM",
    "Zero-Downtime Cutover",
  ]),
  footerPath: DNS_DOCS_CANONICAL_PATH,
});

export interface DnsDocsCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const DNS_DOCS_HERO_CTAS: readonly DnsDocsCtaLink[] = Object.freeze([
  Object.freeze({
    label: "Start Pro ($8/mo)",
    href: PRO_SIGNUP_HREF,
    external: false,
  }),
  Object.freeze({
    label: "Start Free Forever",
    href: FREE_SIGNUP_HREF,
    external: false,
  }),
]);

export const DNS_DOCS_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({ label: "DNS Formatter", href: "#formatter" }),
  Object.freeze({ label: "Providers", href: "#providers" }),
  Object.freeze({ label: "Migration", href: "#migration" }),
  Object.freeze({ label: "Troubleshooting", href: "#troubleshooting" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const DNS_DOCS_BOTTOM_PRIMARY_CTAS: readonly DnsDocsCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Start Pro ($8/mo)",
      href: PRO_SIGNUP_HREF,
      external: false,
    }),
    Object.freeze({
      label: "Start Free Forever",
      href: FREE_SIGNUP_HREF,
      external: false,
    }),
  ]);

export const DNS_DOCS_BOTTOM_SECONDARY_LINKS: readonly DnsDocsCtaLink[] =
  Object.freeze([
    Object.freeze({
      label: "Spam, Routing & Rules Simulator",
      href: "/docs/spam-and-routing",
      external: false,
    }),
    Object.freeze({
      label: "Outbound Deliverability & Retry Simulator",
      href: "/docs/deliverability",
      external: false,
    }),
    Object.freeze({
      label: "Security Architecture & Webhook Inspector",
      href: "/docs/security",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting",
      external: false,
    }),
    Object.freeze({
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli",
      external: false,
    }),
    Object.freeze({
      label: "Compare Pricing & Estimator",
      href: "/pricing",
      external: false,
    }),
    Object.freeze({
      label: "mail.config.ts Playground",
      href: "/docs#playground",
      external: false,
    }),
    Object.freeze({
      label: "DNS Pre-Flight Checklist",
      href: "/demo#dns-checklist",
      external: false,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo) Migration",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

export const DNS_FORMATTER_CTAS: readonly DnsDocsCtaLink[] = Object.freeze([
  Object.freeze({
    label: "Start Pro ($8/mo)",
    href: PRO_SIGNUP_HREF,
    external: false,
  }),
  Object.freeze({
    label: "Start Free Forever",
    href: FREE_SIGNUP_HREF,
    external: false,
  }),
  Object.freeze({
    label: "Managed ($80/domain/mo)",
    href: MANAGED_CONTACT_HREF,
    external: false,
  }),
]);

/* -------------------------------------------------------------------------- */
/*  Closed RFC-2606 Domain Presets, Providers, DKIM Formats & DMARC Phases    */
/* -------------------------------------------------------------------------- */

export const DNS_DOMAIN_PRESETS = Object.freeze([
  "example.com",
  "acme-studio.example",
  "example.org",
] as const);

export type DnsDomainPreset = (typeof DNS_DOMAIN_PRESETS)[number];

const DNS_DOMAIN_PRESET_SET: ReadonlySet<string> = new Set(DNS_DOMAIN_PRESETS);

export function normalizeDnsDomainPreset(input: unknown): DnsDomainPreset {
  if (typeof input === "string" && DNS_DOMAIN_PRESET_SET.has(input)) {
    return input as DnsDomainPreset;
  }
  return "example.com";
}

export const DNS_PROVIDER_IDS = Object.freeze([
  "cloudflare",
  "route53",
  "namecheap",
  "vercel",
] as const);

export type DnsProviderId = (typeof DNS_PROVIDER_IDS)[number];

export interface DnsProviderOption {
  readonly id: DnsProviderId;
  readonly label: string;
  readonly shortLabel: string;
  readonly hostFormatLabel: string;
}

export const DNS_PROVIDER_OPTIONS: readonly DnsProviderOption[] = Object.freeze([
  Object.freeze({
    id: "cloudflare" as const,
    label: "Cloudflare",
    shortLabel: "Cloudflare",
    hostFormatLabel: "Relative host (@ / subdomain)",
  }),
  Object.freeze({
    id: "route53" as const,
    label: "AWS Route 53",
    shortLabel: "Route 53",
    hostFormatLabel: "FQDN + quoted TXT chunks",
  }),
  Object.freeze({
    id: "namecheap" as const,
    label: "Namecheap",
    shortLabel: "Namecheap",
    hostFormatLabel: "Bare @ / relative host",
  }),
  Object.freeze({
    id: "vercel" as const,
    label: "Vercel DNS",
    shortLabel: "Vercel DNS",
    hostFormatLabel: "Relative host (apex @)",
  }),
]);

const DNS_PROVIDER_MAP: ReadonlyMap<string, DnsProviderOption> = new Map(
  DNS_PROVIDER_OPTIONS.map((opt) => [opt.id, opt])
);

export function getDnsProviderOption(
  provider: unknown
): DnsProviderOption | undefined {
  if (typeof provider !== "string") return undefined;
  return DNS_PROVIDER_MAP.get(provider);
}

export function normalizeDnsProvider(input: unknown): DnsProviderId {
  if (typeof input === "string" && DNS_PROVIDER_MAP.has(input)) {
    return input as DnsProviderId;
  }
  return "cloudflare";
}

export const DNS_DKIM_FORMATS = Object.freeze([
  "split-255",
  "single",
] as const);

export type DnsDkimFormat = (typeof DNS_DKIM_FORMATS)[number];

export interface DnsDkimFormatOption {
  readonly id: DnsDkimFormat;
  readonly label: string;
  readonly caption: string;
}

export const DNS_DKIM_FORMAT_OPTIONS: readonly DnsDkimFormatOption[] =
  Object.freeze([
    Object.freeze({
      id: "split-255" as const,
      label: "255-Char Quoted Split",
      caption: 'RFC 1035 §3.3.14 ("..." "...")',
    }),
    Object.freeze({
      id: "single" as const,
      label: "Single TXT String",
      caption: "One unsplit 410-octet value",
    }),
  ]);

const DNS_DKIM_FORMAT_SET: ReadonlySet<string> = new Set(DNS_DKIM_FORMATS);

export function normalizeDnsDkimFormat(input: unknown): DnsDkimFormat {
  if (typeof input === "string" && DNS_DKIM_FORMAT_SET.has(input)) {
    return input as DnsDkimFormat;
  }
  return "split-255";
}

export const DNS_DMARC_PHASES = Object.freeze([
  "none",
  "quarantine",
  "reject",
] as const);

export type DnsDmarcPhase = (typeof DNS_DMARC_PHASES)[number];

export interface DnsDmarcPhaseOption {
  readonly id: DnsDmarcPhase;
  readonly policyTag: string;
  readonly stageLabel: string;
}

export const DNS_DMARC_PHASE_OPTIONS: readonly DnsDmarcPhaseOption[] =
  Object.freeze([
    Object.freeze({
      id: "none" as const,
      policyTag: "p=none",
      stageLabel: "Monitor",
    }),
    Object.freeze({
      id: "quarantine" as const,
      policyTag: "p=quarantine",
      stageLabel: "Quarantine",
    }),
    Object.freeze({
      id: "reject" as const,
      policyTag: "p=reject",
      stageLabel: "Reject",
    }),
  ]);

const DNS_DMARC_PHASE_SET: ReadonlySet<string> = new Set(DNS_DMARC_PHASES);

export function normalizeDnsDmarcPhase(input: unknown): DnsDmarcPhase {
  if (typeof input === "string" && DNS_DMARC_PHASE_SET.has(input)) {
    return input as DnsDmarcPhase;
  }
  return "none";
}

export type AdvisoryTone = "ok" | "info" | "warning";

export interface ProviderAdvisory {
  readonly tone: AdvisoryTone;
  readonly badge: string;
  readonly message: string;
}

const PROVIDER_ADVISORIES_LIST: readonly (readonly [
  string,
  ProviderAdvisory,
])[] = Object.freeze([
  [
    "cloudflare:single",
    Object.freeze({
      tone: "info" as const,
      badge: "DNS Only Required",
      message:
        "Set mail A/AAAA to DNS only (grey cloud)—never orange-cloud port 25. Cloudflare accepts unquoted single-string DKIM and splits on wire.",
    }),
  ],
  [
    "cloudflare:split-255",
    Object.freeze({
      tone: "ok" as const,
      badge: "DNS Only Required",
      message:
        "Set mail A/AAAA to DNS only (grey cloud) for port 25. Quoted 255-octet DKIM chunks are valid RFC 1035 syntax for Cloudflare API or zone import.",
    }),
  ],
  [
    "route53:single",
    Object.freeze({
      tone: "warning" as const,
      badge: "Split Recommended",
      message:
        "Route 53 rejects unsplit >255-octet TXT strings. Switch to 255-Char Quoted Split and wrap every SPF, DKIM, and DMARC value in double quotes.",
    }),
  ],
  [
    "route53:split-255",
    Object.freeze({
      tone: "ok" as const,
      badge: "Route 53 Ready",
      message:
        "Ready for Route 53: 255-octet quoted DKIM chunks, quoted SPF/DMARC, and priority-prefixed MX. Console auto-appends the zone suffix to names.",
    }),
  ],
  [
    "namecheap:single",
    Object.freeze({
      tone: "ok" as const,
      badge: "Relative Hosts",
      message:
        "Use bare @ and relative hosts (never append the domain suffix). Paste unquoted TXT values—adding extra quotes can double-quote the record.",
    }),
  ],
  [
    "namecheap:split-255",
    Object.freeze({
      tone: "warning" as const,
      badge: "Check Quoting",
      message:
        "Namecheap accepts unquoted 2048-bit DKIM strings directly. Only use quoted 255-octet chunks if exporting to BIND or a provider requiring them.",
    }),
  ],
  [
    "vercel:single",
    Object.freeze({
      tone: "ok" as const,
      badge: "No Apex CNAME",
      message:
        "Use A/ALIAS (never CNAME) on @, keep mail strictly an A/AAAA record, and isolate optional app CNAME. Vercel accepts unquoted TXT values.",
    }),
  ],
  [
    "vercel:split-255",
    Object.freeze({
      tone: "info" as const,
      badge: "No Apex CNAME",
      message:
        "Use A/ALIAS (never CNAME) on @ and keep mail as A/AAAA. Quoted 255-octet DKIM chunks are ready for BIND export or strict zone imports.",
    }),
  ],
]);

const PROVIDER_ADVISORY_MAP: ReadonlyMap<string, ProviderAdvisory> = new Map(
  PROVIDER_ADVISORIES_LIST
);

export const ALL_PROVIDER_ADVISORIES: readonly ProviderAdvisory[] =
  Object.freeze(PROVIDER_ADVISORIES_LIST.map(([, advisory]) => advisory));

export function getProviderAdvisory(
  provider: unknown,
  dkimFormat: unknown
): ProviderAdvisory {
  const safeProvider = normalizeDnsProvider(provider);
  const safeFormat = normalizeDnsDkimFormat(dkimFormat);
  return (
    PROVIDER_ADVISORY_MAP.get(`${safeProvider}:${safeFormat}`) ??
    PROVIDER_ADVISORIES_LIST[0][1]
  );
}

/* -------------------------------------------------------------------------- */
/*  Pure RFC 1035 §3.3.14 255-Octet Splitter & Zone Formatting Helpers        */
/* -------------------------------------------------------------------------- */

const ASCII_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;

export function stripDnsControlChars(value: string): string {
  return value.replace(ASCII_CONTROL_CHARS_RE, "");
}

function utf8OctetLengthOfCodePoint(codePoint: number): number {
  if (codePoint <= 0x7f) return 1;
  if (codePoint <= 0x7ff) return 2;
  if (codePoint <= 0xffff) return 3;
  return 4;
}

export function getUtf8OctetLength(value: string): number {
  let bytes = 0;
  for (const ch of value) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined) {
      bytes += utf8OctetLengthOfCodePoint(cp);
    }
  }
  return bytes;
}

/**
 * Splits a DNS TXT record value into <=255 UTF-8 wire-octet chunks (RFC 1035 §3.3.14).
 * Counts raw unescaped UTF-8 octets per Unicode code point (never splitting surrogate pairs).
 * Clamps `maxOctets` to `[1, 255]` and throws `RangeError` if a single code point exceeds
 * `maxOctets`. Matches `apps/web/lib/domains.ts#splitDnsTxtChunks` 1:1 on ASCII inputs.
 */
export function splitDnsTxtOctets(
  value: string,
  maxOctets: number = 255
): string[] {
  const finiteMax =
    typeof maxOctets === "number" && Number.isFinite(maxOctets)
      ? maxOctets
      : 255;
  const safeMax = Math.max(1, Math.min(255, Math.floor(finiteMax)));
  if (!value) return [];

  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of value) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    const chBytes = utf8OctetLengthOfCodePoint(cp);
    if (chBytes > safeMax) {
      throw new RangeError(
        `Single UTF-8 code point (${chBytes} octets) exceeds max chunk length (${safeMax})`
      );
    }
    if (currentBytes + chBytes > safeMax) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}

/**
 * Formats a TXT record as RFC 1035 §3.3.14 / §5.1 adjacent quoted character-strings
 * (`"chunk1" "chunk2"`), stripping ASCII control characters and escaping `\` and `"`.
 * Matches `apps/web/lib/domains.ts#formatZoneFileTxtValue` 1:1 on clean ASCII inputs.
 */
export function formatQuotedDnsTxtValue(
  value: string,
  maxOctets: number = 255
): string {
  const safeValue = stripDnsControlChars(value);
  return splitDnsTxtOctets(safeValue, maxOctets)
    .map((chunk) => `"${chunk.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(" ");
}

/**
 * Lossless inverse of `formatQuotedDnsTxtValue` for RFC 1035 quoted character-string sequences.
 * Used to verify lossless round-trip integrity in unit tests.
 */
export function parseQuotedDnsTxtValue(formatted: string): string {
  let result = "";
  let inQuotes = false;
  let escaped = false;

  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i];
    if (!inQuotes) {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch !== " " && ch !== "\t") {
        throw new Error(`Unexpected token outside quotes at index ${i}`);
      }
      continue;
    }

    if (escaped) {
      result += ch;
      escaped = false;
      continue;
    }

    if (ch === "\\") {
      escaped = true;
    } else if (ch === '"') {
      inQuotes = false;
    } else {
      result += ch;
    }
  }

  if (inQuotes || escaped) {
    throw new Error("Unterminated quoted DNS TXT string");
  }

  return result;
}

/**
 * Formats the canonical lowercase FQDN for a DNS record host, matching
 * `apps/web/lib/domains.ts#formatFullDnsHost` 1:1 for apex `@`, relative labels, and FQDNs.
 */
export function formatFullDnsHost(host: string, domainName: string): string {
  const cleanDomain = domainName.trim().replace(/\.+$/, "").toLowerCase();
  const cleanHost = host.trim().replace(/\.+$/, "").toLowerCase();
  if (!cleanHost || cleanHost === "@") return cleanDomain;
  if (cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`)) {
    return cleanHost;
  }
  return `${cleanHost}.${cleanDomain}`;
}

/* -------------------------------------------------------------------------- */
/*  Formatter Output Builders (6 DNS Records + Constant-Line BIND Zone File)  */
/* -------------------------------------------------------------------------- */

export interface DnsFormatterSelection {
  readonly domain: DnsDomainPreset;
  readonly provider: DnsProviderId;
  readonly dkimFormat: DnsDkimFormat;
  readonly dmarcPhase: DnsDmarcPhase;
}

export const DEFAULT_DNS_FORMATTER_SELECTION: DnsFormatterSelection =
  Object.freeze({
    domain: "example.com" as const,
    provider: "cloudflare" as const,
    dkimFormat: "split-255" as const,
    dmarcPhase: "none" as const,
  });

function hasOwnDnsProp(
  obj: Record<string, unknown>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * Prototype-safe, fail-closed selection normalizer shared across all formatter
 * builders (`buildDnsRecordsForSelection`, `buildBindZoneSnippet`,
 * `buildDnsFormatterShareUrl`, and `formatDnsFormatterMarkdown`).
 * Safely handles `Object.create(null)` while rejecting inherited prototype
 * properties, prototype keys, `null`, `undefined`, primitives, and arrays.
 */
export function normalizeDnsFormatterSelection(
  rawInput?: Partial<Record<keyof DnsFormatterSelection, unknown>> | null
): DnsFormatterSelection {
  const safe: Record<string, unknown> =
    rawInput !== null &&
    typeof rawInput === "object" &&
    !Array.isArray(rawInput)
      ? (rawInput as Record<string, unknown>)
      : {};

  return Object.freeze({
    domain: hasOwnDnsProp(safe, "domain")
      ? normalizeDnsDomainPreset(safe.domain)
      : DEFAULT_DNS_FORMATTER_SELECTION.domain,
    provider: hasOwnDnsProp(safe, "provider")
      ? normalizeDnsProvider(safe.provider)
      : DEFAULT_DNS_FORMATTER_SELECTION.provider,
    dkimFormat: hasOwnDnsProp(safe, "dkimFormat")
      ? normalizeDnsDkimFormat(safe.dkimFormat)
      : DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat,
    dmarcPhase: hasOwnDnsProp(safe, "dmarcPhase")
      ? normalizeDnsDmarcPhase(safe.dmarcPhase)
      : DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase,
  });
}

export interface FormattedDnsRecordRow {
  readonly id: "mx" | "a" | "spf" | "dkim" | "dmarc" | "cname";
  readonly purpose: string;
  readonly type: "MX" | "A" | "TXT" | "CNAME";
  readonly host: string;
  readonly fqdn: string;
  readonly value: string;
  readonly metaBadge: string;
  readonly octetLength?: number;
  readonly chunkCount?: number;
}

export function buildDmarcValue(
  domain: DnsDomainPreset,
  phase: DnsDmarcPhase
): string {
  const safeDomain = normalizeDnsDomainPreset(domain);
  const safePhase = normalizeDnsDmarcPhase(phase);
  return `v=DMARC1; p=${safePhase}; rua=mailto:dmarc@${safeDomain}`;
}

export function buildDnsRecordsForSelection(
  input?: Partial<Record<keyof DnsFormatterSelection, unknown>> | null
): readonly FormattedDnsRecordRow[] {
  const { domain, provider, dkimFormat, dmarcPhase } =
    normalizeDnsFormatterSelection(input);

  const isRoute53 = provider === "route53";
  const hostFor = (relative: string) =>
    isRoute53 ? formatFullDnsHost(relative, domain) : relative;

  const rawSpf = "v=spf1 include:_spf.resend.com ~all";
  const rawDkim = DNS_ILLUSTRATIVE_DKIM_VALUE;
  const rawDmarc = buildDmarcValue(domain, dmarcPhase);
  const dkimChunks = splitDnsTxtOctets(rawDkim, 255);
  const dkimOctets = getUtf8OctetLength(rawDkim);

  const formattedSpf = isRoute53 ? formatQuotedDnsTxtValue(rawSpf, 255) : rawSpf;
  const formattedDmarc = isRoute53
    ? formatQuotedDnsTxtValue(rawDmarc, 255)
    : rawDmarc;
  const formattedDkim =
    dkimFormat === "split-255"
      ? formatQuotedDnsTxtValue(rawDkim, 255)
      : isRoute53
        ? `"${rawDkim}"`
        : rawDkim;

  const aMetaBadge =
    provider === "cloudflare"
      ? "DNS Only"
      : provider === "route53"
        ? "Simple A"
        : "Static IP";

  const dkimMetaBadge =
    dkimFormat === "split-255"
      ? `${dkimChunks.length} × <=255B`
      : `${dkimOctets} octets`;

  return Object.freeze([
    Object.freeze({
      id: "mx" as const,
      purpose: "Inbound MX",
      type: "MX" as const,
      host: hostFor("@"),
      fqdn: domain,
      value: isRoute53 ? `10 mail.${domain}` : `mail.${domain}`,
      metaBadge: "Priority 10",
    }),
    Object.freeze({
      id: "a" as const,
      purpose: "SMTP Host",
      type: "A" as const,
      host: hostFor("mail"),
      fqdn: `mail.${domain}`,
      value: DNS_ILLUSTRATIVE_SMTP_IP,
      metaBadge: aMetaBadge,
    }),
    Object.freeze({
      id: "spf" as const,
      purpose: "SPF Policy",
      type: "TXT" as const,
      host: hostFor("@"),
      fqdn: domain,
      value: formattedSpf,
      metaBadge: isRoute53 ? "Quoted TXT" : "Apex TXT",
    }),
    Object.freeze({
      id: "dkim" as const,
      purpose: "2048-bit DKIM",
      type: "TXT" as const,
      host: hostFor(`${DNS_ILLUSTRATIVE_DKIM_SELECTOR}._domainkey`),
      fqdn: `${DNS_ILLUSTRATIVE_DKIM_SELECTOR}._domainkey.${domain}`,
      value: formattedDkim,
      metaBadge: dkimMetaBadge,
      octetLength: dkimOctets,
      chunkCount: dkimChunks.length,
    }),
    Object.freeze({
      id: "dmarc" as const,
      purpose: "DMARC Policy",
      type: "TXT" as const,
      host: hostFor("_dmarc"),
      fqdn: `_dmarc.${domain}`,
      value: formattedDmarc,
      metaBadge: `p=${dmarcPhase}`,
    }),
    Object.freeze({
      id: "cname" as const,
      purpose: "Web Mail URL",
      type: "CNAME" as const,
      host: hostFor("app"),
      fqdn: `app.${domain}`,
      value: DNS_WEBMAIL_CNAME_TARGET,
      metaBadge: "Optional",
    }),
  ]);
}

/**
 * Generates an exact 10-line RFC 1035 §5.1 BIND zone snippet with mandatory trailing dots
 * on every FQDN in RDATA (`$ORIGIN <domain>.`, `mail.<domain>.`, `mail.hustlelaunch.com.`).
 * BIND master files always enforce RFC 1035 §3.3.14 <=255-octet `<character-string>` limits,
 * so the BIND DKIM TXT record always emits single-line quoted <=255-octet chunks (`"chunk1" "chunk2"`)
 * while preserving exact 10-line constant height across all 72 states (`0.0px` CLS).
 */
export function buildBindZoneSnippet(
  input?: Partial<Record<keyof DnsFormatterSelection, unknown>> | null
): string {
  const { domain, provider, dmarcPhase } =
    normalizeDnsFormatterSelection(input);

  const providerMeta = getDnsProviderOption(provider)!;
  const rawSpf = "v=spf1 include:_spf.resend.com ~all";
  const rawDmarc = buildDmarcValue(domain, dmarcPhase);
  const dkimZoneValue = formatQuotedDnsTxtValue(DNS_ILLUSTRATIVE_DKIM_VALUE, 255);

  return [
    `; HustleMail DNS Zone — ${domain} (${providerMeta.label} · BIND RFC 1035 <=255B chunks)`,
    `; Illustrative RFC 2606 domain & RFC 5737 TEST-NET-3 IP (replace with Dashboard values)`,
    `$ORIGIN ${domain}.`,
    `$TTL 300`,
    `@                      IN  MX     10 mail.${domain}.`,
    `mail                   IN  A      ${DNS_ILLUSTRATIVE_SMTP_IP}`,
    `@                      IN  TXT    ${formatQuotedDnsTxtValue(rawSpf, 255)}`,
    `${DNS_ILLUSTRATIVE_DKIM_SELECTOR}._domainkey  IN  TXT    ${dkimZoneValue}`,
    `_dmarc                 IN  TXT    ${formatQuotedDnsTxtValue(rawDmarc, 255)}`,
    `app                    IN  CNAME  ${DNS_WEBMAIL_CNAME_TARGET}.`,
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Prototype-Safe Shareable Scenario Deep-Link Helpers           */
/* -------------------------------------------------------------------------- */

const DNS_ALLOWLISTED_QUERY_KEYS = Object.freeze([
  "dns_domain",
  "dns_provider",
  "dns_dkim",
  "dns_dmarc",
] as const);

// Dedicated non-global control-char regex (never reuse stateful `/g` regexes with `.test()`)
const DNS_CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const DNS_TOKEN_RE = /^[a-z0-9-]{1,48}$/;
const DNS_DOMAIN_TOKEN_RE = /^[a-z0-9.-]{1,48}$/;

export interface ParsedDnsFormatterParams extends DnsFormatterSelection {
  readonly hasExplicitParams: boolean;
}

function getSingleDnsSearchParam(
  params: URLSearchParams,
  key: string,
  allowDots = false
): string | null {
  const values = params.getAll(key);
  if (values.length !== 1) return null;
  const val = values[0];
  const tokenRe = allowDots ? DNS_DOMAIN_TOKEN_RE : DNS_TOKEN_RE;
  if (
    val.length === 0 ||
    val.length > MAX_DNS_TOKEN_LENGTH ||
    DNS_CONTROL_CHAR_RE.test(val) ||
    !tokenRe.test(val)
  ) {
    return null;
  }
  return val;
}

function freezeParsedDnsParams(
  selection: DnsFormatterSelection,
  hasExplicitParams: boolean
): ParsedDnsFormatterParams {
  return Object.freeze({
    domain: selection.domain,
    provider: selection.provider,
    dkimFormat: selection.dkimFormat,
    dmarcPhase: selection.dmarcPhase,
    hasExplicitParams,
  });
}

/**
 * Pure, prototype-safe, closed-allowlist parser for `/docs/dns` formatter
 * query parameters (`dns_domain`, `dns_provider`, `dns_dkim`, `dns_dmarc`).
 * Rejects overlong strings, raw or decoded control chars, `#`, double-leading-`?`
 * smuggling, prototype keys, arbitrary domains/hosts/secrets, and HPP duplicate
 * keys on any allowlisted `dns_*` parameter — failing closed silently with zero
 * arbitrary string echo.
 */
export function parseDnsFormatterSearchParams(
  search: string
): ParsedDnsFormatterParams {
  if (
    typeof search !== "string" ||
    search.length === 0 ||
    search.length > MAX_DNS_SEARCH_LENGTH ||
    DNS_CONTROL_CHAR_RE.test(search) ||
    search.includes("#")
  ) {
    return freezeParsedDnsParams(DEFAULT_DNS_FORMATTER_SELECTION, false);
  }

  const query = search.startsWith("?") ? search.slice(1) : search;
  if (query.length === 0 || query.startsWith("?")) {
    return freezeParsedDnsParams(DEFAULT_DNS_FORMATTER_SELECTION, false);
  }

  const params = new URLSearchParams(query);

  // Up-front HPP & decoded control-char protection: any duplicated or
  // control-char-smuggled allowlisted key fails closed to defaults
  for (const key of DNS_ALLOWLISTED_QUERY_KEYS) {
    const values = params.getAll(key);
    if (values.length > 1 || values.some((v) => DNS_CONTROL_CHAR_RE.test(v))) {
      return freezeParsedDnsParams(DEFAULT_DNS_FORMATTER_SELECTION, false);
    }
  }

  let domain: DnsDomainPreset = DEFAULT_DNS_FORMATTER_SELECTION.domain;
  let provider: DnsProviderId = DEFAULT_DNS_FORMATTER_SELECTION.provider;
  let dkimFormat: DnsDkimFormat = DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat;
  let dmarcPhase: DnsDmarcPhase = DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase;
  let hasExplicitParams = false;

  const rawDomain = getSingleDnsSearchParam(params, "dns_domain", true);
  if (rawDomain !== null && DNS_DOMAIN_PRESET_SET.has(rawDomain)) {
    domain = rawDomain as DnsDomainPreset;
    hasExplicitParams = true;
  }

  const rawProvider = getSingleDnsSearchParam(params, "dns_provider");
  if (rawProvider !== null && DNS_PROVIDER_MAP.has(rawProvider)) {
    provider = rawProvider as DnsProviderId;
    hasExplicitParams = true;
  }

  const rawDkim = getSingleDnsSearchParam(params, "dns_dkim");
  if (rawDkim !== null && DNS_DKIM_FORMAT_SET.has(rawDkim)) {
    dkimFormat = rawDkim as DnsDkimFormat;
    hasExplicitParams = true;
  }

  const rawDmarc = getSingleDnsSearchParam(params, "dns_dmarc");
  if (rawDmarc !== null && DNS_DMARC_PHASE_SET.has(rawDmarc)) {
    dmarcPhase = rawDmarc as DnsDmarcPhase;
    hasExplicitParams = true;
  }

  return freezeParsedDnsParams(
    Object.freeze({ domain, provider, dkimFormat, dmarcPhase }),
    hasExplicitParams
  );
}

/**
 * Builds a deterministic, canonical share URL on
 * `https://mail.hustlelaunch.com/docs/dns#formatter`, omitting default values
 * so shared links stay compact and strictly allowlisted.
 */
export function buildDnsFormatterShareUrl(
  rawInput?: Partial<Record<keyof DnsFormatterSelection, unknown>> | null
): string {
  const { domain, provider, dkimFormat, dmarcPhase } =
    normalizeDnsFormatterSelection(rawInput);

  const queryParts: string[] = [];
  if (domain !== DEFAULT_DNS_FORMATTER_SELECTION.domain) {
    queryParts.push(`dns_domain=${domain}`);
  }
  if (provider !== DEFAULT_DNS_FORMATTER_SELECTION.provider) {
    queryParts.push(`dns_provider=${provider}`);
  }
  if (dkimFormat !== DEFAULT_DNS_FORMATTER_SELECTION.dkimFormat) {
    queryParts.push(`dns_dkim=${dkimFormat}`);
  }
  if (dmarcPhase !== DEFAULT_DNS_FORMATTER_SELECTION.dmarcPhase) {
    queryParts.push(`dns_dmarc=${dmarcPhase}`);
  }

  const queryString = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
  return `${DNS_SHARE_ORIGIN}${DNS_DOCS_CANONICAL_PATH}${queryString}#${DNS_FORMATTER_ANCHOR_ID}`;
}

/* -------------------------------------------------------------------------- */
/*  Pure-Client Zero-PII Markdown DNS Spec Exporter                           */
/* -------------------------------------------------------------------------- */

/**
 * Generates a deterministic, zero-PII, RFC-2606 Markdown DNS specification for
 * the active `/docs/dns#formatter` selection:
 * - Always normalizes inputs via `normalizeDnsFormatterSelection` (fail-closed
 *   on `null`, primitives, arrays, inherited prototype properties, and unknown keys).
 * - Always ignores untrusted `_shareUrl` and reconstructs the bare canonical
 *   reopen URL deterministically via `buildDnsFormatterShareUrl(normalized)`.
 * - Reuses `buildDnsRecordsForSelection`, `buildBindZoneSnippet`, and
 *   `getProviderAdvisory` verbatim, emitting a single fenced `dns` block
 *   (exact 2 triple-backtick delimiters).
 * - Derives all published HustleMail pricing strictly from `lib/pricing-tiers.ts`
 *   and stays strictly provider-neutral (zero third-party mail suite names).
 */
export function formatDnsFormatterMarkdown(
  selection?: Partial<Record<keyof DnsFormatterSelection, unknown>> | null,
  _shareUrl?: string
): string {
  void _shareUrl;
  const normalized = normalizeDnsFormatterSelection(selection);
  const providerMeta =
    getDnsProviderOption(normalized.provider) ?? DNS_PROVIDER_OPTIONS[0];
  const dkimMeta =
    DNS_DKIM_FORMAT_OPTIONS.find((opt) => opt.id === normalized.dkimFormat) ??
    DNS_DKIM_FORMAT_OPTIONS[0];
  const dmarcMeta =
    DNS_DMARC_PHASE_OPTIONS.find((opt) => opt.id === normalized.dmarcPhase) ??
    DNS_DMARC_PHASE_OPTIONS[0];
  const advisory = getProviderAdvisory(
    normalized.provider,
    normalized.dkimFormat
  );
  const records = buildDnsRecordsForSelection(normalized);
  const bindZone = buildBindZoneSnippet(normalized);
  const safeShareUrl = buildDnsFormatterShareUrl(normalized);

  const freeTier = getPricingTier("free");
  const proTier = getPricingTier("pro");
  const managedTier = getPricingTier("managed");
  const selfHostedTier = getPricingTier("self-hosted");

  const recordTableLines = records.map(
    (rec) =>
      `| \`${rec.type}\` | ${rec.purpose} | \`${rec.host}\` | \`${rec.value}\` | ${rec.metaBadge} |`
  );

  return [
    `# HustleMail Custom-Domain DNS & 255-Char DKIM Spec (\`${normalized.domain}\`)`,
    "",
    `> Generated locally in browser using RFC-2606 \`${normalized.domain}\`, RFC 5737 TEST-NET-3 IP \`${DNS_ILLUSTRATIVE_SMTP_IP}\`, and a synthetic non-secret 410-octet DKIM placeholder (zero PII, zero secret tokens). Copy your live per-domain CSPRNG selector (\`hm<YYYYMM><hex>._domainkey\`) from Dashboard Settings \`#dns-dkim\`.`,
    "",
    "## Formatter Configuration",
    `- **Illustrative RFC-2606 Domain:** \`${normalized.domain}\``,
    `- **DNS Provider:** ${providerMeta.label} (\`${providerMeta.id}\` · ${providerMeta.hostFormatLabel})`,
    `- **2048-Bit DKIM Format:** ${dkimMeta.label} (\`${dkimMeta.id}\` · ${dkimMeta.caption})`,
    `- **DMARC Rollout Phase:** \`${dmarcMeta.policyTag}\` (${dmarcMeta.stageLabel})`,
    `- **Provider Advisory (${advisory.badge}):** ${advisory.message}`,
    `- **Reopen in DNS Formatter:** ${safeShareUrl}`,
    "",
    `## Formatted DNS Records (${providerMeta.label})`,
    "| Type | Purpose | Host | Value | Setting |",
    "| --- | --- | --- | --- | --- |",
    ...recordTableLines,
    "",
    `## RFC 1035 BIND Zone File (\`${normalized.domain}\`)`,
    "```dns",
    bindZone,
    "```",
    "",
    "## Published HustleMail Pricing Tiers",
    "| Tier | Published Price | Scope |",
    "| --- | --- | --- |",
    `| ${freeTier.name} | ${freeTier.price}${freeTier.period} | ${freeTier.description} — unlimited domains, mailboxes, routes & rules |`,
    `| ${proTier.name} | ${proTier.price}${proTier.period} | ${proTier.description} — unlimited mailboxes, routes & rules |`,
    `| ${managedTier.name} | ${managedTier.price}${managedTier.period} | ${managedTier.description} — migration & DNS assistance, 1TB bandwidth/mo |`,
    `| ${selfHostedTier.name} | ${selfHostedTier.price} (${selfHostedTier.period}) | ${selfHostedTier.description} — full MIT repository |`,
    "",
    `> ${OUTBOUND_DELIVERY_NOTE_SHORT}`,
    "",
    "## Migration & Verification Notes",
    "- Validate your repository config locally with `bun run config:validate` before modifying MX records.",
    `- Layer 1 verifies MX, SPF (single merged apex \`v=spf1\` record <= 10 DNS lookups per RFC 7208), and 2048-bit RSA DKIM (up to ${DNS_MAX_SCHEDULED_DNS_RETRIES} scheduled retries). Layer 2 syncs Resend custom-domain records (up to ${DNS_MAX_SCHEDULED_RESEND_RETRIES} scheduled retries); until Resend verifies, outbound sends safely use fallback \`${DNS_FALLBACK_SENDER_EMAIL}\` with your custom Reply-To.`,
    "- Shipped today: Resend Inbound webhooks (`POST /webhooks/resend`) + real-time Convex Web Mail. Phase 2 roadmap: standalone port-25 SMTP (`packages/smtp`), desktop IMAP proxy, and Managed dedicated IP warming.",
  ].join("\n");
}

/* -------------------------------------------------------------------------- */
/*  Static Playbook Sections Content (#providers, #migration, #troubleshooting) */
/* -------------------------------------------------------------------------- */

export interface ProviderPlaybookDoc {
  readonly id: DnsProviderId;
  readonly name: string;
  readonly badge: string;
  readonly summary: string;
  readonly rules: readonly string[];
  readonly gotcha: string;
}

export const DNS_PROVIDER_PLAYBOOKS: readonly ProviderPlaybookDoc[] =
  Object.freeze([
    Object.freeze({
      id: "cloudflare" as const,
      name: "Cloudflare DNS",
      badge: "Grey Cloud Required",
      summary:
        "Cloudflare handles relative hostnames and auto-splits long TXT values on the wire, but its HTTP proxy breaks inbound SMTP if enabled on your mail host.",
      rules: Object.freeze([
        "Set Proxy status on the mail A/AAAA record strictly to DNS only (grey cloud). Cloudflare's orange-cloud proxy only forwards HTTP/HTTPS, never TCP port 25 SMTP.",
        "Enter @ for apex MX and SPF TXT records, mail for the SMTP A record, and hustlemail._domainkey (or your Dashboard selector) for DKIM.",
        "Publish unquoted TXT values in the Dashboard UI; Cloudflare automatically quotes and segments >255-octet DKIM keys for DNS responses.",
      ]),
      gotcha:
        "If mail.example.com is orange-clouded, Cloudflare synthesizes a hidden _dc-mx.* record or blocks port 25 TCP connections completely.",
    }),
    Object.freeze({
      id: "route53" as const,
      name: "AWS Route 53",
      badge: "RFC 1035 255-Octet Split",
      summary:
        "Route 53 enforces strict RFC 1035 §3.3.14 quoting on every TXT string and expects priority-prefixed MX values.",
      rules: Object.freeze([
        'Wrap every TXT record value (SPF, DKIM, and DMARC) in double quotes and split 2048-bit RSA DKIM keys into <=255-octet chunks separated by a space: "chunk1" "chunk2".',
        "Enter MX records with priority and target on the same line (10 mail.example.com). Do not wrap multi-chunk TXT values in BIND parentheses inside Route 53.",
        "In the AWS Console, record names auto-append the hosted zone suffix (enter hustlemail._domainkey); in AWS CLI, API, or Terraform, supply the full FQDN.",
      ]),
      gotcha:
        'Pasting a single 410-character DKIM string into Route 53 returns "CharacterStringTooLong (Value is too long)" until split into quoted <=255-octet segments.',
    }),
    Object.freeze({
      id: "namecheap" as const,
      name: "Namecheap",
      badge: "Relative Hosts Only",
      summary:
        "Namecheap automatically appends your apex domain to every Host field and accepts raw unquoted TXT strings.",
      rules: Object.freeze([
        "Use bare @ for apex SPF and MX records, and relative labels (mail, hustlemail._domainkey, _dmarc, app) without appending .example.com.",
        "Select Custom MX under Mail Settings, set Host to @, Value to mail.example.com, and Priority to 10.",
        "Paste SPF, 2048-bit DKIM, and DMARC values without surrounding double quotes so Namecheap does not store literal escaped quote characters.",
      ]),
      gotcha:
        "Typing hustlemail._domainkey.example.com into Namecheap's Host box publishes hustlemail._domainkey.example.com.example.com and fails DKIM verification.",
    }),
    Object.freeze({
      id: "vercel" as const,
      name: "Vercel DNS",
      badge: "Apex A/ALIAS · No CNAME",
      summary:
        "Vercel DNS accepts clean apex MX/TXT records alongside A/ALIAS root records without requiring quoted TXT strings.",
      rules: Object.freeze([
        "Use @ (or leave the Name field blank in the Vercel Dashboard) for apex MX and SPF TXT records; use A or ALIAS (never a raw CNAME) at @ per RFC 1034 §3.6.2 and RFC 2181 §10.1.",
        "Point mail strictly to an A/AAAA record (never a CNAME) so MX resolution satisfies RFC 2181 §10.3.",
        "Isolate optional Web Mail custom-host routing on a separate subdomain (app CNAME -> mail.hustlelaunch.com) so it never collides with mail.",
      ]),
      gotcha:
        "Placing a CNAME on mail alongside or instead of an A record violates RFC 2181 §10.3 and causes mail relays to defer or bounce inbound delivery.",
    }),
  ]);

export interface MigrationStepDoc {
  readonly stepNumber: string;
  readonly title: string;
  readonly detail: string;
  readonly commandOrRecord?: string;
}

export const DNS_MIGRATION_INTRO =
  "Move an active custom domain from Google Workspace, Microsoft 365, or Fastmail to HustleMail without dropping inbound mail or breaking outbound authentication." as const;

export const DNS_MIGRATION_STEPS: readonly MigrationStepDoc[] = Object.freeze([
  Object.freeze({
    stepNumber: "01",
    title: "Pre-validate mail.config.ts and mirror every active address",
    detail:
      "Declare every personal, shared, and alias box currently active on Google Workspace, Microsoft 365, or Fastmail—plus a dmarc box or catch-all route so DMARC reports never bounce—then verify the schema locally before changing DNS.",
    commandOrRecord: "bun run config:validate",
  }),
  Object.freeze({
    stepNumber: "02",
    title: "Lower existing MX TTL to 300 seconds 24–48 hours ahead",
    detail:
      "Before touching any mail routing, reduce the TTL on your current MX records from 3600s+ down to 300s (5 minutes). This shrinks the cache overlap window during cutover so external senders switch quickly once you update MX.",
  }),
  Object.freeze({
    stepNumber: "03",
    title: "Publish the unproxied mail A record and verify port-25 TCP",
    detail:
      "Create the mail A record pointing to your persistent port-25 SMTP server IP (DNS only / grey cloud on Cloudflare, never a CNAME) and confirm TCP port 25 responds before pointing MX traffic at it.",
    commandOrRecord: `mail  A  ${DNS_ILLUSTRATIVE_SMTP_IP}  (DNS only · port 25 TCP)`,
  }),
  Object.freeze({
    stepNumber: "04",
    title: "Pre-stage merged SPF, 2048-bit RSA DKIM, and p=none DMARC",
    detail:
      "Merge include:_spf.resend.com into your single existing apex v=spf1 record (RFC 7208 §3.2 forbids two v=spf1 records; stay <=10 DNS lookups per §4.6.4). Publish the 2048-bit RSA DKIM selector shown in Dashboard Settings #dns-dkim (e.g., hm<YYYYMM><hex>._domainkey; hustlemail._domainkey is illustrative) and start DMARC at p=none.",
    commandOrRecord: "v=spf1 include:_spf.resend.com ~all",
  }),
  Object.freeze({
    stepNumber: "05",
    title: "Switch MX priority to persistent port-25 ingress and retire legacy MX",
    detail:
      "Point @ MX (priority 10—lower number means higher priority) to mail.example.com and remove legacy Google Workspace, Microsoft 365, or Fastmail MX records once inbound mail lands in HustleMail. Leftover higher-priority MX entries will continue capturing mail even after HustleMail verifies.",
    commandOrRecord: "@  MX  10  mail.example.com",
  }),
  Object.freeze({
    stepNumber: "06",
    title: "Confirm core DNS + Resend switchover, then tighten DMARC",
    detail: `Layer 1 checks MX, SPF, and 2048-bit DKIM across pending, verifying, verified, and failed states (up to ${DNS_MAX_SCHEDULED_DNS_RETRIES} scheduled retries). Layer 2 syncs Resend custom-domain records (Resend DKIM + send Return-Path MX/SPF in #dns-dkim, up to ${DNS_MAX_SCHEDULED_RESEND_RETRIES} scheduled retries across pending, verified, and failed). Until Resend reaches verified, outbound sends safely use fallback ${DNS_FALLBACK_SENDER_EMAIL} with your custom Reply-To; once verified, send a self-only test email to confirm direct @example.com From delivery, then step DMARC from p=none -> p=quarantine -> p=reject.`,
  }),
]);

export interface TroubleshootingRowDoc {
  readonly id: string;
  readonly symptom: string;
  readonly rootCause: string;
  readonly exactFix: string;
}

export const DNS_TROUBLESHOOTING_MATRIX: readonly TroubleshootingRowDoc[] =
  Object.freeze([
    Object.freeze({
      id: "proxied-mx",
      symptom: "Inbound mail times out or bounces with connection refused on port 25",
      rootCause:
        "Cloudflare orange-cloud HTTP proxy is enabled on the mail A/AAAA record, or inbound SMTP was pointed at a serverless HTTP endpoint instead of a persistent TCP port-25 host.",
      exactFix:
        "Switch the mail A/AAAA record to DNS only (grey cloud) and verify TCP port 25 reachability to your managed or persistent Fly.io / VPS / Docker SMTP host.",
    }),
    Object.freeze({
      id: "spf-permerror",
      symptom: "SPF check fails or receivers report SPF PermError",
      rootCause:
        "Missing include:_spf.resend.com, two separate v=spf1 TXT records on @ (violates RFC 7208 §3.2), or nested includes exceeding the 10-DNS-lookup limit (RFC 7208 §4.6.4).",
      exactFix:
        "Combine all authorized senders into one apex TXT record containing include:_spf.resend.com and retire unused legacy includes after migration.",
    }),
    Object.freeze({
      id: "dkim-truncated",
      symptom: "DKIM verification stays pending/failed or DNS provider rejects key",
      rootCause:
        "A 2048-bit RSA DKIM TXT record (~410 octets) exceeded RFC 1035 §3.3.14's 255-octet string limit without quoted splitting, or two TXT records were published on the same selector (violating RFC 6376 §3.6.2.2).",
      exactFix:
        "Use 255-Char Quoted Split for Route 53/BIND (\"chunk1\" \"chunk2\"), keep exactly one TXT value per selector, and use a fresh selector during key rotation.",
    }),
    Object.freeze({
      id: "strict-dmarc-early",
      symptom: "Direct custom-domain outbound mail bounces or lands in spam right after cutover",
      rootCause:
        "Strict DMARC p=reject was published before both HustleMail 2048-bit DKIM and Resend custom-domain DKIM / Return-Path alignment verified.",
      exactFix:
        "Set _dmarc to v=DMARC1; p=none; rua=mailto:dmarc@example.com during cutover, confirm custom-domain test-email delivery, then step to p=quarantine and p=reject.",
    }),
    Object.freeze({
      id: "stuck-fallback",
      symptom: `Compose still sends from ${DNS_FALLBACK_SENDER_EMAIL} instead of @example.com`,
      rootCause:
        `Layer 1 core MX/SPF/DKIM passed, but Layer 2 Resend custom-domain status is still unsynced, pending, or failed (or exhausted ${DNS_MAX_SCHEDULED_RESEND_RETRIES} scheduled retries).`,
      exactFix:
        "Open Dashboard Settings #dns-dkim, publish the Resend-issued DKIM and send Return-Path MX/SPF records, trigger a manual re-check, and run a self-only test email once Resend shows verified.",
    }),
    Object.freeze({
      id: "cname-or-host-dup",
      symptom: "MX lookup fails or DKIM host cannot be resolved by external resolvers",
      rootCause:
        "A CNAME was placed on mail alongside/instead of an A record (RFC 2181 §10.3), or the apex domain was duplicated in a relative Host field (e.g., hustlemail._domainkey.example.com.example.com on Namecheap).",
      exactFix:
        "Keep mail strictly as an A/AAAA record, move optional Web Mail CNAME to app, and strip the trailing .example.com suffix on providers using relative Host inputs.",
    }),
  ]);

/**
 * Visible FAQs on `/docs/dns#faq` — 1:1 parity with `FAQPage` JSON-LD.
 * Strictly provider-neutral (zero third-party mail suite names) so JSON-LD stays
 * cleanly compliant with global public metadata scans.
 */
export const DNS_DOCS_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "Why does Cloudflare break inbound SMTP when the mail A record is orange-clouded?",
    answer:
      "Cloudflare's orange-cloud proxy only proxies HTTP and HTTPS web traffic—not TCP port 25 SMTP. Set the mail A/AAAA record targeted by your MX record strictly to DNS only (grey cloud) so sending mail servers connect directly to your persistent port-25 SMTP ingress.",
  }),
  Object.freeze({
    question:
      "How do I split a 2048-bit RSA DKIM TXT record for AWS Route 53's 255-character limit?",
    answer:
      'Per RFC 1035 §3.3.14, each DNS TXT character-string is capped at 255 octets. Because a 2048-bit RSA DKIM value is ~410 octets, Route 53 and BIND require splitting it into adjacent double-quoted strings separated by a space (for example, "v=DKIM1; k=rsa; p=..." "..."). Use the interactive 255-Char Quoted Split formatter above to inspect the exact syntax, then copy your live selector from Dashboard Settings #dns-dkim.',
  }),
  Object.freeze({
    question: `Why is my verified domain still sending from ${DNS_FALLBACK_SENDER_EMAIL}?`,
    answer: `HustleMail uses a two-layer outbound gate. Once Layer 1 core DNS (MX, SPF, and 2048-bit DKIM) verifies, outbound sends safely use fallback ${DNS_FALLBACK_SENDER_EMAIL} (with your custom Reply-To) while Layer 2 Resend custom-domain verification is unsynced, pending, or failed. Publish the Resend DKIM and send Return-Path records in Dashboard Settings #dns-dkim (up to ${DNS_MAX_SCHEDULED_RESEND_RETRIES} scheduled retries or manual re-check) to unlock direct @example.com From sending.`,
  }),
  Object.freeze({
    question:
      "How do I avoid SPF PermError or hitting the 10-DNS-lookup limit during cutover?",
    answer:
      "RFC 7208 §3.2 allows only one v=spf1 TXT record at your domain apex, and §4.6.4 limits recursive SPF evaluation to 10 DNS lookups. During migration, merge include:_spf.resend.com into your existing apex v=spf1 record instead of creating a second TXT record, and remove retired legacy includes after cutover completes.",
  }),
  Object.freeze({
    question:
      "Does the interactive DNS & DKIM formatter send my domain or keys over the network?",
    answer:
      "No. The formatter runs 100% client-side in your browser with zero network requests, zero cookies or browser storage, zero free-text inputs, and strictly RFC 2606 illustrative domains (example.com, acme-studio.example, example.org) with a synthetic non-secret DKIM placeholder.",
  }),
]);
