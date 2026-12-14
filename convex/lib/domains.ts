/**
 * Pure, testable domain handlers, RFC 1035 public domain validation,
 * shared bounded owner-domain enrichment, RFC-compliant DNS record builders,
 * and atomic CAS handlers for per-domain DKIM keygen, DNS verification, and key rotation.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import type { FunctionReference } from "convex/server";
import { requireDomainOwnership, requireIdentity } from "./auth";
import {
  DNS_VERIFY_LEASE_MS,
  FIRST_AUTO_CHECK_DELAY_MS,
  KEYGEN_RETRY_COOLDOWN_MS,
  MANUAL_VERIFY_COOLDOWN_MS,
  MAX_DNS_CHECK_VALUE_BYTES,
  MAX_DNS_ERROR_BYTES,
  MAX_SCHEDULED_DNS_RETRIES,
  MAX_SCHEDULED_VERIFY_BATCH,
  ROTATION_PREPARE_COOLDOWN_MS,
  STALE_KEYGEN_MS,
  createGenerationNonce,
  createVerifyLockId,
  formatDkimTxtValue,
  formatZoneFileTxtValue,
  getNextDnsRetryDelayMs,
  isDomainDkimVerified,
  isValidDkimFqdn,
  isValidDkimPublicKey,
  isValidDkimSelector,
  normalizeDkimSelector,
  sanitizeDnsText,
  splitDnsTxtChunks,
  type DkimStatus,
  type DnsVerificationState,
  type DomainStatus,
} from "./dkim_shared";
import {
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  getRecentUtcDayRange,
  toSafeDomain,
} from "./limits";
import { readDomainWeeklyTotal } from "./stats";

/**
 * Cap domain length at 220 chars so `${selector}._domainkey.${domain}` stays
 * strictly within RFC 1035's 253-character FQDN limit even with 21-char selectors.
 */
export const MAX_DOMAIN_NAME_LEN = 220;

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

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MAILBOX_LOCAL_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

export interface PersistedDnsCheck {
  type: string;
  host: string;
  expectedValue: string;
  actualValue?: string;
  status: "pass" | "fail" | "pending";
}

export function isValidPublicDomainName(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const domain = raw.trim().toLowerCase();
  if (!domain || domain.length > MAX_DOMAIN_NAME_LEN) return false;
  if (CONTROL_CHAR_RE.test(domain) || /\s/.test(domain)) return false;
  if (IPV4_RE.test(domain) || domain.includes(":")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld) || RESERVED_TLDS.has(tld)) return false;

  return labels.every((label) => DOMAIN_LABEL_RE.test(label));
}

export function normalizeAndValidateDomainName(raw: string): string {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!isValidPublicDomainName(normalized)) {
    throw new Error(
      "Invalid domain name: enter a valid public domain such as example.com"
    );
  }
  return normalized;
}

export function buildDomainDnsRecords(
  domain: Pick<
    Doc<"domains">,
    | "name"
    | "dkimSelector"
    | "dkimPublicKey"
    | "dkimStatus"
    | "pendingDkimSelector"
    | "pendingDkimPublicKey"
    | "spfRecord"
    | "dmarcRecord"
  >
) {
  const hasValidKey =
    isValidDkimSelector(domain.dkimSelector) &&
    isValidDkimPublicKey(domain.dkimPublicKey);

  const effectiveDkimStatus: DkimStatus =
    domain.dkimStatus === "generating"
      ? "generating"
      : domain.dkimStatus === "failed" && !hasValidKey
        ? "failed"
        : hasValidKey
          ? domain.dkimStatus === "verified"
            ? "verified"
            : domain.dkimStatus === "failed"
              ? "failed"
              : "pending"
          : "failed";

  const dkimValue = hasValidKey ? formatDkimTxtValue(domain.dkimPublicKey) : "";
  const dkimHost = hasValidKey ? `${domain.dkimSelector}._domainkey` : "";
  const dkimSplitValue = hasValidKey ? formatZoneFileTxtValue(dkimValue) : "";
  const dkimChunks = hasValidKey ? splitDnsTxtChunks(dkimValue) : [];

  const hasPendingRotation =
    isValidDkimSelector(domain.pendingDkimSelector) &&
    isValidDkimPublicKey(domain.pendingDkimPublicKey);
  const rotationValue = hasPendingRotation
    ? formatDkimTxtValue(domain.pendingDkimPublicKey!)
    : "";

  return {
    mx: {
      type: "MX" as const,
      host: "@",
      value: `mail.${domain.name}`,
      priority: 10,
      description: "Routes incoming email to HustleMail",
    },
    spf: {
      type: "TXT" as const,
      host: "@",
      value: domain.spfRecord,
      description: "Authorizes HustleMail to send email for your domain",
    },
    dkim: {
      type: "TXT" as const,
      host: dkimHost,
      value: dkimValue,
      splitValue: dkimSplitValue,
      chunks: dkimChunks,
      dkimStatus: effectiveDkimStatus,
      pendingProvisioning: !hasValidKey,
      description:
        effectiveDkimStatus === "generating"
          ? "Generating your 2048-bit RSA DKIM signing key…"
          : !hasValidKey
            ? "DKIM signing key generation needs attention — retry key generation to view your TXT record"
            : "2048-bit RSA DKIM public key (required before sending email)",
    },
    ...(hasPendingRotation
      ? {
          dkimRotation: {
            type: "TXT" as const,
            host: `${domain.pendingDkimSelector}._domainkey`,
            value: rotationValue,
            splitValue: formatZoneFileTxtValue(rotationValue),
            chunks: splitDnsTxtChunks(rotationValue),
            selector: domain.pendingDkimSelector!,
            description:
              "Staged 2048-bit RSA DKIM rotation key — publish alongside your current DKIM record before activating",
          },
        }
      : {}),
    dmarc: {
      type: "TXT" as const,
      host: "_dmarc",
      value: domain.dmarcRecord,
      description: "DMARC policy for email authentication (recommended)",
    },
    webmail: {
      type: "CNAME" as const,
      host: "app",
      value: "mail.hustlelaunch.com",
      description: `Optional custom webmail address at app.${domain.name}`,
    },
  };
}

/**
 * Shared bounded owner-domain enrichment used by both `domains:list` and `queries:listDomains`.
 * Never uses `.collect()`, strips `dkimPrivateKey` & internal tokens, and reads O(7) weekly rollups.
 */
export async function enrichOwnedDomains(
  ctx: QueryCtx,
  ownerId: string,
  sinceDay?: string
) {
  const { startDay, endDay } = getRecentUtcDayRange(sinceDay);

  const domains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .order("desc")
    .take(MAX_DOMAINS);

  return await Promise.all(
    domains.map(async (domain) => {
      const [mailboxes, messagesThisWeek] = await Promise.all([
        ctx.db
          .query("mailboxes")
          .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
          .take(MAX_MAILBOXES_PER_DOMAIN),
        readDomainWeeklyTotal(ctx, domain._id, startDay, endDay),
      ]);

      return {
        ...toSafeDomain(domain),
        mailboxCount: mailboxes.length,
        messagesThisWeek,
      };
    })
  );
}

export async function listDomainsByOwnerHandler(
  ctx: QueryCtx,
  args: { ownerId?: string; sinceDay?: string }
) {
  const identity = await requireIdentity(ctx);
  if (args.ownerId && args.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Cannot list domains for another user");
  }

  return await enrichOwnedDomains(ctx, identity.subject, args.sinceDay);
}

/**
 * Lightweight bounded domain selector query (`<= MAX_DOMAINS` reads only).
 */
export async function listBasicDomainsByOwnerHandler(ctx: QueryCtx) {
  const identity = await requireIdentity(ctx);

  const domains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
    .order("desc")
    .take(MAX_DOMAINS);

  return domains.map(toSafeDomain);
}

export async function getOwnedDomainHandler(
  ctx: QueryCtx,
  args: { id: Id<"domains"> }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);
  return toSafeDomain(domain);
}

/**
 * Non-throwing setup-state query for `?domainId=` deep links.
 * Returns `null` if unauthenticated, malformed, missing, or unowned.
 */
export async function getDomainSetupStateHandler(
  ctx: QueryCtx,
  args: { id: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const trimmed = args.id.trim();
  if (!trimmed) return null;

  const normalizedId = ctx.db.normalizeId("domains", trimmed);
  if (!normalizedId) return null;

  const domain = await ctx.db.get(normalizedId);
  if (!domain || domain.ownerId !== identity.subject) {
    return null;
  }

  const mailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
    .take(MAX_MAILBOXES_PER_DOMAIN);

  return {
    domain: toSafeDomain(domain),
    dnsRecords: buildDomainDnsRecords(domain),
    mailboxes,
  };
}

export async function createDomainHandler(
  ctx: MutationCtx,
  args: { name: string; ownerId?: string },
  generateKeysRef?: FunctionReference<
    "action",
    "internal",
    { domainId: Id<"domains">; nonce: string; attempt?: number }
  >,
  nowMs: number = Date.now()
) {
  const identity = await requireIdentity(ctx);
  if (args.ownerId && args.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Cannot create domain for another user");
  }

  const normalizedName = normalizeAndValidateDomainName(args.name);

  const ownedDomains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
    .take(MAX_DOMAINS);

  if (ownedDomains.length >= MAX_DOMAINS) {
    throw new Error(
      `Domain limit reached (max ${MAX_DOMAINS} domains per account)`
    );
  }

  const existing = await ctx.db
    .query("domains")
    .withIndex("by_name", (q) => q.eq("name", normalizedName))
    .first();

  if (existing) {
    if (existing.ownerId === identity.subject) {
      throw new Error(`You have already added ${normalizedName}`);
    }
    throw new Error(`Domain ${normalizedName} is already registered`);
  }

  const generationNonce = createGenerationNonce(nowMs);

  // Never store private key material on `domains`; real 2048-bit RSA keypair is
  // generated immediately in Node.js (`dkimActions:generateAndStoreDKIMKeys`) and
  // encrypted into `domainDkimKeys`. `dnsNextCheckAt` stays undefined until keygen finishes
  // so scheduled DNS verification never races key generation or burns retries early.
  const domainId = await ctx.db.insert("domains", {
    name: normalizedName,
    ownerId: identity.subject,
    status: "pending",
    dkimSelector: "",
    dkimPublicKey: "",
    dkimStatus: "generating",
    dkimGenerationStartedAt: nowMs,
    dkimGenerationNonce: generationNonce,
    dnsVerificationState: "pending",
    dnsVerificationAttempts: 0,
    spfRecord: "v=spf1 include:_spf.resend.com ~all",
    dmarcRecord: `v=DMARC1; p=none; rua=mailto:dmarc@${normalizedName}`,
    config: {
      spamThreshold: 0.7,
      largeFileStrategy: "bounce",
      maxAttachmentSize: 10 * 1024 * 1024,
      catchAllMailbox: undefined,
    },
    createdAt: nowMs,
  });

  if (generateKeysRef) {
    await ctx.scheduler.runAfter(0, generateKeysRef, {
      domainId,
      nonce: generationNonce,
      attempt: 0,
    });
  }

  return domainId;
}

export async function updateDomainConfigHandler(
  ctx: MutationCtx,
  args: {
    id: Id<"domains">;
    config: {
      spamThreshold?: number;
      largeFileStrategy?: "store" | "bounce" | "byo";
      maxAttachmentSize?: number;
      catchAllMailbox?: string;
    };
  }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);

  const nextConfig = { ...domain.config };

  if (args.config.spamThreshold !== undefined) {
    if (
      !Number.isFinite(args.config.spamThreshold) ||
      args.config.spamThreshold < 0 ||
      args.config.spamThreshold > 1
    ) {
      throw new Error("Invalid spam threshold: must be between 0 and 1");
    }
    nextConfig.spamThreshold = args.config.spamThreshold;
  }

  if (args.config.largeFileStrategy !== undefined) {
    nextConfig.largeFileStrategy = args.config.largeFileStrategy;
  }

  if (args.config.maxAttachmentSize !== undefined) {
    if (
      !Number.isFinite(args.config.maxAttachmentSize) ||
      args.config.maxAttachmentSize <= 0 ||
      args.config.maxAttachmentSize > MAX_ATTACHMENT_BYTES
    ) {
      throw new Error("Invalid max attachment size");
    }
    nextConfig.maxAttachmentSize = Math.floor(args.config.maxAttachmentSize);
  }

  if (args.config.catchAllMailbox !== undefined) {
    const trimmed = args.config.catchAllMailbox.trim().toLowerCase();
    if (!trimmed) {
      nextConfig.catchAllMailbox = undefined;
    } else if (!MAILBOX_LOCAL_RE.test(trimmed) || trimmed.includes("..")) {
      throw new Error("Invalid catch-all mailbox name");
    } else {
      nextConfig.catchAllMailbox = trimmed;
    }
  }

  await ctx.db.patch(args.id, { config: nextConfig });
}

export async function getDomainDnsRecordsHandler(
  ctx: QueryCtx,
  args: { id: Id<"domains"> }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);
  return buildDomainDnsRecords(domain);
}

/**
 * Internal-only domain verification patch enforcing real DKIM public key invariants.
 */
export async function markDomainVerifiedHandler(
  ctx: MutationCtx,
  args: { id: Id<"domains"> },
  nowMs: number = Date.now()
) {
  const domain = await ctx.db.get(args.id);
  if (!domain) {
    throw new Error("Domain not found");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot be verified");
  }
  if (
    !isValidDkimSelector(domain.dkimSelector) ||
    !isValidDkimPublicKey(domain.dkimPublicKey)
  ) {
    throw new Error("Domain cannot be verified without a provisioned 2048-bit DKIM key");
  }

  await ctx.db.patch(args.id, {
    status: "active",
    dkimStatus: "verified",
    dnsVerificationState: "verified",
    verifiedAt: domain.verifiedAt ?? nowMs,
    dkimVerifiedAt: nowMs,
    dnsLastCheckedAt: nowMs,
    dnsNextCheckAt: undefined,
    dnsVerifyLockId: undefined,
    dnsLastError: undefined,
  });
}

export async function removeDomainHandler(
  ctx: MutationCtx,
  args: { id: Id<"domains"> },
  purgeRef: FunctionReference<"mutation", "internal", { domainId: Id<"domains"> }>
) {
  await requireDomainOwnership(ctx, args.id);

  // Delete parent first to prevent concurrent double-deletes and new child writes,
  // then drain child records (starting with Stage 0: domainDkimKeys) in bounded batches.
  await ctx.db.delete(args.id);
  await ctx.scheduler.runAfter(0, purgeRef, {
    domainId: args.id,
  });
}

/**
 * Atomically claims DKIM key generation for owner-triggered recovery:
 * allows `dkimStatus === "failed"`, stale `"generating"` (>2m), OR pre-migration legacy
 * domains lacking a valid 2048-bit RSA public key & active `domainDkimKeys` row.
 * Enforces a 30s cooldown to prevent RSA-2048 CPU exhaustion.
 */
export async function claimKeyGenerationHandler(
  ctx: MutationCtx,
  args: { domainId: Id<"domains">; ownerClerkId: string },
  nowMs: number = Date.now()
): Promise<{ nonce: string; domainName: string }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== args.ownerClerkId) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot generate DKIM keys");
  }

  const activeKeys = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", args.domainId).eq("status", "active")
    )
    .take(5);

  const hasValidCurrentKey =
    isValidDkimSelector(domain.dkimSelector) &&
    isValidDkimPublicKey(domain.dkimPublicKey) &&
    activeKeys.length > 0;

  if (hasValidCurrentKey || activeKeys.length > 0) {
    throw new Error("DKIM key is already provisioned — use key rotation instead");
  }

  const startedAt = domain.dkimGenerationStartedAt ?? 0;
  if (domain.dkimStatus === "generating" && nowMs - startedAt < STALE_KEYGEN_MS) {
    throw new Error("DKIM key generation is already in progress");
  }
  if (startedAt > 0 && nowMs - startedAt < KEYGEN_RETRY_COOLDOWN_MS) {
    throw new Error("Please wait a moment before retrying DKIM key generation");
  }

  const nonce = createGenerationNonce(nowMs);
  await ctx.db.patch(args.domainId, {
    dkimStatus: "generating",
    dkimGenerationStartedAt: nowMs,
    dkimGenerationNonce: nonce,
    dnsNextCheckAt: undefined,
    dnsLastError: undefined,
  });

  return { nonce, domainName: domain.name };
}

/**
 * Atomically stores a freshly generated 2048-bit RSA DKIM keypair with CAS fencing:
 * - Returns `{ stored: false, reason }` (clean no-op) if parent domain was deleted,
 *   nonce no longer matches, or an active key row already exists.
 * - Verifies selector uniqueness via `by_domain_selector`.
 * - Scrubs legacy `dkimPrivateKey: undefined` on `domains` and arms initial `dnsNextCheckAt`.
 */
export async function storeGeneratedDkimKeyHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    nonce: string;
    selector: string;
    publicKey: string;
    encryptedPrivateKey: string;
  },
  nowMs: number = Date.now()
): Promise<{ stored: boolean; reason?: string }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    return { stored: false, reason: "domain_deleted" };
  }
  if (domain.status === "suspended") {
    return { stored: false, reason: "domain_suspended" };
  }
  if (
    domain.dkimStatus !== "generating" ||
    !domain.dkimGenerationNonce ||
    domain.dkimGenerationNonce !== args.nonce
  ) {
    return { stored: false, reason: "stale_generation_nonce" };
  }

  const selector = normalizeDkimSelector(args.selector);
  if (!selector || !isValidDkimFqdn(selector, domain.name)) {
    throw new Error("Invalid generated DKIM selector");
  }
  if (!isValidDkimPublicKey(args.publicKey)) {
    throw new Error("Invalid generated 2048-bit RSA DKIM public key");
  }

  if (
    typeof args.encryptedPrivateKey !== "string" ||
    !args.encryptedPrivateKey.startsWith("v1:") ||
    args.encryptedPrivateKey.includes("PRIVATE KEY")
  ) {
    throw new Error("Invalid encrypted DKIM private key envelope");
  }

  const existingActive = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", args.domainId).eq("status", "active")
    )
    .take(1);
  if (existingActive.length > 0) {
    // Defense-in-depth: never leave a domain stranded in `dkimStatus: "generating"`
    const restoredDkimStatus: DkimStatus =
      domain.dnsVerificationState === "verified" ? "verified" : "failed";
    await ctx.db.patch(args.domainId, {
      dkimStatus: restoredDkimStatus,
      dkimGenerationNonce: undefined,
    });
    return { stored: false, reason: "active_key_already_exists" };
  }

  const collidingSelector = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_selector", (q) =>
      q.eq("domainId", args.domainId).eq("selector", selector)
    )
    .first();
  if (collidingSelector) {
    return { stored: false, reason: "selector_collision" };
  }

  await ctx.db.insert("domainDkimKeys", {
    domainId: args.domainId,
    selector,
    publicKey: args.publicKey.trim(),
    encryptedPrivateKey: args.encryptedPrivateKey,
    algorithm: "rsa-2048",
    status: "active",
    createdAt: nowMs,
    activatedAt: nowMs,
  });

  await ctx.db.patch(args.domainId, {
    dkimSelector: selector,
    dkimPublicKey: args.publicKey.trim(),
    dkimPrivateKey: undefined,
    dkimStatus: "pending",
    dkimKeyCreatedAt: nowMs,
    dkimGenerationNonce: undefined,
    dnsVerificationState: "pending",
    dnsVerificationAttempts: 0,
    dnsNextCheckAt: nowMs + FIRST_AUTO_CHECK_DELAY_MS,
    dnsLastError: undefined,
  });

  return { stored: true };
}

/**
 * Atomically marks DKIM key generation as failed using the same `nonce` CAS guard so
 * an older failed retry cannot clobber a newer successful or active keygen run.
 */
export async function markKeyGenerationFailedHandler(
  ctx: MutationCtx,
  args: { domainId: Id<"domains">; nonce: string; errorMessage: string }
): Promise<{ updated: boolean }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) return { updated: false };
  if (
    domain.dkimStatus !== "generating" ||
    !domain.dkimGenerationNonce ||
    domain.dkimGenerationNonce !== args.nonce
  ) {
    return { updated: false };
  }

  await ctx.db.patch(args.domainId, {
    dkimStatus: "failed",
    dkimGenerationNonce: undefined,
    dnsNextCheckAt: undefined,
    dnsLastError: sanitizeDnsText(args.errorMessage, MAX_DNS_ERROR_BYTES),
  });
  return { updated: true };
}

/**
 * Lists up to `MAX_SCHEDULED_VERIFY_BATCH` combined rows:
 * 1. Stale `"verifying"` rows whose lease expired (`dnsNextCheckAt > 0 && <= nowMs`)
 * 2. Due `"pending"` rows ready for scheduled DNS re-check (`dnsNextCheckAt > 0 && <= nowMs`)
 * Always uses strict numeric lower bound `gt("dnsNextCheckAt", 0)` so `undefined` docs
 * (unready/generating/suspended/verified) never starve due domains.
 */
export async function listDueVerificationDomainsHandler(
  ctx: QueryCtx,
  args: { nowMs: number; limit?: number }
) {
  const cap = Math.max(
    1,
    Math.min(MAX_SCHEDULED_VERIFY_BATCH, Math.floor(args.limit ?? MAX_SCHEDULED_VERIFY_BATCH))
  );

  const staleVerifying = await ctx.db
    .query("domains")
    .withIndex("by_dns_state_next_check", (q) =>
      q
        .eq("dnsVerificationState", "verifying")
        .gt("dnsNextCheckAt", 0)
        .lte("dnsNextCheckAt", args.nowMs)
    )
    .order("asc")
    .take(cap);

  const remaining = cap - staleVerifying.length;
  const duePending =
    remaining > 0
      ? await ctx.db
          .query("domains")
          .withIndex("by_dns_state_next_check", (q) =>
            q
              .eq("dnsVerificationState", "pending")
              .gt("dnsNextCheckAt", 0)
              .lte("dnsNextCheckAt", args.nowMs)
          )
          .order("asc")
          .take(remaining)
      : [];

  return {
    staleVerifyingIds: staleVerifying.map((d) => d._id),
    duePendingIds: duePending.map((d) => d._id),
  };
}

/**
 * Recovers a domain stuck in `dnsVerificationState === "verifying"` after a hard action crash.
 * Preserves active/verified posture when `status === "active" && dkimStatus === "verified"`,
 * restores `"failed"` for failed/suspended/exhausted/degraded-active rows, and returns
 * `"pending"` only for eligible pending rows under the retry cap.
 */
export async function recoverStaleVerifyingDomainHandler(
  ctx: MutationCtx,
  args: { domainId: Id<"domains"> },
  nowMs: number = Date.now()
): Promise<{ recovered: boolean; nextState?: DnsVerificationState }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) return { recovered: false };
  if (domain.dnsVerificationState !== "verifying") return { recovered: false };
  if (
    typeof domain.dnsNextCheckAt === "number" &&
    domain.dnsNextCheckAt > nowMs
  ) {
    return { recovered: false };
  }

  const attempts = domain.dnsVerificationAttempts ?? 0;
  const priorState = domain.dnsVerifyPreviousState;

  if (domain.status === "suspended") {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return { recovered: true, nextState: "failed" };
  }

  if (
    domain.status === "active" &&
    domain.dkimStatus === "verified" &&
    priorState === "verified"
  ) {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "verified",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return { recovered: true, nextState: "verified" };
  }

  if (
    domain.status === "failed" ||
    priorState === "failed" ||
    (domain.status === "active" && domain.dkimStatus === "failed") ||
    attempts >= MAX_SCHEDULED_DNS_RETRIES ||
    !isValidDkimSelector(domain.dkimSelector) ||
    !isValidDkimPublicKey(domain.dkimPublicKey)
  ) {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return { recovered: true, nextState: "failed" };
  }

  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "pending",
    dnsNextCheckAt: nowMs,
    dnsVerifyLockId: undefined,
    dnsVerifyPreviousState: undefined,
  });
  return { recovered: true, nextState: "pending" };
}

export interface ClaimedVerificationDomain {
  claimed: true;
  domainId: Id<"domains">;
  domainName: string;
  dkimSelector: string;
  dkimPublicKey: string;
  lockId: string;
  previousStatus: DomainStatus;
  previousDkimStatus: DkimStatus | undefined;
  previousAttempts: number;
}

/**
 * Atomically claims a domain for DNS verification (manual or scheduled):
 * - Enforces owner check (manual mode), rejects suspended / generating / unprovisioned keys,
 *   enforces 10s `lastManualVerifyAt` cooldown (manual mode), and blocks concurrent leases.
 * - Keeps already-`active` domains at `status: "active"` and `dkimStatus: "verified"` so
 *   in-flight re-checks never interrupt live inbound or outbound mail.
 */
export async function claimDomainVerificationHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    mode: "manual" | "scheduled";
    ownerClerkId?: string;
  },
  nowMs: number = Date.now()
): Promise<
  ClaimedVerificationDomain | { claimed: false; skipReason: string }
> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    if (args.mode === "manual") {
      throw new Error("Unauthorized: Domain not found or access denied");
    }
    return { claimed: false, skipReason: "deleted" };
  }

  if (args.mode === "manual") {
    if (!args.ownerClerkId || domain.ownerId !== args.ownerClerkId) {
      throw new Error("Unauthorized: Domain not found or access denied");
    }
  }

  if (domain.status === "suspended") {
    if (args.mode === "manual") {
      throw new Error("Domain is suspended and cannot be verified");
    }
    return { claimed: false, skipReason: "suspended" };
  }

  if (domain.dkimStatus === "generating") {
    if (args.mode === "manual") {
      throw new Error(
        "DKIM signing key is still generating — wait a moment and try again"
      );
    }
    return { claimed: false, skipReason: "dkim_generating" };
  }

  if (
    !isValidDkimSelector(domain.dkimSelector) ||
    !isValidDkimPublicKey(domain.dkimPublicKey)
  ) {
    if (args.mode === "manual") {
      throw new Error(
        "DKIM signing key is not provisioned yet — retry key generation first"
      );
    }
    return { claimed: false, skipReason: "dkim_unprovisioned" };
  }

  // Reject concurrent non-expired verification lease
  if (
    domain.dnsVerificationState === "verifying" &&
    typeof domain.dnsNextCheckAt === "number" &&
    domain.dnsNextCheckAt > nowMs
  ) {
    if (args.mode === "manual") {
      throw new Error("DNS verification is already in progress for this domain");
    }
    return { claimed: false, skipReason: "already_verifying" };
  }

  if (args.mode === "manual") {
    const lastManual = domain.lastManualVerifyAt ?? 0;
    if (lastManual > 0 && nowMs - lastManual < MANUAL_VERIFY_COOLDOWN_MS) {
      throw new Error(
        "Please wait a few seconds before re-checking DNS records"
      );
    }
  } else {
    if (domain.dnsVerificationState !== "pending") {
      return { claimed: false, skipReason: "not_pending" };
    }
    if (
      typeof domain.dnsNextCheckAt !== "number" ||
      domain.dnsNextCheckAt > nowMs
    ) {
      return { claimed: false, skipReason: "not_due" };
    }
    if ((domain.dnsVerificationAttempts ?? 0) >= MAX_SCHEDULED_DNS_RETRIES) {
      return { claimed: false, skipReason: "retries_exhausted" };
    }
  }

  const priorState: "pending" | "verified" | "failed" =
    domain.dnsVerificationState === "verifying"
      ? domain.dnsVerifyPreviousState ??
        (domain.status === "failed" ? "failed" : "pending")
      : domain.dnsVerificationState ??
        (domain.status === "failed" ? "failed" : "pending");

  const lockId = createVerifyLockId(nowMs);
  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "verifying",
    dnsVerifyPreviousState: priorState,
    dnsNextCheckAt: nowMs + DNS_VERIFY_LEASE_MS,
    dnsVerifyLockId: lockId,
    ...(args.mode === "manual" ? { lastManualVerifyAt: nowMs } : {}),
  });

  return {
    claimed: true,
    domainId: domain._id,
    domainName: domain.name,
    dkimSelector: domain.dkimSelector,
    dkimPublicKey: domain.dkimPublicKey,
    lockId,
    previousStatus: domain.status,
    previousDkimStatus: domain.dkimStatus,
    previousAttempts: domain.dnsVerificationAttempts ?? 0,
  };
}

function sanitizeChecksForStorage(
  checks: ReadonlyArray<PersistedDnsCheck>
): PersistedDnsCheck[] {
  return checks.slice(0, 10).map((c) => ({
    type: sanitizeDnsText(c.type, 40),
    host: sanitizeDnsText(c.host, MAX_DNS_CHECK_VALUE_BYTES),
    expectedValue: sanitizeDnsText(c.expectedValue, MAX_DNS_CHECK_VALUE_BYTES),
    ...(c.actualValue !== undefined
      ? { actualValue: sanitizeDnsText(c.actualValue, MAX_DNS_CHECK_VALUE_BYTES) }
      : {}),
    status: c.status,
  }));
}

/**
 * Atomically applies server-side DNS verification results with strict CAS fencing:
 * - Verifies domain exists, is not suspended, `dnsVerifyLockId === args.lockId`,
 *   and `dkimSelector`/`dkimPublicKey` still match what was checked.
 * - On pass: sets `status: "active"`, `dkimStatus: "verified"`, `dnsVerificationState: "verified"`.
 * - On active-domain transient resolver error: preserves active/verified state cleanly.
 * - On active-domain authoritative failure: keeps `status: "active"` if MX still passes
 *   (preventing silent inbound mail loss) while setting `dnsVerificationState: "failed"` and
 *   truthful `dkimStatus: dkimPassed ? "verified" : "failed"` (blocking outbound sends/signing
 *   immediately via `isDomainDkimVerified`). Sets `status: "failed"` if MX failed too.
 * - On scheduled pending failure: increments `dnsVerificationAttempts`; at 12 transitions to
 *   terminal `status: "failed"`, `dnsVerificationState: "failed"`, `dnsNextCheckAt: undefined`.
 * - On manual failure: does NOT burn scheduled retry budget; `"failed"` domains stay `"failed"`.
 */
export async function applyDomainVerificationResultHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    mode: "manual" | "scheduled";
    lockId: string;
    checkedSelector: string;
    checkedPublicKey: string;
    verified: boolean;
    mxPassed: boolean;
    dkimPassed: boolean;
    hadTransientError: boolean;
    checks: PersistedDnsCheck[];
    errorSummary?: string;
  },
  nowMs: number = Date.now()
): Promise<{
  applied: boolean;
  status: DomainStatus;
  dkimStatus: DkimStatus;
  dnsVerificationState: DnsVerificationState;
  attempts: number;
  nextCheckAt?: number;
}> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    return {
      applied: false,
      status: "failed",
      dkimStatus: "failed",
      dnsVerificationState: "failed",
      attempts: 0,
    };
  }

  // Another run owns the lock (or lock was already cleared) -> strict no-op
  if (domain.dnsVerifyLockId !== args.lockId) {
    return {
      applied: false,
      status: domain.status,
      dkimStatus: domain.dkimStatus ?? "pending",
      dnsVerificationState: domain.dnsVerificationState ?? "pending",
      attempts: domain.dnsVerificationAttempts ?? 0,
      nextCheckAt: domain.dnsNextCheckAt,
    };
  }

  // We own the lock, but domain was suspended or DKIM key rotated mid-check -> release lock cleanly!
  if (
    domain.status === "suspended" ||
    domain.dkimSelector !== args.checkedSelector ||
    domain.dkimPublicKey !== args.checkedPublicKey
  ) {
    const prior = domain.dnsVerifyPreviousState;
    const restoredState: DnsVerificationState =
      domain.status === "suspended"
        ? "failed"
        : domain.status === "active" &&
            domain.dkimStatus === "verified" &&
            prior === "verified"
          ? "verified"
          : prior === "failed" || domain.status === "failed"
            ? "failed"
            : "pending";
    const restoredNextCheck =
      restoredState === "pending" &&
      (domain.dnsVerificationAttempts ?? 0) < MAX_SCHEDULED_DNS_RETRIES
        ? nowMs + FIRST_AUTO_CHECK_DELAY_MS
        : undefined;
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: restoredState,
      dnsNextCheckAt: restoredNextCheck,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return {
      applied: false,
      status: domain.status,
      dkimStatus: domain.dkimStatus ?? "pending",
      dnsVerificationState: restoredState,
      attempts: domain.dnsVerificationAttempts ?? 0,
      nextCheckAt: restoredNextCheck,
    };
  }

  const safeChecks = sanitizeChecksForStorage(args.checks);
  const safeError = args.errorSummary
    ? sanitizeDnsText(args.errorSummary, MAX_DNS_ERROR_BYTES)
    : undefined;
  const currentAttempts = domain.dnsVerificationAttempts ?? 0;
  const priorState = domain.dnsVerifyPreviousState;

  // Case 1: All required checks (MX, SPF, DKIM) passed!
  if (args.verified) {
    await ctx.db.patch(args.domainId, {
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      verifiedAt: domain.verifiedAt ?? nowMs,
      dkimVerifiedAt: nowMs,
      dnsLastCheckedAt: nowMs,
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      dnsLastError: undefined,
      dnsLastChecks: safeChecks,
    });
    return {
      applied: true,
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      attempts: currentAttempts,
    };
  }

  // Case 2: Already-active domain that was previously verified or failed (NOT legacy pending keygen recovery)
  if (domain.status === "active" && priorState !== "pending") {
    if (args.hadTransientError) {
      // Transient DNS resolver error (ETIMEOUT/ESERVFAIL/etc.): preserve exact prior state
      // so healthy active domains stay verified AND SPF-failed domains NEVER escalate fail-open!
      const restoredDkimStatus: DkimStatus =
        domain.dkimStatus === "verified" ? "verified" : domain.dkimStatus ?? "failed";
      const restoredState: DnsVerificationState =
        restoredDkimStatus === "verified" && priorState === "verified"
          ? "verified"
          : "failed";
      await ctx.db.patch(args.domainId, {
        dnsVerificationState: restoredState,
        dnsLastCheckedAt: nowMs,
        dnsNextCheckAt: undefined,
        dnsVerifyLockId: undefined,
        dnsVerifyPreviousState: undefined,
        dnsLastError: safeError,
        dnsLastChecks: safeChecks,
      });
      return {
        applied: true,
        status: "active",
        dkimStatus: restoredDkimStatus,
        dnsVerificationState: restoredState,
        attempts: currentAttempts,
      };
    }

    // Authoritative failure on active domain:
    // If MX still passes, keep `status: "active"` so inbound mail is not silently dropped,
    // while setting `dnsVerificationState: "failed"` + truthful `dkimStatus` so outbound
    // signing/sending/uploads fail closed immediately via `isDomainDkimVerified`.
    const nextStatus: DomainStatus = args.mxPassed ? "active" : "failed";
    const nextDkimStatus: DkimStatus = args.dkimPassed ? "verified" : "failed";
    await ctx.db.patch(args.domainId, {
      status: nextStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      dnsLastCheckedAt: nowMs,
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      dnsLastError: safeError,
      dnsLastChecks: safeChecks,
    });
    return {
      applied: true,
      status: nextStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: currentAttempts,
    };
  }

  // Case 3: Previously failed domain re-checked manually — stays failed until DNS passes
  if (domain.status === "failed") {
    const nextDkimStatus: DkimStatus = args.dkimPassed ? "verified" : "failed";
    await ctx.db.patch(args.domainId, {
      status: "failed",
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      dnsLastCheckedAt: nowMs,
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      dnsLastError: safeError,
      dnsLastChecks: safeChecks,
    });
    return {
      applied: true,
      status: "failed",
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: currentAttempts,
    };
  }

  // Case 4: Pending domain (or legacy active domain recovering DKIM with priorState === "pending")
  // Manual checks do NOT consume the 12-attempt cron retry budget.
  const nextAttempts =
    args.mode === "scheduled" ? currentAttempts + 1 : currentAttempts;
  const preserveActiveInbound = domain.status === "active";

  if (args.mode === "scheduled" && nextAttempts >= MAX_SCHEDULED_DNS_RETRIES) {
    const nextDkimStatus: DkimStatus = args.dkimPassed ? "verified" : "failed";
    const terminalStatus: DomainStatus =
      preserveActiveInbound && args.mxPassed ? "active" : "failed";
    await ctx.db.patch(args.domainId, {
      status: terminalStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      dnsVerificationAttempts: nextAttempts,
      dnsLastCheckedAt: nowMs,
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      dnsLastError:
        safeError ??
        "DNS verification failed after maximum scheduled retries — update your records and click Re-check DNS",
      dnsLastChecks: safeChecks,
    });
    return {
      applied: true,
      status: terminalStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: nextAttempts,
    };
  }

  const backoffDelay = getNextDnsRetryDelayMs(Math.max(1, nextAttempts));
  const nextCheckAt = nowMs + backoffDelay;
  const nextDkimStatus: DkimStatus = args.dkimPassed ? "verified" : "pending";
  const pendingStatus: DomainStatus = preserveActiveInbound ? "active" : "pending";

  await ctx.db.patch(args.domainId, {
    status: pendingStatus,
    dkimStatus: nextDkimStatus,
    dnsVerificationState: "pending",
    dnsVerificationAttempts: nextAttempts,
    dnsLastCheckedAt: nowMs,
    dnsNextCheckAt: nextCheckAt,
    dnsVerifyLockId: undefined,
    dnsVerifyPreviousState: undefined,
    dnsLastError: safeError,
    dnsLastChecks: safeChecks,
  });

  return {
    applied: true,
    status: pendingStatus,
    dkimStatus: nextDkimStatus,
    dnsVerificationState: "pending",
    attempts: nextAttempts,
    nextCheckAt,
  };
}

/**
 * Releases a verification lock on unexpected action error so a single failure
 * never strands a domain in `"verifying"` until lease expiry.
 */
export async function releaseVerificationLockHandler(
  ctx: MutationCtx,
  args: { domainId: Id<"domains">; lockId: string },
  nowMs: number = Date.now()
): Promise<void> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.dnsVerifyLockId !== args.lockId) return;

  const priorState = domain.dnsVerifyPreviousState;

  if (domain.status === "suspended") {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return;
  }

  if (
    domain.status === "active" &&
    domain.dkimStatus === "verified" &&
    priorState === "verified"
  ) {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "verified",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return;
  }

  if (
    domain.status === "failed" ||
    priorState === "failed" ||
    (domain.status === "active" && domain.dkimStatus === "failed") ||
    (domain.dnsVerificationAttempts ?? 0) >= MAX_SCHEDULED_DNS_RETRIES
  ) {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
    });
    return;
  }

  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "pending",
    dnsNextCheckAt: nowMs + FIRST_AUTO_CHECK_DELAY_MS,
    dnsVerifyLockId: undefined,
    dnsVerifyPreviousState: undefined,
  });
}

/**
 * Atomically validates rotation eligibility and stores a new staged 2048-bit RSA keypair
 * without altering the current active signing key (`status: "active"`, `dkimStatus: "verified"`).
 * Enforces a dedicated 30s `dkimRotationLastPreparedAt` cooldown (persisted across cancels).
 */
export async function storeStagedDkimKeyHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    ownerClerkId: string;
    selector: string;
    publicKey: string;
    encryptedPrivateKey: string;
  },
  nowMs: number = Date.now()
): Promise<{
  stored: boolean;
  reason?: string;
  selector?: string;
  publicKey?: string;
}> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== args.ownerClerkId) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  if (domain.status !== "active" || !isDomainDkimVerified(domain)) {
    throw new Error(
      "Domain must be active and DKIM-verified before rotating its DKIM key"
    );
  }
  if (domain.pendingDkimSelector) {
    throw new Error(
      "A DKIM key rotation is already in progress — complete or cancel it first"
    );
  }

  const lastPrepared = domain.dkimRotationLastPreparedAt ?? 0;
  if (lastPrepared > 0 && nowMs - lastPrepared < ROTATION_PREPARE_COOLDOWN_MS) {
    throw new Error(
      "Please wait a moment before starting another DKIM key rotation"
    );
  }

  const existingStaging = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", args.domainId).eq("status", "staging")
    )
    .take(1);
  if (existingStaging.length > 0) {
    throw new Error(
      "A DKIM key rotation is already in progress — complete or cancel it first"
    );
  }

  const selector = normalizeDkimSelector(args.selector);
  if (!selector || !isValidDkimFqdn(selector, domain.name)) {
    throw new Error("Invalid generated DKIM selector");
  }
  if (!isValidDkimPublicKey(args.publicKey)) {
    throw new Error("Invalid generated 2048-bit RSA DKIM public key");
  }

  if (
    typeof args.encryptedPrivateKey !== "string" ||
    !args.encryptedPrivateKey.startsWith("v1:") ||
    args.encryptedPrivateKey.includes("PRIVATE KEY")
  ) {
    throw new Error("Invalid encrypted DKIM private key envelope");
  }

  const colliding = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_selector", (q) =>
      q.eq("domainId", args.domainId).eq("selector", selector)
    )
    .first();
  if (colliding || domain.dkimSelector === selector) {
    return { stored: false, reason: "selector_collision" };
  }

  await ctx.db.insert("domainDkimKeys", {
    domainId: args.domainId,
    selector,
    publicKey: args.publicKey.trim(),
    encryptedPrivateKey: args.encryptedPrivateKey,
    algorithm: "rsa-2048",
    status: "staging",
    createdAt: nowMs,
  });

  await ctx.db.patch(args.domainId, {
    pendingDkimSelector: selector,
    pendingDkimPublicKey: args.publicKey.trim(),
    pendingDkimCreatedAt: nowMs,
    dkimRotationLastPreparedAt: nowMs,
  });

  return {
    stored: true,
    selector,
    publicKey: args.publicKey.trim(),
  };
}

/**
 * Atomically promotes a DNS-verified staging DKIM key to `active`, retires previous
 * `active` key(s), updates `domains.dkimSelector`/`dkimPublicKey`, and clears `pendingDkim*`.
 */
export async function promoteStagedDkimKeyHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    ownerClerkId: string;
    expectedPendingSelector: string;
    expectedPendingPublicKey: string;
  },
  nowMs: number = Date.now()
): Promise<{ promoted: true; selector: string; previousSelector: string }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== args.ownerClerkId) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot rotate DKIM keys");
  }
  if (
    !domain.pendingDkimSelector ||
    domain.pendingDkimSelector !== args.expectedPendingSelector ||
    domain.pendingDkimPublicKey !== args.expectedPendingPublicKey
  ) {
    throw new Error("Staged DKIM key rotation changed or was cancelled");
  }

  const stagingRow = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_selector", (q) =>
      q.eq("domainId", args.domainId).eq("selector", args.expectedPendingSelector)
    )
    .first();

  if (
    !stagingRow ||
    stagingRow.status !== "staging" ||
    stagingRow.publicKey !== args.expectedPendingPublicKey
  ) {
    throw new Error("Staged DKIM key row not found or no longer staging");
  }

  const currentActiveRows = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", args.domainId).eq("status", "active")
    )
    .take(10);

  for (const row of currentActiveRows) {
    await ctx.db.patch(row._id, {
      status: "retired",
      retiredAt: nowMs,
    });
  }

  await ctx.db.patch(stagingRow._id, {
    status: "active",
    activatedAt: nowMs,
  });

  const previousSelector = domain.dkimSelector;
  const clearConcurrentHealthyVerify =
    domain.status === "active" &&
    domain.dkimStatus === "verified" &&
    domain.dnsVerificationState === "verifying" &&
    domain.dnsVerifyPreviousState === "verified";

  await ctx.db.patch(args.domainId, {
    dkimSelector: stagingRow.selector,
    dkimPublicKey: stagingRow.publicKey,
    dkimPrivateKey: undefined,
    dkimStatus: "verified",
    dkimKeyCreatedAt: stagingRow.createdAt,
    dkimVerifiedAt: nowMs,
    pendingDkimSelector: undefined,
    pendingDkimPublicKey: undefined,
    pendingDkimCreatedAt: undefined,
    ...(clearConcurrentHealthyVerify
      ? {
          dnsVerificationState: "verified" as const,
          dnsVerifyLockId: undefined,
          dnsNextCheckAt: undefined,
          dnsVerifyPreviousState: undefined,
        }
      : {}),
  });

  return {
    promoted: true,
    selector: stagingRow.selector,
    previousSelector,
  };
}

/**
 * Owner-authenticated cancellation of a staged (unpromoted) DKIM key rotation.
 * Deletes staging key rows from `domainDkimKeys` and clears `pendingDkim*` while preserving
 * `dkimRotationLastPreparedAt` so prepare/cancel cannot bypass the 30s RSA keygen cooldown.
 */
export async function cancelDkimRotationHandler(
  ctx: MutationCtx,
  args: { id: Id<"domains"> }
): Promise<{ cancelled: boolean }> {
  const { domain } = await requireDomainOwnership(ctx, args.id);

  const stagingRows = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain_status", (q) =>
      q.eq("domainId", domain._id).eq("status", "staging")
    )
    .take(10);

  for (const row of stagingRows) {
    await ctx.db.delete(row._id);
  }

  const hadPending = Boolean(domain.pendingDkimSelector) || stagingRows.length > 0;
  if (hadPending) {
    await ctx.db.patch(domain._id, {
      pendingDkimSelector: undefined,
      pendingDkimPublicKey: undefined,
      pendingDkimCreatedAt: undefined,
    });
  }

  return { cancelled: hadPending };
}

/**
 * Single consistent internal snapshot for `dkimActions:signEmailWithDKIM`.
 * Returns encrypted private key ONLY to internal Node.js signing actions and NEVER via public API.
 */
export async function getDomainForDkimSigningHandler(
  ctx: QueryCtx,
  args: { domainId: Id<"domains"> }
) {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) return null;

  const activeKey = domain.dkimSelector
    ? await ctx.db
        .query("domainDkimKeys")
        .withIndex("by_domain_selector", (q) =>
          q.eq("domainId", domain._id).eq("selector", domain.dkimSelector)
        )
        .first()
    : null;

  return {
    domain: {
      _id: domain._id,
      name: domain.name,
      status: domain.status,
      dkimSelector: domain.dkimSelector,
      dkimPublicKey: domain.dkimPublicKey,
      dkimStatus: domain.dkimStatus,
      dnsVerificationState: domain.dnsVerificationState,
      dnsVerifyPreviousState: domain.dnsVerifyPreviousState,
    },
    activeKey: activeKey
      ? {
          _id: activeKey._id,
          selector: activeKey.selector,
          publicKey: activeKey.publicKey,
          encryptedPrivateKey: activeKey.encryptedPrivateKey,
          status: activeKey.status,
        }
      : null,
  };
}
