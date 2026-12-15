/**
 * Domain management queries and mutations.
 * Thin Convex wrappers over pure testable handlers in `convex/lib/domains.ts`.
 * Verification patching and DKIM key storage are restricted to `internalMutation` /
 * `internalQuery` so clients can never self-assert DNS verification or read private keys.
 */

import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import {
  applyDomainVerificationResultHandler,
  applyResendSyncResultHandler,
  applyResendVerificationResultHandler,
  cancelDkimRotationHandler,
  claimDomainTestEmailHandler,
  claimDomainVerificationHandler,
  claimKeyGenerationHandler,
  claimResendSyncHandler,
  claimResendVerificationHandler,
  createDomainHandler,
  getDomainDnsRecordsHandler,
  getDomainForDkimSigningHandler,
  getDomainSetupStateHandler,
  getOwnedDomainHandler,
  listBasicDomainsByOwnerHandler,
  listDomainsByOwnerHandler,
  listDueVerificationDomainsHandler,
  markDomainVerifiedHandler,
  markKeyGenerationFailedHandler,
  promoteStagedDkimKeyHandler,
  recordActivationEventHandler,
  recoverStaleVerifyingDomainHandler,
  releaseResendLockHandler,
  releaseVerificationLockHandler,
  removeDomainHandler,
  storeGeneratedDkimKeyHandler,
  storeStagedDkimKeyHandler,
  updateDomainConfigHandler,
} from "./lib/domains";

const dnsCheckValidator = v.object({
  type: v.string(),
  host: v.string(),
  expectedValue: v.string(),
  actualValue: v.optional(v.string()),
  status: v.union(v.literal("pass"), v.literal("fail"), v.literal("pending")),
});

const resendRecordValidator = v.object({
  record: v.string(),
  name: v.string(),
  type: v.string(),
  value: v.string(),
  ttl: v.optional(v.string()),
  priority: v.optional(v.number()),
  status: v.optional(v.string()),
});

const resendOutcomeValidator = v.object({
  kind: v.union(
    v.literal("ok"),
    v.literal("not_found"),
    v.literal("auth_error"),
    v.literal("rate_limited"),
    v.literal("transient_error")
  ),
  status: v.optional(
    v.union(v.literal("pending"), v.literal("verified"), v.literal("failed"))
  ),
  rawStatus: v.optional(v.string()),
  region: v.optional(v.string()),
  returnPath: v.optional(v.string()),
  records: v.optional(v.array(resendRecordValidator)),
  verifyTriggered: v.optional(v.boolean()),
  retryAfterMs: v.optional(v.number()),
  errorMessage: v.optional(v.string()),
});

export const list = query({
  args: {
    ownerId: v.optional(v.string()),
    sinceDay: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await listDomainsByOwnerHandler(ctx, args);
  },
});

/**
 * Lightweight domain selector query (`<= MAX_DOMAINS` reads, zero stats/mailbox fan-out).
 */
export const listBasic = query({
  args: {},
  handler: async (ctx) => {
    return await listBasicDomainsByOwnerHandler(ctx);
  },
});

/**
 * Internal domain lookup by name (for SMTP/server-side routing only).
 */
export const getByName = internalQuery({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("domains")
      .withIndex("by_name", (q) => q.eq("name", args.name))
      .first();
  },
});

export const get = query({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await getOwnedDomainHandler(ctx, args);
  },
});

/**
 * Non-throwing setup-state query for `?domainId=` deep links.
 * Returns `null` if unauthenticated, malformed, missing, or unowned.
 */
export const getSetupState = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    return await getDomainSetupStateHandler(ctx, args);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    ownerId: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<Id<"domains">> => {
    return await createDomainHandler(
      ctx,
      args,
      internal.dkimActions.generateAndStoreDKIMKeys
    );
  },
});

export const updateConfig = mutation({
  args: {
    id: v.id("domains"),
    config: v.object({
      spamThreshold: v.optional(v.number()),
      largeFileStrategy: v.optional(
        v.union(v.literal("store"), v.literal("bounce"), v.literal("byo"))
      ),
      maxAttachmentSize: v.optional(v.number()),
      catchAllMailbox: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    return await updateDomainConfigHandler(ctx, args);
  },
});

/**
 * Owner-authenticated cancellation of a staged (unpromoted) DKIM key rotation.
 */
export const cancelDkimRotation = mutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await cancelDkimRotationHandler(ctx, args);
  },
});

/**
 * Internal-only mutation enforcing DKIM invariants when marking a domain verified.
 * Never directly callable from client browsers.
 */
export const markVerified = internalMutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await markDomainVerifiedHandler(ctx, args);
  },
});

export const getDnsRecords = query({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await getDomainDnsRecordsHandler(ctx, args);
  },
});

export const remove = mutation({
  args: { id: v.id("domains") },
  handler: async (ctx, args): Promise<void> => {
    await removeDomainHandler(ctx, args, internal.cleanup.purgeDomainData);
  },
});

/**
 * Internal domain lookup by ID (used exclusively by internal DKIM & DNS actions).
 */
export const getById = internalQuery({
  args: { id: v.id("domains") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

/**
 * Internal atomic keygen claim for owner-authenticated recovery (`domainActions:retryKeyGeneration`).
 */
export const claimKeyGeneration = internalMutation({
  args: {
    domainId: v.id("domains"),
    ownerClerkId: v.string(),
  },
  handler: async (ctx, args) => {
    return await claimKeyGenerationHandler(ctx, args);
  },
});

/**
 * Internal CAS write storing a newly generated encrypted 2048-bit RSA DKIM keypair.
 */
export const storeGeneratedDkimKey = internalMutation({
  args: {
    domainId: v.id("domains"),
    nonce: v.string(),
    selector: v.string(),
    publicKey: v.string(),
    encryptedPrivateKey: v.string(),
  },
  handler: async (ctx, args) => {
    return await storeGeneratedDkimKeyHandler(ctx, args);
  },
});

/**
 * Internal CAS failure marker when DKIM keygen exhausts bounded retries.
 */
export const markKeyGenerationFailed = internalMutation({
  args: {
    domainId: v.id("domains"),
    nonce: v.string(),
    errorMessage: v.string(),
  },
  handler: async (ctx, args) => {
    return await markKeyGenerationFailedHandler(ctx, args);
  },
});

/**
 * Internal bounded query returning stale `"verifying"` + due `"pending"` domain IDs for cron.
 */
export const listDueVerificationDomains = internalQuery({
  args: {
    nowMs: v.number(),
    limit: v.optional(v.number()),
    includeResendOnly: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    return await listDueVerificationDomainsHandler(ctx, args);
  },
});

/**
 * Internal recovery for domains left in `"verifying"` past lease expiry.
 */
export const recoverStaleVerifyingDomain = internalMutation({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    return await recoverStaleVerifyingDomainHandler(ctx, args);
  },
});

/**
 * Internal atomic claim for manual or scheduled DNS verification.
 */
export const claimDomainVerification = internalMutation({
  args: {
    domainId: v.id("domains"),
    mode: v.union(v.literal("manual"), v.literal("scheduled")),
    ownerClerkId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await claimDomainVerificationHandler(ctx, args);
  },
});

/**
 * Internal CAS write applying live DNS verification outcomes and bounded retry backoff.
 */
export const applyDomainVerificationResult = internalMutation({
  args: {
    domainId: v.id("domains"),
    mode: v.union(v.literal("manual"), v.literal("scheduled")),
    lockId: v.string(),
    checkedSelector: v.string(),
    checkedPublicKey: v.string(),
    verified: v.boolean(),
    mxPassed: v.boolean(),
    dkimPassed: v.boolean(),
    hadTransientError: v.boolean(),
    checks: v.array(dnsCheckValidator),
    errorSummary: v.optional(v.string()),
    resendLockId: v.optional(v.string()),
    checkedResendDomainId: v.optional(v.string()),
    resendOutcome: v.optional(resendOutcomeValidator),
  },
  handler: async (ctx, args) => {
    return await applyDomainVerificationResultHandler(ctx, args);
  },
});

/**
 * Internal lock release invoked when a DNS verification action throws unexpectedly.
 */
export const releaseVerificationLock = internalMutation({
  args: {
    domainId: v.id("domains"),
    lockId: v.string(),
  },
  handler: async (ctx, args) => {
    await releaseVerificationLockHandler(ctx, args);
  },
});

/**
 * Internal CAS write storing a staged 2048-bit RSA rotation keypair without touching active signing.
 */
export const storeStagedDkimKey = internalMutation({
  args: {
    domainId: v.id("domains"),
    ownerClerkId: v.string(),
    selector: v.string(),
    publicKey: v.string(),
    encryptedPrivateKey: v.string(),
  },
  handler: async (ctx, args) => {
    return await storeStagedDkimKeyHandler(ctx, args);
  },
});

/**
 * Internal CAS mutation promoting a live-DNS-verified staging DKIM key to active.
 */
export const promoteStagedDkimKey = internalMutation({
  args: {
    domainId: v.id("domains"),
    ownerClerkId: v.string(),
    expectedPendingSelector: v.string(),
    expectedPendingPublicKey: v.string(),
  },
  handler: async (ctx, args) => {
    return await promoteStagedDkimKeyHandler(ctx, args);
  },
});

/**
 * Internal-only single-snapshot query returning domain + encrypted active DKIM key for
 * server-side `dkimActions:signEmailWithDKIM`. Never exposed via public API.
 */
export const getDomainForDkimSigning = internalQuery({
  args: { domainId: v.id("domains") },
  handler: async (ctx, args) => {
    return await getDomainForDkimSigningHandler(ctx, args);
  },
});

/**
 * Internal atomic claim for Pro-gated Resend domain sync (`domainActions:syncResendDomain`).
 */
export const claimResendSync = internalMutation({
  args: {
    domainId: v.id("domains"),
    ownerClerkId: v.string(),
    ownerEmail: v.optional(v.string()),
    ownerName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    return await claimResendSyncHandler(ctx, args);
  },
});

/**
 * Internal CAS write persisting Resend domain ID, status, and exact sanitized DNS records.
 */
export const applyResendSyncResult = internalMutation({
  args: {
    domainId: v.id("domains"),
    lockId: v.string(),
    resendDomainId: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("verified"),
      v.literal("failed")
    ),
    rawStatus: v.string(),
    region: v.optional(v.string()),
    returnPath: v.optional(v.string()),
    records: v.array(resendRecordValidator),
  },
  handler: async (ctx, args) => {
    return await applyResendSyncResultHandler(ctx, args);
  },
});

/**
 * Internal lock release for Resend sync or Resend-only scheduled verification failures.
 */
export const releaseResendLock = internalMutation({
  args: {
    domainId: v.id("domains"),
    lockId: v.string(),
    errorMessage: v.optional(v.string()),
    restoreNextCheckAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await releaseResendLockHandler(ctx, args);
  },
});

/**
 * Internal atomic claim for Resend-only scheduled cron verification (`dueResendOnlyIds`).
 */
export const claimResendVerification = internalMutation({
  args: {
    domainId: v.id("domains"),
  },
  handler: async (ctx, args) => {
    return await claimResendVerificationHandler(ctx, args);
  },
});

/**
 * Pro-gated (`proGateToken` minted server-to-server by `POST /api/domains/test-email`)
 * atomic claim & rate-limit mutation for sending a domain test email to self only.
 */
export const claimTestEmail = mutation({
  args: {
    domainId: v.string(),
    mailboxId: v.string(),
    recipientEmail: v.string(),
    proGateToken: v.string(),
  },
  handler: async (ctx, args) => {
    return await claimDomainTestEmailHandler(ctx, args);
  },
});

/**
 * Internal CAS write applying Resend-only scheduled verification outcomes.
 */
export const applyResendVerificationResult = internalMutation({
  args: {
    domainId: v.id("domains"),
    lockId: v.string(),
    checkedResendDomainId: v.string(),
    outcome: resendOutcomeValidator,
  },
  handler: async (ctx, args) => {
    return await applyResendVerificationResultHandler(ctx, args);
  },
});

const activationEventValidator = v.union(
  v.literal("cta_send_test_email"),
  v.literal("cta_resend_sync"),
  v.literal("cta_resend_verify"),
  v.literal("cta_verify_dns"),
  v.literal("cta_create_mailbox")
);

const activationSurfaceValidator = v.union(
  v.literal("wizard_step_5"),
  v.literal("dashboard_onboarding_checklist"),
  v.literal("dashboard_readiness_nudge"),
  v.literal("dashboard_domain_card"),
  v.literal("settings_resend_verified_banner"),
  v.literal("analytics_activation_funnel")
);

/**
 * Bounded, owner-authorized activation CTA event recorder persisted into `activityLog`.
 */
export const recordActivationEvent = mutation({
  args: {
    domainId: v.string(),
    event: activationEventValidator,
    surface: activationSurfaceValidator,
  },
  handler: async (ctx, args) => {
    return await recordActivationEventHandler(ctx, args);
  },
});
