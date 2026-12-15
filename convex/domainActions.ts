"use node";

/**
 * Node.js Convex actions for server-side domain DNS verification, scheduled
 * bounded-retry DNS checks, owner-triggered DKIM keygen recovery, and
 * zero-downtime 2-step DKIM key rotation.
 */

import dns from "dns/promises";
import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  buildDkimKeyAad,
  encryptDkimPrivateKey,
  generateDkimKeyPair,
  resolveDkimEncryptionKeys,
} from "./lib/dkim_node";
import {
  MAX_SCHEDULED_VERIFY_BATCH,
  ROTATION_PREPARE_COOLDOWN_MS,
  formatDkimTxtValue,
  formatZoneFileTxtValue,
  isDomainSendReady,
  isValidDkimPublicKey,
  isValidDkimSelector,
  type ResendDnsRecord,
  type ResendDomainStatus,
} from "./lib/dkim_shared";
import {
  DomainVerificationResult,
  runScheduledVerificationBatchHandler,
  verifyDkimSelectorOnly,
  verifyOwnedDomainActionHandler,
} from "./lib/dns_verify";
import {
  resolveProGateSecret,
  verifyProGateToken,
} from "./lib/pro_gate";
import { createOrLookupResendDomain } from "./lib/resend_domains";

const DNS_PER_QUERY_TIMEOUT_MS = 3000;
const DNS_OVERALL_TIMEOUT_MS = 5000;
const MAX_ROTATION_COLLISION_TRIES = 3;

function createBoundedResolver() {
  const resolver = new dns.Resolver({
    timeout: DNS_PER_QUERY_TIMEOUT_MS,
    tries: 1,
  });
  const overallTimer = setTimeout(() => {
    try {
      resolver.cancel();
    } catch {
      // ignore cancel errors
    }
  }, DNS_OVERALL_TIMEOUT_MS);

  return {
    resolver,
    cleanup: () => {
      clearTimeout(overallTimer);
      try {
        resolver.cancel();
      } catch {
        // ignore cancel errors
      }
    },
  };
}

/**
 * Owner-authenticated on-demand DNS verification (MX, SPF, exact 2048-bit DKIM,
 * plus advisory DMARC & CNAME). Enforces atomic claim, 10s manual cooldown,
 * active-domain safety, and CAS state persistence.
 */
export const verify = action({
  args: { id: v.id("domains") },
  handler: async (ctx, args): Promise<DomainVerificationResult> => {
    return await verifyOwnedDomainActionHandler(args.id, {
      getIdentity: () => ctx.auth.getUserIdentity(),
      claimVerification: (claimArgs) =>
        ctx.runMutation(internal.domains.claimDomainVerification, claimArgs),
      applyResult: (applyArgs) =>
        ctx.runMutation(
          internal.domains.applyDomainVerificationResult,
          applyArgs
        ),
      releaseLock: async (releaseArgs) => {
        await ctx.runMutation(
          internal.domains.releaseVerificationLock,
          releaseArgs
        );
      },
      createResolver: createBoundedResolver,
      timeoutMs: DNS_OVERALL_TIMEOUT_MS,
      resendApiKey: process.env.RESEND_API_KEY,
      resendEnv: process.env,
    });
  },
});

export interface SyncResendDomainResult {
  resendDomainId: string;
  resendStatus: ResendDomainStatus;
  resendRawStatus: string;
  resendRegion?: string;
  resendReturnPath?: string;
  resendRecords: ResendDnsRecord[];
  resendSyncedAt: number;
  resendNextCheckAt?: number;
  source: "get" | "created" | "lookup";
}

/**
 * Pro-gated (`proGateToken` minted server-to-server by `POST /api/domains/resend`),
 * owner-authenticated Resend domain sync: creates or looks up the custom sending domain
 * in Resend, stores `resendDomainId` + exact sanitized DNS records, and arms bounded
 * scheduled verification when pending. Never returns or logs `RESEND_API_KEY`.
 */
export const syncResendDomain = action({
  args: {
    id: v.id("domains"),
    proGateToken: v.string(),
  },
  handler: async (ctx, args): Promise<SyncResendDomainResult> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthorized: Must be logged in");
    }

    const secret = resolveProGateSecret(process.env);
    const gateCheck = await verifyProGateToken({
      secret,
      token: args.proGateToken,
      payload: {
        userId: identity.subject,
        mailboxId: `domain:${String(args.id)}`,
        action: "domains:resendSync",
        targetId: String(args.id),
      },
    });
    if (!gateCheck.ok) {
      throw new Error(`Unauthorized: ${gateCheck.reason}`);
    }

    const claimed = await ctx.runMutation(internal.domains.claimResendSync, {
      domainId: args.id,
      ownerClerkId: identity.subject,
      ...(typeof identity.email === "string" && identity.emailVerified !== false
        ? { ownerEmail: identity.email }
        : {}),
      ...(typeof identity.name === "string" ? { ownerName: identity.name } : {}),
    });

    let activeLockId: string | null = claimed.lockId;
    try {
      const apiRes = await createOrLookupResendDomain({
        apiKey: process.env.RESEND_API_KEY,
        domainName: claimed.domainName,
        existingResendDomainId: claimed.existingResendDomainId,
        isLocallySendReady: claimed.isLocallySendReady,
        env: process.env,
      });

      if (!apiRes.ok) {
        await ctx.runMutation(internal.domains.releaseResendLock, {
          domainId: claimed.domainId,
          lockId: claimed.lockId,
          errorMessage: apiRes.safeMessage,
          ...(apiRes.code === "rate_limited" && apiRes.retryAfterMs !== undefined
            ? { restoreNextCheckAt: Date.now() + apiRes.retryAfterMs }
            : {}),
        });
        activeLockId = null;
        const retrySuffix =
          apiRes.code === "rate_limited" && apiRes.retryAfterMs !== undefined
            ? ` (retry_after_ms:${apiRes.retryAfterMs})`
            : "";
        throw new Error(
          `Resend sync error [${apiRes.code}]: ${apiRes.safeMessage}${retrySuffix}`
        );
      }

      const persisted = await ctx.runMutation(
        internal.domains.applyResendSyncResult,
        {
          domainId: claimed.domainId,
          lockId: claimed.lockId,
          resendDomainId: apiRes.domain.id,
          status: apiRes.domain.status,
          rawStatus: apiRes.domain.rawStatus,
          ...(apiRes.domain.region ? { region: apiRes.domain.region } : {}),
          ...(apiRes.domain.returnPath
            ? { returnPath: apiRes.domain.returnPath }
            : {}),
          records: apiRes.domain.records,
        }
      );
      activeLockId = null;

      if (!persisted.applied) {
        throw new Error(
          persisted.errorMessage ??
            "Resend sync or verification is already in progress for this domain"
        );
      }

      return {
        resendDomainId: persisted.resendDomainId,
        resendStatus: persisted.resendStatus,
        resendRawStatus: persisted.resendRawStatus,
        ...(persisted.resendRegion
          ? { resendRegion: persisted.resendRegion }
          : {}),
        ...(persisted.resendReturnPath
          ? { resendReturnPath: persisted.resendReturnPath }
          : {}),
        resendRecords: persisted.resendRecords,
        resendSyncedAt: persisted.resendSyncedAt,
        ...(persisted.resendNextCheckAt !== undefined
          ? { resendNextCheckAt: persisted.resendNextCheckAt }
          : {}),
        source: apiRes.source,
      };
    } catch (err) {
      if (activeLockId) {
        try {
          await ctx.runMutation(internal.domains.releaseResendLock, {
            domainId: claimed.domainId,
            lockId: activeLockId,
          });
        } catch {
          // ignore secondary release errors; 5m lease auto-expires
        }
      }
      throw err;
    }
  },
});

/**
 * Owner-authenticated recovery action to generate a 2048-bit RSA DKIM keypair for a
 * domain whose keygen failed, stalled (>2m), or predates per-domain key generation.
 */
export const retryKeyGeneration = action({
  args: { id: v.id("domains") },
  handler: async (
    ctx,
    args
  ): Promise<{ success: boolean; selector?: string; publicKey?: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthorized: Must be logged in");
    }

    const claimed = await ctx.runMutation(internal.domains.claimKeyGeneration, {
      domainId: args.id,
      ownerClerkId: identity.subject,
    });

    const result = await ctx.runAction(
      internal.dkimActions.generateAndStoreDKIMKeys,
      {
        domainId: args.id,
        nonce: claimed.nonce,
        attempt: 0,
      }
    );

    if (!result.success) {
      throw new Error(
        "DKIM key generation could not complete right now. Please try again shortly."
      );
    }

    return {
      success: true,
      selector: result.selector,
      publicKey: result.publicKey,
    };
  },
});

/**
 * Step 1 of zero-downtime DKIM key rotation:
 * Generates a fresh 2048-bit RSA keypair and unique selector, encrypts the private key
 * server-side into `domainDkimKeys` (`status: "staging"`), and exposes ONLY the public
 * DNS TXT record to the domain owner while the current active signing key stays untouched.
 */
export const prepareDkimRotation = action({
  args: { id: v.id("domains") },
  handler: async (
    ctx,
    args
  ): Promise<{
    selector: string;
    host: string;
    txtValue: string;
    splitTxtValue: string;
  }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthorized: Must be logged in");
    }

    const domain = await ctx.runQuery(internal.domains.getById, { id: args.id });
    if (!domain || domain.ownerId !== identity.subject) {
      throw new Error("Unauthorized: Domain not found or access denied");
    }
    if (!isDomainSendReady(domain)) {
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
    if (
      lastPrepared > 0 &&
      Date.now() - lastPrepared < ROTATION_PREPARE_COOLDOWN_MS
    ) {
      throw new Error(
        "Please wait a moment before starting another DKIM key rotation"
      );
    }

    const { primary } = resolveDkimEncryptionKeys(process.env);

    for (let attempt = 0; attempt < MAX_ROTATION_COLLISION_TRIES; attempt++) {
      const pair = generateDkimKeyPair();
      const aad = buildDkimKeyAad(String(args.id), pair.selector);
      const encryptedPrivateKey = encryptDkimPrivateKey(
        pair.privateKeyPem,
        aad,
        primary
      );

      const stored = await ctx.runMutation(internal.domains.storeStagedDkimKey, {
        domainId: args.id,
        ownerClerkId: identity.subject,
        selector: pair.selector,
        publicKey: pair.publicKeyBase64,
        encryptedPrivateKey,
      });

      if (stored.stored && stored.selector && stored.publicKey) {
        const txtValue = formatDkimTxtValue(stored.publicKey);
        return {
          selector: stored.selector,
          host: `${stored.selector}._domainkey`,
          txtValue,
          splitTxtValue: formatZoneFileTxtValue(txtValue),
        };
      }

      if (stored.reason === "selector_collision") {
        continue;
      }
      break;
    }

    throw new Error("Could not stage a new DKIM rotation key right now");
  },
});

/**
 * Step 2 of zero-downtime DKIM key rotation:
 * Performs a live server-side DNS TXT lookup on `<pendingDkimSelector>._domainkey.<domain>`
 * and promotes the staging key to `active` (retiring the previous key) ONLY after exact
 * public-key verification succeeds.
 */
export const completeDkimRotation = action({
  args: { id: v.id("domains") },
  handler: async (
    ctx,
    args
  ): Promise<{
    verified: boolean;
    promoted: boolean;
    selector: string;
    previousSelector?: string;
    host: string;
    actualValue: string;
    failureReason?: string;
  }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthorized: Must be logged in");
    }

    const domain = await ctx.runQuery(internal.domains.getById, { id: args.id });
    if (!domain || domain.ownerId !== identity.subject) {
      throw new Error("Unauthorized: Domain not found or access denied");
    }
    if (domain.status === "suspended") {
      throw new Error("Domain is suspended and cannot rotate DKIM keys");
    }

    const pendingSelector = domain.pendingDkimSelector;
    const pendingPublicKey = domain.pendingDkimPublicKey;
    if (
      !pendingSelector ||
      !pendingPublicKey ||
      !isValidDkimSelector(pendingSelector) ||
      !isValidDkimPublicKey(pendingPublicKey)
    ) {
      throw new Error("No staged DKIM key rotation found for this domain");
    }

    const { resolver, cleanup } = createBoundedResolver();
    let check: Awaited<ReturnType<typeof verifyDkimSelectorOnly>>;
    try {
      check = await verifyDkimSelectorOnly({
        domain: domain.name,
        selector: pendingSelector,
        expectedPublicKey: pendingPublicKey,
        resolver,
        timeoutMs: DNS_OVERALL_TIMEOUT_MS,
      });
    } finally {
      cleanup();
    }

    if (!check.verified) {
      return {
        verified: false,
        promoted: false,
        selector: pendingSelector,
        host: check.host,
        actualValue: check.actualValue,
        failureReason: check.failureReason,
      };
    }

    const promoted = await ctx.runMutation(
      internal.domains.promoteStagedDkimKey,
      {
        domainId: args.id,
        ownerClerkId: identity.subject,
        expectedPendingSelector: pendingSelector,
        expectedPendingPublicKey: pendingPublicKey,
      }
    );

    return {
      verified: true,
      promoted: promoted.promoted,
      selector: promoted.selector,
      previousSelector: promoted.previousSelector,
      host: check.host,
      actualValue: check.actualValue,
    };
  },
});

/**
 * Scheduled cron batch (`convex/crons.ts`) verifying due pending domains and recovering
 * any stale `"verifying"` leases (strictly bounded <= 10 domains per 10-minute tick).
 */
export const runScheduledVerificationBatch = internalAction({
  args: {},
  handler: async (
    ctx
  ): Promise<{
    recoveredStale: number;
    checked: number;
    verified: number;
    failed: number;
    rescheduled: number;
    resendChecked: number;
    resendVerified: number;
    resendFailed: number;
    errors: number;
  }> => {
    return await runScheduledVerificationBatchHandler({
      listDue: (args) =>
        ctx.runQuery(internal.domains.listDueVerificationDomains, args),
      recoverStale: (args) =>
        ctx.runMutation(internal.domains.recoverStaleVerifyingDomain, args),
      claimVerification: (args) =>
        ctx.runMutation(internal.domains.claimDomainVerification, args),
      applyResult: (args) =>
        ctx.runMutation(internal.domains.applyDomainVerificationResult, args),
      releaseLock: async (args) => {
        await ctx.runMutation(internal.domains.releaseVerificationLock, args);
      },
      claimResendVerification: (args) =>
        ctx.runMutation(internal.domains.claimResendVerification, args),
      applyResendResult: (args) =>
        ctx.runMutation(internal.domains.applyResendVerificationResult, args),
      releaseResendLock: async (args) => {
        await ctx.runMutation(internal.domains.releaseResendLock, args);
      },
      createResolver: createBoundedResolver,
      resendApiKey: process.env.RESEND_API_KEY,
      resendEnv: process.env,
      limit: MAX_SCHEDULED_VERIFY_BATCH,
      timeoutMs: DNS_OVERALL_TIMEOUT_MS,
    });
  },
});
