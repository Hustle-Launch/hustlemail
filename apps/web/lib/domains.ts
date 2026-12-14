/**
 * Client-safe domain and mailbox validation, DNS selector validation,
 * status presentation metadata, UTC rollup window helper, and safe Convex error allowlist.
 * Single source of truth inside `apps/web` (shared with `/api/dns/[domain]`).
 */

/**
 * Cap public domain length at 220 chars so `${selector}._domainkey.${domain}`
 * fits inside RFC 1035's 253-character FQDN limit even with 21-char generated selectors.
 */
export const MAX_PUBLIC_DOMAIN_LEN = 220;
export const MAX_DNS_FQDN_LEN = 253;

export const RESERVED_TLDS = new Set([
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

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MAILBOX_LOCAL_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const DNS_SELECTOR_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type DomainStatus = "pending" | "verifying" | "active" | "suspended";

export function normalizeDomainInput(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidPublicDomain(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const domain = raw.trim().toLowerCase();
  if (!domain || domain.length > MAX_PUBLIC_DOMAIN_LEN) return false;
  if (CONTROL_CHAR_RE.test(domain) || /\s/.test(domain)) return false;
  if (IPV4_RE.test(domain) || domain.includes(":")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld) || RESERVED_TLDS.has(tld)) return false;

  return labels.every((label) => DOMAIN_LABEL_RE.test(label));
}

export function validateDomainInput(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = normalizeDomainInput(raw);
  if (!normalized) {
    return { valid: false, normalized, error: "Enter a domain name." };
  }
  if (normalized.includes("://") || normalized.includes("/")) {
    return {
      valid: false,
      normalized,
      error: "Enter only the domain name without http:// or paths (e.g. mycompany.com).",
    };
  }
  if (normalized.length > MAX_PUBLIC_DOMAIN_LEN) {
    return {
      valid: false,
      normalized,
      error: `Domain name must be ${MAX_PUBLIC_DOMAIN_LEN} characters or fewer.`,
    };
  }
  if (!isValidPublicDomain(normalized)) {
    return {
      valid: false,
      normalized,
      error: "Enter a valid public domain name (e.g. mycompany.com).",
    };
  }
  return { valid: true, normalized, error: null };
}

export function normalizeMailboxInput(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateMailboxName(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = normalizeMailboxInput(raw);
  if (!normalized) {
    return { valid: false, normalized, error: "Enter a mailbox name." };
  }
  if (normalized.includes("@")) {
    return {
      valid: false,
      normalized,
      error: "Enter only the name before @ (e.g. support).",
    };
  }
  if (normalized.includes("..")) {
    return {
      valid: false,
      normalized,
      error: "Mailbox name cannot contain consecutive dots.",
    };
  }
  if (!MAILBOX_LOCAL_RE.test(normalized)) {
    return {
      valid: false,
      normalized,
      error:
        "Use 1-64 lowercase letters, numbers, dots, hyphens, or underscores starting and ending with a letter or number.",
    };
  }
  return { valid: true, normalized, error: null };
}

/**
 * Validates optional `?selector=` query parameter against RFC 1035 label and 253-char FQDN rules.
 * Defaults to `"hustlemail"` ONLY when `raw === null` (parameter omitted).
 */
export function validateDnsSelector(
  raw: string | null,
  domain: string
): { valid: boolean; selector: string; error: string | null } {
  const normalizedDomain = domain.trim().toLowerCase();
  if (raw === null) {
    const defaultSelector = "hustlemail";
    const fqdn = `${defaultSelector}._domainkey.${normalizedDomain}`;
    if (fqdn.length > MAX_DNS_FQDN_LEN) {
      return {
        valid: false,
        selector: defaultSelector,
        error: "DKIM hostname exceeds 253-character DNS limit.",
      };
    }
    return { valid: true, selector: defaultSelector, error: null };
  }

  const selector = raw.trim().toLowerCase();
  if (
    !selector ||
    CONTROL_CHAR_RE.test(selector) ||
    !DNS_SELECTOR_RE.test(selector)
  ) {
    return {
      valid: false,
      selector,
      error: "Invalid DKIM selector.",
    };
  }

  const fqdn = `${selector}._domainkey.${normalizedDomain}`;
  if (fqdn.length > MAX_DNS_FQDN_LEN) {
    return {
      valid: false,
      selector,
      error: "DKIM hostname exceeds 253-character DNS limit.",
    };
  }

  return { valid: true, selector, error: null };
}

/**
 * Returns a quantized UTC "YYYY-MM-DD" day string 6 days prior to `nowMs`
 * so Convex reactive 7-day rollup queries stay stable across renders.
 */
export function getWeeklySinceDayUtc(nowMs: number = Date.now()): string {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const startMs = safeNow - 6 * 86_400_000;
  const d = new Date(startMs);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  )
    .toISOString()
    .slice(0, 10);
}

export function getDomainStatusMeta(status: string): {
  label: string;
  tone: "emerald" | "amber" | "indigo" | "red";
} {
  switch (status) {
    case "active":
      return { label: "Active", tone: "emerald" };
    case "verifying":
      return { label: "Verifying DNS", tone: "indigo" };
    case "pending":
      return { label: "Pending DNS", tone: "amber" };
    case "suspended":
      return { label: "Suspended", tone: "red" };
    default:
      return { label: "Error", tone: "red" };
  }
}

export interface DesiredMailbox {
  name: string;
  type: "personal" | "shared" | "alias";
}

/**
 * Computes which desired mailboxes still need to be created, skipping any
 * already persisted on the domain so retries after partial failure are idempotent.
 */
export function getPendingMailboxesToCreate(
  desired: readonly DesiredMailbox[],
  alreadyCreatedNames: ReadonlySet<string>
): DesiredMailbox[] {
  const seen = new Set<string>(
    Array.from(alreadyCreatedNames, (n) => n.trim().toLowerCase())
  );
  const pending: DesiredMailbox[] = [];
  for (const mb of desired) {
    const key = mb.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    pending.push({ name: key, type: mb.type });
  }
  return pending;
}

export function isAlreadyExistsError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /already exists/i.test(msg);
}

/**
 * Strict allowlist mapper for Convex errors so raw stack traces, Convex request IDs,
 * and internal validator details never leak into user-facing UI alerts.
 */
export function formatConvexError(
  err: unknown,
  fallback: string = "Something went wrong. Please try again."
): string {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!raw) return fallback;

  if (/You have already added ([a-z0-9.-]+)/i.test(raw)) {
    const match = raw.match(/You have already added ([a-z0-9.-]+)/i);
    return `You have already added ${match?.[1] ?? "this domain"}. Open it from your dashboard to finish DNS setup.`;
  }
  if (/Domain [a-z0-9.-]+ is already registered|Domain .+ already exists/i.test(raw)) {
    return "This domain is already registered on HustleMail.";
  }
  if (/Domain limit reached/i.test(raw)) {
    return "You have reached the maximum number of domains for this account.";
  }
  if (/Invalid domain name/i.test(raw)) {
    return "Enter a valid public domain name (e.g. mycompany.com).";
  }
  if (/Mailbox limit reached/i.test(raw)) {
    return "You have reached the maximum number of mailboxes for this domain.";
  }
  if (/Mailbox .+ already exists/i.test(raw)) {
    return "That mailbox already exists on this domain.";
  }
  if (/Invalid mailbox name/i.test(raw)) {
    return "Invalid mailbox name. Use letters, numbers, dots, hyphens, or underscores.";
  }
  if (/Domain is suspended/i.test(raw)) {
    return "This domain is suspended and cannot be verified right now.";
  }
  if (/Unauthorized: Must be logged in/i.test(raw)) {
    return "Your session is not authenticated with the backend. Please refresh or sign in again.";
  }
  if (/Unauthorized: Domain not found or access denied/i.test(raw)) {
    return "Domain not found or you do not have access.";
  }
  if (/Unauthorized/i.test(raw)) {
    return "You do not have permission to perform this action.";
  }

  return fallback;
}
