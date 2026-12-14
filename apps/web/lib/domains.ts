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
const STRICT_EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export const MAX_DISPLAY_NAME_LEN = 100;
export const MAX_FORWARD_RECIPIENTS = 10;
export const MAX_EMAIL_LEN = 254;
export const MAX_ATTACHMENT_SIZE_MB = 50;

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
 * RFC-safe email address validator (rejects header delimiters, control chars,
 * leading/trailing/consecutive dots, and >254-char addresses).
 */
export function validateEmailAddress(raw: string): {
  valid: boolean;
  normalized: string;
  error: string | null;
} {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!normalized) {
    return { valid: false, normalized, error: "Enter an email address." };
  }
  if (
    normalized.length > MAX_EMAIL_LEN ||
    CONTROL_CHAR_RE.test(normalized) ||
    !STRICT_EMAIL_RE.test(normalized)
  ) {
    return {
      valid: false,
      normalized,
      error: "Enter a valid email address (e.g. alex@company.com).",
    };
  }
  const atIdx = normalized.indexOf("@");
  const local = atIdx > 0 ? normalized.slice(0, atIdx) : "";
  if (
    !local ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..")
  ) {
    return {
      valid: false,
      normalized,
      error: "Enter a valid email address (e.g. alex@company.com).",
    };
  }
  return { valid: true, normalized, error: null };
}

export function validateDisplayName(raw: string): {
  valid: boolean;
  normalized: string | undefined;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: undefined, error: null };
  }
  if (trimmed.length > MAX_DISPLAY_NAME_LEN || CONTROL_CHAR_RE.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: `Display name must be ${MAX_DISPLAY_NAME_LEN} characters or fewer without control characters.`,
    };
  }
  return { valid: true, normalized: trimmed, error: null };
}

/**
 * Parses comma- or newline-separated forwarding addresses, deduplicates them,
 * validates RFC-safe format, caps at 10 recipients, and optionally blocks self-forwarding.
 */
export function parseForwardToInput(
  raw: string,
  options?: { required?: boolean; selfAddress?: string }
): {
  valid: boolean;
  addresses: string[];
  error: string | null;
} {
  const parts = raw
    .split(/[\n,]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length === 0) {
    if (options?.required) {
      return {
        valid: false,
        addresses: [],
        error: "Enter at least one forwarding email address.",
      };
    }
    return { valid: true, addresses: [], error: null };
  }

  if (parts.length > MAX_FORWARD_RECIPIENTS) {
    return {
      valid: false,
      addresses: [],
      error: `Enter at most ${MAX_FORWARD_RECIPIENTS} forwarding addresses.`,
    };
  }

  const selfNormalized = options?.selfAddress?.trim().toLowerCase();
  const seen = new Set<string>();
  const addresses: string[] = [];

  for (const part of parts) {
    const check = validateEmailAddress(part);
    if (!check.valid) {
      return {
        valid: false,
        addresses: [],
        error: `Invalid forwarding address: "${part}".`,
      };
    }
    if (selfNormalized && check.normalized === selfNormalized) {
      return {
        valid: false,
        addresses: [],
        error: "A mailbox cannot forward to itself.",
      };
    }
    if (!seen.has(check.normalized)) {
      seen.add(check.normalized);
      addresses.push(check.normalized);
    }
  }

  return { valid: true, addresses, error: null };
}

export function validateDomainSettingsConfig(input: {
  spamThresholdText: string;
  largeFileStrategy: "store" | "bounce" | "byo";
  maxAttachmentSizeMbText: string;
  catchAllMailbox: string;
}): {
  valid: boolean;
  error: string | null;
  value?: {
    spamThreshold: number;
    largeFileStrategy: "store" | "bounce" | "byo";
    maxAttachmentSize: number;
    catchAllMailbox: string;
  };
} {
  const spamTrimmed = input.spamThresholdText.trim();
  const spamThreshold = Number(spamTrimmed);
  if (
    !spamTrimmed ||
    !Number.isFinite(spamThreshold) ||
    spamThreshold < 0 ||
    spamThreshold > 1
  ) {
    return {
      valid: false,
      error: "Spam threshold must be a number between 0 and 1 (e.g. 0.7).",
    };
  }

  const mbTrimmed = input.maxAttachmentSizeMbText.trim();
  const maxMb = Number(mbTrimmed);
  if (
    !mbTrimmed ||
    !Number.isFinite(maxMb) ||
    maxMb < 1 ||
    maxMb > MAX_ATTACHMENT_SIZE_MB
  ) {
    return {
      valid: false,
      error: `Max attachment size must be between 1 and ${MAX_ATTACHMENT_SIZE_MB} MB.`,
    };
  }

  const maxAttachmentSize = Math.min(
    MAX_ATTACHMENT_SIZE_MB * 1024 * 1024,
    Math.max(1, Math.floor(maxMb * 1024 * 1024))
  );

  const catchAllTrimmed = input.catchAllMailbox.trim().toLowerCase();
  if (catchAllTrimmed) {
    const mbCheck = validateMailboxName(catchAllTrimmed);
    if (!mbCheck.valid) {
      return {
        valid: false,
        error: "Catch-all mailbox name is invalid.",
      };
    }
  }

  return {
    valid: true,
    error: null,
    value: {
      spamThreshold: Math.round(spamThreshold * 100) / 100,
      largeFileStrategy: input.largeFileStrategy,
      maxAttachmentSize,
      catchAllMailbox: catchAllTrimmed,
    },
  };
}

/**
 * Strictly resolves `?domainId=` against the user's owned domains list.
 * Flags `wasInvalidRequest` when a non-empty URL parameter did not match any owned domain
 * so subpages can fall back to the first owned domain with a non-fatal notice.
 */
export function resolveSelectedDomainId<T extends { _id: string }>(
  domains: readonly T[],
  requestedDomainId: string | null | undefined
): { selectedId: string | null; wasInvalidRequest: boolean } {
  if (domains.length === 0) {
    return {
      selectedId: null,
      wasInvalidRequest: Boolean(requestedDomainId?.trim()),
    };
  }
  const trimmed = requestedDomainId?.trim() || "";
  if (trimmed) {
    const match = domains.find((d) => d._id === trimmed);
    if (match) {
      return { selectedId: match._id, wasInvalidRequest: false };
    }
    return { selectedId: domains[0]._id, wasInvalidRequest: true };
  }
  return { selectedId: domains[0]._id, wasInvalidRequest: false };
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
  if (/Mailbox member limit reached/i.test(raw)) {
    return "This mailbox has reached the maximum number of members.";
  }
  if (/Mailbox .+ already exists/i.test(raw)) {
    return "That mailbox already exists on this domain.";
  }
  if (/Invalid mailbox name/i.test(raw)) {
    return "Invalid mailbox name. Use letters, numbers, dots, hyphens, or underscores.";
  }
  if (/Invalid display name/i.test(raw)) {
    return `Display name must be ${MAX_DISPLAY_NAME_LEN} characters or fewer.`;
  }
  if (/Alias mailboxes require at least one forwarding/i.test(raw)) {
    return "Alias mailboxes require at least one forwarding email address.";
  }
  if (/Mailbox cannot forward to itself/i.test(raw)) {
    return "A mailbox cannot forward to itself.";
  }
  if (/Too many forwarding addresses/i.test(raw)) {
    return `You can add at most ${MAX_FORWARD_RECIPIENTS} forwarding addresses.`;
  }
  if (/Invalid forwarding email address/i.test(raw)) {
    return "One or more forwarding email addresses are invalid.";
  }
  if (/Valid email address required/i.test(raw)) {
    return "Enter a valid email address.";
  }
  if (/You already own this domain/i.test(raw)) {
    return "You already own this domain and have full owner access.";
  }
  if (/Invitation limit reached/i.test(raw)) {
    return "This domain has reached the maximum number of pending invitations.";
  }
  if (/Invitation is no longer pending/i.test(raw)) {
    return "This invitation was already accepted or cancelled.";
  }
  if (/Invitation target mailbox no longer exists/i.test(raw)) {
    return "This invitation is no longer valid because the mailbox was removed.";
  }
  if (/Cannot remove the domain owner/i.test(raw)) {
    return "The domain owner cannot be removed.";
  }
  if (/Cannot change the domain owner's role/i.test(raw)) {
    return "The domain owner's role cannot be changed.";
  }
  if (/Invalid spam threshold/i.test(raw)) {
    return "Spam threshold must be between 0 and 1.";
  }
  if (/Invalid max attachment size/i.test(raw)) {
    return `Max attachment size must be between 1 and ${MAX_ATTACHMENT_SIZE_MB} MB.`;
  }
  if (/Invalid catch-all mailbox/i.test(raw)) {
    return "Invalid catch-all mailbox name.";
  }
  if (/Domain is suspended/i.test(raw)) {
    return "This domain is suspended and cannot be verified right now.";
  }
  if (/Unauthorized: Must be logged in/i.test(raw)) {
    return "Your session is not authenticated with the backend. Please refresh or sign in again.";
  }
  if (/Unauthorized: Verified email claim required/i.test(raw)) {
    return "A verified email address on your account is required for this action.";
  }
  if (/Unauthorized: Invitation not found or access denied/i.test(raw)) {
    return "This invitation could not be found or is no longer available.";
  }
  if (/Unauthorized: Mailbox not found or access denied/i.test(raw)) {
    return "Mailbox not found or you do not have access.";
  }
  if (/Unauthorized: Domain not found or access denied/i.test(raw)) {
    return "Domain not found or you do not have access.";
  }
  if (/Unauthorized: Message not found or access denied|Message not found/i.test(raw)) {
    return "Message not found or you do not have access.";
  }
  if (/Message must be in trash to delete permanently/i.test(raw)) {
    return "Move this message to Trash before deleting it permanently.";
  }
  if (/Alias mailboxes cannot send email/i.test(raw)) {
    return "Forwarding alias mailboxes cannot send email. Select a personal or shared mailbox.";
  }
  if (/Domain must be active and verified before sending/i.test(raw)) {
    return "Verify your domain DNS records before sending email from this mailbox.";
  }
  if (/Sent messages cannot be archived/i.test(raw)) {
    return "Sent messages cannot be archived.";
  }
  if (/Sent messages cannot be marked as spam/i.test(raw)) {
    return "Sent messages cannot be marked as spam.";
  }
  if (/Restore message from Trash/i.test(raw)) {
    return "Restore this message from Trash before performing that action.";
  }
  if (/Mark message as not spam before archiving/i.test(raw)) {
    return "Mark this message as not spam before archiving it.";
  }
  if (/Delivery receipt expired/i.test(raw)) {
    return "The send receipt expired after 10 minutes. Your email was already delivered, but saving a Sent copy is no longer possible.";
  }
  if (/Delivery receipt/i.test(raw)) {
    return "Could not verify the outbound delivery receipt. Please contact support if this persists.";
  }
  if (/Too many pending attachments/i.test(raw)) {
    return "Too many pending attachments in this mailbox. Remove unused attachments or send your draft first.";
  }
  if (/Alias mailboxes cannot upload attachments/i.test(raw)) {
    return "Forwarding alias mailboxes cannot upload attachments.";
  }
  if (/Domain must be active and verified before uploading attachments/i.test(raw)) {
    return "Verify your domain DNS records before uploading attachments.";
  }
  if (/Attachment storage identifier is already registered/i.test(raw)) {
    return "That uploaded file was already attached. Please select the file again.";
  }
  if (/Uploaded attachment not found in storage/i.test(raw)) {
    return "The uploaded file could not be found. Please re-attach it and try again.";
  }
  if (/Upload session expired/i.test(raw)) {
    return "Your attachment upload expired. Please re-attach the file and try again.";
  }
  if (/Empty attachments are not allowed/i.test(raw)) {
    return "Empty (0-byte) files cannot be attached.";
  }
  if (/Attachment exceeds [0-9.]+ MB per-file limit/i.test(raw)) {
    const match = raw.match(/Attachment exceeds ([0-9.]+) MB per-file limit/i);
    return `Attachment exceeds the ${match?.[1] ?? "5"} MB per-file limit.`;
  }
  if (/Total attachment size exceeds 10 MB limit/i.test(raw)) {
    return "Total attachment size cannot exceed 10 MB.";
  }
  if (/File type \.[a-z0-9]+ is not allowed/i.test(raw)) {
    const match = raw.match(/File type (\.[a-z0-9]+) is not allowed/i);
    return `File type ${match?.[1] ?? ""} is not allowed for security reasons.`;
  }
  if (/Attachment content type .+ is not allowed|Unsupported attachment file type/i.test(raw)) {
    return "That attachment file type is not supported.";
  }
  if (/Invalid attachment filename/i.test(raw)) {
    return "Attachment filename contains unsupported characters.";
  }
  if (/Unauthorized: Pending attachment not found or access denied/i.test(raw)) {
    return "That pending attachment could not be found or was already removed.";
  }
  if (/Unauthorized: Invalid or already-attached file reference/i.test(raw)) {
    return "One or more attachments are no longer valid. Please re-attach and try again.";
  }
  if (/Unauthorized: Suppression not found or access denied/i.test(raw)) {
    return "This suppression entry was not found or you do not have access.";
  }
  if (/Unauthorized: Member access required/i.test(raw)) {
    return "This mailbox is read-only for your account.";
  }
  if (/Unauthorized: Owner access required/i.test(raw)) {
    return "Owner permissions are required for this action.";
  }
  if (/Unauthorized: No access to this mailbox/i.test(raw)) {
    return "You do not have access to this mailbox.";
  }
  if (/Unauthorized: Use mailbox invitations/i.test(raw)) {
    return "Only existing domain members can be granted mailbox access directly. Invite external users first.";
  }
  if (/Unauthorized/i.test(raw)) {
    return "You do not have permission to perform this action.";
  }

  return fallback;
}
