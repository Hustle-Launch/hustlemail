/**
 * Pure, testable domain handlers, RFC 1035 public domain validation,
 * shared bounded owner-domain enrichment, RFC-compliant DNS record builders,
 * and atomic CAS handlers for per-domain DKIM keygen, DNS verification, and key rotation.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import type { FunctionReference } from "convex/server";
import {
  getVerifiedIdentityEmail,
  requireDomainOwnership,
  requireIdentity,
} from "./auth";
import { findSuppressedRecipientsForDomain } from "./delivery";
import {
  DNS_VERIFY_LEASE_MS,
  FIRST_AUTO_CHECK_DELAY_MS,
  KEYGEN_RETRY_COOLDOWN_MS,
  MANUAL_VERIFY_COOLDOWN_MS,
  MAX_DAILY_RESEND_SYNCS_PER_OWNER,
  MAX_DNS_CHECK_VALUE_BYTES,
  MAX_DNS_ERROR_BYTES,
  MAX_RESEND_DOMAIN_ID_BYTES,
  MAX_RESEND_META_FIELD_BYTES,
  MAX_RESEND_RECORD_HOST_BYTES,
  MAX_SCHEDULED_DNS_RETRIES,
  MAX_SCHEDULED_RESEND_RETRIES,
  MAX_SCHEDULED_VERIFY_BATCH,
  RESEND_DOMAIN_ID_RE,
  RESEND_SYNC_COOLDOWN_MS,
  ROTATION_PREPARE_COOLDOWN_MS,
  STALE_KEYGEN_MS,
  createGenerationNonce,
  createResendLockId,
  createVerifyLockId,
  formatDkimTxtValue,
  formatZoneFileTxtValue,
  getNextDnsRetryDelayMs,
  isDomainDkimVerified,
  isDomainResendVerified,
  isDomainSendReady,
  isValidDkimFqdn,
  isValidDkimPublicKey,
  isValidDkimSelector,
  normalizeDkimSelector,
  sanitizeCopyableDnsField,
  sanitizeDnsText,
  splitDnsTxtChunks,
  type DkimStatus,
  type DnsVerificationState,
  type DomainStatus,
  type ResendDnsRecord,
  type ResendDomainStatus,
} from "./dkim_shared";
import {
  MAX_ACTIVE_OUTBOUND_PER_MAILBOX,
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  getRecentUtcDayRange,
  toSafeDomain,
  toUtcDayKey,
} from "./limits";
import { isValidEmailAddress } from "./mailboxes";
import {
  buildDomainTestEmailTargetId,
  resolveProGateSecret,
  verifyProGateToken,
} from "./pro_gate";
import {
  RESEND_RETRY_AFTER_MAX_MS,
  RESEND_RETRY_AFTER_MIN_MS,
  isReservedPlatformResendDomain,
  normalizeResendDomainStatus,
  sanitizeResendRecords,
} from "./resend_domains";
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
  > &
    Partial<
      Pick<
        Doc<"domains">,
        | "resendDomainId"
        | "resendRegion"
        | "resendStatus"
        | "resendRawStatus"
        | "resendReturnPath"
        | "resendRecords"
        | "resendSyncedAt"
        | "resendLastVerifiedAt"
        | "resendVerifyAttempts"
        | "resendNextCheckAt"
        | "resendLastError"
      >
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

  const hasResendSync =
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim());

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
    ...(hasResendSync
      ? {
          resend: {
            domainId: domain.resendDomainId!.trim(),
            ...(domain.resendRegion ? { region: domain.resendRegion } : {}),
            status: (domain.resendStatus ?? "pending") as ResendDomainStatus,
            ...(domain.resendRawStatus
              ? { rawStatus: domain.resendRawStatus }
              : {}),
            ...(domain.resendReturnPath
              ? { returnPath: domain.resendReturnPath }
              : {}),
            records: Array.isArray(domain.resendRecords)
              ? domain.resendRecords
              : [],
            ...(domain.resendSyncedAt !== undefined
              ? { syncedAt: domain.resendSyncedAt }
              : {}),
            ...(domain.resendLastVerifiedAt !== undefined
              ? { lastVerifiedAt: domain.resendLastVerifiedAt }
              : {}),
            verifyAttempts: domain.resendVerifyAttempts ?? 0,
            ...(domain.resendNextCheckAt !== undefined
              ? { nextCheckAt: domain.resendNextCheckAt }
              : {}),
            ...(domain.resendLastError
              ? { lastError: domain.resendLastError }
              : {}),
          },
        }
      : {}),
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

      const writableMailboxCount = mailboxes.filter(
        (mb) => mb.type !== "alias"
      ).length;

      return {
        ...toSafeDomain(domain),
        mailboxCount: mailboxes.length,
        writableMailboxCount,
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

  await insertActivationMilestone(ctx, domainId, "domain_added", {}, nowMs);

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

  const wasSendReady = isDomainSendReady(domain);
  const wasFirstVerification = domain.verifiedAt === undefined;
  const clearMatchingResendLock =
    Boolean(domain.dnsVerifyLockId) &&
    domain.resendVerifyLockId === domain.dnsVerifyLockId;

  await ctx.db.patch(args.id, {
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
    ...(clearMatchingResendLock
      ? { resendVerifyLockId: undefined, resendVerifyLeaseUntil: undefined }
      : {}),
  });

  if (!wasSendReady) {
    await insertActivationMilestone(
      ctx,
      args.id,
      "domain_verified",
      { firstTime: wasFirstVerification },
      nowMs
    );
  }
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

export interface PersistedResendOutcome {
  kind: "ok" | "not_found" | "auth_error" | "rate_limited" | "transient_error";
  status?: ResendDomainStatus;
  rawStatus?: string;
  region?: string;
  returnPath?: string;
  records?: ResendDnsRecord[];
  verifyTriggered?: boolean;
  retryAfterMs?: number;
  errorMessage?: string;
}

export interface ComputedResendPatchResult {
  patch: Partial<Doc<"domains">>;
  resendStatus: ResendDomainStatus;
  resendRawStatus?: string;
  resendVerifyAttempts: number;
  resendNextCheckAt?: number;
  resendLastError?: string;
}

function clampRetryAfterMs(raw: number | undefined): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return undefined;
  }
  return Math.max(
    RESEND_RETRY_AFTER_MIN_MS,
    Math.min(RESEND_RETRY_AFTER_MAX_MS, Math.round(raw))
  );
}

/**
 * Shared Resend verification transition logic used atomically by BOTH
 * `applyDomainVerificationResultHandler` (manual + DNS/Resend cron) and
 * `applyResendVerificationResultHandler` (Resend-only cron).
 */
export function computeResendVerificationPatch(params: {
  domain: Pick<
    Doc<"domains">,
    | "resendStatus"
    | "resendRawStatus"
    | "resendLastVerifiedAt"
    | "resendVerifyAttempts"
    | "resendNextCheckAt"
    | "resendLastError"
  >;
  mode: "manual" | "scheduled";
  outcome: PersistedResendOutcome;
  nowMs: number;
}): ComputedResendPatchResult {
  const { domain, mode, outcome, nowMs } = params;
  const priorStatus: ResendDomainStatus = domain.resendStatus ?? "pending";
  const currentAttempts = domain.resendVerifyAttempts ?? 0;

  const baseClearLock: Partial<Doc<"domains">> = {
    resendVerifyLockId: undefined,
    resendVerifyLeaseUntil: undefined,
  };

  if (outcome.kind === "not_found") {
    const safeError = sanitizeDnsText(
      outcome.errorMessage ??
        "Domain was not found in Resend — click Re-sync with Resend to reconnect it.",
      MAX_DNS_ERROR_BYTES
    );
    return {
      patch: {
        ...baseClearLock,
        resendStatus: "failed",
        resendRawStatus: "not_found",
        resendRegion: undefined,
        resendReturnPath: undefined,
        resendRecords: undefined,
        resendNextCheckAt: undefined,
        resendLastError: safeError,
      },
      resendStatus: "failed",
      resendRawStatus: "not_found",
      resendVerifyAttempts: currentAttempts,
      resendLastError: safeError,
    };
  }

  if (outcome.kind === "auth_error") {
    const safeError = sanitizeDnsText(
      outcome.errorMessage ??
        "Resend API authentication failed for domain management.",
      MAX_DNS_ERROR_BYTES
    );
    if (priorStatus === "verified") {
      return {
        patch: {
          ...baseClearLock,
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "verified",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: currentAttempts,
        resendLastError: safeError,
      };
    }
    return {
      patch: {
        ...baseClearLock,
        resendStatus: priorStatus,
        resendNextCheckAt: undefined,
        resendLastError: safeError,
      },
      resendStatus: priorStatus,
      resendRawStatus: domain.resendRawStatus,
      resendVerifyAttempts: currentAttempts,
      resendLastError: safeError,
    };
  }

  if (outcome.kind === "rate_limited") {
    const safeError = sanitizeDnsText(
      outcome.errorMessage ??
        "Resend rate limit reached temporarily — please try again shortly.",
      MAX_DNS_ERROR_BYTES
    );
    if (priorStatus === "verified") {
      return {
        patch: {
          ...baseClearLock,
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "verified",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: currentAttempts,
        resendLastError: safeError,
      };
    }
    if (priorStatus === "failed") {
      return {
        patch: {
          ...baseClearLock,
          resendStatus: "failed",
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "failed",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: currentAttempts,
        resendLastError: safeError,
      };
    }
    // Rate-limited pending: DO NOT increment resendVerifyAttempts; reschedule respecting Retry-After
    const backoffDelay = getNextDnsRetryDelayMs(Math.max(1, currentAttempts));
    const retryAfter = clampRetryAfterMs(outcome.retryAfterMs) ?? 0;
    const nextCheckAt = nowMs + Math.max(backoffDelay, retryAfter);
    return {
      patch: {
        ...baseClearLock,
        resendStatus: "pending",
        resendNextCheckAt: nextCheckAt,
        resendLastError: safeError,
      },
      resendStatus: "pending",
      resendRawStatus: domain.resendRawStatus,
      resendVerifyAttempts: currentAttempts,
      resendNextCheckAt: nextCheckAt,
      resendLastError: safeError,
    };
  }

  if (outcome.kind === "transient_error") {
    const safeError = sanitizeDnsText(
      outcome.errorMessage ??
        "Could not reach Resend right now — please try again shortly.",
      MAX_DNS_ERROR_BYTES
    );
    if (priorStatus === "verified") {
      return {
        patch: {
          ...baseClearLock,
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "verified",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: currentAttempts,
        resendLastError: safeError,
      };
    }
    if (priorStatus === "failed") {
      return {
        patch: {
          ...baseClearLock,
          resendStatus: "failed",
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "failed",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: currentAttempts,
        resendLastError: safeError,
      };
    }
    const nextAttempts =
      mode === "scheduled" ? currentAttempts + 1 : currentAttempts;
    if (mode === "scheduled" && nextAttempts >= MAX_SCHEDULED_RESEND_RETRIES) {
      return {
        patch: {
          ...baseClearLock,
          resendStatus: "failed",
          resendVerifyAttempts: nextAttempts,
          resendNextCheckAt: undefined,
          resendLastError: safeError,
        },
        resendStatus: "failed",
        resendRawStatus: domain.resendRawStatus,
        resendVerifyAttempts: nextAttempts,
        resendLastError: safeError,
      };
    }
    const nextCheckAt =
      mode === "manual" &&
      typeof domain.resendNextCheckAt === "number" &&
      domain.resendNextCheckAt > nowMs
        ? domain.resendNextCheckAt
        : nowMs + getNextDnsRetryDelayMs(Math.max(1, nextAttempts));
    return {
      patch: {
        ...baseClearLock,
        resendStatus: "pending",
        resendVerifyAttempts: nextAttempts,
        resendNextCheckAt: nextCheckAt,
        resendLastError: safeError,
      },
      resendStatus: "pending",
      resendRawStatus: domain.resendRawStatus,
      resendVerifyAttempts: nextAttempts,
      resendNextCheckAt: nextCheckAt,
      resendLastError: safeError,
    };
  }

  // outcome.kind === "ok"
  const normalized = normalizeResendDomainStatus(
    outcome.rawStatus ?? outcome.status
  );
  const safeRecords =
    outcome.records !== undefined
      ? sanitizeResendRecords(outcome.records)
      : undefined;
  const safeRegion =
    outcome.region !== undefined
      ? (sanitizeCopyableDnsField(outcome.region, MAX_RESEND_META_FIELD_BYTES) ??
        undefined)
      : undefined;
  const safeReturnPath =
    outcome.returnPath !== undefined
      ? (sanitizeCopyableDnsField(
          outcome.returnPath,
          MAX_RESEND_RECORD_HOST_BYTES
        ) ?? undefined)
      : undefined;

  const commonMetadata: Partial<Doc<"domains">> = {
    ...baseClearLock,
    resendRawStatus: normalized.rawStatus,
    ...(safeRecords !== undefined ? { resendRecords: safeRecords } : {}),
    ...(safeRegion !== undefined ? { resendRegion: safeRegion } : {}),
    ...(safeReturnPath !== undefined ? { resendReturnPath: safeReturnPath } : {}),
  };

  if (normalized.status === "verified") {
    return {
      patch: {
        ...commonMetadata,
        resendStatus: "verified",
        resendLastVerifiedAt:
          priorStatus === "verified"
            ? (domain.resendLastVerifiedAt ?? nowMs)
            : nowMs,
        resendVerifyAttempts: 0,
        resendNextCheckAt: undefined,
        resendLastError: undefined,
      },
      resendStatus: "verified",
      resendRawStatus: normalized.rawStatus,
      resendVerifyAttempts: 0,
    };
  }

  // Manual eventual-consistency grace: Resend POST /verify is async, so an immediate GET
  // milliseconds later can still return pre-trigger "failed"/"partially_failed". Re-arm
  // bounded cron re-check so the async completion is caught cleanly.
  if (
    normalized.status === "failed" &&
    mode === "manual" &&
    outcome.verifyTriggered === true &&
    priorStatus === "failed"
  ) {
    const nextCheckAt = nowMs + FIRST_AUTO_CHECK_DELAY_MS;
    const safeError = sanitizeDnsText(
      "Resend verification check triggered — awaiting DNS confirmation.",
      MAX_DNS_ERROR_BYTES
    );
    return {
      patch: {
        ...commonMetadata,
        resendStatus: "pending",
        resendVerifyAttempts: 0,
        resendNextCheckAt: nextCheckAt,
        resendLastError: safeError,
      },
      resendStatus: "pending",
      resendRawStatus: normalized.rawStatus,
      resendVerifyAttempts: 0,
      resendNextCheckAt: nextCheckAt,
      resendLastError: safeError,
    };
  }

  if (normalized.status === "failed") {
    const safeError = sanitizeDnsText(
      outcome.errorMessage ??
        "Resend DNS verification failed — check your Resend DNS records and click Verify now.",
      MAX_DNS_ERROR_BYTES
    );
    return {
      patch: {
        ...commonMetadata,
        resendStatus: "failed",
        resendNextCheckAt: undefined,
        resendLastError: safeError,
      },
      resendStatus: "failed",
      resendRawStatus: normalized.rawStatus,
      resendVerifyAttempts: currentAttempts,
      resendLastError: safeError,
    };
  }

  // normalized.status === "pending" (not_started / pending / partially_verified / temporary_failure)
  if (mode === "manual") {
    const transitioningIntoPending = priorStatus !== "pending";
    const nextAttempts = transitioningIntoPending ? 0 : currentAttempts;
    const delayMs =
      transitioningIntoPending || nextAttempts === 0
        ? FIRST_AUTO_CHECK_DELAY_MS
        : getNextDnsRetryDelayMs(Math.max(1, nextAttempts));
    const nextCheckAt = nowMs + delayMs;
    const pendingError =
      normalized.rawStatus === "temporary_failure"
        ? sanitizeDnsText(
            "Resend reported a temporary DNS check failure — automatic re-checks remain active.",
            MAX_DNS_ERROR_BYTES
          )
        : undefined;
    return {
      patch: {
        ...commonMetadata,
        resendStatus: "pending",
        resendVerifyAttempts: nextAttempts,
        resendNextCheckAt: nextCheckAt,
        resendLastError: pendingError,
      },
      resendStatus: "pending",
      resendRawStatus: normalized.rawStatus,
      resendVerifyAttempts: nextAttempts,
      resendNextCheckAt: nextCheckAt,
      resendLastError: pendingError,
    };
  }

  // Scheduled pending
  const nextAttempts = currentAttempts + 1;
  if (nextAttempts >= MAX_SCHEDULED_RESEND_RETRIES) {
    const safeError = sanitizeDnsText(
      "Resend verification failed after maximum scheduled retries — verify your DNS records and click Verify now.",
      MAX_DNS_ERROR_BYTES
    );
    return {
      patch: {
        ...commonMetadata,
        resendStatus: "failed",
        resendVerifyAttempts: nextAttempts,
        resendNextCheckAt: undefined,
        resendLastError: safeError,
      },
      resendStatus: "failed",
      resendRawStatus: normalized.rawStatus,
      resendVerifyAttempts: nextAttempts,
      resendLastError: safeError,
    };
  }

  const nextCheckAt = nowMs + getNextDnsRetryDelayMs(Math.max(1, nextAttempts));
  const pendingError =
    normalized.rawStatus === "temporary_failure"
      ? sanitizeDnsText(
          "Resend reported a temporary DNS check failure — retrying automatically.",
          MAX_DNS_ERROR_BYTES
        )
      : undefined;
  return {
    patch: {
      ...commonMetadata,
      resendStatus: "pending",
      resendVerifyAttempts: nextAttempts,
      resendNextCheckAt: nextCheckAt,
      resendLastError: pendingError,
    },
    resendStatus: "pending",
    resendRawStatus: normalized.rawStatus,
    resendVerifyAttempts: nextAttempts,
    resendNextCheckAt: nextCheckAt,
    resendLastError: pendingError,
  };
}

/**
 * Lists up to `MAX_SCHEDULED_VERIFY_BATCH` combined rows across:
 * 1. Stale `"verifying"` DNS rows (`dnsNextCheckAt > 0 && <= nowMs`)
 * 2. Due `"pending"` DNS rows (`dnsNextCheckAt > 0 && <= nowMs`)
 * 3. Due `"pending"` Resend-only rows (`resendNextCheckAt > 0 && <= nowMs`, deduped against 1 & 2)
 * Always uses strict numeric lower bounds `gt(..., 0)` so `undefined` docs never starve due rows.
 */
export async function listDueVerificationDomainsHandler(
  ctx: QueryCtx,
  args: { nowMs: number; limit?: number; includeResendOnly?: boolean }
) {
  const rawLimit =
    typeof args.limit === "number" && Number.isFinite(args.limit)
      ? args.limit
      : MAX_SCHEDULED_VERIFY_BATCH;
  const cap = Math.max(
    1,
    Math.min(MAX_SCHEDULED_VERIFY_BATCH, Math.floor(rawLimit))
  );
  const includeResendOnly = args.includeResendOnly !== false;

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

  const seen = new Set<string>();
  const staleVerifyingIds = staleVerifying.map((d) => {
    seen.add(String(d._id));
    return d._id;
  });

  const remainingAfterStale = cap - staleVerifyingIds.length;
  const duePendingIds: Id<"domains">[] = [];
  const dueResendOnlyIds: Id<"domains">[] = [];

  if (remainingAfterStale > 0) {
    const pendingCandidates = await ctx.db
      .query("domains")
      .withIndex("by_dns_state_next_check", (q) =>
        q
          .eq("dnsVerificationState", "pending")
          .gt("dnsNextCheckAt", 0)
          .lte("dnsNextCheckAt", args.nowMs)
      )
      .order("asc")
      .take(remainingAfterStale);

    const resendCandidates = includeResendOnly
      ? await ctx.db
          .query("domains")
          .withIndex("by_resend_status_next_check", (q) =>
            q
              .eq("resendStatus", "pending")
              .gt("resendNextCheckAt", 0)
              .lte("resendNextCheckAt", args.nowMs)
          )
          .order("asc")
          .take(cap)
      : [];

    // Fair-share reserve: guarantee Resend-only domains up to min(3, floor(remaining / 2))
    // slots so DNS-pending bursts cannot starve Resend verification, while spilling any unused
    // slots cleanly back to DNS-pending (and vice versa) so total stays <= cap with zero waste.
    const pendingSet = new Set(pendingCandidates.map((d) => String(d._id)));
    const uniqueResendOnly = resendCandidates.filter((d) => {
      const key = String(d._id);
      return !seen.has(key) && !pendingSet.has(key);
    });

    const resendReserve = includeResendOnly
      ? Math.min(3, Math.floor(remainingAfterStale / 2))
      : 0;
    const targetResendMin = Math.min(resendReserve, uniqueResendOnly.length);
    const maxPendingSlots = remainingAfterStale - targetResendMin;

    for (const candidate of pendingCandidates) {
      if (duePendingIds.length >= maxPendingSlots) break;
      const key = String(candidate._id);
      if (seen.has(key)) continue;
      seen.add(key);
      duePendingIds.push(candidate._id);
    }

    const remainingForResend =
      cap - staleVerifyingIds.length - duePendingIds.length;
    if (includeResendOnly && remainingForResend > 0) {
      for (const candidate of resendCandidates) {
        if (dueResendOnlyIds.length >= remainingForResend) break;
        const key = String(candidate._id);
        if (seen.has(key)) continue;
        seen.add(key);
        dueResendOnlyIds.push(candidate._id);
      }
    }
  }

  return {
    staleVerifyingIds,
    duePendingIds,
    dueResendOnlyIds,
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

  // Also clean up any matching or expired Resend lock held by the crashed verification run
  const shouldClearResendLock =
    Boolean(domain.resendVerifyLockId) &&
    (domain.resendVerifyLockId === domain.dnsVerifyLockId ||
      typeof domain.resendVerifyLeaseUntil !== "number" ||
      domain.resendVerifyLeaseUntil <= nowMs);
  const resendCleanupPatch: Partial<Doc<"domains">> = {};
  if (shouldClearResendLock) {
    resendCleanupPatch.resendVerifyLockId = undefined;
    resendCleanupPatch.resendVerifyLeaseUntil = undefined;
    if (domain.status === "suspended") {
      resendCleanupPatch.resendNextCheckAt = undefined;
    } else if (domain.resendStatus === "pending") {
      const nextResendAttempts = (domain.resendVerifyAttempts ?? 0) + 1;
      if (nextResendAttempts >= MAX_SCHEDULED_RESEND_RETRIES) {
        resendCleanupPatch.resendStatus = "failed";
        resendCleanupPatch.resendVerifyAttempts = nextResendAttempts;
        resendCleanupPatch.resendNextCheckAt = undefined;
        resendCleanupPatch.resendLastError = sanitizeDnsText(
          "Resend verification failed after maximum scheduled retries — verify your DNS records and click Verify now.",
          MAX_DNS_ERROR_BYTES
        );
      } else {
        resendCleanupPatch.resendVerifyAttempts = nextResendAttempts;
        resendCleanupPatch.resendNextCheckAt = nowMs;
      }
    }
  } else if (domain.status === "suspended" && domain.resendNextCheckAt !== undefined) {
    resendCleanupPatch.resendNextCheckAt = undefined;
  }

  if (domain.status === "suspended") {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      ...resendCleanupPatch,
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
      ...resendCleanupPatch,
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
      ...resendCleanupPatch,
    });
    return { recovered: true, nextState: "failed" };
  }

  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "pending",
    dnsNextCheckAt: nowMs,
    dnsVerifyLockId: undefined,
    dnsVerifyPreviousState: undefined,
    ...resendCleanupPatch,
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
  resendDomainId?: string;
  resendStatus?: ResendDomainStatus;
  resendLockId?: string;
  resendVerifyAttempts?: number;
  resendNextCheckAt?: number;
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
    if (domain.dnsNextCheckAt !== undefined || domain.resendNextCheckAt !== undefined) {
      await ctx.db.patch(args.domainId, {
        dnsNextCheckAt: undefined,
        resendNextCheckAt: undefined,
      });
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
      if (domain.dnsNextCheckAt !== undefined) {
        await ctx.db.patch(args.domainId, {
          dnsVerificationState: "failed",
          dnsNextCheckAt: undefined,
        });
      }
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

  // Unified Resend CAS lock acquisition:
  // - Manual mode: acquire Resend lock when `resendDomainId` is valid and no active Resend lease exists.
  //   If another Resend sync/verify lease is active, omit `resendLockId` so local DNS still runs safely!
  // - Scheduled mode: acquire Resend lock ONLY when Resend is genuinely pending & due (`resendNextCheckAt <= nowMs`)
  //   and under retry cap (never polls already-verified, terminal-failed, or not-yet-due Resend domains!).
  const cleanResendDomainId =
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim())
      ? domain.resendDomainId.trim()
      : undefined;
  const hasActiveResendLease =
    Boolean(domain.resendVerifyLockId) &&
    typeof domain.resendVerifyLeaseUntil === "number" &&
    domain.resendVerifyLeaseUntil > nowMs;
  const hadExpiredResendLease =
    Boolean(domain.resendVerifyLockId) && !hasActiveResendLease;

  let resendAttemptsForClaim = domain.resendVerifyAttempts ?? 0;
  let resendLockId: string | undefined;
  const resendPatch: Partial<Doc<"domains">> = {};

  if (cleanResendDomainId && !hasActiveResendLease) {
    if (args.mode === "manual") {
      resendLockId = lockId;
      resendPatch.resendVerifyLockId = lockId;
      resendPatch.resendVerifyLeaseUntil = nowMs + DNS_VERIFY_LEASE_MS;
    } else {
      // Scheduled mode: handle expired-lease crash increment before checking retry cap
      if (hadExpiredResendLease && domain.resendStatus === "pending") {
        resendAttemptsForClaim += 1;
        if (resendAttemptsForClaim >= MAX_SCHEDULED_RESEND_RETRIES) {
          resendPatch.resendStatus = "failed";
          resendPatch.resendVerifyAttempts = resendAttemptsForClaim;
          resendPatch.resendNextCheckAt = undefined;
          resendPatch.resendVerifyLockId = undefined;
          resendPatch.resendVerifyLeaseUntil = undefined;
        }
      }

      const isResendDue =
        domain.resendStatus === "pending" &&
        typeof domain.resendNextCheckAt === "number" &&
        domain.resendNextCheckAt > 0 &&
        domain.resendNextCheckAt <= nowMs &&
        resendAttemptsForClaim < MAX_SCHEDULED_RESEND_RETRIES;

      if (isResendDue) {
        resendLockId = lockId;
        resendPatch.resendVerifyLockId = lockId;
        resendPatch.resendVerifyLeaseUntil = nowMs + DNS_VERIFY_LEASE_MS;
        if (hadExpiredResendLease) {
          resendPatch.resendVerifyAttempts = resendAttemptsForClaim;
        }
      }
    }
  }

  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "verifying",
    dnsVerifyPreviousState: priorState,
    dnsNextCheckAt: nowMs + DNS_VERIFY_LEASE_MS,
    dnsVerifyLockId: lockId,
    ...(args.mode === "manual" ? { lastManualVerifyAt: nowMs } : {}),
    ...resendPatch,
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
    ...(cleanResendDomainId ? { resendDomainId: cleanResendDomainId } : {}),
    ...(domain.resendStatus ? { resendStatus: domain.resendStatus } : {}),
    ...(resendLockId ? { resendLockId } : {}),
    ...(cleanResendDomainId
      ? {
          resendVerifyAttempts: resendAttemptsForClaim,
          resendNextCheckAt: domain.resendNextCheckAt,
        }
      : {}),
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
    resendLockId?: string;
    checkedResendDomainId?: string;
    resendOutcome?: PersistedResendOutcome;
  },
  nowMs: number = Date.now()
): Promise<{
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
      ...(domain.resendStatus ? { resendStatus: domain.resendStatus } : {}),
      ...(domain.resendRawStatus ? { resendRawStatus: domain.resendRawStatus } : {}),
      ...(domain.resendVerifyAttempts !== undefined
        ? { resendVerifyAttempts: domain.resendVerifyAttempts }
        : {}),
      ...(domain.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: domain.resendNextCheckAt }
        : {}),
      ...(domain.resendLastError ? { resendLastError: domain.resendLastError } : {}),
    };
  }

  // Determine whether this run holds a valid Resend CAS lock matching the exact checked resendDomainId
  const ownsResendLock =
    Boolean(args.resendLockId) && domain.resendVerifyLockId === args.resendLockId;
  const canApplyResendPatch =
    ownsResendLock &&
    domain.status !== "suspended" &&
    Boolean(args.checkedResendDomainId) &&
    domain.resendDomainId === args.checkedResendDomainId &&
    args.resendOutcome !== undefined;

  const computedResend = canApplyResendPatch
    ? computeResendVerificationPatch({
        domain,
        mode: args.mode,
        outcome: args.resendOutcome!,
        nowMs,
      })
    : null;

  const resendPatch: Partial<Doc<"domains">> = computedResend
    ? computedResend.patch
    : ownsResendLock
      ? {
          resendVerifyLockId: undefined,
          resendVerifyLeaseUntil: undefined,
          ...(domain.status === "suspended"
            ? { resendNextCheckAt: undefined }
            : {}),
        }
      : {};

  const resendMeta = computedResend
    ? {
        resendStatus: computedResend.resendStatus,
        ...(computedResend.resendRawStatus
          ? { resendRawStatus: computedResend.resendRawStatus }
          : {}),
        resendVerifyAttempts: computedResend.resendVerifyAttempts,
        ...(computedResend.resendNextCheckAt !== undefined
          ? { resendNextCheckAt: computedResend.resendNextCheckAt }
          : {}),
        ...(computedResend.resendLastError
          ? { resendLastError: computedResend.resendLastError }
          : {}),
      }
    : {
        ...(domain.resendStatus ? { resendStatus: domain.resendStatus } : {}),
        ...(domain.resendRawStatus
          ? { resendRawStatus: domain.resendRawStatus }
          : {}),
        ...(domain.resendVerifyAttempts !== undefined
          ? { resendVerifyAttempts: domain.resendVerifyAttempts }
          : {}),
        ...(domain.resendNextCheckAt !== undefined
          ? { resendNextCheckAt: domain.resendNextCheckAt }
          : {}),
        ...(domain.resendLastError
          ? { resendLastError: domain.resendLastError }
          : {}),
      };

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
      ...(ownsResendLock
        ? {
            resendVerifyLockId: undefined,
            resendVerifyLeaseUntil: undefined,
            ...(domain.status === "suspended"
              ? { resendNextCheckAt: undefined }
              : {}),
          }
        : {}),
    });
    return {
      applied: false,
      status: domain.status,
      dkimStatus: domain.dkimStatus ?? "pending",
      dnsVerificationState: restoredState,
      attempts: domain.dnsVerificationAttempts ?? 0,
      nextCheckAt: restoredNextCheck,
      ...(domain.resendStatus ? { resendStatus: domain.resendStatus } : {}),
      ...(domain.resendRawStatus ? { resendRawStatus: domain.resendRawStatus } : {}),
    };
  }

  const safeChecks = sanitizeChecksForStorage(args.checks);
  const safeError = args.errorSummary
    ? sanitizeDnsText(args.errorSummary, MAX_DNS_ERROR_BYTES)
    : undefined;
  const currentAttempts = domain.dnsVerificationAttempts ?? 0;
  const priorState = domain.dnsVerifyPreviousState;
  const wasSendReady = isDomainSendReady(domain);
  const wasFirstVerification = domain.verifiedAt === undefined;
  const wasResendVerified = isDomainResendVerified(domain);
  const emitResendVerifiedIfTransitioned = async () => {
    if (
      computedResend !== null &&
      domain.status !== "suspended" &&
      !wasResendVerified &&
      computedResend.resendStatus === "verified"
    ) {
      await insertActivationMilestone(
        ctx,
        args.domainId,
        "resend_verified",
        {
          fromFallback: wasSendReady && !wasResendVerified,
          source: args.mode === "manual" ? "manual_verify" : "scheduled_verify",
        },
        nowMs
      );
    }
  };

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
      ...resendPatch,
    });
    const nextIsSendReady = isDomainSendReady({
      ...domain,
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      dnsVerifyPreviousState: undefined,
    });
    if (!wasSendReady && nextIsSendReady) {
      await insertActivationMilestone(
        ctx,
        args.domainId,
        "domain_verified",
        { firstTime: wasFirstVerification },
        nowMs
      );
    }
    await emitResendVerifiedIfTransitioned();
    return {
      applied: true,
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      attempts: currentAttempts,
      ...resendMeta,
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
        ...resendPatch,
      });
      await emitResendVerifiedIfTransitioned();
      return {
        applied: true,
        status: "active",
        dkimStatus: restoredDkimStatus,
        dnsVerificationState: restoredState,
        attempts: currentAttempts,
        ...resendMeta,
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
      ...resendPatch,
    });
    await emitResendVerifiedIfTransitioned();
    return {
      applied: true,
      status: nextStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: currentAttempts,
      ...resendMeta,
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
      ...resendPatch,
    });
    await emitResendVerifiedIfTransitioned();
    return {
      applied: true,
      status: "failed",
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: currentAttempts,
      ...resendMeta,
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
        "DNS verification failed after maximum scheduled retries — update your records and click Verify now",
      dnsLastChecks: safeChecks,
      ...resendPatch,
    });
    await emitResendVerifiedIfTransitioned();
    return {
      applied: true,
      status: terminalStatus,
      dkimStatus: nextDkimStatus,
      dnsVerificationState: "failed",
      attempts: nextAttempts,
      ...resendMeta,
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
    ...resendPatch,
  });
  await emitResendVerifiedIfTransitioned();

  return {
    applied: true,
    status: pendingStatus,
    dkimStatus: nextDkimStatus,
    dnsVerificationState: "pending",
    attempts: nextAttempts,
    nextCheckAt,
    ...resendMeta,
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
  const clearMatchingResendLock: Partial<Doc<"domains">> =
    domain.resendVerifyLockId === args.lockId
      ? {
          resendVerifyLockId: undefined,
          resendVerifyLeaseUntil: undefined,
        }
      : {};

  if (domain.status === "suspended") {
    await ctx.db.patch(args.domainId, {
      dnsVerificationState: "failed",
      dnsNextCheckAt: undefined,
      dnsVerifyLockId: undefined,
      dnsVerifyPreviousState: undefined,
      ...clearMatchingResendLock,
      ...(domain.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: undefined }
        : {}),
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
      ...clearMatchingResendLock,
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
      ...clearMatchingResendLock,
    });
    return;
  }

  await ctx.db.patch(args.domainId, {
    dnsVerificationState: "pending",
    dnsNextCheckAt: nowMs + FIRST_AUTO_CHECK_DELAY_MS,
    dnsVerifyLockId: undefined,
    dnsVerifyPreviousState: undefined,
    ...clearMatchingResendLock,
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
          ...(domain.resendVerifyLockId &&
          domain.resendVerifyLockId === domain.dnsVerifyLockId
            ? {
                resendVerifyLockId: undefined,
                resendVerifyLeaseUntil: undefined,
              }
            : {}),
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

export interface ClaimedResendSync {
  domainId: Id<"domains">;
  domainName: string;
  existingResendDomainId?: string;
  isLocallySendReady: boolean;
  lockId: string;
}

/**
 * Atomically claims a Resend domain create/lookup sync for an authenticated Pro owner:
 * - Enforces owner check (uniform Unauthorized error), rejects suspended domains,
 *   and blocks reserved platform domains BEFORE acquiring any lock or rate-limit stamp.
 * - Rejects concurrent unexpired DNS verify or Resend sync/verify leases.
 * - Enforces per-domain 10s cooldown (`resendLastSyncAttemptAt`), per-owner 10s cooldown
 *   (`users.lastResendSyncAt`), and rolling UTC 24h cap (`MAX_DAILY_RESEND_SYNCS_PER_OWNER = 20`),
 *   stamping timestamps at claim time so failed syncs cannot bypass rate limits.
 */
export async function claimResendSyncHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    ownerClerkId: string;
    ownerEmail?: string;
    ownerName?: string;
  },
  env: Record<string, string | undefined> = process.env,
  nowMs: number = Date.now()
): Promise<ClaimedResendSync> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.ownerId !== args.ownerClerkId) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot be synced with Resend");
  }
  if (isReservedPlatformResendDomain(domain.name, env)) {
    throw new Error(
      "This reserved platform domain cannot be synced as a custom sending domain"
    );
  }

  // Mutual exclusion with active DNS verification or Resend sync/verify lease
  if (
    domain.dnsVerificationState === "verifying" &&
    typeof domain.dnsNextCheckAt === "number" &&
    domain.dnsNextCheckAt > nowMs
  ) {
    throw new Error("DNS verification is already in progress for this domain");
  }
  if (
    domain.resendVerifyLockId &&
    typeof domain.resendVerifyLeaseUntil === "number" &&
    domain.resendVerifyLeaseUntil > nowMs
  ) {
    throw new Error("Resend sync or verification is already in progress for this domain");
  }

  // Per-domain 10s cooldown
  const lastDomainSync = domain.resendLastSyncAttemptAt ?? 0;
  if (lastDomainSync > 0 && nowMs - lastDomainSync < RESEND_SYNC_COOLDOWN_MS) {
    const remainingMs = Math.max(1000, RESEND_SYNC_COOLDOWN_MS - (nowMs - lastDomainSync));
    throw new Error(
      `Please wait a few seconds before syncing this domain with Resend again (retry_after_ms:${remainingMs})`
    );
  }

  // Per-owner 10s cooldown + rolling UTC daily cap anchored in internal-only
  // `resendSyncRateLimits` (immune to domain delete/recreate AND self-service `users.remove`).
  const dayKey = toUtcDayKey(nowMs);
  const existingLimit = await ctx.db
    .query("resendSyncRateLimits")
    .withIndex("by_owner_clerk_id", (q) => q.eq("ownerClerkId", args.ownerClerkId))
    .first();

  if (existingLimit) {
    const lastOwnerSync = existingLimit.lastSyncAt ?? 0;
    if (lastOwnerSync > 0 && nowMs - lastOwnerSync < RESEND_SYNC_COOLDOWN_MS) {
      const remainingMs = Math.max(1000, RESEND_SYNC_COOLDOWN_MS - (nowMs - lastOwnerSync));
      throw new Error(
        `Please wait a few seconds before syncing another domain with Resend (retry_after_ms:${remainingMs})`
      );
    }
    const todayCount =
      existingLimit.dayKey === dayKey ? existingLimit.dailyCount : 0;
    if (todayCount >= MAX_DAILY_RESEND_SYNCS_PER_OWNER) {
      throw new Error(
        `Daily Resend domain sync limit reached (max ${MAX_DAILY_RESEND_SYNCS_PER_OWNER} per day)`
      );
    }
    await ctx.db.patch(existingLimit._id, {
      lastSyncAt: nowMs,
      dayKey,
      dailyCount: todayCount + 1,
    });
  } else {
    await ctx.db.insert("resendSyncRateLimits", {
      ownerClerkId: args.ownerClerkId,
      lastSyncAt: nowMs,
      dayKey,
      dailyCount: 1,
    });
  }

  const lockId = createResendLockId(nowMs);
  await ctx.db.patch(args.domainId, {
    resendVerifyLockId: lockId,
    resendVerifyLeaseUntil: nowMs + DNS_VERIFY_LEASE_MS,
    resendLastSyncAttemptAt: nowMs,
  });

  const cleanExistingId =
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim())
      ? domain.resendDomainId.trim()
      : undefined;

  return {
    domainId: domain._id,
    domainName: domain.name,
    ...(cleanExistingId ? { existingResendDomainId: cleanExistingId } : {}),
    isLocallySendReady: isDomainSendReady(domain),
    lockId,
  };
}

/**
 * Atomically persists synced Resend domain metadata & exact DNS records with CAS fencing,
 * `.take(2)` self-excluding cross-tenant `by_resend_domain_id` guard, mutation-side byte bounds,
 * and proper reset of retry attempts/verified timestamp when `resendDomainId` changes.
 */
export async function applyResendSyncResultHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    lockId: string;
    resendDomainId: string;
    status: ResendDomainStatus;
    rawStatus: string;
    region?: string;
    returnPath?: string;
    records: ResendDnsRecord[];
  },
  nowMs: number = Date.now()
): Promise<{
  applied: boolean;
  rejectedCode?: "lock_lost" | "suspended" | "invalid_id" | "collision";
  errorMessage?: string;
  resendDomainId: string;
  resendStatus: ResendDomainStatus;
  resendRawStatus: string;
  resendRegion?: string;
  resendReturnPath?: string;
  resendRecords: ResendDnsRecord[];
  resendSyncedAt: number;
  resendNextCheckAt?: number;
}> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  if (domain.resendVerifyLockId !== args.lockId) {
    return {
      applied: false,
      rejectedCode: "lock_lost",
      errorMessage: "Resend sync or verification is already in progress for this domain",
      resendDomainId: domain.resendDomainId ?? "",
      resendStatus: domain.resendStatus ?? "pending",
      resendRawStatus: domain.resendRawStatus ?? "unknown",
      ...(domain.resendRegion ? { resendRegion: domain.resendRegion } : {}),
      ...(domain.resendReturnPath
        ? { resendReturnPath: domain.resendReturnPath }
        : {}),
      resendRecords: domain.resendRecords ?? [],
      resendSyncedAt: domain.resendSyncedAt ?? nowMs,
      ...(domain.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: domain.resendNextCheckAt }
        : {}),
    };
  }

  // Return discriminated rejections (instead of throwing after `ctx.db.patch`) so Convex
  // commits the atomic lock release and `resendLastError` cleanly instead of rolling them back.
  if (domain.status === "suspended") {
    const errorMessage = "Domain is suspended and cannot be synced with Resend";
    await ctx.db.patch(args.domainId, {
      resendVerifyLockId: undefined,
      resendVerifyLeaseUntil: undefined,
      resendNextCheckAt: undefined,
    });
    return {
      applied: false,
      rejectedCode: "suspended",
      errorMessage,
      resendDomainId: domain.resendDomainId ?? "",
      resendStatus: domain.resendStatus ?? "failed",
      resendRawStatus: domain.resendRawStatus ?? "unknown",
      resendRecords: domain.resendRecords ?? [],
      resendSyncedAt: domain.resendSyncedAt ?? nowMs,
    };
  }

  const cleanResendId = sanitizeCopyableDnsField(
    args.resendDomainId,
    MAX_RESEND_DOMAIN_ID_BYTES
  );
  if (!cleanResendId || !RESEND_DOMAIN_ID_RE.test(cleanResendId)) {
    const errorMessage = "Invalid Resend domain identifier";
    await ctx.db.patch(args.domainId, {
      resendVerifyLockId: undefined,
      resendVerifyLeaseUntil: undefined,
    });
    return {
      applied: false,
      rejectedCode: "invalid_id",
      errorMessage,
      resendDomainId: domain.resendDomainId ?? "",
      resendStatus: domain.resendStatus ?? "pending",
      resendRawStatus: domain.resendRawStatus ?? "unknown",
      resendRecords: domain.resendRecords ?? [],
      resendSyncedAt: domain.resendSyncedAt ?? nowMs,
    };
  }

  // O(1) `.take(2)` collision check rejecting any OTHER HustleMail domain holding this resendDomainId
  const conflicting = await ctx.db
    .query("domains")
    .withIndex("by_resend_domain_id", (q) => q.eq("resendDomainId", cleanResendId))
    .take(2);
  if (conflicting.some((row) => row._id !== args.domainId)) {
    const errorMessage = "Resend domain is already linked to another HustleMail domain";
    await ctx.db.patch(args.domainId, {
      resendVerifyLockId: undefined,
      resendVerifyLeaseUntil: undefined,
      resendLastError: sanitizeDnsText(`${errorMessage}.`, MAX_DNS_ERROR_BYTES),
    });
    return {
      applied: false,
      rejectedCode: "collision",
      errorMessage,
      resendDomainId: domain.resendDomainId ?? "",
      resendStatus: domain.resendStatus ?? "pending",
      resendRawStatus: domain.resendRawStatus ?? "unknown",
      resendRecords: domain.resendRecords ?? [],
      resendSyncedAt: domain.resendSyncedAt ?? nowMs,
    };
  }

  const normalized = normalizeResendDomainStatus(args.rawStatus ?? args.status);
  const safeRecords = sanitizeResendRecords(args.records);
  const safeRegion =
    args.region !== undefined
      ? (sanitizeCopyableDnsField(args.region, MAX_RESEND_META_FIELD_BYTES) ??
        undefined)
      : undefined;
  const safeReturnPath =
    args.returnPath !== undefined
      ? (sanitizeCopyableDnsField(
          args.returnPath,
          MAX_RESEND_RECORD_HOST_BYTES
        ) ?? undefined)
      : undefined;

  const idChanged = domain.resendDomainId !== cleanResendId;
  const wasResendVerified = isDomainResendVerified(domain);
  const wasSendReady = isDomainSendReady(domain);
  // Reset attempt counter on ID change, verified status, or recovery from non-pending (e.g. failed -> pending);
  // preserve attempts only when refreshing an already-pending domain so re-sync cannot extend an active budget.
  const nextAttempts =
    idChanged || normalized.status === "verified" || domain.resendStatus !== "pending"
      ? 0
      : (domain.resendVerifyAttempts ?? 0);
  const nextVerifiedAt =
    normalized.status === "verified"
      ? !idChanged && domain.resendStatus === "verified"
        ? (domain.resendLastVerifiedAt ?? nowMs)
        : nowMs
      : idChanged
        ? undefined
        : domain.resendLastVerifiedAt;
  const nextCheckAt =
    normalized.status === "pending"
      ? !idChanged &&
        typeof domain.resendNextCheckAt === "number" &&
        domain.resendNextCheckAt > nowMs
        ? domain.resendNextCheckAt
        : nowMs + FIRST_AUTO_CHECK_DELAY_MS
      : undefined;

  await ctx.db.patch(args.domainId, {
    resendDomainId: cleanResendId,
    resendRegion: safeRegion,
    resendStatus: normalized.status,
    resendRawStatus: normalized.rawStatus,
    resendReturnPath: safeReturnPath,
    resendRecords: safeRecords,
    resendSyncedAt: nowMs,
    resendLastVerifiedAt: nextVerifiedAt,
    resendVerifyAttempts: nextAttempts,
    resendNextCheckAt: nextCheckAt,
    resendVerifyLockId: undefined,
    resendVerifyLeaseUntil: undefined,
    resendLastError: undefined,
  });

  if (
    normalized.status === "verified" &&
    (!wasResendVerified || idChanged)
  ) {
    await insertActivationMilestone(
      ctx,
      args.domainId,
      "resend_verified",
      {
        fromFallback: wasSendReady && !wasResendVerified,
        source: "sync",
      },
      nowMs
    );
  }

  return {
    applied: true,
    resendDomainId: cleanResendId,
    resendStatus: normalized.status,
    resendRawStatus: normalized.rawStatus,
    ...(safeRegion ? { resendRegion: safeRegion } : {}),
    ...(safeReturnPath ? { resendReturnPath: safeReturnPath } : {}),
    resendRecords: safeRecords,
    resendSyncedAt: nowMs,
    ...(nextCheckAt !== undefined ? { resendNextCheckAt: nextCheckAt } : {}),
  };
}

/**
 * Releases a Resend CAS lock on failure/throw WITHOUT clobbering existing `"verified"`
 * status or disarming a pending scheduled re-check.
 */
export async function releaseResendLockHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    lockId: string;
    errorMessage?: string;
    restoreNextCheckAt?: number;
  },
  nowMs: number = Date.now()
): Promise<void> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain || domain.resendVerifyLockId !== args.lockId) return;

  const patch: Partial<Doc<"domains">> = {
    resendVerifyLockId: undefined,
    resendVerifyLeaseUntil: undefined,
  };

  if (args.errorMessage) {
    patch.resendLastError = sanitizeDnsText(args.errorMessage, MAX_DNS_ERROR_BYTES);
  }

  if (domain.status === "suspended") {
    patch.resendNextCheckAt = undefined;
  } else if (domain.resendStatus === "pending") {
    if (
      typeof args.restoreNextCheckAt === "number" &&
      args.restoreNextCheckAt > nowMs
    ) {
      patch.resendNextCheckAt = args.restoreNextCheckAt;
    } else if (
      typeof domain.resendNextCheckAt !== "number" ||
      domain.resendNextCheckAt <= nowMs
    ) {
      patch.resendNextCheckAt = nowMs + FIRST_AUTO_CHECK_DELAY_MS;
    }
  }

  await ctx.db.patch(args.domainId, patch);
}

export interface ClaimedResendVerification {
  claimed: true;
  domainId: Id<"domains">;
  domainName: string;
  resendDomainId: string;
  resendStatus: ResendDomainStatus;
  lockId: string;
  previousAttempts: number;
}

/**
 * Atomically claims a Resend-only scheduled verification candidate (`dueResendOnlyIds`).
 * Self-heals suspended / missing-ID / exhausted rows so unclaimable docs can never pin
 * the front of `by_resend_status_next_check` and starve healthy domains.
 * Increments `resendVerifyAttempts` on expired-lease crash recovery (terminalizing at 12)
 * so deterministic action crashes cannot loop indefinitely.
 */
export async function claimResendVerificationHandler(
  ctx: MutationCtx,
  args: { domainId: Id<"domains"> },
  nowMs: number = Date.now()
): Promise<ClaimedResendVerification | { claimed: false; skipReason: string }> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    return { claimed: false, skipReason: "deleted" };
  }

  // Self-heal suspended rows off the pending index
  if (domain.status === "suspended") {
    if (
      domain.resendNextCheckAt !== undefined ||
      domain.resendVerifyLockId !== undefined ||
      domain.resendVerifyLeaseUntil !== undefined
    ) {
      await ctx.db.patch(args.domainId, {
        resendNextCheckAt: undefined,
        resendVerifyLockId: undefined,
        resendVerifyLeaseUntil: undefined,
      });
    }
    return { claimed: false, skipReason: "suspended" };
  }

  const cleanResendId =
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim())
      ? domain.resendDomainId.trim()
      : null;

  if (!cleanResendId) {
    if (domain.resendStatus === "pending" || domain.resendNextCheckAt !== undefined) {
      await ctx.db.patch(args.domainId, {
        resendStatus: "failed",
        resendNextCheckAt: undefined,
        resendVerifyLockId: undefined,
        resendVerifyLeaseUntil: undefined,
      });
    }
    return { claimed: false, skipReason: "missing_resend_id" };
  }

  if (domain.resendStatus !== "pending") {
    if (domain.resendNextCheckAt !== undefined) {
      await ctx.db.patch(args.domainId, { resendNextCheckAt: undefined });
    }
    return { claimed: false, skipReason: "not_pending" };
  }

  // Skip while an unexpired DNS verification or Resend lease is active
  if (
    domain.dnsVerificationState === "verifying" &&
    typeof domain.dnsNextCheckAt === "number" &&
    domain.dnsNextCheckAt > nowMs
  ) {
    return { claimed: false, skipReason: "dns_verifying" };
  }
  if (
    domain.resendVerifyLockId &&
    typeof domain.resendVerifyLeaseUntil === "number" &&
    domain.resendVerifyLeaseUntil > nowMs
  ) {
    return { claimed: false, skipReason: "already_locked" };
  }

  if (
    typeof domain.resendNextCheckAt !== "number" ||
    domain.resendNextCheckAt <= 0 ||
    domain.resendNextCheckAt > nowMs
  ) {
    return { claimed: false, skipReason: "not_due" };
  }

  let attempts = domain.resendVerifyAttempts ?? 0;
  // Previous worker crashed without releasing/applying its Resend lease -> count the crashed attempt!
  if (domain.resendVerifyLockId) {
    attempts += 1;
  }

  if (attempts >= MAX_SCHEDULED_RESEND_RETRIES) {
    await ctx.db.patch(args.domainId, {
      resendStatus: "failed",
      resendVerifyAttempts: attempts,
      resendNextCheckAt: undefined,
      resendVerifyLockId: undefined,
      resendVerifyLeaseUntil: undefined,
      resendLastError: sanitizeDnsText(
        "Resend verification failed after maximum scheduled retries — verify your DNS records and click Verify now.",
        MAX_DNS_ERROR_BYTES
      ),
    });
    return { claimed: false, skipReason: "retries_exhausted" };
  }

  const lockId = createResendLockId(nowMs);
  await ctx.db.patch(args.domainId, {
    resendVerifyLockId: lockId,
    resendVerifyLeaseUntil: nowMs + DNS_VERIFY_LEASE_MS,
    resendNextCheckAt: nowMs + DNS_VERIFY_LEASE_MS,
    resendVerifyAttempts: attempts,
  });

  return {
    claimed: true,
    domainId: domain._id,
    domainName: domain.name,
    resendDomainId: cleanResendId,
    resendStatus: domain.resendStatus,
    lockId,
    previousAttempts: attempts,
  };
}

/**
 * Atomically applies a Resend-only scheduled verification outcome with strict CAS fencing
 * (`domain.status !== "suspended"`, `resendVerifyLockId === args.lockId`,
 * `resendDomainId === args.checkedResendDomainId`).
 */
export async function applyResendVerificationResultHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    lockId: string;
    checkedResendDomainId: string;
    outcome: PersistedResendOutcome;
  },
  nowMs: number = Date.now()
): Promise<{
  applied: boolean;
  resendStatus: ResendDomainStatus;
  resendRawStatus?: string;
  resendVerifyAttempts: number;
  resendNextCheckAt?: number;
}> {
  const domain = await ctx.db.get(args.domainId);
  if (!domain) {
    return { applied: false, resendStatus: "failed", resendVerifyAttempts: 0 };
  }
  if (domain.resendVerifyLockId !== args.lockId) {
    return {
      applied: false,
      resendStatus: domain.resendStatus ?? "pending",
      ...(domain.resendRawStatus ? { resendRawStatus: domain.resendRawStatus } : {}),
      resendVerifyAttempts: domain.resendVerifyAttempts ?? 0,
      ...(domain.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: domain.resendNextCheckAt }
        : {}),
    };
  }

  if (
    domain.status === "suspended" ||
    domain.resendDomainId !== args.checkedResendDomainId
  ) {
    await ctx.db.patch(args.domainId, {
      resendVerifyLockId: undefined,
      resendVerifyLeaseUntil: undefined,
      ...(domain.status === "suspended" ? { resendNextCheckAt: undefined } : {}),
    });
    return {
      applied: false,
      resendStatus: domain.resendStatus ?? "pending",
      ...(domain.resendRawStatus ? { resendRawStatus: domain.resendRawStatus } : {}),
      resendVerifyAttempts: domain.resendVerifyAttempts ?? 0,
      ...(domain.resendNextCheckAt !== undefined
        ? { resendNextCheckAt: domain.resendNextCheckAt }
        : {}),
    };
  }

  const wasResendVerified = isDomainResendVerified(domain);
  const wasSendReady = isDomainSendReady(domain);
  const computed = computeResendVerificationPatch({
    domain,
    mode: "scheduled",
    outcome: args.outcome,
    nowMs,
  });

  await ctx.db.patch(args.domainId, computed.patch);
  if (
    computed.resendStatus === "verified" &&
    !wasResendVerified
  ) {
    await insertActivationMilestone(
      ctx,
      args.domainId,
      "resend_verified",
      {
        fromFallback: wasSendReady && !wasResendVerified,
        source: "scheduled_verify",
      },
      nowMs
    );
  }
  return {
    applied: true,
    resendStatus: computed.resendStatus,
    ...(computed.resendRawStatus
      ? { resendRawStatus: computed.resendRawStatus }
      : {}),
    resendVerifyAttempts: computed.resendVerifyAttempts,
    ...(computed.resendNextCheckAt !== undefined
      ? { resendNextCheckAt: computed.resendNextCheckAt }
      : {}),
  };
}

export const TEST_EMAIL_COOLDOWN_MS = 60_000;
export const MAX_DAILY_TEST_EMAILS_PER_OWNER = 5;

export interface ClaimDomainTestEmailResult {
  domainId: Id<"domains">;
  domainName: string;
  mailboxId: Id<"mailboxes">;
  mailboxAddress: string;
  resendVerified: boolean;
  dailyUsed: number;
  dailyLimit: number;
}

/**
 * Atomically authorizes and rate-limits a Pro-gated domain test email sent strictly to the
 * signed-in owner's verified account email.
 *
 * Security & Reliability invariants:
 * - Verifies `requireIdentity` and HMAC `proGateToken` (bound to userId, mailboxId, domainId,
 *   and normalized recipientEmail) BEFORE touching any DB rows (blocks direct browser abuse).
 * - Cross-checks JWT email claim when present and rejects explicitly unverified claims.
 * - Accepts string IDs and validates via `normalizeId` + ownership so missing/malformed/foreign
 *   domain or mailbox IDs throw uniform Unauthorized errors (no existence oracle).
 * - Pre-checks non-alias, `!suspended`, `isDomainSendReady`, workspace `suppressions`, and
 *   active outbound queue cap BEFORE stamping `testEmailRateLimits` so failed preconditions
 *   never burn user quota.
 * - Checks rolling UTC daily cap (5/day) BEFORE 60s cooldown and anchors state in internal-only
 *   `testEmailRateLimits` (immune to `users.remove` and domain delete/recreate).
 */
export async function claimDomainTestEmailHandler(
  ctx: MutationCtx,
  args: {
    domainId: string;
    mailboxId: string;
    recipientEmail: string;
    proGateToken: string;
  },
  deps?: {
    secret?: string | null;
    nowMs?: number;
  }
): Promise<ClaimDomainTestEmailResult> {
  const nowMs = deps?.nowMs ?? Date.now();
  const identity = await requireIdentity(ctx);

  const trimmedDomainId =
    typeof args.domainId === "string" ? args.domainId.trim() : "";
  const trimmedMailboxId =
    typeof args.mailboxId === "string" ? args.mailboxId.trim() : "";
  const normalizedRecipient =
    typeof args.recipientEmail === "string"
      ? args.recipientEmail.trim().toLowerCase()
      : "";

  if (!isValidEmailAddress(normalizedRecipient)) {
    throw new Error("Valid email address required");
  }

  // Verify server-to-server HMAC Pro-gate token BEFORE any database reads or writes
  const secret =
    deps?.secret !== undefined ? deps.secret : resolveProGateSecret(process.env);
  const gateCheck = await verifyProGateToken({
    secret,
    token: args.proGateToken,
    payload: {
      userId: identity.subject,
      mailboxId: trimmedMailboxId,
      action: "domains:testEmail",
      targetId: buildDomainTestEmailTargetId(
        trimmedDomainId,
        normalizedRecipient
      ),
    },
    nowMs,
  });
  if (!gateCheck.ok) {
    throw new Error(`Unauthorized: ${gateCheck.reason}`);
  }

  // Defense-in-depth cross-check against Convex JWT email claims when present
  if (identity.emailVerified === false) {
    throw new Error("Account email mismatch: verified account email required");
  }
  const jwtEmail = getVerifiedIdentityEmail(identity);
  if (jwtEmail && jwtEmail !== normalizedRecipient) {
    throw new Error(
      "Account email mismatch: refresh your session and try again"
    );
  }

  const normalizedDomainId = trimmedDomainId
    ? ctx.db.normalizeId("domains", trimmedDomainId)
    : null;
  if (!normalizedDomainId) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }
  const domain = await ctx.db.get(normalizedDomainId);
  if (!domain || domain.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Domain not found or access denied");
  }

  const normalizedMailboxId = trimmedMailboxId
    ? ctx.db.normalizeId("mailboxes", trimmedMailboxId)
    : null;
  if (!normalizedMailboxId) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }
  const mailbox = await ctx.db.get(normalizedMailboxId);
  if (!mailbox || mailbox.domainId !== domain._id) {
    throw new Error("Unauthorized: Mailbox not found or access denied");
  }

  if (mailbox.type === "alias") {
    throw new Error("Alias mailboxes cannot send email");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot send email");
  }
  if (!isDomainSendReady(domain)) {
    throw new Error(
      "Domain must be active and DKIM-verified before sending a test email"
    );
  }

  // Re-check workspace suppressions BEFORE burning rate-limit quota
  const suppressed = await findSuppressedRecipientsForDomain(
    ctx,
    domain._id,
    [normalizedRecipient]
  );
  if (suppressed.length > 0) {
    throw new Error(
      `Cannot send to suppressed recipient(s): ${suppressed.join(", ")}`
    );
  }

  // Pre-check active outbound queue cap BEFORE burning rate-limit quota
  const counterRow = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", mailbox._id))
    .first();
  if (
    counterRow &&
    typeof counterRow.outboundPending === "number" &&
    counterRow.outboundPending >= MAX_ACTIVE_OUTBOUND_PER_MAILBOX
  ) {
    throw new Error(
      `Outbound queue is full (maximum ${MAX_ACTIVE_OUTBOUND_PER_MAILBOX} queued messages per mailbox). Wait for pending sends to complete.`
    );
  } else if (!counterRow || counterRow.outboundPending === undefined) {
    let activeCount = 0;
    for (const activeStatus of ["queued", "sending", "retrying"] as const) {
      const remaining = MAX_ACTIVE_OUTBOUND_PER_MAILBOX - activeCount;
      if (remaining <= 0) break;
      const rows = await ctx.db
        .query("outboundQueue")
        .withIndex("by_mailbox_status", (q) =>
          q.eq("mailboxId", mailbox._id).eq("status", activeStatus)
        )
        .take(remaining);
      activeCount += rows.length;
    }
    if (activeCount >= MAX_ACTIVE_OUTBOUND_PER_MAILBOX) {
      throw new Error(
        `Outbound queue is full (maximum ${MAX_ACTIVE_OUTBOUND_PER_MAILBOX} queued messages per mailbox). Wait for pending sends to complete.`
      );
    }
  }

  // Atomic per-owner rolling UTC daily cap (checked FIRST) + 60s cooldown
  const dayKey = toUtcDayKey(nowMs);
  const existingLimit = await ctx.db
    .query("testEmailRateLimits")
    .withIndex("by_owner_clerk_id", (q) =>
      q.eq("ownerClerkId", identity.subject)
    )
    .first();

  const todayCount =
    existingLimit && existingLimit.dayKey === dayKey
      ? existingLimit.dailyCount
      : 0;

  if (todayCount >= MAX_DAILY_TEST_EMAILS_PER_OWNER) {
    const d = new Date(nowMs);
    const nextUtcMidnightMs = Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate() + 1
    );
    const remainingDayMs = Math.max(1000, nextUtcMidnightMs - nowMs);
    throw new Error(
      `Daily test email limit reached (max ${MAX_DAILY_TEST_EMAILS_PER_OWNER} per day) (retry_after_ms:${remainingDayMs})`
    );
  }

  const lastSentAt = existingLimit?.lastSentAt ?? 0;
  if (lastSentAt > 0 && nowMs - lastSentAt < TEST_EMAIL_COOLDOWN_MS) {
    const remainingMs = Math.max(
      1000,
      TEST_EMAIL_COOLDOWN_MS - (nowMs - lastSentAt)
    );
    throw new Error(
      `Please wait before sending another test email (retry_after_ms:${remainingMs})`
    );
  }

  const nextDailyCount = todayCount + 1;
  if (existingLimit) {
    await ctx.db.patch(existingLimit._id, {
      lastSentAt: nowMs,
      dayKey,
      dailyCount: nextDailyCount,
    });
  } else {
    await ctx.db.insert("testEmailRateLimits", {
      ownerClerkId: identity.subject,
      lastSentAt: nowMs,
      dayKey,
      dailyCount: nextDailyCount,
    });
  }

  return {
    domainId: domain._id,
    domainName: domain.name,
    mailboxId: mailbox._id,
    mailboxAddress: `${mailbox.name}@${domain.name}`,
    resendVerified: isDomainResendVerified(domain),
    dailyUsed: nextDailyCount,
    dailyLimit: MAX_DAILY_TEST_EMAILS_PER_OWNER,
  };
}

export const ACTIVATION_EVENT_NAMES = [
  "cta_send_test_email",
  "cta_resend_sync",
  "cta_resend_verify",
  "cta_verify_dns",
  "cta_create_mailbox",
] as const;

export type ActivationEventName = (typeof ACTIVATION_EVENT_NAMES)[number];

export const ACTIVATION_EVENT_SURFACES = [
  "wizard_step_5",
  "dashboard_onboarding_checklist",
  "dashboard_readiness_nudge",
  "dashboard_domain_card",
  "settings_resend_verified_banner",
  "analytics_activation_funnel",
] as const;

export type ActivationEventSurface = (typeof ACTIVATION_EVENT_SURFACES)[number];

/**
 * Single shared allowlist of valid `(surface, event)` CTA pairs enforced identically by
 * `recordActivationEventHandler` (write) and `getActivationFunnelHandler` (bounded read).
 */
export const ACTIVATION_VALID_SURFACE_EVENTS: Readonly<
  Record<ActivationEventSurface, readonly ActivationEventName[]>
> = {
  wizard_step_5: [
    "cta_send_test_email",
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_create_mailbox",
  ],
  dashboard_onboarding_checklist: [
    "cta_create_mailbox",
    "cta_verify_dns",
    "cta_send_test_email",
  ],
  dashboard_readiness_nudge: [
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_create_mailbox",
    "cta_send_test_email",
  ],
  dashboard_domain_card: [
    "cta_resend_sync",
    "cta_resend_verify",
    "cta_send_test_email",
  ],
  settings_resend_verified_banner: [
    "cta_send_test_email",
    "cta_create_mailbox",
  ],
  analytics_activation_funnel: [
    "cta_send_test_email",
    "cta_create_mailbox",
  ],
};

export const ACTIVATION_CTA_ACTIONS: ReadonlyArray<{
  surface: ActivationEventSurface;
  event: ActivationEventName;
  action: string;
}> = ACTIVATION_EVENT_SURFACES.flatMap((surface) =>
  ACTIVATION_VALID_SURFACE_EVENTS[surface].map((event) => ({
    surface,
    event,
    action: `activation:${surface}:${event}`,
  }))
);

export const ACTIVATION_MILESTONE_STAGES = [
  "domain_added",
  "domain_verified",
  "resend_verified",
  "test_email_sent",
] as const;

export type ActivationMilestoneStage =
  (typeof ACTIVATION_MILESTONE_STAGES)[number];

export const ACTIVATION_MILESTONE_ACTIONS: Readonly<
  Record<ActivationMilestoneStage, string>
> = {
  domain_added: "activation:milestone:domain_added",
  domain_verified: "activation:milestone:domain_verified",
  resend_verified: "activation:milestone:resend_verified",
  test_email_sent: "activation:milestone:test_email_sent",
};

const ACTIVATION_VALID_PAIR_SET = new Set<string>(
  ACTIVATION_CTA_ACTIONS.map((entry) => `${entry.surface}:${entry.event}`)
);

export function isValidActivationSurfaceEvent(
  surface: string,
  event: string
): boolean {
  return ACTIVATION_VALID_PAIR_SET.has(`${surface}:${event}`);
}

/**
 * Server-only zero-PII activation milestone writer into `activityLog`.
 * Always omits `userId`, `ipAddress`, and `userAgent`; pruned automatically after 90 days.
 */
export async function insertActivationMilestone(
  ctx: MutationCtx,
  domainId: Id<"domains">,
  stage: ActivationMilestoneStage,
  metadata: {
    firstTime?: boolean;
    fromFallback?: boolean;
    source?: "sync" | "manual_verify" | "scheduled_verify";
    mode?: "custom" | "fallback";
  },
  nowMs: number = Date.now()
): Promise<void> {
  const detailsPayload: Record<string, string | boolean> = { stage };
  if (typeof metadata.firstTime === "boolean") {
    detailsPayload.firstTime = metadata.firstTime;
  }
  if (typeof metadata.fromFallback === "boolean") {
    detailsPayload.fromFallback = metadata.fromFallback;
  }
  if (metadata.source) {
    detailsPayload.source = metadata.source;
  }
  if (metadata.mode) {
    detailsPayload.mode = metadata.mode;
  }
  await ctx.db.insert("activityLog", {
    domainId,
    action: ACTIVATION_MILESTONE_ACTIONS[stage],
    details: JSON.stringify(detailsPayload),
    createdAt: nowMs,
  });
}

export const ACTIVATION_EVENT_DEDUP_MS = 10_000;
export const MAX_ACTIVATION_EVENTS_PER_OWNER_HOUR = 60;
export const MAX_ACTIVATION_EVENTS_PER_OWNER_DAY = 200;

export interface RecordActivationEventResult {
  recorded: boolean;
  reason?:
    | "unauthenticated"
    | "invalid_event"
    | "not_found"
    | "not_eligible"
    | "deduplicated"
    | "rate_limited";
}

function toUtcHourKey(timestampMs: number): string {
  const safeTs = Number.isFinite(timestampMs) ? timestampMs : Date.now();
  return new Date(safeTs).toISOString().slice(0, 13);
}

/**
 * Bounded, owner-scoped activation CTA click recorder backed by `activityLog` +
 * internal `activationEventRateLimits` (immune to multi-domain fanout, delete/recreate,
 * action alternation, and mixed audit-row eviction).
 * Never writes PII, user IDs, domain names, or client-supplied free text into `details`.
 */
export async function recordActivationEventHandler(
  ctx: MutationCtx,
  args: {
    domainId: string;
    event: ActivationEventName;
    surface: ActivationEventSurface;
  },
  nowMs: number = Date.now()
): Promise<RecordActivationEventResult> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return { recorded: false, reason: "unauthenticated" };
  }

  if (
    typeof args.event !== "string" ||
    typeof args.surface !== "string" ||
    !isValidActivationSurfaceEvent(args.surface, args.event)
  ) {
    return { recorded: false, reason: "invalid_event" };
  }

  const trimmedDomainId =
    typeof args.domainId === "string" ? args.domainId.trim() : "";
  if (!trimmedDomainId || trimmedDomainId.length > 128) {
    return { recorded: false, reason: "not_found" };
  }

  const normalizedDomainId = ctx.db.normalizeId("domains", trimmedDomainId);
  if (!normalizedDomainId) {
    return { recorded: false, reason: "not_found" };
  }

  const domain = await ctx.db.get(normalizedDomainId);
  if (!domain || domain.ownerId !== identity.subject) {
    return { recorded: false, reason: "not_found" };
  }

  if (domain.status === "suspended") {
    return { recorded: false, reason: "not_eligible" };
  }

  const action = `activation:${args.surface}:${args.event}`;

  // O(1) per-action dedup via composite index (immune to unrelated activityLog entries)
  const latestSameAction = await ctx.db
    .query("activityLog")
    .withIndex("by_domain_action", (q) =>
      q.eq("domainId", domain._id).eq("action", action)
    )
    .order("desc")
    .take(1);

  if (
    latestSameAction.length > 0 &&
    nowMs - latestSameAction[0].createdAt < ACTIVATION_EVENT_DEDUP_MS
  ) {
    return { recorded: false, reason: "deduplicated" };
  }

  // Per-owner rolling hourly & daily budgets anchored outside domains/users
  const hourKey = toUtcHourKey(nowMs);
  const dayKey = toUtcDayKey(nowMs);
  const existingLimit = await ctx.db
    .query("activationEventRateLimits")
    .withIndex("by_owner_clerk_id", (q) =>
      q.eq("ownerClerkId", identity.subject)
    )
    .first();

  const currentHourly =
    existingLimit && existingLimit.hourKey === hourKey
      ? existingLimit.hourlyCount
      : 0;
  const currentDaily =
    existingLimit && existingLimit.dayKey === dayKey
      ? existingLimit.dailyCount
      : 0;

  if (
    currentHourly >= MAX_ACTIVATION_EVENTS_PER_OWNER_HOUR ||
    currentDaily >= MAX_ACTIVATION_EVENTS_PER_OWNER_DAY
  ) {
    return { recorded: false, reason: "rate_limited" };
  }

  if (existingLimit) {
    await ctx.db.patch(existingLimit._id, {
      hourKey,
      hourlyCount: currentHourly + 1,
      dayKey,
      dailyCount: currentDaily + 1,
      lastEventAt: nowMs,
    });
  } else {
    await ctx.db.insert("activationEventRateLimits", {
      ownerClerkId: identity.subject,
      hourKey,
      hourlyCount: 1,
      dayKey,
      dailyCount: 1,
      lastEventAt: nowMs,
    });
  }

  const sendReady = isDomainSendReady(domain);
  const resendVerified = isDomainResendVerified(domain);
  const resendStatus =
    domain.resendStatus === "verified" ||
    domain.resendStatus === "pending" ||
    domain.resendStatus === "failed"
      ? domain.resendStatus
      : "unsynced";

  const details = JSON.stringify({
    surface: args.surface,
    event: args.event,
    sendReady,
    resendStatus,
    resendVerified,
    hasTestEmail: typeof domain.lastTestEmailSentAt === "number" && domain.lastTestEmailSentAt > 0,
    testEmailMode: domain.lastTestEmailMode ?? "none",
  });

  await ctx.db.insert("activityLog", {
    domainId: domain._id,
    action,
    details,
    createdAt: nowMs,
  });

  return { recorded: true };
}
