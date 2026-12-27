import { describe, expect, test } from "bun:test";
import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
import {
  getVerifiedIdentityEmail,
  requireDomainOwnership,
  requireMailboxAccess,
  requireMessageAccess,
  requireVerifiedIdentityEmail,
  resolveMailboxAccess,
} from "../convex/lib/auth";
import {
  MAX_ACCESS_RECORDS,
  MAX_ACTIVE_OUTBOUND_PER_MAILBOX,
  MAX_ACTIVATION_EVENTS_PER_ACTION,
  MAX_ACTIVATION_RECENT_EVENTS,
  MAX_AUTH_HEADERS_BYTES,
  MAX_BUFFERED_DELIVERY_EVENTS,
  MAX_BULK_DELETE_BATCH,
  MAX_BULK_MESSAGE_BATCH,
  MAX_DOMAINS,
  MAX_INBOUND_ATTACHMENTS,
  MAX_INVITATIONS_PER_DOMAIN,
  MAX_LABEL_NAME_CHARS,
  MAX_LABELS_PER_MAILBOX,
  MAX_LABELS_PER_MESSAGE,
  MAX_MAILBOXES_PER_DOMAIN,
  MAX_MEMBERS_PER_MAILBOX,
  MAX_MESSAGE_BODY_BYTES,
  MAX_OUTBOUND_BATCH_SIZE,
  MAX_RULE_CONDITION_CHARS,
  MAX_RULE_LABELS_APPLIED_PER_MESSAGE,
  MAX_RULE_NAME_CHARS,
  MAX_RULES_EVALUATED_PER_MESSAGE,
  MAX_RULES_PER_MAILBOX,
  MAX_THREAD_MESSAGES,
  MAX_UNREAD_SCAN,
  MESSAGE_DELETE_BATCH_SIZE,
  STORAGE_DELETE_BATCH_SIZE,
  clampLimit,
  resolveActivationWindow,
  sanitizePublicAttachments,
  sanitizeSenderDomain,
  stripAuthHeaders,
  toMessageSummary,
  toSafeDomain,
  toSafeMember,
  truncateUtf8Safe,
  utf8ByteLength,
} from "../convex/lib/limits";
import {
  RESEND_DELIVERY_EVENT_MAP,
  applyDeliveryEventToMessage,
  classifyResendBounce,
  extractResendWebhookTags,
  findSuppressedRecipientsForDomain,
  listSuppressionsHandler,
  processResendDeliveryEvent,
  recordDeliveryEventHandler,
  removeSuppressionHandler,
  transitionSingleRecipientDelivery,
} from "../convex/lib/delivery";
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  BLOCKED_ATTACHMENT_EXTENSIONS,
  CLAIM_PENDING_EXTEND_MS,
  EXTENSION_TO_SAFE_MIME,
  MAX_ATTACHMENT_FILENAME_CHARS,
  MAX_INBOUND_STORED_ATTACHMENTS,
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_PENDING_ATTACHMENTS_PER_MAILBOX,
  MAX_SINGLE_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  PENDING_ATTACHMENT_TTL_MS,
  UPLOAD_REGISTRATION_WINDOW_MS,
  authorizeMessageAttachmentDownloadHandler,
  buildAttachmentContentDisposition,
  buildHardenedAttachmentDownloadHeaders,
  claimPendingAttachmentForSendHandler,
  clampEffectiveSingleAttachmentMax,
  deletePendingAttachmentHandler,
  extractNormalizedExtension,
  generateAttachmentUploadUrlHandler,
  hasDisallowedActiveContentSignature,
  isSafeAttachmentFetchUrl,
  registerPendingAttachmentHandler,
  sanitizeAttachmentFilename,
  validateAttachmentPolicy,
} from "../convex/lib/attachments";
import {
  buildAttachmentContentDisposition as webBuildAttachmentContentDisposition,
  buildHardenedAttachmentDownloadHeaders as webBuildHardenedAttachmentDownloadHeaders,
  hasDisallowedActiveContentSignature as webHasDisallowedActiveContentSignature,
  toSafeAttachmentDownloadPath,
  validateAttachmentPolicy as webValidateAttachmentPolicy,
} from "../apps/web/lib/attachments";
import {
  applyBulkMessageCounterDelta,
  applyDailySpamDelta,
  applyMessageCounterDelta,
  mergeTopSenderDomain,
  readSingleMailboxUnreadCounts,
} from "../convex/lib/stats";
import {
  getActivationFunnelHandler,
  getDomainHandler,
  getDomainSecuritySummaryHandler,
  getMessageHandler,
  getMessagesByMailboxHandler,
  getUnreadCountsHandler,
  getWritableMailboxForSendHandler,
  listDomainsHandler,
  listMailboxesHandler,
  listMessagesHandler,
  listUsersHandler,
  searchMessagesHandler,
} from "../convex/lib/queries";
import {
  archiveMessageHandler,
  bulkArchiveMessagesHandler,
  bulkDeleteMessagesHandler,
  bulkMarkAsReadHandler,
  bulkRestoreMessagesHandler,
  bulkTrashMessagesHandler,
  bulkUnarchiveMessagesHandler,
  createInboundMessageHandler,
  markAsSpamHandler,
  recordSentMessageHandler,
  restoreMessageHandler,
  trashMessageHandler,
  unarchiveMessageHandler,
} from "../convex/lib/messages";
import {
  PRO_GATE_CLOCK_SKEW_MS,
  PRO_GATE_TOKEN_TTL_MS,
  PRO_GATE_VERSION,
  buildBulkLabelTargetId,
  buildDomainTestEmailTargetId,
  resolveProGateSecret,
  signProGateToken,
  verifyProGateToken,
} from "../convex/lib/pro_gate";
import {
  buildBulkLabelTargetId as webBuildBulkLabelTargetId,
  buildDomainTestEmailTargetId as webBuildDomainTestEmailTargetId,
  resolveProGateSecret as webResolveProGateSecret,
  signProGateToken as webSignProGateToken,
  verifyProGateToken as webVerifyProGateToken,
} from "../apps/web/lib/pro-gate";
import {
  LABEL_COLORS,
  applyLabelToMessageHandler,
  bulkApplyLabelToMessagesHandler,
  bulkRemoveLabelFromMessagesHandler,
  createLabelHandler,
  deleteMessageLabelsForMessage,
  getLabelHandler,
  hardenedRemoveLegacyLabelsHandler,
  listLabelsByMailboxHandler,
  listMessagesByLabelHandler,
  removeLabelFromMessageHandler,
  removeLabelHandler,
  renameLabelHandler,
} from "../convex/lib/labels";
import {
  applyInboundRulesForMessage,
  createRuleHandler,
  disableRuleHandler,
  evaluateInboxRules,
  listRulesByMailboxHandler,
  matchesInboxRule,
  removeRuleHandler,
  reorderRulesHandler,
  updateRuleHandler,
} from "../convex/lib/rules";
import {
  OUTBOUND_TOKEN_TTL_MS,
  SENT_RECEIPT_CLOCK_SKEW_MS,
  SENT_RECEIPT_TTL_MS,
  computeOutboundPayloadHash,
  signOutboundEnqueueToken,
  signOutboundRetryToken,
  signSentDeliveryReceipt,
  verifyOutboundEnqueueToken,
  verifyOutboundRetryToken,
  verifySentDeliveryReceipt,
} from "../convex/lib/sent_receipt";
import {
  computeOutboundPayloadHash as webComputeOutboundPayloadHash,
  signOutboundEnqueueToken as webSignOutboundEnqueueToken,
  signOutboundRetryToken as webSignOutboundRetryToken,
  signSentDeliveryReceipt as webSignSentDeliveryReceipt,
  verifyOutboundEnqueueToken as webVerifyOutboundEnqueueToken,
  verifyOutboundRetryToken as webVerifyOutboundRetryToken,
  verifySentDeliveryReceipt as webVerifySentDeliveryReceipt,
} from "../apps/web/lib/sent-receipt";
import {
  discardDraftHandler,
  getDraftHandler,
  listDraftsByMailboxHandler,
  saveDraftHandler,
} from "../convex/lib/drafts";
import {
  MAX_MANUAL_RETRIES,
  MAX_OUTBOUND_ATTEMPTS,
  OUTBOUND_BASE_DELAY_MS,
  OUTBOUND_IDEMPOTENCY_WINDOW_MS,
  OUTBOUND_LOCK_LEASE_MS,
  OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS,
  OUTBOUND_MAX_DELAY_MS,
  OUTBOUND_MIN_RETRY_AFTER_MS,
  buildResendIdempotencyHeader,
  cancelFailedOutboundHandler,
  checkOutboundFromAddressAllowed,
  claimOutboundAttemptHandler,
  classifyProviderFailure,
  completeOutboundSendHandler,
  computeOutboundRetryDelayMs,
  dispatchDueOutboundBatchHandler,
  enqueueOutboundHandler,
  getOutboundRetryStateHandler,
  getPlatformFallbackFromAddress,
  isUncertainWindowExpired,
  listOutboundByMailboxHandler,
  parseStrictOutboundFromEmail,
  recordOutboundAttemptFailureHandler,
  retryFailedOutboundHandler,
} from "../convex/lib/outbound";
import {
  RESEND_REQUEST_TIMEOUT_MS,
  WORKER_ATTACHMENT_CONCURRENCY,
  parseRetryAfterMs,
  processOutboundItemHandler,
} from "../convex/lib/outbound_worker";
import {
  MAX_INBOUND_WEBHOOK_DOMAINS,
  MAX_INBOUND_WEBHOOK_RECIPIENTS,
  extractEmailHeaders,
  parseInboundAddress,
  processResendInboundEvent,
  resolveInboundTargetsHandler,
} from "../convex/lib/inbound";
import {
  RUNTIME_LABEL_COLORS,
  RUNTIME_MAX_BULK_MESSAGE_BATCH,
  RUNTIME_MAX_DOMAIN_ATTACHMENT_BYTES,
  RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED,
  RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS,
  RUNTIME_MAX_LABEL_NAME_CHARS,
  RUNTIME_MAX_LABELS_PER_MAILBOX,
  RUNTIME_MAX_LABELS_PER_MESSAGE,
  RUNTIME_MAX_OUTBOUND_ATTACHMENTS,
  RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX,
  RUNTIME_MAX_RULE_CONDITION_CHARS,
  RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE,
  RUNTIME_MAX_RULE_NAME_CHARS,
  RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE,
  RUNTIME_MAX_RULES_PER_MAILBOX,
  RUNTIME_MAX_WEBHOOK_DOMAINS,
  RUNTIME_MAX_WEBHOOK_RECIPIENTS,
  RUNTIME_PRO_GATE_TTL_MINUTES,
  RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES,
  RUNTIME_TOTAL_ATTACHMENT_CAP_BYTES,
  SIMULATOR_PRO_RULES,
  SIMULATOR_SCENARIOS,
  clampRuntimeSingleAttachmentBytes,
  evaluateSimulatorInboxRules,
  matchesSimulatorInboxRule,
} from "../apps/web/lib/spam-routing-engine";
import {
  DELIVERABILITY_FALLBACK_FROM,
  RUNTIME_DNS_VERIFY_LEASE_MS,
  RUNTIME_HMAC_CLOCK_SKEW_MS,
  RUNTIME_MAX_ACTIVE_OUTBOUND_PER_MAILBOX,
  RUNTIME_MAX_BUFFERED_DELIVERY_EVENTS,
  RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER,
  RUNTIME_MAX_DAILY_TEST_EMAILS_PER_OWNER,
  RUNTIME_MAX_MANUAL_RETRIES,
  RUNTIME_MAX_MESSAGE_BODY_BYTES,
  RUNTIME_MAX_OUTBOUND_ATTEMPTS,
  RUNTIME_MAX_OUTBOUND_BATCH_SIZE,
  RUNTIME_MAX_RESEND_DOMAIN_RESPONSE_BYTES,
  RUNTIME_MAX_RESEND_LIST_PAGES,
  RUNTIME_MAX_RESEND_RECORDS_STORED,
  RUNTIME_MAX_SCHEDULED_DNS_RETRIES,
  RUNTIME_MAX_SCHEDULED_RESEND_RETRIES,
  RUNTIME_OUTBOUND_BASE_DELAY_MS,
  RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS,
  RUNTIME_OUTBOUND_LOCK_LEASE_MS,
  RUNTIME_OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS,
  RUNTIME_OUTBOUND_MAX_DELAY_MS,
  RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS,
  RUNTIME_OUTBOUND_TOKEN_TTL_MS,
  RUNTIME_PRO_GATE_TOKEN_TTL_MS,
  RUNTIME_RESEND_DELIVERY_EVENT_MAP,
  RUNTIME_RESEND_LIST_PAGE_LIMIT,
  RUNTIME_RESEND_PER_REQUEST_TIMEOUT_MS,
  RUNTIME_RESEND_REQUEST_TIMEOUT_MS,
  RUNTIME_RESEND_RETRY_AFTER_MAX_MS,
  RUNTIME_RESEND_RETRY_AFTER_MIN_MS,
  RUNTIME_RESEND_SYNC_COOLDOWN_MS,
  RUNTIME_RESEND_SYNC_DEADLINE_MS,
  RUNTIME_RESEND_VERIFY_DEADLINE_MS,
  RUNTIME_SENT_RECEIPT_TTL_MS,
  RUNTIME_TEST_EMAIL_COOLDOWN_MS,
  RUNTIME_WORKER_ATTACHMENT_CONCURRENCY,
  buildDeliverabilityIdempotencyHeader,
  checkDeliverabilityFromAddressAllowed,
  classifyDeliverabilityProviderFailure,
  classifyDeliverabilityResendBounce,
  computeDeliverabilityRetryDelayMs,
  getDeliverabilityFallbackFromAddress,
  isDeliverabilityResendVerified,
  isDeliverabilityUncertainExpired,
  normalizeDeliverabilityResendStatus,
  parseStrictDeliverabilityFromEmail,
  transitionDeliverabilityRecipientStatus,
} from "../apps/web/lib/deliverability-engine";
import {
  ACTIVITY_LOG_TTL_MS,
  backfillStatsStep,
  pruneOldActivityLogBatch,
  pruneOldDeliveryEventsBatch,
  pruneStaleDraftsAndQueueBatch,
  purgeDomainDataBatch,
  purgeExpiredPendingAttachmentsBatch,
  purgeLabelDataBatch,
  purgeMailboxDataBatch,
  purgeUserAccessBatch,
} from "../convex/lib/cleanup";
import {
  MAX_WEBHOOK_BODY_BYTES,
  constantTimeEqual,
  handleResendWebhookRequest,
  verifySvixSignature,
} from "../convex/lib/svix";
import * as securityEngine from "../apps/web/lib/security-engine";
import {
  normalizeIssuerDomain,
  resolveClerkIssuerDomain,
} from "../convex/lib/auth_config";
import {
  ACTIVATION_EVENT_DEDUP_MS,
  ACTIVATION_EVENT_SURFACES,
  ACTIVATION_MILESTONE_ACTIONS,
  ACTIVATION_VALID_SURFACE_EVENTS,
  MAX_ACTIVATION_EVENTS_PER_OWNER_DAY,
  MAX_ACTIVATION_EVENTS_PER_OWNER_HOUR,
  MAX_DAILY_TEST_EMAILS_PER_OWNER,
  MAX_DOMAIN_NAME_LEN,
  TEST_EMAIL_COOLDOWN_MS,
  applyDomainVerificationResultHandler,
  applyResendSyncResultHandler,
  applyResendVerificationResultHandler,
  buildDomainDnsRecords,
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
  isValidPublicDomainName,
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
} from "../convex/lib/domains";
import {
  DKIM_KEY_BITS,
  DNS_VERIFY_LEASE_MS,
  KEYGEN_RETRY_COOLDOWN_MS,
  MAX_DAILY_RESEND_SYNCS_PER_OWNER,
  MAX_DKIM_SELECTOR_LEN,
  MAX_DNS_FQDN_LEN,
  MAX_KEYGEN_AUTO_ATTEMPTS,
  MAX_RESEND_RECORDS_STORED,
  MAX_SCHEDULED_DNS_RETRIES,
  MAX_SCHEDULED_RESEND_RETRIES,
  RESEND_SYNC_COOLDOWN_MS,
  ROTATION_PREPARE_COOLDOWN_MS,
  STALE_KEYGEN_MS,
  evaluateDkimTxtLookup,
  formatDkimTxtValue,
  formatFullDnsHost,
  formatZoneFileTxtValue,
  getNextDnsRetryDelayMs,
  isDomainDkimVerified,
  isDomainResendVerified,
  isDomainSendReady,
  isValidDkimFqdn,
  isValidDkimPublicKey,
  normalizeDkimSelector,
  parseDkimTxtRecord,
  parseRsaSpkiPublicKeyBits,
  sanitizeCopyableDnsField,
  sanitizeDnsText,
  splitDnsTxtChunks,
} from "../convex/lib/dkim_shared";
import {
  MAX_RESEND_DOMAIN_RESPONSE_BYTES,
  MAX_RESEND_LIST_PAGES,
  RESEND_LIST_PAGE_LIMIT,
  RESEND_PER_REQUEST_TIMEOUT_MS,
  RESEND_RETRY_AFTER_MAX_MS,
  RESEND_RETRY_AFTER_MIN_MS,
  RESEND_SYNC_DEADLINE_MS,
  RESEND_VERIFY_DEADLINE_MS,
  createOrLookupResendDomain,
  isReservedPlatformResendDomain,
  normalizeResendDomainStatus,
  parseResendRetryAfterMs,
  sanitizeResendRecords,
  verifyAndFetchResendDomain,
} from "../convex/lib/resend_domains";
import {
  buildDkimKeyAad,
  canonicalizeBodyRelaxed,
  canonicalizeHeaderRelaxed,
  decryptDkimPrivateKey,
  encryptDkimPrivateKey,
  extractFromHeaderDomain,
  generateDkimKeyPair,
  generateDkimSelector,
  isDomainAligned,
  parseMasterEncryptionKey,
  resolveDkimEncryptionKeys,
  signDkimHeader,
  verifyDkimSignature,
} from "../convex/lib/dkim_node";
import {
  createMailboxHandler,
  grantMailboxAccessHandler,
  removeMailboxHandler,
  revokeMailboxAccessHandler,
  updateMailboxHandler,
} from "../convex/lib/mailboxes";
import {
  acceptMailboxInvitationHandler,
  cancelMailboxInvitationHandler,
  inviteUserToMailboxHandler,
  listDomainInvitationsHandler,
  listMyInvitationsHandler,
  revokeDomainUserAccessHandler,
} from "../convex/lib/invitations";
import {
  runDomainDnsChecks,
  runScheduledVerificationBatchHandler,
  verifyDkimSelectorOnly,
  verifyOwnedDomainActionHandler,
} from "../convex/lib/dns_verify";

import {
  ALLOWED_ACTIVATION_SURFACE_EVENTS as webAllowedActivationSurfaceEvents,
  ALLOWED_ACTIVATION_SURFACES as webAllowedActivationSurfaces,
} from "../apps/web/lib/analytics";
import { handleSendPost } from "../apps/web/lib/api/send";
import { handleDomainsTestEmailPost } from "../apps/web/lib/api/domains-test-email";

// Runtime-generated 2048-bit RSA test keypairs (zero committed PEM/key literals; gitleaks-clean)
const SHARED_TEST_RSA_KEYPAIR = generateDkimKeyPair(Date.UTC(2026, 11, 14));
const SHARED_TEST_RSA_KEYPAIR_2 = generateDkimKeyPair(Date.UTC(2026, 11, 14));
const SHARED_TEST_DKIM_SELECTOR = SHARED_TEST_RSA_KEYPAIR.selector;
const SHARED_TEST_DKIM_PUBLIC_KEY = SHARED_TEST_RSA_KEYPAIR.publicKeyBase64;
function reuseTestDkimKeyPair(basePair, timestampMs) {
  return {
    ...basePair,
    selector: generateDkimSelector(timestampMs),
  };
}
const VERIFIED_DKIM_FIELDS = {
  dkimSelector: SHARED_TEST_DKIM_SELECTOR,
  dkimPublicKey: SHARED_TEST_DKIM_PUBLIC_KEY,
  dkimStatus: "verified",
  dnsVerificationState: "verified",
};

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const CONVEX_DIR = path.join(REPO_ROOT, "convex");

function listTsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "_generated") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.name.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

describe("Convex static egress & security invariants", () => {
  test("zero .collect() calls remain across convex/**/*.ts and all messages queries are indexed", async () => {
    const files = listTsFiles(CONVEX_DIR);
    expect(files.length).toBeGreaterThan(10);

    const convexSources = await Promise.all(
      files.map((file) => fs.promises.readFile(file, "utf8"))
    );

    for (const raw of convexSources) {
      const code = stripComments(raw);
      expect(code).not.toMatch(/\.collect\s*\(/);
      // Zero public Convex CDN URLs: ctx.storage.getUrl is banned across convex/**/*.ts
      expect(code).not.toMatch(/storage\s*\??\.\s*getUrl\s*\(/);

      // Every ctx.db.query("messages" | "labels" | "messageLabels" | "inboxRules") must chain .withIndex( or .withSearchIndex(
      const indexedQueryMatches = [
        ...code.matchAll(
          /ctx\.db\s*\.query\(\s*["'](?:messages|labels|messageLabels|inboxRules)["']\s*\)/g
        ),
      ];
      for (const m of indexedQueryMatches) {
        const after = code.slice(m.index, m.index + 240);
        expect(after).toMatch(/\.with(?:Search)?Index\s*\(/);
      }
    }

    // apps/web must stay self-contained (zero out-of-root ../../convex/ imports for Vercel Root Directory apps/web)
    const webDir = path.join(REPO_ROOT, "apps/web");
    const walkWeb = (dir) => {
      const out = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".next" ||
          entry.name === ".turbo" ||
          entry.name === "coverage" ||
          entry.name === "public"
        ) {
          continue;
        }
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkWeb(full));
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    const webFiles = walkWeb(webDir);
    const webSources = await Promise.all(
      webFiles.map((webFile) => fs.promises.readFile(webFile, "utf8"))
    );
    for (const raw of webSources) {
      if (!raw.includes("convex/")) continue;
      const code = stripComments(raw);
      expect(code).not.toMatch(/from\s+["'](?:\.\.\/)+convex\//);
    }
  });

  test("root convex/auth.config.ts has fallback, apps/web/convex & encryption_stub are removed, sensitive queries are internal, and dkim_stub has no PEM", () => {
    const authConfig = fs.readFileSync(path.join(CONVEX_DIR, "auth.config.ts"), "utf8");
    expect(authConfig).toContain("CLERK_FRONTEND_API_URL");
    expect(authConfig).toContain("CLERK_JWT_ISSUER_DOMAIN");
    expect(authConfig).toContain("resolveClerkIssuerDomain");
    expect(authConfig).toMatch(/\(\)\s*=>\s*process\.env\.CLERK_FRONTEND_API_URL/);
    expect(authConfig).toMatch(/\(\)\s*=>\s*process\.env\.CLERK_JWT_ISSUER_DOMAIN/);
    expect(authConfig).toContain("satisfies AuthConfig");
    expect(authConfig).toContain('"convex"');
    // Convex rejects hyphenated module filenames under convex/
    for (const file of listTsFiles(CONVEX_DIR)) {
      expect(path.basename(file)).not.toContain("-");
    }
    expect(fs.existsSync(path.join(REPO_ROOT, "apps/web/convex"))).toBe(false);
    expect(
      fs.existsSync(path.join(REPO_ROOT, "apps/web/components/providers/convex.tsx"))
    ).toBe(false);
    expect(fs.existsSync(path.join(CONVEX_DIR, "lib/encryption_stub.ts"))).toBe(false);

    const queriesSrc = fs.readFileSync(path.join(CONVEX_DIR, "queries.ts"), "utf8");
    expect(queriesSrc).toMatch(/export const getAllDomains = internalQuery\(/);
    expect(queriesSrc).toMatch(/export const getAllMailboxes = internalQuery\(/);

    const domainsSrc = fs.readFileSync(path.join(CONVEX_DIR, "domains.ts"), "utf8");
    expect(domainsSrc).toMatch(/export const getById = internalQuery\(/);
    expect(domainsSrc).toMatch(/export const getByName = internalQuery\(/);
    expect(domainsSrc).toMatch(/export const getDomainForDkimSigning = internalQuery\(/);
    expect(domainsSrc).toMatch(/export const markVerified = internalMutation\(/);
    expect(domainsSrc).not.toMatch(/export const verify = mutation\(/);

    const mutationsSrc = fs.readFileSync(path.join(CONVEX_DIR, "mutations.ts"), "utf8");
    expect(mutationsSrc).not.toMatch(/export const updateDomainDKIM/);
    expect(mutationsSrc).not.toMatch(/export const verifyDomain/);
    expect(mutationsSrc).toMatch(/export const queueOutboundEmail = internalMutation\(/);
    expect(mutationsSrc).toMatch(/deliveryReceipt:\s*v\.string\(\)/);

    const messagesSrc = fs.readFileSync(path.join(CONVEX_DIR, "messages.ts"), "utf8");
    expect(messagesSrc).toContain("stripAuthHeaders");
    expect(messagesSrc).toContain("applyThreadBodyBudget");
    expect(messagesSrc).toContain("archiveMessageHandler");
    expect(messagesSrc).toContain("markAsSpamHandler");
    expect(messagesSrc).toContain("createInboundMessageHandler");

    const inboundSrc = fs.readFileSync(path.join(CONVEX_DIR, "inbound.ts"), "utf8");
    expect(inboundSrc).toMatch(/export const resolveRecipientTargets = internalQuery\(/);

    // Every makeFunctionReference("module:fn") in apps/web/lib/convex-api.ts must match a real public export
    const convexApiRefSrc = stripComments(
      fs.readFileSync(path.join(REPO_ROOT, "apps/web/lib/convex-api.ts"), "utf8")
    );
    const totalMakeRefCalls = [
      ...convexApiRefSrc.matchAll(/\bmakeFunctionReference\s*</g),
    ].length;
    const refMatches = [
      ...convexApiRefSrc.matchAll(
        /makeFunctionReference<\s*"(query|mutation|action)"[\s\S]*?>\s*\(\s*"([a-zA-Z0-9_/]+):([a-zA-Z0-9_]+)"\s*\)/g
      ),
    ];
    expect(totalMakeRefCalls).toBeGreaterThanOrEqual(20);
    expect(refMatches.length).toBe(totalMakeRefCalls);
    for (const [, kind, modName, fnName] of refMatches) {
      const modPath = path.join(CONVEX_DIR, `${modName}.ts`);
      expect(fs.existsSync(modPath)).toBe(true);
      const modSrc = fs.readFileSync(modPath, "utf8");
      expect(modSrc).toMatch(
        new RegExp(`export const ${fnName}\\s*=\\s*${kind}\\(`)
      );
    }

    const usersSrc = fs.readFileSync(path.join(CONVEX_DIR, "users.ts"), "utf8");
    expect(usersSrc).toMatch(/export const getByEmail = internalQuery\(/);

    // Legacy dkim_stub.ts must be removed; real Node DKIM modules enforce `"use node";`,
    // zero hardcoded private keys, internalAction-only dkimActions, and zero public queries on domainDkimKeys
    expect(fs.existsSync(path.join(CONVEX_DIR, "lib/dkim_stub.ts"))).toBe(false);
    const dkimNodeSrc = fs.readFileSync(path.join(CONVEX_DIR, "lib/dkim_node.ts"), "utf8");
    expect(dkimNodeSrc.startsWith('"use node";')).toBe(true);
    expect(dkimNodeSrc).not.toContain("BEGIN RSA PRIVATE KEY");
    expect(dkimNodeSrc).not.toContain("BEGIN PRIVATE KEY");

    const dkimActionsSrc = fs.readFileSync(path.join(CONVEX_DIR, "dkimActions.ts"), "utf8");
    expect(dkimActionsSrc.startsWith('"use node";')).toBe(true);
    expect(dkimActionsSrc).toMatch(/export const generateAndStoreDKIMKeys = internalAction\(/);
    expect(dkimActionsSrc).toMatch(/export const signEmailWithDKIM = internalAction\(/);
    expect(dkimActionsSrc).not.toMatch(/=\s*(?:query|mutation|action)\(/);

    const outboundActionsSrc = fs.readFileSync(
      path.join(CONVEX_DIR, "outboundActions.ts"),
      "utf8"
    );
    expect(outboundActionsSrc.startsWith('"use node";')).toBe(true);
    expect(outboundActionsSrc).toMatch(/export const processOutboundItem = internalAction\(/);
    expect(outboundActionsSrc).not.toMatch(/=\s*(?:query|mutation|action)\(/);

    // Convex V8 runtime isolation: no non-`"use node"` file under convex/ may import node:* or dkim_node
    for (const file of listTsFiles(CONVEX_DIR)) {
      const raw = fs.readFileSync(file, "utf8");
      const trimmed = raw.trimStart();
      const isNodeFile = trimmed.startsWith('"use node";') || trimmed.startsWith("'use node';");
      const code = stripComments(raw);
      if (!isNodeFile) {
        expect(code).not.toMatch(/from\s+["'](?:node:[^"']+|dns\/promises|\.\.?\/(?:lib\/)?dkim_node)["']/);
      }
      // No public query may ever touch `domainDkimKeys`
      if (
        !file.endsWith("lib/domains.ts") &&
        !file.endsWith("lib/cleanup.ts") &&
        !file.endsWith("schema.ts")
      ) {
        expect(code).not.toContain("domainDkimKeys");
      }
    }
  });
});

describe("Convex limit, projection, and sanitization helpers", () => {
  test("clampLimit handles negative, zero, NaN, Infinity, floats, and oversized values", () => {
    expect(clampLimit(undefined, 50, 100)).toBe(50);
    expect(clampLimit(0, 50, 100)).toBe(1);
    expect(clampLimit(-5, 50, 100)).toBe(1);
    expect(clampLimit(Number.NaN, 50, 100)).toBe(50);
    expect(clampLimit(Number.POSITIVE_INFINITY, 50, 100)).toBe(50);
    expect(clampLimit(Number.NEGATIVE_INFINITY, 50, 100)).toBe(50);
    expect(clampLimit(12.7, 50, 100)).toBe(12);
    expect(clampLimit(999999, 50, 100)).toBe(100);
  });

  test("toMessageSummary, toSafeDomain, and toSafeMember strip heavy/sensitive fields", () => {
    const summary = toMessageSummary({
      _id: "m1",
      subject: "Hello",
      snippet: "Preview",
      bodyHtml: "<h1>Huge HTML</h1>",
      bodyText: "Huge text",
      authHeaders: "raw",
      references: ["<r1>"],
    });
    expect("bodyHtml" in summary).toBe(false);
    expect("bodyText" in summary).toBe(false);
    expect("authHeaders" in summary).toBe(false);
    expect("references" in summary).toBe(false);
    expect(summary.subject).toBe("Hello");

    const safeDomain = toSafeDomain({
      _id: "d1",
      name: "acme.com",
      dkimPrivateKey: "secret-key",
    });
    expect("dkimPrivateKey" in safeDomain).toBe(false);
    expect(safeDomain.name).toBe("acme.com");

    const safeMember = toSafeMember({
      _id: "u1",
      clerkId: "user_secret_123",
      email: "a@acme.com",
      name: "Alice",
    });
    expect("clerkId" in safeMember).toBe(false);
    expect(safeMember.email).toBe("a@acme.com");
  });

  test("mergeTopSenderDomain caps entries at 50 and sanitizeSenderDomain rejects invalid/unsafe domains", () => {
    expect(sanitizeSenderDomain("alice@Example.COM")).toBe("example.com");
    expect(sanitizeSenderDomain("bad@$evil.com")).toBeNull();
    expect(sanitizeSenderDomain("bad@_evil.com")).toBeNull();

    let list = [];
    for (let i = 0; i < 65; i++) {
      list = mergeTopSenderDomain(list, `sender${i}.com`);
    }
    expect(list.length).toBe(50);
  });
});

/**
 * In-memory fake Convex QueryCtx / MutationCtx whose .collect() ALWAYS throws.
 * Supports .take(), .first(), and .paginate() for complete handler testing.
 */
function createFakeCtx(initialTables, identity = null, initialStorage = {}) {
  const tables = new Map();
  let seq = 1;
  for (const [name, docs] of Object.entries(initialTables)) {
    tables.set(
      name,
      docs.map((d) => ({ ...d }))
    );
  }
  const storageBlobs = new Map();
  for (const [sid, meta] of Object.entries(initialStorage)) {
    storageBlobs.set(sid, { _id: sid, ...meta });
  }
  const deletedStorageIds = [];
  const scheduled = [];
  const readsByTable = new Map();

  function recordReads(tableName, count) {
    readsByTable.set(tableName, (readsByTable.get(tableName) ?? 0) + count);
  }

  function findDoc(id) {
    for (const rows of tables.values()) {
      const hit = rows.find((r) => r._id === id);
      if (hit) return hit;
    }
    return null;
  }

  function queryBuilder(tableName) {
    const predicates = [];
    let desc = false;

    const api = {
      withIndex(_indexName, cb) {
        const range = {
          eq(field, val) {
            predicates.push((doc) => doc[field] === val);
            return range;
          },
          gt(field, val) {
            predicates.push(
              (doc) =>
                doc[field] !== undefined &&
                doc[field] !== null &&
                typeof doc[field] === typeof val &&
                doc[field] > val
            );
            return range;
          },
          gte(field, val) {
            predicates.push(
              (doc) =>
                doc[field] !== undefined &&
                doc[field] !== null &&
                typeof doc[field] === typeof val &&
                doc[field] >= val
            );
            return range;
          },
          lte(field, val) {
            predicates.push(
              (doc) =>
                doc[field] !== undefined &&
                doc[field] !== null &&
                typeof doc[field] === typeof val &&
                doc[field] <= val
            );
            return range;
          },
          lt(field, val) {
            predicates.push(
              (doc) =>
                doc[field] !== undefined &&
                doc[field] !== null &&
                typeof doc[field] === typeof val &&
                doc[field] < val
            );
            return range;
          },
        };
        if (cb) cb(range);
        return api;
      },
      withSearchIndex(_indexName, cb) {
        const range = {
          search(field, text) {
            const terms = String(text ?? "")
              .trim()
              .toLowerCase()
              .split(/\s+/)
              .filter(Boolean);
            predicates.push((doc) => {
              const hay = String(doc[field] ?? "").toLowerCase();
              return terms.every((t) => hay.includes(t));
            });
            return range;
          },
          eq(field, val) {
            predicates.push((doc) => doc[field] === val);
            return range;
          },
        };
        if (cb) cb(range);
        return api;
      },
      order(dir) {
        desc = dir === "desc";
        return api;
      },
      collect() {
        throw new Error("FORBIDDEN: .collect() called in Convex query/mutation!");
      },
      async take(n) {
        const rows = (tables.get(tableName) ?? []).filter((d) =>
          predicates.every((fn) => fn(d))
        );
        const ordered = desc ? [...rows].reverse() : rows;
        const sliced = ordered.slice(0, n);
        recordReads(tableName, sliced.length);
        return sliced;
      },
      async first() {
        const rows = await api.take(1);
        return rows[0] ?? null;
      },
      async paginate({ numItems, cursor }) {
        const rows = (tables.get(tableName) ?? []).filter((d) =>
          predicates.every((fn) => fn(d))
        );
        const ordered = desc ? [...rows].reverse() : rows;
        const start = cursor ? Number.parseInt(cursor, 10) : 0;
        const page = ordered.slice(start, start + numItems);
        recordReads(tableName, page.length);
        const nextIdx = start + page.length;
        const isDone = nextIdx >= ordered.length;
        return {
          page,
          isDone,
          continueCursor: isDone ? "" : String(nextIdx),
        };
      },
    };
    return api;
  }

  return {
    scheduled,
    tables,
    readsByTable,
    storageBlobs,
    deletedStorageIds,
    auth: {
      async getUserIdentity() {
        return identity;
      },
    },
    storage: {
      async getUrl() {
        throw new Error("FORBIDDEN: ctx.storage.getUrl must never be called (no public URLs)!");
      },
      async generateUploadUrl() {
        return `https://upload.convex.local/u_${seq++}`;
      },
      async delete(sid) {
        if (!storageBlobs.has(sid)) {
          throw new Error(`Storage blob not found: ${sid}`);
        }
        storageBlobs.delete(sid);
        deletedStorageIds.push(sid);
      },
      async get(sid) {
        return storageBlobs.get(sid)?.blob ?? null;
      },
    },
    scheduler: {
      async runAfter(delay, ref, args) {
        scheduled.push({ delay, ref, args });
      },
    },
    db: {
      query: queryBuilder,
      system: {
        normalizeId(tableName, id) {
          if (tableName !== "_storage" || typeof id !== "string" || !id.trim()) {
            return null;
          }
          if (storageBlobs.has(id)) return id;
          return id.startsWith("st_") || id.startsWith("_storage_") ? id : null;
        },
        async get(id) {
          return storageBlobs.get(id) ?? null;
        },
      },
      normalizeId(tableName, id) {
        if (typeof id !== "string" || !id.trim()) return null;
        const rows = tables.get(tableName) ?? [];
        if (rows.some((r) => r._id === id)) return id;
        return id.startsWith(`${tableName}_`) ? id : null;
      },
      async get(id) {
        return findDoc(id);
      },
      async insert(tableName, doc) {
        const rows = tables.get(tableName) ?? [];
        const _id = `${tableName}_${seq++}`;
        rows.push({ _id, ...doc });
        tables.set(tableName, rows);
        return _id;
      },
      async patch(id, patchObj) {
        const doc = findDoc(id);
        if (!doc) throw new Error(`Not found: ${id}`);
        Object.assign(doc, patchObj);
      },
      async delete(id) {
        for (const [t, rows] of tables.entries()) {
          const idx = rows.findIndex((r) => r._id === id);
          if (idx >= 0) {
            rows.splice(idx, 1);
            tables.set(t, rows);
            return;
          }
        }
      },
    },
  };
}

describe("Convex RBAC, cross-tenant denial, and fail-closed auth (convex/lib/auth.ts)", () => {
  const baseTables = () => ({
    domains: [
      { _id: "dom_1", name: "acme.com", ownerId: "clerk_owner", dkimPrivateKey: "SECRET_1" },
      { _id: "dom_2", name: "victim.com", ownerId: "clerk_victim", dkimPrivateKey: "SECRET_2" },
    ],
    mailboxes: [
      { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" },
      { _id: "mb_2", domainId: "dom_2", name: "ceo", type: "personal" },
      { _id: "mb_orphan", domainId: "dom_deleted", name: "ghost", type: "shared" },
    ],
    users: [
      { _id: "usr_readonly", clerkId: "clerk_readonly", email: "ro@acme.com", name: "RO" },
      { _id: "usr_member", clerkId: "clerk_member", email: "mem@acme.com", name: "Mem" },
      { _id: "usr_outsider", clerkId: "clerk_outsider", email: "out@evil.com", name: "Out" },
    ],
    mailboxAccess: [
      { _id: "acc_1", userId: "usr_readonly", mailboxId: "mb_1", role: "readonly" },
      { _id: "acc_2", userId: "usr_member", mailboxId: "mb_1", role: "member" },
      { _id: "acc_orphan", userId: "usr_member", mailboxId: "mb_orphan", role: "member" },
    ],
    messages: [
      { _id: "msg_1", domainId: "dom_1", mailboxId: "mb_1", subject: "Acme" },
      { _id: "msg_2", domainId: "dom_2", mailboxId: "mb_2", subject: "Victim" },
    ],
  });

  test("enforces cross-tenant denial, RBAC roles, deleted-domain fail-closed, and verified email claim", async () => {
    const outsiderCtx = createFakeCtx(baseTables(), { subject: "clerk_outsider" });
    await expect(requireMailboxAccess(outsiderCtx, "mb_1")).rejects.toThrow("Unauthorized");
    await expect(requireMessageAccess(outsiderCtx, "msg_1")).rejects.toThrow("Unauthorized");
    await expect(requireDomainOwnership(outsiderCtx, "dom_1")).rejects.toThrow("Unauthorized");

    const readonlyCtx = createFakeCtx(baseTables(), { subject: "clerk_readonly" });
    const roRead = await requireMailboxAccess(readonlyCtx, "mb_1");
    expect(roRead.role).toBe("readonly");
    await expect(requireMailboxAccess(readonlyCtx, "mb_1", "member")).rejects.toThrow("Member access required");
    await expect(requireMailboxAccess(readonlyCtx, "mb_1", "owner")).rejects.toThrow("Owner access required");
    await expect(requireMessageAccess(readonlyCtx, "msg_1", "member")).rejects.toThrow("Member access required");

    const memberCtx = createFakeCtx(baseTables(), { subject: "clerk_member" });
    const memWrite = await requireMailboxAccess(memberCtx, "mb_1", "member");
    expect(memWrite.role).toBe("member");
    await expect(requireMailboxAccess(memberCtx, "mb_1", "owner")).rejects.toThrow("Owner access required");

    // Deleted parent domain MUST fail closed even if mailboxAccess still exists during staged purge
    const deletedDomainAccess = await resolveMailboxAccess(memberCtx, "clerk_member", "mb_orphan");
    expect(deletedDomainAccess.allowed).toBe(false);
    expect(deletedDomainAccess.role).toBeNull();

    // Fail-closed verified email helper
    expect(() => requireVerifiedIdentityEmail({})).toThrow("Verified email claim required");
    expect(() =>
      requireVerifiedIdentityEmail({ email: "a@b.com", emailVerified: false })
    ).toThrow("Verified email claim required");
    expect(
      requireVerifiedIdentityEmail({ email: "  Alice@Acme.COM ", emailVerified: true })
    ).toBe("alice@acme.com");
  });
});

describe("Convex behavioral tests against .collect()-throwing fake ctx", () => {
  test("listDomains, getDomain, listMailboxes (Branch 1 & 2), and listUsers strip dkimPrivateKey & clerkId and enforce tenant isolation", async () => {
    const tables = () => ({
      domains: [
        {
          _id: "dom_1",
          name: "acme.com",
          ownerId: "clerk_owner",
          dkimPrivateKey: "SUPER_SECRET_KEY",
        },
        {
          _id: "dom_2",
          name: "other.com",
          ownerId: "clerk_other",
          dkimPrivateKey: "OTHER_SECRET_KEY",
        },
      ],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" },
        { _id: "mb_2", domainId: "dom_2", name: "hello", type: "shared" },
      ],
      users: [
        {
          _id: "usr_mem",
          clerkId: "clerk_member_secret",
          email: "mem@acme.com",
          name: "Member",
          createdAt: 1,
        },
      ],
      mailboxAccess: [
        { _id: "acc_1", userId: "usr_mem", mailboxId: "mb_1", role: "member" },
      ],
      mailboxCounters: [
        { _id: "cnt_1", mailboxId: "mb_1", domainId: "dom_1", unreadInbox: 7, unreadSpam: 2 },
      ],
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "dom_1",
          day: "2026-12-06",
          received: 4,
          sent: 2,
          spam: 1,
          topSenderDomains: [{ domain: "github.com", count: 4 }],
        },
      ],
      mailboxDailyStats: [
        {
          _id: "mds_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          day: "2026-12-06",
          received: 4,
          sent: 2,
          spam: 1,
        },
      ],
    });

    const ownerCtx = createFakeCtx(tables(), { subject: "clerk_owner" });
    const domains = await listDomainsHandler(ownerCtx, { sinceDay: "2026-12-01" });
    expect(domains.length).toBe(1);
    expect("dkimPrivateKey" in domains[0]).toBe(false);
    expect(domains[0].messagesThisWeek).toBe(7);

    // getDomain strips dkimPrivateKey for owner, returns null for other tenant
    const ownDom = await getDomainHandler(ownerCtx, { domainId: "dom_1" });
    expect(ownDom?.name).toBe("acme.com");
    expect("dkimPrivateKey" in ownDom).toBe(false);
    expect(await getDomainHandler(ownerCtx, { domainId: "dom_2" })).toBeNull();

    // Branch 2: Owner lists domain mailboxes — strips dkimPrivateKey and member clerkId
    const ownMailboxes = await listMailboxesHandler(ownerCtx, {
      domainId: "dom_1",
      sinceDay: "2026-12-01",
    });
    expect(ownMailboxes.length).toBe(1);
    expect("dkimPrivateKey" in ownMailboxes[0].domain).toBe(false);
    expect(ownMailboxes[0].unreadCount).toBe(7);
    expect(ownMailboxes[0].messagesThisWeek).toBe(7);
    expect(ownMailboxes[0].members.length).toBe(1);
    expect("clerkId" in ownMailboxes[0].members[0]).toBe(false);

    // listUsers strips clerkId
    const domainUsers = await listUsersHandler(ownerCtx, { domainId: "dom_1" });
    expect(domainUsers.length).toBe(1);
    expect("clerkId" in domainUsers[0]).toBe(false);

    // Branch 1: explicit mailboxAccess user lists own accessible mailboxes — strips dkimPrivateKey AND ownerId
    const memberCtx = createFakeCtx(tables(), { subject: "clerk_member_secret" });
    const memberMailboxes = await listMailboxesHandler(memberCtx, {});
    expect(memberMailboxes.length).toBe(1);
    expect("dkimPrivateKey" in memberMailboxes[0].domain).toBe(false);
    expect("ownerId" in memberMailboxes[0].domain).toBe(false);
    expect(memberMailboxes[0].role).toBe("member");

    // Cross-tenant IDOR denial
    expect(
      await listMailboxesHandler(ownerCtx, { domainId: "dom_2", sinceDay: "2026-12-01" })
    ).toEqual([]);

    // Unauthenticated returns [] gracefully
    const unauthCtx = createFakeCtx({ domains: [] }, null);
    expect(await listDomainsHandler(unauthCtx, {})).toEqual([]);
  });

  test("listMessagesHandler & getMessageHandler strip heavy bodies on lists, enforce cross-tenant denial, and isolate threads per mailbox", async () => {
    const tables = () => ({
      domains: [
        { _id: "dom_1", name: "acme.com", ownerId: "clerk_owner" },
        { _id: "dom_other", name: "other.com", ownerId: "clerk_other" },
      ],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support" },
        { _id: "mb_other", domainId: "dom_other", name: "victim" },
      ],
      users: [], // No synced Convex user doc — domain owner MUST still be authorized.
      mailboxAccess: [],
      messages: [
        {
          _id: "msg_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          threadId: "shared_thread",
          subject: "Hello",
          snippet: "Short preview",
          bodyHtml: "<div>500KB HTML</div>",
          bodyText: "500KB text",
          authHeaders: "DKIM-Signature: ...",
          references: ["<ref1>"],
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 100,
        },
        {
          _id: "msg_2",
          domainId: "dom_1",
          mailboxId: "mb_1",
          threadId: "shared_thread",
          subject: "Re: Hello",
          snippet: "Reply preview",
          bodyHtml: "<div>Reply HTML</div>",
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 200,
        },
        {
          _id: "msg_leak",
          domainId: "dom_other",
          mailboxId: "mb_other",
          threadId: "shared_thread",
          subject: "Secret",
          bodyHtml: "<div>Leak</div>",
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 300,
        },
      ],
    });

    const ownerCtx = createFakeCtx(tables(), { subject: "clerk_owner" });

    // Behavioral listMessagesHandler strips all 4 heavy fields without .collect()
    const listed = await listMessagesHandler(ownerCtx, {
      mailboxId: "mb_1",
      folder: "inbox",
      limit: 10,
    });
    expect(listed.length).toBe(2);
    for (const row of listed) {
      expect("bodyHtml" in row).toBe(false);
      expect("bodyText" in row).toBe(false);
      expect("authHeaders" in row).toBe(false);
      expect("references" in row).toBe(false);
    }

    // Cross-tenant listMessagesHandler returns []
    expect(
      await listMessagesHandler(ownerCtx, { mailboxId: "mb_other", folder: "inbox" })
    ).toEqual([]);

    // getMessage authorizes owner and isolates threads strictly to mb_1
    const res = await getMessageHandler(ownerCtx, { messageId: "msg_1" });
    expect(res).not.toBeNull();
    expect(res.thread.map((m) => m._id)).toEqual(["msg_1", "msg_2"]);

    // Cross-tenant getMessage returns null
    expect(await getMessageHandler(ownerCtx, { messageId: "msg_leak" })).toBeNull();
  });

  test("unread count cap, true negative counter clamping, and daily spam reclassification delta", async () => {
    const msgs = [];
    for (let i = 0; i < 105; i++) {
      msgs.push({
        _id: `m_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_1",
        isRead: false,
        isArchived: false,
        isTrashed: false,
        isSpam: false,
        isSent: false,
        receivedAt: Date.UTC(2026, 11, 6, 12, 0, i),
      });
    }
    const ctx = createFakeCtx({
      mailboxCounters: [],
      messages: msgs,
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "dom_1",
          day: "2026-12-06",
          received: 5,
          sent: 0,
          spam: 0,
          topSenderDomains: [],
          updatedAt: 0,
        },
      ],
      mailboxDailyStats: [
        {
          _id: "mds_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          day: "2026-12-06",
          received: 5,
          sent: 0,
          spam: 0,
          updatedAt: 0,
        },
      ],
    });

    const counts = await readSingleMailboxUnreadCounts(ctx, "mb_1");
    expect(counts.inbox).toBe(MAX_UNREAD_SCAN);
    expect(counts.capped).toBe(true);

    // Seed counter at 1 -> decrement to 0 -> force negative delta (-1) -> must clamp at 0
    await ctx.db.insert("mailboxCounters", {
      mailboxId: "mb_1",
      domainId: "dom_1",
      unreadInbox: 1,
      unreadSpam: 0,
      updatedAt: 0,
    });
    await applyMessageCounterDelta(ctx, msgs[0], { ...msgs[0], isRead: true });
    expect((await readSingleMailboxUnreadCounts(ctx, "mb_1")).inbox).toBe(0);
    // Second negative delta on already-0 counter exercises Math.max(0, 0 + (-1))
    await applyMessageCounterDelta(ctx, msgs[0], { ...msgs[0], isRead: true });
    const after = await readSingleMailboxUnreadCounts(ctx, "mb_1");
    expect(after.inbox).toBe(0);
    expect(after.capped).toBe(false);

    // Unrecorded legacy message must be a no-op in applyDailySpamDelta (deferred to backfill)
    await applyDailySpamDelta(ctx, msgs[0], { ...msgs[0], isSpam: true });
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(5);
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(0);

    // Recorded message: reclassify received -> spam updates domainDailyStats and mailboxDailyStats
    const recordedMsg = { ...msgs[0], statsRecorded: true };
    await applyDailySpamDelta(ctx, recordedMsg, { ...recordedMsg, isSpam: true });
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(1);
    expect(ctx.tables.get("mailboxDailyStats")[0].received).toBe(4);
    expect(ctx.tables.get("mailboxDailyStats")[0].spam).toBe(1);

    // Re-applying same state is a no-op
    await applyDailySpamDelta(
      ctx,
      { ...recordedMsg, isSpam: true },
      { ...recordedMsg, isSpam: true }
    );
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(1);
  });

  test("purgeDomainDataBatch & purgeMailboxDataBatch bound message/outbound deletes to <= 15 and drain invitations", async () => {
    const msgs = [];
    for (let i = 0; i < 20; i++) {
      msgs.push({ _id: `msg_${i}`, domainId: "dom_del", mailboxId: "mb_1" });
    }
    const outbound = [];
    for (let i = 0; i < 20; i++) {
      outbound.push({ _id: `out_${i}`, domainId: "dom_del", mailboxId: "mb_1" });
    }
    const ctx = createFakeCtx({
      messages: msgs,
      spamEvaluations: [],
      outboundQueue: outbound,
      activityLog: [],
      domainDailyStats: [],
      mailboxDailyStats: [],
      mailboxCounters: [],
      mailboxInvitations: [{ _id: "inv_1", domainId: "dom_del", mailboxId: "mb_1" }],
      mailboxes: [],
      mailboxAccess: [],
    });

    const step1 = await purgeDomainDataBatch(
      ctx,
      { domainId: "dom_del" },
      "internal.cleanup.purgeDomainData"
    );
    expect(step1.done).toBe(false);
    expect(step1.stage).toBe("messages");
    expect(step1.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(ctx.tables.get("messages").length).toBe(5);
    expect(ctx.scheduled.length).toBe(1);

    // Mailbox purge with deleteMessages: true caps at 15 messages
    const mbCtx = createFakeCtx({
      messages: Array.from({ length: 18 }, (_, i) => ({
        _id: `m_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_del",
      })),
      spamEvaluations: [],
      outboundQueue: Array.from({ length: 18 }, (_, i) => ({
        _id: `o_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_del",
      })),
      mailboxDailyStats: [],
      mailboxCounters: [{ _id: "c_1", mailboxId: "mb_del", domainId: "dom_1" }],
      mailboxInvitations: [{ _id: "i_1", mailboxId: "mb_del", domainId: "dom_1" }],
      mailboxAccess: [{ _id: "a_1", mailboxId: "mb_del", userId: "u_1" }],
    });

    const mbDelStep = await purgeMailboxDataBatch(
      mbCtx,
      { mailboxId: "mb_del", deleteMessages: true },
      "internal.cleanup.purgeMailboxData"
    );
    expect(mbDelStep.stage).toBe("messages");
    expect(mbDelStep.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(mbCtx.tables.get("messages").length).toBe(3);

    // Mailbox purge with deleteMessages: false preserves messages and caps outboundQueue at 15
    const preserveStep = await purgeMailboxDataBatch(
      mbCtx,
      { mailboxId: "mb_del", deleteMessages: false },
      "internal.cleanup.purgeMailboxData"
    );
    expect(preserveStep.stage).toBe("outboundQueue");
    expect(preserveStep.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(mbCtx.tables.get("messages").length).toBe(3);
  });

  test("backfillStatsStep is strictly bounded, prevents pre-bootstrapped 2x counter double-counting, handles concurrent mid-backfill mutations, and is idempotent", async () => {
    const ctx = createFakeCtx({
      domains: [{ _id: "dom_1", name: "acme.com", ownerId: "clerk_owner" }],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support" },
        { _id: "mb_large", domainId: "dom_1", name: "highvol" },
      ],
      mailboxCounters: [
        // Pre-bootstrapped live counter > 100 (backfillPending falsy):
        // MUST NOT be truncated to 100 AND MUST NOT double-count unrecorded legacy unread messages!
        { _id: "cnt_large", mailboxId: "mb_large", domainId: "dom_1", unreadInbox: 250, unreadSpam: 12, updatedAt: 1 },
      ],
      domainDailyStats: [],
      mailboxDailyStats: [],
      messages: [
        {
          _id: "msg_legacy_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          from: { address: "a@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 0, 0),
        },
        {
          // Legacy read message on mb_1 that gets flipped to unread mid-backfill
          _id: "msg_legacy_flip_unread",
          domainId: "dom_1",
          mailboxId: "mb_1",
          from: { address: "d@github.com" },
          isRead: true,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 30, 0),
        },
        {
          // Unrecorded legacy unread message on pre-bootstrapped mb_large (already counted in 250!)
          _id: "msg_legacy_on_bootstrapped",
          domainId: "dom_1",
          mailboxId: "mb_large",
          from: { address: "e@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 45, 0),
        },
        {
          // Already recorded live message must be skipped (no double-count)
          _id: "msg_live_already",
          domainId: "dom_1",
          mailboxId: "mb_large",
          from: { address: "b@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 11, 0, 0),
          statsRecorded: true,
        },
        {
          // Retained audit message of deleted mailbox: updates domainDailyStats, NOT mailboxDailyStats
          _id: "msg_deleted_mb",
          domainId: "dom_1",
          mailboxId: "mb_deleted",
          from: { address: "c@stripe.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 12, 0, 0),
        },
      ],
    });

    // Stage 1: mailboxes — MUST read 0 messages docs, sets backfillPending=true ONLY on new mb_1
    const s1 = await backfillStatsStep(
      ctx,
      { stage: "mailboxes", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s1.stage).toBe("mailboxes");
    expect(ctx.readsByTable.get("messages") ?? 0).toBe(0);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").backfillPending
    ).toBe(true);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").backfillPending
    ).toBeUndefined();

    // Concurrent mid-backfill mutations on unrecorded legacy messages on mb_1:
    // 1. Flip msg_legacy_flip_unread from read -> unread (should defer to messages stage, NOT +1 now)
    const flipDoc = ctx.tables.get("messages").find((m) => m._id === "msg_legacy_flip_unread");
    const flipBefore = { ...flipDoc };
    flipDoc.isRead = false;
    await applyMessageCounterDelta(ctx, flipBefore, flipDoc);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(0);

    // 2. Concurrent live insert (statsRecorded: true) during backfill increments immediately!
    const liveMsg = {
      domainId: "dom_1",
      mailboxId: "mb_1",
      from: { address: "live@github.com" },
      isRead: false,
      isArchived: false,
      isTrashed: false,
      isSpam: false,
      isSent: false,
      receivedAt: Date.UTC(2026, 11, 6, 13, 0, 0),
      statsRecorded: true,
    };
    await ctx.db.insert("messages", liveMsg);
    await applyMessageCounterDelta(ctx, null, liveMsg);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(1);

    // Stage 2: messages — processes 4 unrecorded messages and schedules finalize
    const s2 = await backfillStatsStep(
      ctx,
      { stage: "messages", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s2.stage).toBe("messages");
    expect(s2.processed).toBe(4);
    expect(s2.isDone).toBe(false);
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    // Only mb_1 & mb_large, NOT mb_deleted
    expect(ctx.tables.get("mailboxDailyStats").length).toBe(2);
    // mb_1 exact unread count: 1 live + msg_legacy_1 + msg_legacy_flip_unread = 3 (zero drift!)
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(3);
    // Pre-bootstrapped mb_large MUST stay 250 (NOT 251!)
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").unreadInbox
    ).toBe(250);

    // Stage 3: finalize — clears backfillPending on mb_1 with 0 message reads
    const msgReadsBeforeFinalize = ctx.readsByTable.get("messages") ?? 0;
    const s3 = await backfillStatsStep(
      ctx,
      { stage: "finalize", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s3.stage).toBe("finalize");
    expect(s3.processed).toBe(1);
    expect(s3.isDone).toBe(true);
    expect(ctx.readsByTable.get("messages") ?? 0).toBe(msgReadsBeforeFinalize);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").backfillPending
    ).toBe(false);

    // Re-running ALL stages a second time MUST be a strict no-op (zero double-counting!)
    await backfillStatsStep(ctx, { stage: "mailboxes", cursor: null }, "internal.cleanup.backfillStatsBatch");
    const rerun = await backfillStatsStep(ctx, { stage: "messages", cursor: null }, "internal.cleanup.backfillStatsBatch");
    const rerunFinal = await backfillStatsStep(ctx, { stage: "finalize", cursor: null }, "internal.cleanup.backfillStatsBatch");
    expect(rerun.processed).toBe(0);
    expect(rerunFinal.processed).toBe(0);
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(3);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").unreadInbox
    ).toBe(250);
  });
});

describe("Convex WebCrypto Svix HMAC-SHA256 verification (convex/lib/svix.ts)", () => {
  const rawKey = Buffer.from("0123456789abcdef0123456789abcdef");
  const secret = `whsec_${rawKey.toString("base64")}`;

  function sign(id, ts, body, keyBuf = rawKey) {
    return crypto
      .createHmac("sha256", keyBuf)
      .update(`${id}.${ts}.${body}`)
      .digest("base64");
  }

  test("fails closed on missing secret, missing headers, tampered body, wrong secret, stale/non-numeric timestamp, non-v1, malformed secret, and JSON null", async () => {
    const now = 1_700_000_000;
    const body = JSON.stringify({ type: "email.received", data: {} });
    const sig = sign("msg_1", String(now), body);

    const makeReq = (headers, rawBody = body) =>
      new Request("https://convex.site/webhooks/resend", {
        method: "POST",
        headers,
        body: rawBody,
      });

    // Missing secret -> 503
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          undefined,
          now
        )
      ).status
    ).toBe(503);

    // Missing headers -> 400
    expect((await handleResendWebhookRequest(makeReq({}), secret, now)).status).toBe(400);

    // Tampered body -> 401
    expect(
      (
        await handleResendWebhookRequest(
          makeReq(
            { "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` },
            JSON.stringify({ type: "email.bounced" })
          ),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Wrong secret -> 401
    const wrongSig = sign("msg_1", String(now), body, Buffer.from("ffffffffffffffffffffffffffffffff"));
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${wrongSig}` }),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Stale (>300s), future (>300s), and non-numeric timestamps -> 401
    for (const badTs of [String(now - 301), String(now + 301), "not-a-timestamp"]) {
      expect(
        (
          await handleResendWebhookRequest(
            makeReq({
              "svix-id": "msg_1",
              "svix-timestamp": badTs,
              "svix-signature": `v1,${sign("msg_1", badTs, body)}`,
            }),
            secret,
            now
          )
        ).status
      ).toBe(401);
    }

    // Non-v1 signature version -> 401
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v2,${sig}` }),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Malformed base64 secret -> 401 (never uncaught 500)
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          "whsec_***not-valid-base64***",
          now
        )
      ).status
    ).toBe(401);

    // Validly signed JSON `null` body -> 400 (never TypeError 500)
    const nullSig = sign("msg_null", String(now), "null");
    expect(
      (
        await handleResendWebhookRequest(
          makeReq(
            { "svix-id": "msg_null", "svix-timestamp": String(now), "svix-signature": `v1,${nullSig}` },
            "null"
          ),
          secret,
          now
        )
      ).status
    ).toBe(400);

    // Valid single-sig -> 200
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          secret,
          now
        )
      ).status
    ).toBe(200);

    // Valid multi-sig header -> 200
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({
            "svix-id": "msg_1",
            "svix-timestamp": String(now),
            "svix-signature": `v1,${wrongSig} v1,${sig}`,
          }),
          secret,
          now
        )
      ).status
    ).toBe(200);
  });
});

describe("Convex Clerk JWT issuer normalization (convex/lib/auth_config.ts)", () => {
  test("trims whitespace/newlines, strips trailing slashes, falls back lazily, and handles throwing getters safely", () => {
    expect(
      normalizeIssuerDomain("  https://clerk.mail.hustlelaunch.com///\n")
    ).toBe("https://clerk.mail.hustlelaunch.com");

    // Simulate Convex auth.config.ts Proxy throwing on unset fallback env var
    let fallbackAccessed = false;
    const primaryWins = resolveClerkIssuerDomain(
      () => " https://clerk.mail.hustlelaunch.com/ ",
      () => {
        fallbackAccessed = true;
        throw new Error("AuthConfigMissingEnvironmentVariable: CLERK_JWT_ISSUER_DOMAIN");
      }
    );
    expect(primaryWins).toBe("https://clerk.mail.hustlelaunch.com");
    expect(fallbackAccessed).toBe(false);

    // Fallback-only deployment: throwing primary getter falls back cleanly
    const fallbackWins = resolveClerkIssuerDomain(
      () => {
        throw new Error("AuthConfigMissingEnvironmentVariable: CLERK_FRONTEND_API_URL");
      },
      () => " https://clerk.mail.hustlelaunch.com/// "
    );
    expect(fallbackWins).toBe("https://clerk.mail.hustlelaunch.com");

    // Whitespace-only or slash-only primary falls back cleanly
    expect(
      resolveClerkIssuerDomain(
        () => "   \n",
        () => "https://flowing-wasp-26.clerk.accounts.dev/"
      )
    ).toBe("https://flowing-wasp-26.clerk.accounts.dev");
    expect(
      resolveClerkIssuerDomain(
        () => "///",
        () => "  https://clerk.mail.hustlelaunch.com  "
      )
    ).toBe("https://clerk.mail.hustlelaunch.com");

    // Both unset or throwing -> ""
    expect(
      resolveClerkIssuerDomain(
        () => undefined,
        () => undefined
      )
    ).toBe("");
    expect(
      resolveClerkIssuerDomain(
        () => {
          throw new Error("missing primary");
        },
        () => {
          throw new Error("missing fallback");
        }
      )
    ).toBe("");
  });
});

describe("Convex live domain & mailbox handlers (convex/lib/domains.ts, mailboxes.ts, dns_verify.ts)", () => {
  test("domains:list enforces auth, owner scoping, dkimPrivateKey stripping, newest-first order, and bounded metrics", async () => {
    const tables = () => ({
      domains: [
        {
          _id: "domains_1",
          name: "older.com",
          ownerId: "clerk_alice",
          status: "active",
          dkimSelector: "hustlemail1",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_OLDER",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@older.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 1000,
        },
        {
          _id: "domains_2",
          name: "newer.com",
          ownerId: "clerk_alice",
          status: "pending",
          dkimSelector: "hustlemail2",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_NEWER",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@newer.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 2000,
        },
        {
          _id: "domains_3",
          name: "bob.com",
          ownerId: "clerk_bob",
          status: "active",
          dkimSelector: "hustlemail3",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_BOB",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@bob.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 3000,
        },
      ],
      mailboxes: [
        { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: 1 },
        { _id: "mailboxes_2", domainId: "domains_1", name: "team", type: "shared", createdAt: 2 },
      ],
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "domains_1",
          day: "2026-12-10",
          received: 9,
          sent: 3,
          spam: 1,
          topSenderDomains: [],
          updatedAt: 1,
        },
      ],
    });

    // Unauthenticated rejects
    const unauthCtx = createFakeCtx(tables(), null);
    await expect(listDomainsByOwnerHandler(unauthCtx, {})).rejects.toThrow("Unauthorized");

    // Cross-tenant ownerId rejects
    const aliceCtx = createFakeCtx(tables(), { subject: "clerk_alice" });
    await expect(
      listDomainsByOwnerHandler(aliceCtx, { ownerId: "clerk_bob" })
    ).rejects.toThrow("Unauthorized");

    // Returns only Alice's domains, newest first, with dkimPrivateKey stripped & real bounded stats
    const list = await listDomainsByOwnerHandler(aliceCtx, { sinceDay: "2026-12-07" });
    expect(list.map((d) => d.name)).toEqual(["newer.com", "older.com"]);
    for (const d of list) {
      expect("dkimPrivateKey" in d).toBe(false);
    }
    const older = list.find((d) => d.name === "older.com");
    expect(older.mailboxCount).toBe(2);
    expect(older.messagesThisWeek).toBe(13);
  });

  test("domains:create validates public RFC domains, enforces auth/owner/MAX_DOMAINS/uniqueness, and stores pending domain", async () => {
    const unauthCtx = createFakeCtx({ domains: [] }, null);
    await expect(
      createDomainHandler(unauthCtx, { name: "acme.com" })
    ).rejects.toThrow("Unauthorized");

    const ctx = createFakeCtx({ domains: [] }, { subject: "clerk_alice" });
    await expect(
      createDomainHandler(ctx, { name: "acme.com", ownerId: "clerk_bob" })
    ).rejects.toThrow("Unauthorized");

    // Invalid / local / IP / overlength (>220 char) domains rejected
    const badNames = [
      "",
      "   ",
      "localhost",
      "foo.local",
      "foo.internal",
      "127.0.0.1",
      "https://acme.com",
      "bad..com",
      `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(50)}.com`, // > 220 chars
    ];
    for (const bad of badNames) {
      expect(isValidPublicDomainName(bad)).toBe(false);
      await expect(createDomainHandler(ctx, { name: bad })).rejects.toThrow("Invalid domain name");
    }

    // Valid creation normalizes case/whitespace and writes pending domain
    const id = await createDomainHandler(ctx, { name: "  MyCompany.COM  " });
    const created = await ctx.db.get(id);
    expect(created.name).toBe("mycompany.com");
    expect(created.ownerId).toBe("clerk_alice");
    expect(created.status).toBe("pending");

    // Own duplicate gives friendly message
    await expect(
      createDomainHandler(ctx, { name: "mycompany.com" })
    ).rejects.toThrow("You have already added mycompany.com");

    // Cross-tenant duplicate gives neutral message without leaking owner
    const bobCtx = createFakeCtx(
      { domains: ctx.tables.get("domains") },
      { subject: "clerk_bob" }
    );
    await expect(
      createDomainHandler(bobCtx, { name: "mycompany.com" })
    ).rejects.toThrow("Domain mycompany.com is already registered");

    // Enforce MAX_DOMAINS (50) per owner
    const fiftyDomains = Array.from({ length: 50 }, (_, i) => ({
      _id: `domains_cap_${i}`,
      name: `d${i}.example.com`,
      ownerId: "clerk_alice",
    }));
    const fullCtx = createFakeCtx({ domains: fiftyDomains }, { subject: "clerk_alice" });
    await expect(
      createDomainHandler(fullCtx, { name: "d51.example.com" })
    ).rejects.toThrow("Domain limit reached");
  });

  test("getOwnedDomain, getDomainSetupState, getDnsRecords, updateConfig, markVerified, and remove enforce uniform auth & RFC records", async () => {
    const tables = {
      domains: [
        {
          _id: "domains_1",
          name: "acme.com",
          ownerId: "clerk_alice",
          status: "pending",
          dkimSelector: "hustlemailabc",
          dkimPublicKey: "pending",
          dkimPrivateKey: "PRIVATE_SECRET",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 1000,
        },
      ],
      mailboxes: [
        { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: 1000 },
      ],
      users: [],
    };

    // Uniform Unauthorized error for BOTH missing and unowned IDs (no existence oracle)
    const bobCtx = createFakeCtx(tables, { subject: "clerk_bob" });
    let unownedErr = "";
    let missingErr = "";
    try {
      await getOwnedDomainHandler(bobCtx, { id: "domains_1" });
    } catch (e) {
      unownedErr = e.message;
    }
    try {
      await getOwnedDomainHandler(bobCtx, { id: "domains_nonexistent" });
    } catch (e) {
      missingErr = e.message;
    }
    expect(unownedErr).toContain("Unauthorized");
    expect(unownedErr).toBe(missingErr);

    // Non-throwing getDomainSetupState returns null for unauth, malformed, missing, unowned
    expect(
      await getDomainSetupStateHandler(createFakeCtx(tables, null), { id: "domains_1" })
    ).toBeNull();
    expect(
      await getDomainSetupStateHandler(bobCtx, { id: "not-a-valid-id" })
    ).toBeNull();
    expect(
      await getDomainSetupStateHandler(bobCtx, { id: "domains_1" })
    ).toBeNull();

    // Owner gets safe domain (no dkimPrivateKey), RFC-aligned DNS records (app CNAME, pending DKIM), and real mailboxes
    const aliceCtx = createFakeCtx(tables, { subject: "clerk_alice" });
    const setup = await getDomainSetupStateHandler(aliceCtx, { id: "domains_1" });
    expect(setup).not.toBeNull();
    expect("dkimPrivateKey" in setup.domain).toBe(false);
    expect(setup.dnsRecords.mx.value).toBe("mail.acme.com");
    expect(setup.dnsRecords.webmail.host).toBe("app");
    expect(setup.dnsRecords.dkim.pendingProvisioning).toBe(true);
    expect(setup.dnsRecords.dkim.value).toBe("");
    expect(setup.mailboxes.map((m) => m.name)).toEqual(["support"]);

    // getDnsRecords enforces ownership and matches buildDomainDnsRecords
    const dnsRecs = await getDomainDnsRecordsHandler(aliceCtx, { id: "domains_1" });
    expect(dnsRecs).toEqual(buildDomainDnsRecords(tables.domains[0]));
    await expect(
      getDomainDnsRecordsHandler(bobCtx, { id: "domains_1" })
    ).rejects.toThrow("Unauthorized");

    // updateDomainConfig validates inputs and enforces ownership
    await expect(
      updateDomainConfigHandler(bobCtx, { id: "domains_1", config: { spamThreshold: 0.5 } })
    ).rejects.toThrow("Unauthorized");
    await expect(
      updateDomainConfigHandler(aliceCtx, { id: "domains_1", config: { spamThreshold: 1.5 } })
    ).rejects.toThrow("Invalid spam threshold");
    await expect(
      updateDomainConfigHandler(aliceCtx, { id: "domains_1", config: { catchAllMailbox: "bad..box" } })
    ).rejects.toThrow("Invalid catch-all mailbox");
    await updateDomainConfigHandler(aliceCtx, {
      id: "domains_1",
      config: { spamThreshold: 0.65, catchAllMailbox: "Support" },
    });
    expect((await aliceCtx.db.get("domains_1")).config.spamThreshold).toBe(0.65);
    expect((await aliceCtx.db.get("domains_1")).config.catchAllMailbox).toBe("support");

    // markDomainVerified rejects unprovisioned/placeholder DKIM keys, then verifies once a real 2048-bit key is provisioned
    await expect(
      markDomainVerifiedHandler(aliceCtx, { id: "domains_1" })
    ).rejects.toThrow("2048-bit DKIM key");
    await aliceCtx.db.patch("domains_1", {
      dkimSelector: SHARED_TEST_DKIM_SELECTOR,
      dkimPublicKey: SHARED_TEST_DKIM_PUBLIC_KEY,
      dkimStatus: "pending",
    });
    await markDomainVerifiedHandler(aliceCtx, { id: "domains_1" });
    expect((await aliceCtx.db.get("domains_1")).status).toBe("active");
    expect((await aliceCtx.db.get("domains_1")).dkimStatus).toBe("verified");
    expect((await aliceCtx.db.get("domains_1")).dnsVerificationState).toBe("verified");
    expect(typeof (await aliceCtx.db.get("domains_1")).verifiedAt).toBe("number");
    await aliceCtx.db.patch("domains_1", { status: "suspended" });
    await expect(
      markDomainVerifiedHandler(aliceCtx, { id: "domains_1" })
    ).rejects.toThrow("Domain is suspended");

    // removeDomain deletes parent first and schedules bounded purgeDomainData
    await expect(
      removeDomainHandler(bobCtx, { id: "domains_1" }, "internal.cleanup.purgeDomainData")
    ).rejects.toThrow("Unauthorized");
    await removeDomainHandler(aliceCtx, { id: "domains_1" }, "internal.cleanup.purgeDomainData");
    expect(await aliceCtx.db.get("domains_1")).toBeNull();
    expect(aliceCtx.scheduled.length).toBe(1);
    expect(aliceCtx.scheduled[0].args).toEqual({ domainId: "domains_1" });
  });

  test("createMailboxHandler validates local-part (rejects '..'), enforces ownership, and auto-provisions owner users & mailboxAccess for new signups", async () => {
    const ctx = createFakeCtx(
      { domains: [], mailboxes: [], users: [], mailboxAccess: [], mailboxCounters: [] },
      { subject: "clerk_new_pro", email: "founder@acme.com", emailVerified: true, name: "Founder" }
    );

    const domainId = await createDomainHandler(ctx, { name: "acme.com" });

    // Rejects consecutive dots & invalid names
    await expect(
      createMailboxHandler(ctx, { domainId, name: "bad..name", type: "shared" })
    ).rejects.toThrow("Invalid mailbox name");
    await expect(
      createMailboxHandler(ctx, { domainId, name: "bad@acme.com", type: "shared" })
    ).rejects.toThrow("Invalid mailbox name");

    // Valid mailbox creation lazily creates users row + owner mailboxAccess row + counter
    const mbId = await createMailboxHandler(ctx, {
      domainId,
      name: "  Support  ",
      type: "shared",
    });
    expect((await ctx.db.get(mbId)).name).toBe("support");
    expect(ctx.tables.get("users").length).toBe(1);
    expect(ctx.tables.get("users")[0].clerkId).toBe("clerk_new_pro");
    expect(ctx.tables.get("mailboxAccess").length).toBe(1);
    expect(ctx.tables.get("mailboxAccess")[0]).toMatchObject({
      userId: ctx.tables.get("users")[0]._id,
      mailboxId: mbId,
      role: "owner",
    });
    expect(ctx.tables.get("mailboxCounters").length).toBe(1);

    // Duplicate mailbox rejected
    await expect(
      createMailboxHandler(ctx, { domainId, name: "support", type: "shared" })
    ).rejects.toThrow("Mailbox support already exists");

    // Cross-tenant caller rejected
    const outsiderCtx = createFakeCtx(
      { domains: ctx.tables.get("domains"), mailboxes: ctx.tables.get("mailboxes"), users: [] },
      { subject: "clerk_outsider" }
    );
    await expect(
      createMailboxHandler(outsiderCtx, { domainId, name: "sales", type: "shared" })
    ).rejects.toThrow("Unauthorized");

    // displayName & forwardTo validation (length, control chars, count, email length, deduplication)
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badname1",
        displayName: "x".repeat(101),
        type: "personal",
      })
    ).rejects.toThrow("Invalid display name");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badname2",
        displayName: "Bad\nName",
        type: "personal",
      })
    ).rejects.toThrow("Invalid display name");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd1",
        type: "alias",
        forwardTo: ["not-an-email"],
      })
    ).rejects.toThrow("Invalid forwarding email");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd2",
        type: "alias",
        forwardTo: [`${"a".repeat(250)}@example.com`],
      })
    ).rejects.toThrow("Invalid forwarding email");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd3",
        type: "alias",
        forwardTo: Array.from({ length: 11 }, (_, i) => `u${i}@example.com`),
      })
    ).rejects.toThrow("Too many forwarding addresses");

    const aliasId = await createMailboxHandler(ctx, {
      domainId,
      name: "sales",
      displayName: "  Sales Team  ",
      type: "alias",
      forwardTo: ["  Alice@Acme.com ", "alice@acme.com", "bob@acme.com"],
    });
    const aliasDoc = await ctx.db.get(aliasId);
    expect(aliasDoc.displayName).toBe("Sales Team");
    expect(aliasDoc.forwardTo).toEqual(["alice@acme.com", "bob@acme.com"]);

    // Enforce MAX_MAILBOXES_PER_DOMAIN (100) cap
    const hundredBoxes = Array.from({ length: 100 }, (_, i) => ({
      _id: `mailboxes_cap_${i}`,
      domainId: "domains_cap",
      name: `box${i}`,
      type: "shared",
      createdAt: i,
    }));
    const fullMbCtx = createFakeCtx(
      {
        domains: [{ _id: "domains_cap", name: "cap.com", ownerId: "clerk_new_pro" }],
        mailboxes: hundredBoxes,
        users: [],
        mailboxAccess: [],
        mailboxCounters: [],
      },
      { subject: "clerk_new_pro" }
    );
    await expect(
      createMailboxHandler(fullMbCtx, {
        domainId: "domains_cap",
        name: "overflow",
        type: "shared",
      })
    ).rejects.toThrow("Mailbox limit reached");
  });

  test("verifyOwnedDomainActionHandler enforces auth/ownership, requires exact 2048-bit DKIM match, handles active-domain safety, and persists CAS results", async () => {
    const enodata = () => {
      const e = new Error("ENODATA");
      e.code = "ENODATA";
      return Promise.reject(e);
    };

    const makeCtxWithDomain = (overrides = {}) =>
      createFakeCtx(
        {
          domains: [
            {
              _id: "domains_1",
              name: "acme.com",
              ownerId: "clerk_alice",
              status: "pending",
              dkimSelector: SHARED_TEST_DKIM_SELECTOR,
              dkimPublicKey: SHARED_TEST_DKIM_PUBLIC_KEY,
              dkimStatus: "pending",
              dnsVerificationState: "pending",
              dnsVerificationAttempts: 0,
              dnsNextCheckAt: 1000,
              spfRecord: "v=spf1 include:_spf.resend.com ~all",
              dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
              config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
              createdAt: 1000,
              ...overrides,
            },
          ],
          domainDkimKeys: [],
        },
        null
      );

    const runVerify = (ctx, identity, resolver, nowMs = 50_000, timeoutMs) =>
      verifyOwnedDomainActionHandler("domains_1", {
        getIdentity: async () => identity,
        claimVerification: (args) => claimDomainVerificationHandler(ctx, args, nowMs),
        applyResult: (args) => applyDomainVerificationResultHandler(ctx, args, nowMs + 100),
        releaseLock: (args) => releaseVerificationLockHandler(ctx, args, nowMs + 100),
        resolver,
        timeoutMs,
      });

    // Unauthenticated & cross-tenant rejected
    await expect(
      runVerify(makeCtxWithDomain(), null, {
        resolveMx: async () => [],
        resolveTxt: enodata,
        resolveCname: enodata,
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      runVerify(makeCtxWithDomain(), { subject: "clerk_bob" }, {
        resolveMx: async () => [],
        resolveTxt: enodata,
        resolveCname: enodata,
      })
    ).rejects.toThrow("Unauthorized");

    // Suspended and generating domains are rejected cleanly before DNS lookup
    await expect(
      runVerify(makeCtxWithDomain({ status: "suspended" }), { subject: "clerk_alice" }, {
        resolveMx: async () => [],
        resolveTxt: enodata,
        resolveCname: enodata,
      })
    ).rejects.toThrow("Domain is suspended");
    await expect(
      runVerify(
        makeCtxWithDomain({ dkimStatus: "generating", dkimSelector: "", dkimPublicKey: "" }),
        { subject: "clerk_alice" },
        { resolveMx: async () => [], resolveTxt: enodata, resolveCname: enodata }
      )
    ).rejects.toThrow("still generating");

    // Missing DKIM or mismatched DKIM key MUST fail even when MX & SPF pass
    const otherPair = SHARED_TEST_RSA_KEYPAIR_2;
    const mismatchCtx = makeCtxWithDomain();
    const mismatchRes = await runVerify(mismatchCtx, { subject: "clerk_alice" }, {
      resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com." }],
      resolveTxt: async (host) => {
        if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
        if (host === `${SHARED_TEST_DKIM_SELECTOR}._domainkey.acme.com`) {
          return [[formatDkimTxtValue(otherPair.publicKeyBase64)]];
        }
        return enodata();
      },
      resolveCname: enodata,
    });
    expect(mismatchRes.verified).toBe(false);
    expect(mismatchRes.status).toBe("pending");
    expect(mismatchRes.dkimStatus).toBe("pending");
    expect(mismatchRes.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("fail");
    // Manual check does NOT burn the 12-attempt cron budget
    expect((await mismatchCtx.db.get("domains_1")).dnsVerificationAttempts).toBe(0);

    // 10-second manual cooldown enforced atomically via lastManualVerifyAt
    await expect(
      runVerify(mismatchCtx, { subject: "clerk_alice" }, {
        resolveMx: async () => [],
        resolveTxt: enodata,
        resolveCname: enodata,
      }, 52_000)
    ).rejects.toThrow("wait a few seconds");

    // Exact MX + SPF + 2048-bit DKIM (multi-chunk TXT) passes & activates domain
    const dkimFull = formatDkimTxtValue(SHARED_TEST_DKIM_PUBLIC_KEY);
    const passCtx = makeCtxWithDomain();
    const passRes = await runVerify(passCtx, { subject: "clerk_alice" }, {
      resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com." }],
      resolveTxt: async (host) => {
        if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
        if (host === `${SHARED_TEST_DKIM_SELECTOR}._domainkey.acme.com`) {
          return [[dkimFull.slice(0, 200), dkimFull.slice(200)]];
        }
        return enodata();
      },
      resolveCname: async () => ["app.external-host.com"], // optional CNAME failure does not block
    });
    expect(passRes.verified).toBe(true);
    expect(passRes.status).toBe("active");
    expect(passRes.dkimStatus).toBe("verified");
    expect(passRes.dnsVerificationState).toBe("verified");
    expect(passRes.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("pass");
    expect(passRes.checks.find((c) => c.type === "CNAME").status).toBe("fail");

    // Active domain with transient ESERVFAIL/ETIMEOUT preserves active+verified status!
    const transientRes = await runVerify(passCtx, { subject: "clerk_alice" }, {
      resolveMx: async () => {
        const e = new Error("ESERVFAIL");
        e.code = "ESERVFAIL";
        throw e;
      },
      resolveTxt: async () => {
        const e = new Error("ETIMEOUT");
        e.code = "ETIMEOUT";
        throw e;
      },
      resolveCname: enodata,
    }, 80_000);
    expect(transientRes.verified).toBe(false);
    expect(transientRes.status).toBe("active");
    expect(transientRes.dkimStatus).toBe("verified");
    expect(transientRes.dnsVerificationState).toBe("verified");

    // Active domain where MX still passes but DKIM was removed authoritatively:
    // keeps status="active" (no silent inbound drop) while setting dkimStatus="failed" & dnsVerificationState="failed" (blocks outbound send/sign!)
    const dkimRemovedRes = await runVerify(passCtx, { subject: "clerk_alice" }, {
      resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
      resolveTxt: async (host) => {
        if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
        return enodata();
      },
      resolveCname: enodata,
    }, 110_000);
    expect(dkimRemovedRes.verified).toBe(false);
    expect(dkimRemovedRes.status).toBe("active");
    expect(dkimRemovedRes.dkimStatus).toBe("failed");
    expect(dkimRemovedRes.dnsVerificationState).toBe("failed");
    expect(isDomainSendReady(await passCtx.db.get("domains_1"))).toBe(false);

    // Timeout & E* resolver errors report clean diagnostic messages
    const timeoutCheck = await runDomainDnsChecks({
      domain: "acme.com",
      dkimSelector: SHARED_TEST_DKIM_SELECTOR,
      expectedDkimPublicKey: SHARED_TEST_DKIM_PUBLIC_KEY,
      timeoutMs: 15,
      resolver: {
        resolveMx: () => new Promise(() => {}),
        resolveTxt: async () => {
          const e = new Error("ESERVFAIL");
          e.code = "ESERVFAIL";
          throw e;
        },
        resolveCname: enodata,
      },
    });
    expect(timeoutCheck.verified).toBe(false);
    expect(timeoutCheck.hadTransientRequiredError).toBe(true);
    expect(timeoutCheck.checks.find((c) => c.type === "MX").actualValue).toContain("timed out");
    expect(timeoutCheck.checks.find((c) => c.type === "TXT (SPF)").actualValue).toContain("DNS server failed");
  });

  test("listBasicDomainsByOwnerHandler reads zero mailboxes/stats, strips dkimPrivateKey, and updateDomainConfigHandler validates all fields", async () => {
    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_1",
            name: "acme.com",
            ownerId: "clerk_owner",
            status: "active",
            dkimPrivateKey: "SECRET_PRIV",
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 10 * 1024 * 1024,
              catchAllMailbox: "support",
            },
            createdAt: 10,
          },
          {
            _id: "dom_2",
            name: "other.com",
            ownerId: "clerk_other",
            status: "pending",
            dkimPrivateKey: "OTHER_PRIV",
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 10 * 1024 * 1024,
            },
            createdAt: 20,
          },
        ],
        mailboxes: [{ _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" }],
        domainDailyStats: [{ _id: "dds_1", domainId: "dom_1", day: "2026-12-13", received: 9, sent: 1, spam: 0 }],
      },
      { subject: "clerk_owner" }
    );

    const basic = await listBasicDomainsByOwnerHandler(ctx);
    expect(basic.length).toBe(1);
    expect(basic[0].name).toBe("acme.com");
    expect("dkimPrivateKey" in basic[0]).toBe(false);
    expect(ctx.readsByTable.get("mailboxes") ?? 0).toBe(0);
    expect(ctx.readsByTable.get("domainDailyStats") ?? 0).toBe(0);

    const unauthCtx = createFakeCtx({ domains: [] }, null);
    await expect(listBasicDomainsByOwnerHandler(unauthCtx)).rejects.toThrow("Unauthorized");

    // updateDomainConfigHandler full bounds, flooring, strategy, and clearing catchAllMailbox
    await expect(
      updateDomainConfigHandler(ctx, {
        id: "dom_1",
        config: { maxAttachmentSize: 0 },
      })
    ).rejects.toThrow("Invalid max attachment size");
    await expect(
      updateDomainConfigHandler(ctx, {
        id: "dom_1",
        config: { maxAttachmentSize: 51 * 1024 * 1024 },
      })
    ).rejects.toThrow("Invalid max attachment size");

    await updateDomainConfigHandler(ctx, {
      id: "dom_1",
      config: {
        spamThreshold: 0.45,
        largeFileStrategy: "store",
        maxAttachmentSize: 25 * 1024 * 1024 + 0.9,
        catchAllMailbox: "   ",
      },
    });
    const patched = await ctx.db.get("dom_1");
    expect(patched.config.spamThreshold).toBe(0.45);
    expect(patched.config.largeFileStrategy).toBe("store");
    expect(patched.config.maxAttachmentSize).toBe(25 * 1024 * 1024);
    expect(patched.config.catchAllMailbox).toBeUndefined();
  });

  test("mailbox update/remove/access handlers enforce domain ownership, post-patch alias invariants, self-forwarding block, catch-all cleanup, caps, and oracle closure", async () => {
    const tables = () => ({
      domains: [
        {
          _id: "dom_1",
          name: "acme.com",
          ownerId: "clerk_owner",
          config: {
            spamThreshold: 0.7,
            largeFileStrategy: "bounce",
            maxAttachmentSize: 10 * 1024 * 1024,
            catchAllMailbox: "support",
          },
        },
        {
          _id: "dom_other",
          name: "other.com",
          ownerId: "clerk_other",
          config: {
            spamThreshold: 0.7,
            largeFileStrategy: "bounce",
            maxAttachmentSize: 10 * 1024 * 1024,
          },
        },
      ],
      mailboxes: [
        {
          _id: "mb_1",
          domainId: "dom_1",
          name: "support",
          displayName: "Support",
          type: "shared",
          createdAt: 1,
        },
        {
          _id: "mb_2",
          domainId: "dom_1",
          name: "sales",
          type: "personal",
          createdAt: 2,
        },
        {
          _id: "mb_other",
          domainId: "dom_other",
          name: "info",
          type: "shared",
          createdAt: 3,
        },
      ],
      users: [
        { _id: "usr_owner", clerkId: "clerk_owner", email: "owner@acme.com", name: "Owner", createdAt: 1 },
        { _id: "usr_mem", clerkId: "clerk_mem", email: "mem@acme.com", name: "Member", createdAt: 2 },
        { _id: "usr_ext", clerkId: "clerk_ext", email: "ext@evil.com", name: "External", createdAt: 3 },
      ],
      mailboxAccess: [
        { _id: "acc_owner", userId: "usr_owner", mailboxId: "mb_1", role: "owner", createdAt: 1 },
        { _id: "acc_mem_1", userId: "usr_mem", mailboxId: "mb_1", role: "readonly", createdAt: 2 },
        { _id: "acc_mem_dup", userId: "usr_mem", mailboxId: "mb_1", role: "member", createdAt: 3 },
      ],
      mailboxCounters: [],
    });

    const ownerCtx = createFakeCtx(tables(), { subject: "clerk_owner" });
    const otherCtx = createFakeCtx(tables(), { subject: "clerk_other" });

    // createMailboxHandler rejects empty alias forwardTo, self-forwarding, and delimiter injection
    await expect(
      createMailboxHandler(ownerCtx, { domainId: "dom_1", name: "alias1", type: "alias" })
    ).rejects.toThrow("Alias mailboxes require at least one forwarding");
    await expect(
      createMailboxHandler(ownerCtx, {
        domainId: "dom_1",
        name: "alias1",
        type: "alias",
        forwardTo: ["alias1@acme.com"],
      })
    ).rejects.toThrow("Mailbox cannot forward to itself");
    await expect(
      createMailboxHandler(ownerCtx, {
        domainId: "dom_1",
        name: "alias1",
        type: "alias",
        forwardTo: ["bad<user>@example.com"],
      })
    ).rejects.toThrow("Invalid forwarding email address");

    // updateMailboxHandler preserves omitted fields, validates post-patch alias invariant, and clears displayName on ""
    await expect(
      updateMailboxHandler(ownerCtx, { id: "mb_1", type: "alias" })
    ).rejects.toThrow("Alias mailboxes require at least one forwarding");
    await expect(
      updateMailboxHandler(ownerCtx, {
        id: "mb_1",
        type: "alias",
        forwardTo: ["support@acme.com"],
      })
    ).rejects.toThrow("Mailbox cannot forward to itself");
    await updateMailboxHandler(ownerCtx, {
      id: "mb_1",
      type: "alias",
      forwardTo: ["team@example.com"],
    });
    expect((await ownerCtx.db.get("mb_1")).displayName).toBe("Support"); // omitted field preserved
    expect((await ownerCtx.db.get("mb_1")).forwardTo).toEqual(["team@example.com"]);
    await expect(
      updateMailboxHandler(ownerCtx, { id: "mb_1", forwardTo: [] })
    ).rejects.toThrow("Alias mailboxes require at least one forwarding");
    await updateMailboxHandler(ownerCtx, {
      id: "mb_1",
      displayName: "  ",
      type: "shared",
      forwardTo: [],
    });
    const clearedMb = await ownerCtx.db.get("mb_1");
    expect(clearedMb.displayName).toBeUndefined();
    expect(clearedMb.forwardTo).toBeUndefined();
    expect(clearedMb.type).toBe("shared");

    // Cross-tenant update/remove throws uniform Unauthorized (same as nonexistent ID)
    await expect(
      updateMailboxHandler(otherCtx, { id: "mb_1", displayName: "Hack" })
    ).rejects.toThrow("Unauthorized: Mailbox not found or access denied");
    await expect(
      removeMailboxHandler(otherCtx, { id: "mb_1", deleteMessages: true }, "purge")
    ).rejects.toThrow("Unauthorized: Mailbox not found or access denied");
    await expect(
      removeMailboxHandler(otherCtx, { id: "mb_missing", deleteMessages: true }, "purge")
    ).rejects.toThrow("Unauthorized: Mailbox not found or access denied");

    // listUsersHandler: owner-first, deduped mailboxAccess, owner > member > readonly, isDomainOwner, no clerkId
    const listedUsers = await listUsersHandler(ownerCtx, { domainId: "dom_1" });
    expect(listedUsers.length).toBe(2);
    const ownerRow = listedUsers.find((u) => u._id === "usr_owner");
    const memRow = listedUsers.find((u) => u._id === "usr_mem");
    expect(ownerRow.isDomainOwner).toBe(true);
    expect(ownerRow.role).toBe("owner");
    expect("clerkId" in ownerRow).toBe(false);
    expect(memRow.isDomainOwner).toBe(false);
    expect(memRow.role).toBe("member"); // member beats readonly across duplicate rows
    expect(memRow.mailboxAccess.length).toBe(1);
    expect(memRow.mailboxAccess[0].role).toBe("member");

    // grantMailboxAccessHandler: uniform Unauthorized for missing/external users, owner cannot be downgraded
    await expect(
      grantMailboxAccessHandler(ownerCtx, {
        mailboxId: "mb_2",
        userId: "usr_missing",
        role: "member",
      })
    ).rejects.toThrow("Unauthorized: Use mailbox invitations");
    await expect(
      grantMailboxAccessHandler(ownerCtx, {
        mailboxId: "mb_2",
        userId: "usr_ext",
        role: "member",
      })
    ).rejects.toThrow("Unauthorized: Use mailbox invitations");
    await expect(
      grantMailboxAccessHandler(ownerCtx, {
        mailboxId: "mb_1",
        userId: "usr_owner",
        role: "readonly",
      })
    ).rejects.toThrow("Cannot change the domain owner's role");

    // Existing domain member can be granted access to mb_2, then revoked across duplicate rows on mb_1
    await grantMailboxAccessHandler(ownerCtx, {
      mailboxId: "mb_2",
      userId: "usr_mem",
      role: "member",
    });
    await expect(
      revokeMailboxAccessHandler(ownerCtx, { mailboxId: "mb_1", userId: "usr_owner" })
    ).rejects.toThrow("Cannot remove the domain owner");
    await revokeMailboxAccessHandler(ownerCtx, { mailboxId: "mb_1", userId: "usr_mem" });
    const remainingMb1 = ownerCtx.tables
      .get("mailboxAccess")
      .filter((r) => r.mailboxId === "mb_1" && r.userId === "usr_mem");
    expect(remainingMb1.length).toBe(0);

    // MAX_MEMBERS_PER_MAILBOX (25) blocks new insert, still allows existing role update at cap
    const capUsers = Array.from({ length: 26 }, (_, i) => ({
      _id: `u_${i}`,
      clerkId: `c_${i}`,
      email: `u${i}@acme.com`,
      name: `U${i}`,
      createdAt: i,
    }));
    const capAccess = Array.from({ length: 25 }, (_, i) => ({
      _id: `a_${i}`,
      userId: `u_${i}`,
      mailboxId: "mb_cap",
      role: "readonly",
      createdAt: i,
    }));
    capAccess.push({ _id: "a_dom", userId: "u_25", mailboxId: "mb_other_dom1", role: "member", createdAt: 99 });
    const capCtx = createFakeCtx(
      {
        domains: [{ _id: "dom_cap", name: "cap.com", ownerId: "clerk_owner" }],
        mailboxes: [
          { _id: "mb_cap", domainId: "dom_cap", name: "shared", type: "shared" },
          { _id: "mb_other_dom1", domainId: "dom_cap", name: "other", type: "shared" },
        ],
        users: capUsers,
        mailboxAccess: capAccess,
      },
      { subject: "clerk_owner" }
    );
    await expect(
      grantMailboxAccessHandler(capCtx, { mailboxId: "mb_cap", userId: "u_25", role: "member" })
    ).rejects.toThrow("Mailbox member limit reached");
    await grantMailboxAccessHandler(capCtx, { mailboxId: "mb_cap", userId: "u_0", role: "member" });
    expect((await capCtx.db.get("a_0")).role).toBe("member");

    // removeMailboxHandler preserves non-matching catchAllMailbox and clears matching catchAllMailbox
    await removeMailboxHandler(ownerCtx, { id: "mb_2", deleteMessages: true }, "purge");
    expect((await ownerCtx.db.get("dom_1")).config.catchAllMailbox).toBe("support");
    await removeMailboxHandler(ownerCtx, { id: "mb_1", deleteMessages: true }, "purge");
    expect((await ownerCtx.db.get("dom_1")).config.catchAllMailbox).toBeUndefined();
    expect(ownerCtx.scheduled.length).toBe(2);
    expect(ownerCtx.scheduled[1].args).toEqual({ mailboxId: "mb_1", deleteMessages: true });
  });

  test("invitation & domain-revocation handlers enforce caps, composite-index visibility with >=100 accepted rows, uniform oracles, allowlists, and re-entry prevention", async () => {
    const historicalAccepted = Array.from({ length: 105 }, (_, i) => ({
      _id: `inv_old_${i}`,
      domainId: "dom_1",
      mailboxId: "mb_1",
      email: i === 0 ? "alice@partner.com" : `old${i}@partner.com`,
      role: "member",
      invitedByClerkId: "clerk_owner_secret",
      status: "accepted",
      createdAt: i,
    }));

    const baseTables = {
      domains: [
        {
          _id: "dom_1",
          name: "acme.com",
          ownerId: "clerk_owner_secret",
          dkimPrivateKey: "SUPER_SECRET_KEY",
        },
        {
          _id: "dom_2",
          name: "victim.com",
          ownerId: "clerk_victim",
          dkimPrivateKey: "VICTIM_SECRET",
        },
      ],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" },
        { _id: "mb_2", domainId: "dom_1", name: "team", type: "shared" },
        { _id: "mb_victim", domainId: "dom_2", name: "ceo", type: "personal" },
      ],
      users: [
        { _id: "usr_owner", clerkId: "clerk_owner_secret", email: "owner@acme.com", name: "Owner", createdAt: 1 },
      ],
      mailboxAccess: [],
      mailboxInvitations: historicalAccepted,
    };

    const ownerCtx = createFakeCtx(baseTables, {
      subject: "clerk_owner_secret",
      email: "owner@acme.com",
      emailVerified: true,
    });

    // Rejects self-invite and invalid email
    await expect(
      inviteUserToMailboxHandler(ownerCtx, {
        mailboxId: "mb_1",
        email: "Owner@Acme.com",
        role: "member",
      })
    ).rejects.toThrow("You already own this domain");
    await expect(
      inviteUserToMailboxHandler(ownerCtx, {
        mailboxId: "mb_1",
        email: "bad<x>@example.com",
        role: "member",
      })
    ).rejects.toThrow("Valid email address required");

    // Re-opening historical accepted invite & adding a second invite are BOTH visible despite >100 accepted rows
    const inv1 = await inviteUserToMailboxHandler(ownerCtx, {
      mailboxId: "mb_1",
      email: "Alice@Partner.COM",
      role: "readonly",
    });
    const inv2 = await inviteUserToMailboxHandler(ownerCtx, {
      mailboxId: "mb_2",
      email: "alice@partner.com",
      role: "member",
    });

    // Owner lists pending invitations: explicit allowlist (no invitedByClerkId)
    const domainPending = await listDomainInvitationsHandler(ownerCtx, { domainId: "dom_1" });
    expect(domainPending.length).toBe(2);
    expect("invitedByClerkId" in domainPending[0]).toBe(false);

    // Invitee lists own pending invitations: explicit allowlist (no ownerId, no dkimPrivateKey, no invitedByClerkId)
    const inviteeCtx = createFakeCtx(
      Object.fromEntries(ownerCtx.tables.entries()),
      { subject: "clerk_alice", email: "alice@partner.com", emailVerified: true, name: "Alice" }
    );
    const myPending = await listMyInvitationsHandler(inviteeCtx);
    expect(myPending.length).toBe(2);
    expect("invitedByClerkId" in myPending[0]).toBe(false);
    expect("ownerId" in myPending[0]).toBe(false);
    expect("dkimPrivateKey" in myPending[0]).toBe(false);
    expect(myPending[0].domainName).toBe("acme.com");

    // Unverified email degrades to [] without throwing
    const unverifiedCtx = createFakeCtx(
      Object.fromEntries(ownerCtx.tables.entries()),
      { subject: "clerk_alice", email: "alice@partner.com", emailVerified: false }
    );
    expect(await listMyInvitationsHandler(unverifiedCtx)).toEqual([]);

    // Wrong-user accept throws uniform Unauthorized (identical to missing invitation ID)
    const wrongUserCtx = createFakeCtx(
      Object.fromEntries(ownerCtx.tables.entries()),
      { subject: "clerk_eve", email: "eve@evil.com", emailVerified: true }
    );
    await expect(
      acceptMailboxInvitationHandler(wrongUserCtx, { invitationId: inv1.invitationId })
    ).rejects.toThrow("Unauthorized: Invitation not found or access denied");
    await expect(
      acceptMailboxInvitationHandler(wrongUserCtx, { invitationId: "inv_missing" })
    ).rejects.toThrow("Unauthorized: Invitation not found or access denied");

    // Invitee accepts inv1 -> creates user & mailboxAccess; inv2 stays pending
    const accepted = await acceptMailboxInvitationHandler(inviteeCtx, {
      invitationId: inv1.invitationId,
    });
    expect(accepted.success).toBe(true);
    const aliceUser = inviteeCtx.tables
      .get("users")
      .find((u) => u.clerkId === "clerk_alice");
    expect(aliceUser).toBeTruthy();

    // Cancel on already-accepted invite rejects after verifying domain ownership; foreign cancel throws uniform Unauthorized
    const ownerPostAcceptCtx = createFakeCtx(
      Object.fromEntries(inviteeCtx.tables.entries()),
      { subject: "clerk_owner_secret", email: "owner@acme.com", emailVerified: true }
    );
    await expect(
      cancelMailboxInvitationHandler(ownerPostAcceptCtx, { invitationId: inv1.invitationId })
    ).rejects.toThrow("Invitation is no longer pending");
    const foreignOwnerCtx = createFakeCtx(
      Object.fromEntries(inviteeCtx.tables.entries()),
      { subject: "clerk_victim" }
    );
    await expect(
      cancelMailboxInvitationHandler(foreignOwnerCtx, { invitationId: inv2.invitationId })
    ).rejects.toThrow("Unauthorized: Invitation not found or access denied");

    // revokeDomainUserAccessHandler: idempotent no-op for missing user ID, blocks owner removal, removes access + pending inv2
    expect(
      await revokeDomainUserAccessHandler(ownerPostAcceptCtx, {
        domainId: "dom_1",
        userId: "usr_nonexistent",
      })
    ).toEqual({ removedCount: 0, cancelledInvites: 0 });
    await expect(
      revokeDomainUserAccessHandler(ownerPostAcceptCtx, {
        domainId: "dom_1",
        userId: "usr_owner",
      })
    ).rejects.toThrow("Cannot remove the domain owner");

    // Non-member foreign userId with matching pending email must NOT cancel invites (zero correlation)
    const preRevokeTables = Object.fromEntries(inviteeCtx.tables.entries());
    preRevokeTables.users = [
      ...preRevokeTables.users,
      { _id: "usr_foreign_only", clerkId: "clerk_foreign", email: "pendingonly@partner.com", name: "Foreign", createdAt: 99 },
    ];
    preRevokeTables.mailboxInvitations = [
      ...preRevokeTables.mailboxInvitations,
      {
        _id: "inv_foreign_pending",
        domainId: "dom_1",
        mailboxId: "mb_2",
        email: "pendingonly@partner.com",
        role: "readonly",
        invitedByClerkId: "clerk_owner_secret",
        status: "pending",
        createdAt: 999,
      },
    ];
    const ownerCorrelationCtx = createFakeCtx(preRevokeTables, {
      subject: "clerk_owner_secret",
      email: "owner@acme.com",
      emailVerified: true,
    });
    expect(
      await revokeDomainUserAccessHandler(ownerCorrelationCtx, {
        domainId: "dom_1",
        userId: "usr_foreign_only",
      })
    ).toEqual({ removedCount: 0, cancelledInvites: 0 });
    expect(await ownerCorrelationCtx.db.get("inv_foreign_pending")).not.toBeNull();

    const revoked = await revokeDomainUserAccessHandler(ownerPostAcceptCtx, {
      domainId: "dom_1",
      userId: aliceUser._id,
    });
    expect(revoked).toEqual({ removedCount: 1, cancelledInvites: 1 });
    expect(
      await listDomainInvitationsHandler(ownerPostAcceptCtx, { domainId: "dom_1" })
    ).toEqual([]);

    // MAX_INVITATIONS_PER_DOMAIN (100) blocks new invite AND re-open, while allowing pending role update at cap
    const hundredPending = Array.from({ length: 100 }, (_, i) => ({
      _id: `p_inv_${i}`,
      domainId: "dom_1",
      mailboxId: "mb_1",
      email: `p${i}@partner.com`,
      role: "readonly",
      invitedByClerkId: "clerk_owner_secret",
      status: "pending",
      createdAt: i,
    }));
    hundredPending.push({
      _id: "acc_old_inv",
      domainId: "dom_1",
      mailboxId: "mb_1",
      email: "reopen@partner.com",
      role: "readonly",
      invitedByClerkId: "clerk_owner_secret",
      status: "accepted",
      createdAt: 1,
    });
    const capInvCtx = createFakeCtx(
      {
        domains: baseTables.domains,
        mailboxes: baseTables.mailboxes,
        mailboxInvitations: hundredPending,
      },
      { subject: "clerk_owner_secret", email: "owner@acme.com", emailVerified: true }
    );
    await expect(
      inviteUserToMailboxHandler(capInvCtx, {
        mailboxId: "mb_1",
        email: "new101@partner.com",
        role: "member",
      })
    ).rejects.toThrow("Invitation limit reached");
    await expect(
      inviteUserToMailboxHandler(capInvCtx, {
        mailboxId: "mb_1",
        email: "reopen@partner.com",
        role: "member",
      })
    ).rejects.toThrow("Invitation limit reached");
    const updatedAtCap = await inviteUserToMailboxHandler(capInvCtx, {
      mailboxId: "mb_1",
      email: "p0@partner.com",
      role: "member",
    });
    expect(updatedAtCap.invitationId).toBe("p_inv_0");
    expect((await capInvCtx.db.get("p_inv_0")).role).toBe("member");
  });

  test("webmail queries & mutations enforce RBAC, owner fallback, bounded reads, attachment URL gating, idempotent recordSentMessage, and counter updates", async () => {
    // 1. Static check: markAsRead & messages:markRead both enforce "member" role
    const mutationsSrc = fs.readFileSync(path.join(CONVEX_DIR, "mutations.ts"), "utf8");
    const messagesSrc = fs.readFileSync(path.join(CONVEX_DIR, "messages.ts"), "utf8");
    expect(mutationsSrc).toMatch(/markAsRead[\s\S]*?requireMessageAccess\([\s\S]*?"member"/);
    expect(messagesSrc).toMatch(/markRead[\s\S]*?requireMessageAccess\([\s\S]*?"member"/);

    // 2. listMailboxesHandler Branch 1 returns owned mailboxes even when users=[] and honors owner precedence + sequential cap <= 100
    const ownerNoUserCtx = createFakeCtx(
      {
        domains: [
          { _id: "dom_b", name: "beta.com", ownerId: "clerk_owner", dkimPrivateKey: "SECRET_B" },
          { _id: "dom_a", name: "acme.com", ownerId: "clerk_owner", dkimPrivateKey: "SECRET_A" },
          { _id: "dom_ext", name: "ext.com", ownerId: "clerk_ext", dkimPrivateKey: "SECRET_E" },
        ],
        mailboxes: [
          { _id: "mb_alias", domainId: "dom_a", name: "aaa", type: "alias", createdAt: 1 },
          { _id: "mb_b", domainId: "dom_b", name: "ops", type: "shared", createdAt: 2 },
          { _id: "mb_a", domainId: "dom_a", name: "support", type: "personal", createdAt: 3 },
          { _id: "mb_ext", domainId: "dom_ext", name: "help", type: "shared", createdAt: 4 },
        ],
        users: [],
        mailboxAccess: [],
      },
      { subject: "clerk_owner" }
    );
    const ownerBoxes = await listMailboxesHandler(ownerNoUserCtx, {});
    expect(ownerBoxes.map((m) => m._id)).toEqual(["mb_a", "mb_b", "mb_alias"]);
    for (const mb of ownerBoxes) {
      expect(mb.role).toBe("owner");
      expect("dkimPrivateKey" in mb.domain).toBe(false);
      expect("ownerId" in mb.domain).toBe(false);
    }

    // Owner precedence over explicit readonly row + cross-domain shared mailbox merged cleanly
    const mixedCtx = createFakeCtx(
      {
        domains: [
          { _id: "dom_a", name: "acme.com", ownerId: "clerk_owner", dkimPrivateKey: "SECRET_A" },
          { _id: "dom_ext", name: "ext.com", ownerId: "clerk_ext", dkimPrivateKey: "SECRET_E" },
        ],
        mailboxes: [
          { _id: "mb_a", domainId: "dom_a", name: "support", type: "shared", createdAt: 1 },
          { _id: "mb_ext", domainId: "dom_ext", name: "help", type: "shared", createdAt: 2 },
        ],
        users: [{ _id: "u_owner", clerkId: "clerk_owner", email: "o@acme.com", name: "Owner" }],
        mailboxAccess: [
          { _id: "ma_1", userId: "u_owner", mailboxId: "mb_a", role: "readonly" },
          { _id: "ma_2", userId: "u_owner", mailboxId: "mb_ext", role: "readonly" },
          { _id: "ma_3", userId: "u_owner", mailboxId: "mb_ext", role: "member" },
        ],
      },
      { subject: "clerk_owner" }
    );
    const mergedBoxes = await listMailboxesHandler(mixedCtx, {});
    expect(mergedBoxes.find((m) => m._id === "mb_a")?.role).toBe("owner");
    expect(mergedBoxes.find((m) => m._id === "mb_ext")?.role).toBe("member");

    // 3. getWritableMailboxForSendHandler uniform deny vs domain_inactive/alias/allow
    const sendAuthTables = () => ({
      domains: [
        { _id: "dom_1", name: "acme.com", ownerId: "clerk_owner", status: "active", ...VERIFIED_DKIM_FIELDS },
        { _id: "dom_2", name: "other.com", ownerId: "clerk_other", status: "active", ...VERIFIED_DKIM_FIELDS },
        { _id: "dom_pending", name: "unclaimed.com", ownerId: "clerk_owner", status: "pending" },
        { _id: "dom_suspended", name: "suspended.com", ownerId: "clerk_owner", status: "suspended" },
        { _id: "dom_unverified_dkim", name: "nodkim.com", ownerId: "clerk_owner", status: "active", dkimStatus: "pending", dnsVerificationState: "pending" },
      ],
      mailboxes: [
        { _id: "mb_shared", domainId: "dom_1", name: "support", type: "shared", displayName: "Support" },
        { _id: "mb_alias", domainId: "dom_1", name: "info", type: "alias" },
        { _id: "mb_other", domainId: "dom_2", name: "ceo", type: "personal" },
        { _id: "mb_pending", domainId: "dom_pending", name: "security", type: "personal" },
        { _id: "mb_suspended", domainId: "dom_suspended", name: "ops", type: "personal" },
        { _id: "mb_unverified_dkim", domainId: "dom_unverified_dkim", name: "hello", type: "personal" },
      ],
      users: [
        { _id: "u_mem", clerkId: "clerk_member", email: "m@acme.com", name: "M" },
        { _id: "u_ro", clerkId: "clerk_ro", email: "r@acme.com", name: "R" },
      ],
      mailboxAccess: [
        { _id: "ma_m", userId: "u_mem", mailboxId: "mb_shared", role: "member" },
        { _id: "ma_r", userId: "u_ro", mailboxId: "mb_shared", role: "readonly" },
      ],
    });
    const deniedUnauth = {
      allowed: false,
      role: null,
      address: null,
      type: null,
      reason: "unauthorized",
    };
    expect(
      await getWritableMailboxForSendHandler(createFakeCtx(sendAuthTables(), null), {
        mailboxId: "mb_shared",
      })
    ).toEqual(deniedUnauth);
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "not-a-valid-id" }
      )
    ).toEqual(deniedUnauth);
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "mb_alias" }
      )
    ).toEqual({
      allowed: false,
      role: "owner",
      address: null,
      type: "alias",
      reason: "alias",
    });
    // Pending & suspended domains MUST be denied (prevents replyTo spoofing & suspended relay)
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "mb_pending" }
      )
    ).toEqual({
      allowed: false,
      role: "owner",
      address: null,
      type: "personal",
      reason: "domain_inactive",
    });
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "mb_suspended" }
      )
    ).toEqual({
      allowed: false,
      role: "owner",
      address: null,
      type: "personal",
      reason: "domain_inactive",
    });
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_ro" }),
        { mailboxId: "mb_shared" }
      )
    ).toEqual(deniedUnauth);
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "mb_other" }
      )
    ).toEqual(deniedUnauth);
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_owner" }),
        { mailboxId: "mb_unverified_dkim" }
      )
    ).toEqual({
      allowed: false,
      role: "owner",
      address: null,
      type: "personal",
      domainId: "dom_unverified_dkim",
      dkimVerified: false,
      reason: "dkim_unverified",
    });
    expect(
      await getWritableMailboxForSendHandler(
        createFakeCtx(sendAuthTables(), { subject: "clerk_member" }),
        { mailboxId: "mb_shared" }
      )
    ).toEqual({
      allowed: true,
      role: "member",
      address: "support@acme.com",
      type: "shared",
      domainId: "dom_1",
      dkimVerified: true,
      dkimSelector: SHARED_TEST_DKIM_SELECTOR,
      resendVerified: false,
      maxAttachmentSize: 5 * 1024 * 1024,
      suppressedRecipients: [],
    });

    // 4. getMessageHandler: normalizeId malformed ID -> null, mailboxRole, auth-scoped downloadPath (ZERO public storage.getUrl calls!)
    const msgCtx = createFakeCtx(
      {
        ...sendAuthTables(),
        messages: [
          {
            _id: "msg_1",
            domainId: "dom_1",
            mailboxId: "mb_shared",
            messageId: "<in-1@partner.com>",
            threadId: "t_1",
            from: { address: "a@partner.com" },
            to: [{ address: "support@acme.com" }],
            subject: "Help",
            snippet: "Need help",
            attachments: [
              {
                filename: "a.pdf",
                contentType: "application/pdf",
                size: 10,
                storageId: "st_1",
                externalUrl: "https://public.evil.example/leak.pdf",
              },
            ],
            labels: [],
            isRead: false,
            isStarred: false,
            isArchived: true,
            isDraft: false,
            isSent: false,
            isSpam: false,
            isTrashed: false,
            date: 1000,
            receivedAt: 1000,
            statsRecorded: true,
          },
          {
            _id: "msg_2",
            domainId: "dom_1",
            mailboxId: "mb_shared",
            messageId: "<in-2@partner.com>",
            threadId: "t_1",
            from: { address: "a@partner.com" },
            to: [{ address: "support@acme.com" }],
            subject: "Re: Help",
            snippet: "Followup",
            attachments: [
              { filename: "a.pdf", contentType: "application/pdf", size: 10, storageId: "st_1" },
              { filename: "b.png", contentType: "image/png", size: 20, storageId: "st_2" },
            ],
            labels: [],
            isRead: false,
            isStarred: false,
            isArchived: false,
            isDraft: false,
            isSent: false,
            isSpam: false,
            isTrashed: true,
            date: 2000,
            receivedAt: 2000,
            statsRecorded: true,
          },
        ],
        mailboxCounters: [
          { _id: "mc_1", mailboxId: "mb_shared", domainId: "dom_1", unreadInbox: 0, unreadSpam: 0, updatedAt: 1000 },
        ],
        domainDailyStats: [],
        mailboxDailyStats: [],
      },
      { subject: "clerk_ro" }
    );

    expect(await getMessageHandler(msgCtx, { messageId: "invalid-id" })).toBeNull();
    const roDetail = await getMessageHandler(msgCtx, { messageId: "msg_1" });
    expect(roDetail?.mailboxRole).toBe("readonly");
    expect(roDetail?.mailboxAddress).toBe("support@acme.com");
    expect(roDetail?.attachments[0]).toEqual({
      filename: "a.pdf",
      contentType: "application/pdf",
      size: 10,
      downloadPath: "/api/attachments/msg_1/0",
    });
    expect("storageId" in (roDetail?.attachments[0] ?? {})).toBe(false);
    expect("externalUrl" in (roDetail?.attachments[0] ?? {})).toBe(false);
    expect("downloadUrl" in (roDetail?.attachments[0] ?? {})).toBe(false);
    expect(roDetail?.thread[1].attachments[1]).toEqual({
      filename: "b.png",
      contentType: "image/png",
      size: 20,
      downloadPath: "/api/attachments/msg_2/1",
    });
    // includeThread: false ALSO strips storageId & externalUrl
    const quoteOnly = await getMessageHandler(msgCtx, {
      messageId: "msg_1",
      includeThread: false,
    });
    expect("storageId" in (quoteOnly?.attachments[0] ?? {})).toBe(false);
    expect("externalUrl" in (quoteOnly?.attachments[0] ?? {})).toBe(false);
    expect("downloadPath" in (quoteOnly?.attachments[0] ?? {})).toBe(false);

    // Readonly cannot unarchive, restore, or recordSentMessage
    await expect(unarchiveMessageHandler(msgCtx, { messageId: "msg_1" })).rejects.toThrow("Member access required");
    await expect(restoreMessageHandler(msgCtx, { messageId: "msg_2" })).rejects.toThrow("Member access required");
    await expect(
      recordSentMessageHandler(msgCtx, {
        mailboxId: "mb_shared",
        to: ["sink@acme.com"],
        subject: "Hi",
        bodyText: "Body",
        providerMessageId: "resend_ro",
        deliveryReceipt: "v1.9999999999999.fake",
      }, { receiptSecret: "test_receipt_secret" })
    ).rejects.toThrow("Member access required");

    // 5. Member unarchive & restore update mailboxCounters.unreadInbox accurately
    msgCtx.auth.getUserIdentity = async () => ({ subject: "clerk_member" });
    await unarchiveMessageHandler(msgCtx, { messageId: "msg_1" });
    expect((await msgCtx.db.get("msg_1")).isArchived).toBe(false);
    expect((await msgCtx.db.get("mc_1")).unreadInbox).toBe(1);

    await restoreMessageHandler(msgCtx, { messageId: "msg_2" });
    expect((await msgCtx.db.get("msg_2")).isTrashed).toBe(false);
    expect((await msgCtx.db.get("mc_1")).unreadInbox).toBe(2);

    // 6. recordSentMessageHandler: rejects alias, pending/suspended domain, bad receipt, bad providerId/recipients/size, enforces server from/replyTo, threading, stats, and O(1) idempotency
    const testReceiptSecret = "test_sent_receipt_secret_32_bytes!!";
    const fixedNow = 1_765_000_000_000;
    const ownerCtx = createFakeCtx(
      {
        ...sendAuthTables(),
        messages: [
          {
            _id: "msg_orig",
            domainId: "dom_1",
            mailboxId: "mb_shared",
            messageId: "<orig-1@partner.com>",
            threadId: "thread_orig",
            from: { address: "a@partner.com" },
            to: [{ address: "support@acme.com" }],
            subject: "Original",
            snippet: "Orig",
            attachments: [],
            labels: [],
            isRead: true,
            isStarred: false,
            isArchived: false,
            isDraft: false,
            isSent: false,
            isSpam: false,
            isTrashed: false,
            date: 1000,
            receivedAt: 1000,
          },
        ],
        mailboxCounters: [
          { _id: "mc_1", mailboxId: "mb_shared", domainId: "dom_1", unreadInbox: 0, unreadSpam: 0, updatedAt: 1000 },
        ],
        domainDailyStats: [],
        mailboxDailyStats: [],
      },
      { subject: "clerk_owner" }
    );

    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_alias",
        to: ["sink@acme.com"],
        subject: "Test",
        bodyText: "Hi",
        providerMessageId: "id_1",
        deliveryReceipt: "v1.1.sig",
      }, { receiptSecret: testReceiptSecret, nowMs: fixedNow })
    ).rejects.toThrow("Alias mailboxes cannot send email");

    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_pending",
        to: ["sink@acme.com"],
        subject: "Test",
        bodyText: "Hi",
        providerMessageId: "id_1",
        deliveryReceipt: "v1.1.sig",
      }, { receiptSecret: testReceiptSecret, nowMs: fixedNow })
    ).rejects.toThrow("Domain must be active");

    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_shared",
        to: ["sink@acme.com"],
        subject: "Test",
        bodyText: "Hi",
        providerMessageId: "bad<id>@x",
        deliveryReceipt: "v1.1.sig",
      }, { receiptSecret: testReceiptSecret, nowMs: fixedNow })
    ).rejects.toThrow("Invalid sent message identifier");

    // Cross-runtime parity: sign with apps/web/lib/sent-receipt.ts, verify inside convex/lib/messages.ts!
    const validReceipt = await webSignSentDeliveryReceipt({
      secret: testReceiptSecret,
      nowMs: fixedNow,
      payload: {
        userId: "clerk_owner",
        mailboxId: "mb_shared",
        providerMessageId: "resend_42",
        to: ["Alice@Acme.com", "alice@acme.com"],
        cc: ["ops@acme.com"],
        subject: "Re: Original",
        bodyText: "Reply text",
        bodyHtml: "<p>Reply text</p>",
        inReplyTo: "<orig-1@partner.com>",
        attachments: [
          { filename: "notes.txt", contentType: "text/plain; charset=utf-8", size: 120 },
        ],
      },
    });

    // Rejects tampered payload (wrong subject) and tampered expiry
    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_shared",
        to: ["alice@acme.com"],
        cc: ["ops@acme.com"],
        subject: "TAMPERED SUBJECT",
        bodyText: "Reply text",
        bodyHtml: "<p>Reply text</p>",
        inReplyTo: "<orig-1@partner.com>",
        providerMessageId: "resend_42",
        deliveryReceipt: validReceipt,
        attachments: [
          { filename: "notes.txt", contentType: "text/plain", size: 120 },
        ],
      }, { receiptSecret: testReceiptSecret, nowMs: fixedNow + 5000 })
    ).rejects.toThrow("Delivery receipt signature mismatch");

    const [, expStr, sigPart] = validReceipt.split(".");
    const forgedExpReceipt = `v1.${Number(expStr) + 60_000}.${sigPart}`;
    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_shared",
        to: ["alice@acme.com"],
        cc: ["ops@acme.com"],
        subject: "Re: Original",
        bodyText: "Reply text",
        bodyHtml: "<p>Reply text</p>",
        inReplyTo: "<orig-1@partner.com>",
        providerMessageId: "resend_42",
        deliveryReceipt: forgedExpReceipt,
        attachments: [
          { filename: "notes.txt", contentType: "text/plain", size: 120 },
        ],
      }, { receiptSecret: testReceiptSecret, nowMs: fixedNow + 5000 })
    ).rejects.toThrow("Delivery receipt signature mismatch");

    // Rejects missing receipt secret (fail closed)
    await expect(
      recordSentMessageHandler(ownerCtx, {
        mailboxId: "mb_shared",
        to: ["alice@acme.com"],
        cc: ["ops@acme.com"],
        subject: "Re: Original",
        bodyText: "Reply text",
        bodyHtml: "<p>Reply text</p>",
        inReplyTo: "<orig-1@partner.com>",
        providerMessageId: "resend_42",
        deliveryReceipt: validReceipt,
        attachments: [
          { filename: "notes.txt", contentType: "text/plain", size: 120 },
        ],
      }, { receiptSecret: null, nowMs: fixedNow + 5000 })
    ).rejects.toThrow("Delivery receipt verification unavailable");

    const sent1 = await recordSentMessageHandler(ownerCtx, {
      mailboxId: "mb_shared",
      to: ["Alice@Acme.com", "alice@acme.com"],
      cc: ["ops@acme.com"],
      subject: "Re: Original",
      bodyText: "Reply text",
      bodyHtml: "<p>Reply text</p>",
      inReplyTo: "<orig-1@partner.com>",
      providerMessageId: "resend_42",
      deliveryReceipt: validReceipt,
      attachments: [
        { filename: "notes.txt", contentType: "text/plain; charset=utf-8", size: 120 },
      ],
    }, { receiptSecret: testReceiptSecret, nowMs: fixedNow + 5000 });
    expect(sent1.success).toBe(true);
    expect(sent1.deduplicated).toBe(false);

    const savedDoc = await ownerCtx.db.get(sent1.messageId);
    expect(savedDoc.isSent).toBe(true);
    expect(savedDoc.isRead).toBe(true);
    expect(savedDoc.providerMessageId).toBe("sent:resend_42");
    expect(savedDoc.from).toEqual({ name: "Support", address: "support@acme.com" });
    expect(savedDoc.replyTo).toEqual({ name: "Support", address: "support@acme.com" });
    expect(savedDoc.to).toEqual([{ address: "alice@acme.com" }]);
    expect(savedDoc.cc).toEqual([{ address: "ops@acme.com" }]);
    expect(savedDoc.threadId).toBe("thread_orig");
    expect(savedDoc.messageId).toBe("<sent-resend_42@acme.com>");
    expect(savedDoc.attachments).toEqual([
      { filename: "notes.txt", contentType: "text/plain", size: 120 },
    ]);
    expect("bcc" in savedDoc).toBe(false);

    // Daily stats incremented once; unreadInbox stays 0
    expect(ownerCtx.tables.get("domainDailyStats")[0].sent).toBe(1);
    expect(ownerCtx.tables.get("mailboxDailyStats")[0].sent).toBe(1);
    expect((await ownerCtx.db.get("mc_1")).unreadInbox).toBe(0);

    // Idempotent retry with exact valid receipt returns same _id and does NOT double-count stats
    const sent2 = await recordSentMessageHandler(ownerCtx, {
      mailboxId: "mb_shared",
      to: ["alice@acme.com"],
      cc: ["ops@acme.com"],
      subject: "Re: Original",
      bodyText: "Reply text",
      bodyHtml: "<p>Reply text</p>",
      inReplyTo: "<orig-1@partner.com>",
      providerMessageId: "resend_42",
      deliveryReceipt: validReceipt,
      attachments: [
        { filename: "notes.txt", contentType: "text/plain", size: 120 },
      ],
    }, { receiptSecret: testReceiptSecret, nowMs: fixedNow + 10_000 });
    expect(sent2).toEqual({
      success: true,
      messageId: sent1.messageId,
      deduplicated: true,
    });
    expect(ownerCtx.tables.get("domainDailyStats")[0].sent).toBe(1);
    expect(ownerCtx.tables.get("mailboxDailyStats")[0].sent).toBe(1);
  });

  test("Round-1/2 hardening: search Trash/Spam filters, folder mutual-exclusivity, getMessage thread budget & authHeaders stripping, and receipt clock skew", async () => {
    // 1. Surrogate-safe UTF-8 truncation never splits emoji surrogate pairs and strips lone surrogates
    const emojiStr = "Hi " + "🚀".repeat(20); // 3 + 80 = 83 UTF-8 bytes
    const cut = truncateUtf8Safe(emojiStr, 10); // 3 + 4 = 7 bytes (1 emoji fits, 2nd would be 11)
    expect(cut.truncated).toBe(true);
    expect(cut.value).toBe("Hi 🚀");
    expect(utf8ByteLength(cut.value)).toBeLessThanOrEqual(10);
    // Lone high surrogate replaced cleanly
    const loneCut = truncateUtf8Safe("ok\ud800end", 100);
    expect(loneCut.value).toBe("ok\ufffdend");

    // 2. Receipt clock-skew tolerance: accepted at +5s clock skew (exp = now + 10m + 5s), rejected at +2m future skew
    const now = 1_765_000_000_000;
    const basePayload = {
      userId: "u1",
      mailboxId: "mb1",
      providerMessageId: "p1",
      to: ["a@test.com"],
      subject: "Hello",
      bodyText: "Body",
    };
    const rSkewOk = await signSentDeliveryReceipt({
      secret: "s1",
      payload: basePayload,
      nowMs: now + 5_000,
    });
    expect(
      (await verifySentDeliveryReceipt({ secret: "s1", receipt: rSkewOk, payload: basePayload, nowMs: now })).ok
    ).toBe(true);
    const rSkewTooFar = await signSentDeliveryReceipt({
      secret: "s1",
      payload: basePayload,
      nowMs: now + 120_000,
    });
    expect(
      (await verifySentDeliveryReceipt({ secret: "s1", receipt: rSkewTooFar, payload: basePayload, nowMs: now })).ok
    ).toBe(false);
    // Cross-verify Convex-signed receipt with web verifier
    expect(
      (await webVerifySentDeliveryReceipt({ secret: "s1", receipt: rSkewOk, payload: basePayload, nowMs: now })).ok
    ).toBe(true);

    // 3. searchMessagesHandler filters Trash/Spam server-side, plus folder:"unread", getMessagesByMailboxHandler, getUnreadCountsHandler, and listMailboxesHandler >100 cap
    const baseMsg = (id, overrides = {}) => ({
      _id: id,
      domainId: "dom_1",
      mailboxId: "mb_1",
      messageId: `<${id}@acme.com>`,
      threadId: "t_big",
      from: { address: "sender@partner.com" },
      to: [{ address: "support@acme.com" }],
      subject: "Invoice alert",
      snippet: "Snippet",
      bodyText: "Short body",
      authHeaders: "Authentication-Results: spf=pass",
      attachments: [],
      labels: [],
      isRead: false,
      isStarred: false,
      isArchived: false,
      isDraft: false,
      isSent: false,
      isSpam: false,
      isTrashed: false,
      date: 1000,
      receivedAt: 1000,
      statsRecorded: true,
      ...overrides,
    });

    const searchCtx = createFakeCtx(
      {
        domains: [{ _id: "dom_1", name: "acme.com", ownerId: "clerk_owner", status: "active" }],
        mailboxes: [{ _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" }],
        users: [],
        mailboxAccess: [],
        messages: [
          baseMsg("m_active", { isRead: false, receivedAt: 1000 }),
          baseMsg("m_trash", { isTrashed: true, receivedAt: 2000 }),
          baseMsg("m_spam", { isSpam: true, receivedAt: 3000 }),
          baseMsg("m_sent", { isSent: true, isRead: true, receivedAt: 4000 }),
          baseMsg("m_arch", { isArchived: true, receivedAt: 5000 }),
        ],
        mailboxCounters: [
          { _id: "mc_1", mailboxId: "mb_1", domainId: "dom_1", unreadInbox: 1, unreadSpam: 1, updatedAt: 5000 },
        ],
        domainDailyStats: [
          { _id: "ds_1", domainId: "dom_1", day: "1970-01-01", received: 2, sent: 1, spam: 1, topSenderDomains: [], updatedAt: 5000 },
        ],
        mailboxDailyStats: [
          { _id: "ms_1", domainId: "dom_1", mailboxId: "mb_1", day: "1970-01-01", received: 2, sent: 1, spam: 1, updatedAt: 5000 },
        ],
      },
      { subject: "clerk_owner" }
    );

    // Default search excludes Trash & Spam server-side
    const defSearch = await searchMessagesHandler(searchCtx, { mailboxId: "mb_1", query: "Invoice" });
    expect(defSearch.map((m) => m._id)).toEqual(["m_active", "m_sent", "m_arch"]);
    // Trash-only search returns only trashed
    const trashSearch = await searchMessagesHandler(searchCtx, {
      mailboxId: "mb_1",
      query: "Invoice",
      trashFilter: "only",
      spamFilter: "all",
    });
    expect(trashSearch.map((m) => m._id)).toEqual(["m_trash"]);
    // Spam-only search returns only non-trashed spam
    const spamSearch = await searchMessagesHandler(searchCtx, {
      mailboxId: "mb_1",
      query: "Invoice",
      trashFilter: "exclude",
      spamFilter: "only",
    });
    expect(spamSearch.map((m) => m._id)).toEqual(["m_spam"]);

    // folder:"unread" returns only unread inbox messages
    const unreadList = await listMessagesHandler(searchCtx, { mailboxId: "mb_1", folder: "unread" });
    expect(unreadList.map((m) => m._id)).toEqual(["m_active"]);

    // getMessagesByMailboxHandler & getUnreadCountsHandler
    const recent = await getMessagesByMailboxHandler(searchCtx, { mailboxId: "mb_1", limit: 2 });
    expect(recent).toHaveLength(2);
    expect("bodyText" in recent[0]).toBe(false);
    const counts = await getUnreadCountsHandler(searchCtx, { mailboxId: "mb_1" });
    expect(counts).toEqual({
      inbox: 1,
      spam: 1,
      capped: false,
      inboxCapped: false,
      spamCapped: false,
      draftCount: 0,
      outboundPending: 0,
      outboundFailed: 0,
    });

    // Folder mutual-exclusivity guards
    await expect(archiveMessageHandler(searchCtx, { messageId: "m_sent" })).rejects.toThrow("Sent messages cannot be archived");
    await expect(archiveMessageHandler(searchCtx, { messageId: "m_trash" })).rejects.toThrow("Restore message from Trash");
    await expect(archiveMessageHandler(searchCtx, { messageId: "m_spam" })).rejects.toThrow("not spam");
    await expect(unarchiveMessageHandler(searchCtx, { messageId: "m_trash" })).rejects.toThrow("Restore message from Trash");
    await expect(markAsSpamHandler(searchCtx, { messageId: "m_sent", isSpam: true })).rejects.toThrow("Sent messages cannot be marked as spam");
    await expect(markAsSpamHandler(searchCtx, { messageId: "m_trash", isSpam: true })).rejects.toThrow("Restore message from Trash");
    // Marking archived message as spam clears isArchived atomically
    await markAsSpamHandler(searchCtx, { messageId: "m_arch", isSpam: true });
    const nowSpam = await searchCtx.db.get("m_arch");
    expect(nowSpam.isSpam).toBe(true);
    expect(nowSpam.isArchived).toBe(false);

    // 4. getMessageHandler: includeThread=false skips thread & storage, authHeaders stripped, primary body not duplicated in thread, newest-first 2 MiB budget
    const bigBody = "A".repeat(450 * 1024); // 450 KB each -> 4 fit in 2 MiB, older ones truncated!
    const threadMsgs = Array.from({ length: 18 }, (_, i) =>
      baseMsg(`tm_${i}`, {
        bodyText: `Msg ${i} ${bigBody}`,
        authHeaders: "SECRET_RAW_HEADER",
        attachments: [{ filename: `f${i}.bin`, contentType: "application/octet-stream", size: 10, storageId: `st_${i}` }],
        receivedAt: (i + 1) * 1000,
        date: (i + 1) * 1000,
      })
    );
    let storageFetches = 0;
    const threadCtx = createFakeCtx(
      {
        domains: [{ _id: "dom_1", name: "acme.com", ownerId: "clerk_owner", status: "active" }],
        mailboxes: [{ _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" }],
        users: [],
        mailboxAccess: [],
        messages: threadMsgs,
      },
      { subject: "clerk_owner" }
    );
    threadCtx.storage = {
      async getUrl(sid) {
        storageFetches += 1;
        return `https://storage.convex.cloud/${sid}`;
      },
    };

    const composeDetail = await getMessageHandler(threadCtx, { messageId: "tm_17", includeThread: false });
    expect(composeDetail?.thread).toEqual([]);
    expect("authHeaders" in composeDetail).toBe(false);
    expect(storageFetches).toBe(0);

    const fullDetail = await getMessageHandler(threadCtx, { messageId: "tm_17" });
    expect(fullDetail?.thread).toHaveLength(MAX_THREAD_MESSAGES); // capped at 15!
    expect("authHeaders" in fullDetail).toBe(false);
    // Primary entry in thread omits duplicate bodyText
    const primaryInThread = fullDetail.thread.find((m) => m._id === "tm_17");
    expect(primaryInThread?.bodyText).toBeUndefined();
    expect(fullDetail.bodyText).toContain("Msg 17");
    // Newest sibling keeps full body, oldest sibling is bodyTruncated: true
    expect(fullDetail.thread[fullDetail.thread.length - 2].bodyText).toContain("Msg 16");
    expect(fullDetail.thread[0].bodyTruncated).toBe(true);
    expect(fullDetail.thread[0].bodyText).toBeUndefined();

    // 5. listMailboxesHandler >100 cap across multiple owned domains
    const manyDomains = Array.from({ length: 3 }, (_, i) => ({
      _id: `dom_${i}`,
      name: `d${i}.com`,
      ownerId: "clerk_owner",
      status: "active",
    }));
    const manyMailboxes = [];
    for (let d = 0; d < 3; d++) {
      for (let m = 0; m < 45; m++) {
        manyMailboxes.push({
          _id: `mb_${d}_${m}`,
          domainId: `dom_${d}`,
          name: `box${m}`,
          type: "personal",
          createdAt: m,
        });
      }
    }
    const capMbCtx = createFakeCtx(
      { domains: manyDomains, mailboxes: manyMailboxes, users: [], mailboxAccess: [] },
      { subject: "clerk_owner" }
    );
    const cappedList = await listMailboxesHandler(capMbCtx, {});
    expect(cappedList.length).toBe(100);
  });

  test("Resend live inbound mail ingestion: signed webhook, RFC parsing, active-domain routing, Receiving API fail-closed, idempotent messages:create, and security summary", async () => {
    // 1. RFC 5322 anti-spoofing address parser
    expect(parseInboundAddress('"admin@victim.com" <attacker@evil.com>')).toEqual({
      name: "admin@victim.com",
      address: "attacker@evil.com",
    });
    expect(parseInboundAddress("Support Team <Support@Acme.COM>")).toEqual({
      name: "Support Team",
      address: "support@acme.com",
    });
    expect(parseInboundAddress("not-an-email")).toBeNull();

    // 2. Case-insensitive header extraction + SPF/DKIM allowlist
    const hdrs = extractEmailHeaders({
      "In-Reply-To": "<orig-1@acme.com>",
      References: "<root@acme.com> <orig-1@acme.com>",
      "Authentication-Results": "mx.resend.com; spf=pass; dkim=softfail",
    });
    expect(hdrs.inReplyTo).toBe("<orig-1@acme.com>");
    expect(hdrs.references).toEqual(["<root@acme.com>", "<orig-1@acme.com>"]);
    expect(hdrs.spfResult).toBe("pass");
    expect(hdrs.dkimResult).toBe("softfail");

    // 3. Target resolution: active domains only, exact mailbox, catch-all, 1-hop same-domain alias, dedupe, pending/suspended ignored
    const inboundCtx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_active",
            name: "workspace.test",
            ownerId: "clerk_owner",
            status: "active",
            dkimSelector: "hustlemail1",
            dkimPublicKey: "pending",
            dkimPrivateKey: "SECRET_KEY",
            spfRecord: "v=spf1 include:_spf.resend.com ~all",
            dmarcRecord: "v=DMARC1; p=none",
            config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10485760, catchAllMailbox: "inbox" },
            createdAt: 1000,
          },
          {
            _id: "dom_pending",
            name: "pending.test",
            ownerId: "clerk_owner",
            status: "pending",
            config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10485760 },
            createdAt: 1000,
          },
          {
            _id: "dom_suspended",
            name: "suspended.test",
            ownerId: "clerk_owner",
            status: "suspended",
            config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10485760 },
            createdAt: 1000,
          },
        ],
        mailboxes: [
          { _id: "mb_inbox", domainId: "dom_active", name: "inbox", type: "personal" },
          { _id: "mb_support", domainId: "dom_active", name: "support", type: "shared" },
          {
            _id: "mb_alias_int",
            domainId: "dom_active",
            name: "help",
            type: "alias",
            forwardTo: ["support@workspace.test", "outside@external.org"],
          },
          {
            _id: "mb_alias_ext",
            domainId: "dom_active",
            name: "extonly",
            type: "alias",
            forwardTo: ["outside@external.org"],
          },
          { _id: "mb_pending", domainId: "dom_pending", name: "info", type: "personal" },
          { _id: "mb_suspended", domainId: "dom_suspended", name: "info", type: "personal" },
        ],
        messages: [
          {
            _id: "msg_sent_orig",
            domainId: "dom_active",
            mailboxId: "mb_support",
            messageId: "<sent-out_1@workspace.test>",
            threadId: "thread_out_1",
            from: { address: "support@workspace.test" },
            to: [{ address: "customer@partner.test" }],
            subject: "Outbound thread",
            snippet: "Initial",
            attachments: [],
            labels: [],
            isRead: true,
            isStarred: false,
            isArchived: false,
            isDraft: false,
            isSent: true,
            isSpam: false,
            isTrashed: false,
            date: 1000,
            receivedAt: 1000,
            statsRecorded: true,
          },
        ],
        mailboxCounters: [
          { _id: "mc_inbox", mailboxId: "mb_inbox", domainId: "dom_active", unreadInbox: 0, unreadSpam: 0, updatedAt: 1000 },
          { _id: "mc_support", mailboxId: "mb_support", domainId: "dom_active", unreadInbox: 0, unreadSpam: 0, updatedAt: 1000 },
        ],
        domainDailyStats: [],
        mailboxDailyStats: [],
      },
      { subject: "clerk_owner" }
    );

    const targets = await resolveInboundTargetsHandler(inboundCtx, {
      recipients: [
        "Support <support@workspace.test>",
        "help@workspace.test", // 1-hop alias -> mb_support (deduped!)
        "unknown-addr@workspace.test", // catch-all -> mb_inbox
        "extonly@workspace.test", // external-only alias -> skipped (never writes to alias!)
        "info@pending.test", // pending domain -> ignored
        "info@suspended.test", // suspended domain -> ignored
        "someone@other-app.com", // unknown domain -> ignored
      ],
    });
    expect(targets.map((t) => t.mailboxId).sort()).toEqual(["mb_inbox", "mb_support"]);

    // 4. Full Svix-signed webhook pipeline: oversized 413, unsigned 400, bad sig 401, non-received 200 ignored, unmatched domain 200 with 0 API fetches
    const rawSecretBytes = crypto.randomBytes(32);
    const webhookSecret = `whsec_${rawSecretBytes.toString("base64")}`;
    const nowSec = 1_765_000_000;

    function makeSignedWebhookReq(bodyObj, opts = {}) {
      const rawBody = typeof bodyObj === "string" ? bodyObj : JSON.stringify(bodyObj);
      const svixId = opts.svixId ?? "msg_svix_1";
      const svixTs = String(opts.timestamp ?? nowSec);
      const sig = crypto
        .createHmac("sha256", rawSecretBytes)
        .update(`${svixId}.${svixTs}.${rawBody}`)
        .digest("base64");
      const headers = new Headers({ "content-type": "application/json" });
      if (!opts.omitHeaders) {
        headers.set("svix-id", svixId);
        headers.set("svix-timestamp", svixTs);
        headers.set("svix-signature", opts.badSig ? "v1,badsignature" : `v1,${sig}`);
      }
      if (opts.contentLength) {
        headers.set("content-length", String(opts.contentLength));
      }
      return new Request("https://rare-swan-648.convex.site/webhooks/resend", {
        method: "POST",
        headers,
        body: rawBody,
      });
    }

    const wireWebhook = (req, extra = {}) =>
      handleResendWebhookRequest(req, webhookSecret, {
        nowSeconds: nowSec,
        onEvent: (ev) =>
          processResendInboundEvent(ev, {
            resendApiKey:
              "resendApiKey" in extra
                ? extra.resendApiKey
                : "re_live_receiving_key",
            resolveTargets: (recipients) => resolveInboundTargetsHandler(inboundCtx, { recipients }),
            createMessage: (args) => createInboundMessageHandler(inboundCtx, args, nowSec * 1000),
            fetchImpl: extra.fetchImpl,
            nowMs: nowSec * 1000,
          }),
      });

    // Rejects unsigned (400), invalid signature (401), and oversized payload (413)
    expect((await wireWebhook(makeSignedWebhookReq({}, { omitHeaders: true }))).status).toBe(400);
    expect((await wireWebhook(makeSignedWebhookReq({}, { badSig: true }))).status).toBe(401);
    expect((await wireWebhook(makeSignedWebhookReq("x".repeat(600 * 1024)))).status).toBe(413);

    // Non-inbound event -> 200 ignored
    const deliveredRes = await wireWebhook(
      makeSignedWebhookReq({ type: "email.delivered", data: { email_id: "e_out_1" } })
    );
    expect(deliveredRes.status).toBe(200);
    expect((await deliveredRes.json()).ignored).toBe(true);

    // Unmatched domain (e.g. another app on same Resend account) -> 200 with ZERO Resend Receiving API calls
    let apiCalls = 0;
    const unmatchedRes = await wireWebhook(
      makeSignedWebhookReq({
        type: "email.received",
        data: { email_id: "e_other_app", from: "a@b.com", to: ["hi@uncap.us"], subject: "Other" },
      }),
      {
        fetchImpl: async () => {
          apiCalls += 1;
          throw new Error("Should not fetch Receiving API for unmatched domain");
        },
      }
    );
    expect(unmatchedRes.status).toBe(200);
    expect((await unmatchedRes.json()).reason).toBe("no_matching_mailbox");
    expect(apiCalls).toBe(0);

    // Matched domain without inline body + missing RESEND_API_KEY -> fails closed 503 (never stores empty body!)
    const missingKeyRes = await wireWebhook(
      makeSignedWebhookReq({
        type: "email.received",
        data: { email_id: "e_live_1", from: "Customer <customer@partner.test>", to: ["support@workspace.test"], subject: "Re: Outbound thread" },
      }),
      { resendApiKey: undefined }
    );
    expect(missingKeyRes.status).toBe(503);

    // Matched domain + Receiving API 401/500 -> fails closed 502 so Svix retries
    for (const errStatus of [401, 403, 500]) {
      const errRes = await wireWebhook(
        makeSignedWebhookReq({
          type: "email.received",
          data: { email_id: "e_live_1", from: "customer@partner.test", to: ["support@workspace.test"], subject: "Hi" },
        }),
        { fetchImpl: async () => new Response("err", { status: errStatus }) }
      );
      expect(errRes.status).toBe(502);
    }

    // Matched domain + valid Resend Receiving API hydration -> ingests, threads via In-Reply-To, increments counters/stats
    const okFetch = async (url, init) => {
      expect(String(url)).toBe("https://api.resend.com/emails/receiving/e_live_1");
      expect(init.redirect).toBe("error");
      return new Response(
        JSON.stringify({
          id: "e_live_1",
          from: "Customer <customer@partner.test>",
          to: ["support@workspace.test"],
          cc: ["unknown@workspace.test"],
          reply_to: ["reply@partner.test"],
          subject: "Re: Outbound thread",
          message_id: "<reply-1@partner.test>",
          created_at: "2026-12-14T05:00:00.000Z",
          text: "Thanks for helping!",
          html: "<p>Thanks for helping!</p>",
          headers: {
            "In-Reply-To": "<sent-out_1@workspace.test>",
            "Authentication-Results": "mx.resend.com; spf=pass; dkim=pass",
          },
          attachments: [
            { id: "att_1", filename: "shot.png", content_type: "image/png", size: 2048 },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const liveRes1 = await wireWebhook(
      makeSignedWebhookReq({
        type: "email.received",
        data: {
          email_id: "e_live_1",
          from: "Customer <customer@partner.test>",
          to: ["support@workspace.test"],
          cc: ["unknown@workspace.test"],
          subject: "Re: Outbound thread",
        },
      }),
      { fetchImpl: okFetch }
    );
    expect(liveRes1.status).toBe(200);
    const liveBody1 = await liveRes1.json();
    expect(liveBody1.ingested).toBe(2); // mb_support + mb_inbox (catch-all)
    expect(liveBody1.deduplicated).toBe(0);
    expect((await inboundCtx.db.get("mc_support")).unreadInbox).toBe(1);
    expect((await inboundCtx.db.get("mc_inbox")).unreadInbox).toBe(1);

    const supportMsgs = inboundCtx.tables
      .get("messages")
      .filter((m) => m.mailboxId === "mb_support" && !m.isSent);
    expect(supportMsgs).toHaveLength(1);
    expect(supportMsgs[0].providerMessageId).toBe("resend:e_live_1");
    expect(supportMsgs[0].threadId).toBe("thread_out_1"); // Threaded onto outbound sent message!
    expect(supportMsgs[0].spfResult).toBe("pass");
    expect(supportMsgs[0].dkimResult).toBe("pass");
    expect(supportMsgs[0].attachments).toEqual([
      { filename: "shot.png", contentType: "image/png", size: 2048 },
    ]);

    // Exact replay with same email_id is 100% idempotent (zero duplicate rows, zero counter/stat drift!)
    const liveRes2 = await wireWebhook(
      makeSignedWebhookReq(
        {
          type: "email.received",
          data: {
            email_id: "e_live_1",
            from: "Customer <customer@partner.test>",
            to: ["support@workspace.test"],
            cc: ["unknown@workspace.test"],
            subject: "Re: Outbound thread",
          },
        },
        { svixId: "msg_svix_retry_2" }
      ),
      { fetchImpl: okFetch }
    );
    expect(liveRes2.status).toBe(200);
    const liveBody2 = await liveRes2.json();
    expect(liveBody2.ingested).toBe(0);
    expect(liveBody2.deduplicated).toBe(2);
    expect((await inboundCtx.db.get("mc_support")).unreadInbox).toBe(1);
    expect((await inboundCtx.db.get("mc_inbox")).unreadInbox).toBe(1);

    // 5. Spam inbound ingestion + getDomainSecuritySummaryHandler (ownership, dkimPrivateKey stripped, body-free spam list)
    await createInboundMessageHandler(
      inboundCtx,
      {
        domainId: "dom_active",
        mailboxId: "mb_inbox",
        messageId: "<spam-1@bad.test>",
        providerMessageId: "resend:e_spam_1",
        from: { address: "phish@bad.test" },
        to: [{ address: "inbox@workspace.test" }],
        subject: "Urgent password reset",
        bodyText: "SECRET BODY SHOULD NOT APPEAR IN SECURITY SUMMARY",
        attachments: [],
        date: nowSec * 1000,
        isSpam: false,
        spamScore: 0.92, // >= 0.7 threshold -> marked isSpam=true
        spamReason: "Suspected phishing",
        spfResult: "fail",
        authHeaders: "RAW_HEADER",
      },
      nowSec * 1000
    );

    const secSummary = await getDomainSecuritySummaryHandler(inboundCtx, {
      domainId: "dom_active",
    });
    expect(secSummary).not.toBeNull();
    expect("dkimPrivateKey" in secSummary.domain).toBe(false);
    expect(secSummary.recentBlocked).toHaveLength(1);
    expect(secSummary.recentBlocked[0].subject).toBe("Urgent password reset");
    expect("bodyText" in secSummary.recentBlocked[0]).toBe(false);
    expect("authHeaders" in secSummary.recentBlocked[0]).toBe(false);
    // Cross-tenant security query returns null uniformly
    inboundCtx.auth.getUserIdentity = async () => ({ subject: "clerk_other" });
    expect(
      await getDomainSecuritySummaryHandler(inboundCtx, { domainId: "dom_active" })
    ).toBeNull();

    // TOCTOU: deleted mailbox in createInboundMessageHandler skips cleanly without creating orphan rows
    await inboundCtx.db.delete("mb_inbox");
    const orphanRes = await createInboundMessageHandler(
      inboundCtx,
      {
        domainId: "dom_active",
        mailboxId: "mb_inbox",
        messageId: "<after-del@bad.test>",
        providerMessageId: "resend:e_after_del",
        from: { address: "a@partner.test" },
        to: [{ address: "inbox@workspace.test" }],
        subject: "Late mail",
        attachments: [],
        date: nowSec * 1000,
        isSpam: false,
      },
      nowSec * 1000
    );
    expect(orphanRes).toEqual({ messageId: null, deduplicated: false, skipped: true });
  });

  test("Resend outbound delivery events: bounce classification, per-recipient vs aggregate state machine, BCC privacy, shared-account guard, race buffering, and workspace suppressions", async () => {
    // 1. Bounce classification: Permanent/hard -> suppress; Temporary/Undetermined/MailboxFull/AttachmentRejected/4xx -> soft (no suppress)
    expect(
      classifyResendBounce({
        type: "Permanent",
        subType: "Suppressed",
        message: "Mailbox does not exist",
        diagnosticCode: ["smtp; 550 5.1.1 user unknown"],
      })
    ).toMatchObject({ bounceType: "hard", shouldSuppress: true });

    for (const softCase of [
      { type: "Temporary", subType: "General", message: "Try later" },
      { type: "Undetermined", message: "Unknown bounce" },
      { type: "Permanent", subType: "AttachmentRejected", message: "Attachment rejected" },
      { subType: "MailboxFull", message: "Quota exceeded" },
      { message: "Temporary issue", diagnosticCode: ["smtp; 452 4.2.2 mailbox full"] },
    ]) {
      expect(classifyResendBounce(softCase)).toMatchObject({
        bounceType: "soft",
        shouldSuppress: false,
      });
    }

    // 2. Webhook tag parsing supports both object and array forms
    expect(
      extractResendWebhookTags({ app: "hustlemail", domain_id: "dom_1" })
    ).toEqual({ app: "hustlemail", domain_id: "dom_1" });
    expect(
      extractResendWebhookTags([
        { name: "app", value: "hustlemail" },
        { name: "domain_id", value: "dom_2" },
      ])
    ).toEqual({ app: "hustlemail", domain_id: "dom_2" });

    // 3. Per-recipient transitions vs aggregate worst-case severity + BCC privacy preservation
    const multiMsg = {
      to: [{ address: "alice@partner.test" }, { address: "bob@partner.test" }],
      cc: [],
      deliveryStatus: "sent",
      deliveryUpdatedAt: 1000,
    };
    const afterAliceDelivered = applyDeliveryEventToMessage(multiMsg, {
      eventType: "delivered",
      recipient: "alice@partner.test",
      occurredAt: 2000,
    });
    expect(afterAliceDelivered.deliveryStatus).toBe("delivered");

    // Bob delayed -> aggregate shows worst-case "delayed" even though Alice delivered
    const afterBobDelayed = applyDeliveryEventToMessage(
      { ...multiMsg, ...afterAliceDelivered },
      {
        eventType: "delayed",
        recipient: "bob@partner.test",
        reason: "Greylisted",
        occurredAt: 3000,
      }
    );
    expect(afterBobDelayed.deliveryStatus).toBe("delayed");

    // Bob recovers to delivered at newer timestamp -> aggregate advances to "delivered"
    const afterBobDelivered = applyDeliveryEventToMessage(
      { ...multiMsg, ...afterBobDelayed },
      {
        eventType: "delivered",
        recipient: "bob@partner.test",
        occurredAt: 4000,
      }
    );
    expect(afterBobDelivered.deliveryStatus).toBe("delivered");

    // Stale out-of-order delayed event for Bob (ts 2500 < 4000) does NOT downgrade delivered
    const afterStaleDelayed = applyDeliveryEventToMessage(
      { ...multiMsg, ...afterBobDelivered },
      {
        eventType: "delayed",
        recipient: "bob@partner.test",
        occurredAt: 2500,
      }
    );
    expect(afterStaleDelayed.deliveryStatus).toBe("delivered");

    // BCC hard bounce updates aggregate to bounced WITHOUT leaking BCC address or raw SMTP diagnostic
    const afterBccBounce = applyDeliveryEventToMessage(
      { ...multiMsg, ...afterStaleDelayed },
      {
        eventType: "bounced",
        recipient: "secret-bcc@partner.test",
        bounceType: "hard",
        reason: "550 <secret-bcc@partner.test> user unknown",
        occurredAt: 5000,
      }
    );
    expect(afterBccBounce.deliveryStatus).toBe("bounced");
    expect(afterBccBounce.deliveryBounceType).toBe("hard");
    expect(afterBccBounce.deliveryDetails).not.toContain("secret-bcc@partner.test");
    expect(
      afterBccBounce.recipientDeliveries?.some((r) =>
        r.address.includes("secret-bcc")
      )
    ).toBe(false);
    // Later visible recipient delivery does NOT overwrite BCC hard bounce!
    const afterLaterVisible = applyDeliveryEventToMessage(
      { ...multiMsg, ...afterBccBounce },
      {
        eventType: "delivered",
        recipient: "alice@partner.test",
        occurredAt: 6000,
      }
    );
    expect(afterLaterVisible.deliveryStatus).toBe("bounced");
    expect(afterLaterVisible.deliveryBounceType).toBe("hard");

    // 4. End-to-end signed Resend delivery webhooks -> recordDeliveryEventHandler -> suppressions -> send blocking
    const secretBytes = crypto.randomBytes(24);
    const webhookSecret = `whsec_${secretBytes.toString("base64")}`;
    const nowSec = Math.floor(Date.now() / 1000);
    const fixedNow = nowSec * 1000;
    const receiptSecret = "test-delivery-receipt-key";

    const makeSignedDeliveryReq = (payloadObj, svixId) => {
      const rawBody = JSON.stringify(payloadObj);
      const mac = crypto
        .createHmac("sha256", secretBytes)
        .update(`${svixId}.${nowSec}.${rawBody}`)
        .digest("base64");
      return new Request("https://rare-swan-648.convex.site/webhooks/resend", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "svix-id": svixId,
          "svix-timestamp": String(nowSec),
          "svix-signature": `v1,${mac}`,
        },
        body: rawBody,
      });
    };

    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_ws",
            name: "workspace.test",
            ownerId: "clerk_owner",
            status: "active",
            ...VERIFIED_DKIM_FIELDS,
            config: { spamThreshold: 0.7, largeFileStrategy: "store", maxAttachmentSize: 5 * 1024 * 1024 },
          },
          {
            _id: "dom_other",
            name: "other.test",
            ownerId: "clerk_other",
            status: "active",
            ...VERIFIED_DKIM_FIELDS,
            config: { spamThreshold: 0.7, largeFileStrategy: "store", maxAttachmentSize: 5 * 1024 * 1024 },
          },
        ],
        mailboxes: [
          { _id: "mb_out", domainId: "dom_ws", name: "support", type: "shared" },
        ],
        users: [],
        mailboxAccess: [],
        messages: [
          {
            _id: "msg_sent_1",
            domainId: "dom_ws",
            mailboxId: "mb_out",
            messageId: "<sent-em_1@workspace.test>",
            providerMessageId: "sent:em_1",
            from: { address: "support@workspace.test" },
            to: [{ address: "ok@workspace.test" }, { address: "bad@workspace.test" }],
            subject: "Order update",
            snippet: "Hello",
            attachments: [],
            labels: [],
            isRead: true,
            isStarred: false,
            isArchived: false,
            isDraft: false,
            isSent: true,
            isSpam: false,
            isTrashed: false,
            deliveryStatus: "sent",
            deliveryUpdatedAt: fixedNow - 10_000,
            date: fixedNow - 10_000,
            receivedAt: fixedNow - 10_000,
            statsRecorded: true,
          },
        ],
        deliveryEvents: [],
        suppressions: [],
        domainDailyStats: [],
        mailboxDailyStats: [],
        mailboxCounters: [],
      },
      { subject: "clerk_owner" }
    );

    const runSignedDelivery = (payloadObj, svixId) =>
      handleResendWebhookRequest(makeSignedDeliveryReq(payloadObj, svixId), webhookSecret, {
        nowSeconds: nowSec,
        onEvent: (event) =>
          processResendDeliveryEvent(event, {
            nowMs: fixedNow,
            recordDeliveryEvent: (args) =>
              recordDeliveryEventHandler(ctx, args, fixedNow),
          }),
      });

    // Shared Resend account isolation: sibling app event (no matching msg & no hustlemail tag) -> 200 ignored, 0 DB writes
    const foreignRes = await runSignedDelivery(
      {
        type: "email.delivered",
        created_at: new Date(fixedNow).toISOString(),
        data: {
          email_id: "foreign_app_email_99",
          to: ["someone@external.test"],
        },
      },
      "svix_foreign_1"
    );
    expect(foreignRes.status).toBe(200);
    expect((await foreignRes.json()).ignored).toBe(true);
    expect(ctx.tables.get("deliveryEvents")).toHaveLength(0);
    expect(ctx.tables.get("suppressions")).toHaveLength(0);

    // Malformed domain_id tag on unknown email -> ignored safely (no 500 throw)
    const malformedTagRes = await runSignedDelivery(
      {
        type: "email.bounced",
        created_at: new Date(fixedNow).toISOString(),
        data: {
          email_id: "unknown_em_bad_tag",
          to: ["x@workspace.test"],
          tags: { app: "hustlemail", domain_id: "not-a-valid-domain-id" },
          bounce: { type: "Permanent", message: "Nope" },
        },
      },
      "svix_bad_tag"
    );
    expect(malformedTagRes.status).toBe(200);
    expect((await malformedTagRes.json()).ignored).toBe(true);

    // Soft bounce updates message status to bounced(soft) WITHOUT suppressing recipient
    const softRes = await runSignedDelivery(
      {
        type: "email.bounced",
        created_at: new Date(fixedNow - 5000).toISOString(),
        data: {
          created_at: new Date(fixedNow - 10_000).toISOString(),
          email_id: "em_1",
          to: ["ok@workspace.test"],
          bounce: { type: "Temporary", subType: "MailboxFull", message: "Mailbox full" },
        },
      },
      "svix_soft_1"
    );
    expect(softRes.status).toBe(200);
    expect((await softRes.json()).suppressed).toBe(false);
    expect(ctx.tables.get("suppressions")).toHaveLength(0);
    expect((await ctx.db.get("msg_sent_1")).deliveryStatus).toBe("bounced");
    expect((await ctx.db.get("msg_sent_1")).deliveryBounceType).toBe("soft");

    // Newer top-level payload.created_at delivered event supersedes soft bounce for ok@workspace.test
    const deliveredRes = await runSignedDelivery(
      {
        type: "email.delivered",
        created_at: new Date(fixedNow - 2000).toISOString(),
        data: {
          created_at: new Date(fixedNow - 10_000).toISOString(), // immutable creation time older than bounce!
          email_id: "em_1",
          to: ["ok@workspace.test"],
        },
      },
      "svix_deliv_1"
    );
    expect(deliveredRes.status).toBe(200);
    expect((await ctx.db.get("msg_sent_1")).deliveryStatus).toBe("delivered");

    // Hard bounce for bad@workspace.test auto-suppresses for dom_ws ONLY
    const hardRes = await runSignedDelivery(
      {
        type: "email.bounced",
        created_at: new Date(fixedNow - 1000).toISOString(),
        data: {
          email_id: "em_1",
          to: ["Bad <BAD@workspace.test>"],
          bounce: {
            type: "Permanent",
            subType: "Suppressed",
            message: "Hard bounce permanent failure",
          },
        },
      },
      "svix_hard_1"
    );
    expect(hardRes.status).toBe(200);
    expect((await hardRes.json()).suppressed).toBe(true);
    const updatedSent = await ctx.db.get("msg_sent_1");
    expect(updatedSent.deliveryStatus).toBe("bounced");
    expect(updatedSent.deliveryBounceType).toBe("hard");
    expect(ctx.tables.get("suppressions")).toHaveLength(1);
    expect(ctx.tables.get("suppressions")[0]).toMatchObject({
      domainId: "dom_ws",
      email: "bad@workspace.test",
      reason: "hard_bounce",
    });

    // toMessageSummary keeps deliveryStatus/deliveryBounceType/deliveryUpdatedAt while stripping heavy recipientDeliveries/deliveryDetails
    const summary = toMessageSummary(updatedSent);
    expect(summary.deliveryStatus).toBe("bounced");
    expect(summary.deliveryBounceType).toBe("hard");
    expect("recipientDeliveries" in summary).toBe(false);
    expect("deliveryDetails" in summary).toBe(false);
    expect("hiddenDeliveryStatus" in summary).toBe(false);

    // getWritableMailboxForSend detects suppressed recipient for dom_ws (and NOT for unauthorized caller)
    const sendCheck = await getWritableMailboxForSendHandler(ctx, {
      mailboxId: "mb_out",
      recipients: ["ok@workspace.test", "BAD@workspace.test"],
    });
    expect(sendCheck.allowed).toBe(true);
    expect(sendCheck.suppressedRecipients).toEqual(["bad@workspace.test"]);
    expect(
      await findSuppressedRecipientsForDomain(ctx, "dom_other", ["bad@workspace.test"])
    ).toEqual([]);

    // Owner listSuppressions & removeSuppression; cross-tenant denied with uniform Unauthorized
    const ownerList = await listSuppressionsHandler(ctx, { domainId: "dom_ws" });
    expect(ownerList).toHaveLength(1);
    ctx.auth.getUserIdentity = async () => ({ subject: "clerk_other" });
    expect(await listSuppressionsHandler(ctx, { domainId: "dom_ws" })).toEqual([]);
    await expect(
      removeSuppressionHandler(ctx, { suppressionId: ownerList[0]._id })
    ).rejects.toThrow("Unauthorized: Suppression not found or access denied");

    ctx.auth.getUserIdentity = async () => ({ subject: "clerk_owner" });
    await removeSuppressionHandler(ctx, { suppressionId: ownerList[0]._id });
    expect(ctx.tables.get("suppressions")).toHaveLength(0);

    // Svix replay with same svix_hard_1 is deduplicated and does NOT re-add manually unsuppressed address
    const replayRes = await runSignedDelivery(
      {
        type: "email.bounced",
        created_at: new Date(fixedNow - 1000).toISOString(),
        data: {
          email_id: "em_1",
          to: ["bad@workspace.test"],
          bounce: { type: "Permanent", message: "Replayed" },
        },
      },
      "svix_hard_1"
    );
    expect((await replayRes.json()).deduplicated).toBe(true);
    expect(ctx.tables.get("suppressions")).toHaveLength(0);

    // 5. Early-arrival race window: complaint arrives BEFORE recordSentMessage -> buffers & auto-suppresses, then folds atomically on insert!
    const earlyComplaintRes = await runSignedDelivery(
      {
        type: "email.complained",
        created_at: new Date(fixedNow).toISOString(),
        data: {
          email_id: "em_early_race",
          to: ["complainer@workspace.test"],
          tags: { app: "hustlemail", domain_id: "dom_ws" },
        },
      },
      "svix_early_1"
    );
    expect(earlyComplaintRes.status).toBe(200);
    expect(await earlyComplaintRes.json()).toMatchObject({
      buffered: true,
      suppressed: true,
    });
    expect(ctx.tables.get("suppressions")).toHaveLength(1);
    expect(ctx.tables.get("suppressions")[0]).toMatchObject({
      domainId: "dom_ws",
      email: "complainer@workspace.test",
      reason: "complaint",
    });

    const raceReceipt = await signSentDeliveryReceipt({
      secret: receiptSecret,
      nowMs: fixedNow,
      payload: {
        userId: "clerk_owner",
        mailboxId: "mb_out",
        providerMessageId: "em_early_race",
        to: ["complainer@workspace.test"],
        cc: [],
        subject: "Race test",
        bodyText: "Hello",
      },
    });
    const sentInserted = await recordSentMessageHandler(
      ctx,
      {
        mailboxId: "mb_out",
        to: ["complainer@workspace.test"],
        subject: "Race test",
        bodyText: "Hello",
        providerMessageId: "em_early_race",
        deliveryReceipt: raceReceipt,
      },
      { receiptSecret, nowMs: fixedNow }
    );
    expect(sentInserted.deduplicated).toBe(false);
    const foldedMsg = await ctx.db.get(sentInserted.messageId);
    expect(foldedMsg.deliveryStatus).toBe("complained");
    expect(
      ctx.tables
        .get("deliveryEvents")
        .find((e) => e.svixId === "svix_early_1")?.applied
    ).toBe(true);
  });

  test("Convex File Storage attachments: policy parity, upload/register anti-hijack, claim expiry bump, auth-scoped download, inbound SSRF/isolation, and bounded cleanup", async () => {
    const fixedNow = 1_765_000_000_000;
    const receiptSecret = "test-att-receipt-key";

    // 1. Cross-runtime parity between convex/lib/attachments.ts and apps/web/lib/attachments.ts
    const policyCases = [
      { filename: "report.pdf", contentType: "application/pdf", size: 1024 },
      { filename: "notes.md", contentType: "application/octet-stream", size: 500 },
      { filename: "evil.exe", contentType: "application/octet-stream", size: 500 },
      { filename: "invoice.pdf.exe. ", contentType: "application/pdf", size: 500 },
      { filename: "xss.svg", contentType: "image/svg+xml", size: 200 },
      { filename: "empty.pdf", contentType: "application/pdf", size: 0 },
      { filename: "huge.pdf", contentType: "application/pdf", size: 6 * 1024 * 1024 },
      { filename: "hdr.pdf", contentType: "application/pdf;\r\nX-Bad: 1", size: 100 },
    ];
    for (const c of policyCases) {
      expect(validateAttachmentPolicy(c)).toEqual(webValidateAttachmentPolicy(c));
    }

    // Active-content magic-byte sniffing parity
    const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    const htmlBytes = new TextEncoder().encode("  <!DOCTYPE html><script>alert(1)</script>");
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n");
    expect(hasDisallowedActiveContentSignature(exeBytes)).toBe(true);
    expect(webHasDisallowedActiveContentSignature(exeBytes)).toBe(true);
    expect(hasDisallowedActiveContentSignature(htmlBytes)).toBe(true);
    expect(webHasDisallowedActiveContentSignature(htmlBytes)).toBe(true);
    expect(hasDisallowedActiveContentSignature(pdfBytes)).toBe(false);
    expect(webHasDisallowedActiveContentSignature(pdfBytes)).toBe(false);

    // Content-Disposition BiDi/CRLF sanitization & hardened headers parity
    const trickyName = 'a"\u202e\r\n;../report.pdf';
    expect(buildAttachmentContentDisposition(trickyName)).toBe(
      webBuildAttachmentContentDisposition(trickyName)
    );
    expect(buildAttachmentContentDisposition(trickyName)).not.toMatch(/[\r\n\u202e]/);
    const hdrs = buildHardenedAttachmentDownloadHeaders({
      filename: "x.html",
      contentType: "text/html",
      contentLength: 42,
    });
    expect(hdrs["Content-Type"]).toBe("application/octet-stream");
    expect(hdrs["Content-Security-Policy"]).toBe("default-src 'none'; sandbox");
    expect(hdrs["X-Content-Type-Options"]).toBe("nosniff");
    expect(hdrs["X-Frame-Options"]).toBe("DENY");
    expect(hdrs["Cache-Control"]).toBe("private, no-store");
    expect(hdrs).toEqual(
      webBuildHardenedAttachmentDownloadHeaders({
        filename: "x.html",
        contentType: "text/html",
        contentLength: 42,
      })
    );

    // Download path validator rejects external & traversal paths
    expect(toSafeAttachmentDownloadPath("/api/attachments/msg_123/0")).toBe(
      "/api/attachments/msg_123/0"
    );
    expect(toSafeAttachmentDownloadPath("https://evil.com/api/attachments/m/0")).toBeNull();
    expect(toSafeAttachmentDownloadPath("//evil.com/api/attachments/m/0")).toBeNull();
    expect(toSafeAttachmentDownloadPath("/api/attachments/msg_123/-1")).toBeNull();

    // Cross-runtime sent_receipt parity WITH storageId
    const receiptPayload = {
      userId: "clerk_owner",
      mailboxId: "mb_1",
      providerMessageId: "resend_att_1",
      to: ["dest@workspace.test"],
      cc: [],
      subject: "With attachment",
      bodyText: "See attached",
      attachments: [
        { filename: "doc.pdf", contentType: "application/pdf", size: 2048, storageId: "st_fresh_1" },
      ],
    };
    const webReceipt = await webSignSentDeliveryReceipt({
      secret: receiptSecret,
      payload: receiptPayload,
      nowMs: fixedNow,
    });
    expect(
      (
        await verifySentDeliveryReceipt({
          secret: receiptSecret,
          receipt: webReceipt,
          payload: receiptPayload,
          nowMs: fixedNow,
        })
      ).ok
    ).toBe(true);
    // Tampering storageId MUST invalidate receipt!
    expect(
      (
        await verifySentDeliveryReceipt({
          secret: receiptSecret,
          receipt: webReceipt,
          payload: {
            ...receiptPayload,
            attachments: [{ ...receiptPayload.attachments[0], storageId: "st_other" }],
          },
          nowMs: fixedNow,
        })
      ).ok
    ).toBe(false);

    // 2. Upload, registerPendingAttachment anti-hijack & stale-blob protection, claim expiry bump, recordSentMessage, and download authZ
    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_1",
            name: "workspace.test",
            ownerId: "clerk_owner",
            status: "active",
            ...VERIFIED_DKIM_FIELDS,
            config: { spamThreshold: 0.7, largeFileStrategy: "store", maxAttachmentSize: 50 * 1024 * 1024 },
          },
          {
            _id: "dom_2",
            name: "victim.test",
            ownerId: "clerk_victim",
            status: "active",
            ...VERIFIED_DKIM_FIELDS,
            config: { spamThreshold: 0.7, largeFileStrategy: "store", maxAttachmentSize: 2 * 1024 * 1024 },
          },
        ],
        mailboxes: [
          { _id: "mb_1", domainId: "dom_1", name: "hello", type: "personal" },
          { _id: "mb_alias", domainId: "dom_1", name: "sales", type: "alias", forwardTo: ["hello@workspace.test"] },
          { _id: "mb_victim", domainId: "dom_2", name: "ceo", type: "personal" },
        ],
        users: [{ _id: "u_ro", clerkId: "clerk_ro", email: "ro@workspace.test", name: "RO" }],
        mailboxAccess: [{ _id: "ma_ro", userId: "u_ro", mailboxId: "mb_1", role: "readonly" }],
        messages: [],
        storedAttachments: [
          {
            _id: "sa_victim_existing",
            domainId: "dom_2",
            mailboxId: "mb_victim",
            storageId: "st_victim_blob",
            uploadedByClerkId: "clerk_victim",
            direction: "outbound",
            filename: "secret.pdf",
            contentType: "application/pdf",
            size: 1000,
            status: "attached",
            createdAt: fixedNow - 1000,
          },
        ],
        deliveryEvents: [],
        suppressions: [],
        domainDailyStats: [],
        mailboxDailyStats: [],
        mailboxCounters: [],
      },
      { subject: "clerk_owner" },
      {
        st_victim_blob: { size: 1000, contentType: "application/pdf", _creationTime: fixedNow - 1000 },
        st_legacy_stale: { size: 1000, contentType: "application/pdf", _creationTime: fixedNow - 3 * 60 * 60 * 1000 },
        st_fresh_bad_exe: { size: 512, contentType: "application/octet-stream", _creationTime: fixedNow - 5000 },
        st_fresh_oversize: { size: 6 * 1024 * 1024, contentType: "application/pdf", _creationTime: fixedNow - 5000 },
        st_fresh_1: { size: 2048, contentType: "application/pdf", _creationTime: fixedNow - 5000 },
        st_fresh_delete: { size: 512, contentType: "text/plain", _creationTime: fixedNow - 5000 },
      }
    );

    // Alias mailbox cannot generate upload URL; active personal mailbox gets clamped 5 MB max (despite 50 MB domain config)
    await expect(
      generateAttachmentUploadUrlHandler(ctx, { mailboxId: "mb_alias" })
    ).rejects.toThrow("Alias mailboxes cannot upload attachments");
    const uploadMeta = await generateAttachmentUploadUrlHandler(ctx, { mailboxId: "mb_1" });
    expect(uploadMeta.maxSingleBytes).toBe(5 * 1024 * 1024);

    // Anti-hijack: attempting to register an already-registered storageId with invalid filename MUST NOT delete victim blob!
    await expect(
      registerPendingAttachmentHandler(
        ctx,
        { mailboxId: "mb_1", storageId: "st_victim_blob", filename: "evil.exe", contentType: "application/octet-stream" },
        fixedNow
      )
    ).rejects.toThrow("already registered");
    expect(ctx.storageBlobs.has("st_victim_blob")).toBe(true);

    // Anti-delete-oracle: stale blob outside 1h registration window MUST be rejected WITHOUT deleting!
    await expect(
      registerPendingAttachmentHandler(
        ctx,
        { mailboxId: "mb_1", storageId: "st_legacy_stale", filename: "ok.pdf", contentType: "application/pdf" },
        fixedNow
      )
    ).rejects.toThrow("Upload session expired");
    expect(ctx.storageBlobs.has("st_legacy_stale")).toBe(true);

    // Fresh disallowed/oversized upload IS rejected AND immediately deleted from storage
    await expect(
      registerPendingAttachmentHandler(
        ctx,
        { mailboxId: "mb_1", storageId: "st_fresh_bad_exe", filename: "malware.exe", contentType: "application/octet-stream" },
        fixedNow
      )
    ).rejects.toThrow(".exe is not allowed");
    expect(ctx.storageBlobs.has("st_fresh_bad_exe")).toBe(false);

    await expect(
      registerPendingAttachmentHandler(
        ctx,
        { mailboxId: "mb_1", storageId: "st_fresh_oversize", filename: "big.pdf", contentType: "application/pdf" },
        fixedNow
      )
    ).rejects.toThrow("5 MB per-file limit");
    expect(ctx.storageBlobs.has("st_fresh_oversize")).toBe(false);

    // Valid fresh upload registers cleanly and can be claimed (with +30m expiry bump), sent, and downloaded
    const regOk = await registerPendingAttachmentHandler(
      ctx,
      { mailboxId: "mb_1", storageId: "st_fresh_1", filename: "doc.pdf", contentType: "application/pdf" },
      fixedNow
    );
    expect(regOk).toEqual({
      storageId: "st_fresh_1",
      filename: "doc.pdf",
      contentType: "application/pdf",
      size: 2048,
    });

    // Claiming pending attachment bumps expiresAt by +30 min; wrong user returns null uniformly
    expect(
      await claimPendingAttachmentForSendHandler(
        ctx,
        { clerkId: "clerk_victim", mailboxId: "mb_1", storageId: "st_fresh_1" },
        fixedNow + 1000
      )
    ).toBeNull();
    const nearExpiry = fixedNow + 2 * 60 * 60 * 1000 - 60_000;
    const claimed = await claimPendingAttachmentForSendHandler(
      ctx,
      { clerkId: "clerk_owner", mailboxId: "mb_1", storageId: "st_fresh_1" },
      nearExpiry
    );
    expect(claimed?.filename).toBe("doc.pdf");
    const pendingRow = ctx.tables
      .get("storedAttachments")
      .find((r) => r.storageId === "st_fresh_1");
    expect(pendingRow.expiresAt).toBeGreaterThanOrEqual(nearExpiry + 30 * 60 * 1000);

    // deletePendingAttachment removes user's own pending upload & blob
    await registerPendingAttachmentHandler(
      ctx,
      { mailboxId: "mb_1", storageId: "st_fresh_delete", filename: "tmp.txt", contentType: "text/plain" },
      fixedNow
    );
    await deletePendingAttachmentHandler(ctx, { storageId: "st_fresh_delete" });
    expect(ctx.storageBlobs.has("st_fresh_delete")).toBe(false);

    // recordSentMessage binds st_fresh_1 -> status: "attached"; idempotent retry succeeds AFTER attached!
    const sentRes = await recordSentMessageHandler(
      ctx,
      {
        mailboxId: "mb_1",
        to: ["dest@workspace.test"],
        subject: "With attachment",
        bodyText: "See attached",
        providerMessageId: "resend_att_1",
        deliveryReceipt: webReceipt,
        attachments: [
          { filename: "doc.pdf", contentType: "application/pdf", size: 2048, storageId: "st_fresh_1" },
        ],
      },
      { receiptSecret, nowMs: fixedNow }
    );
    expect(sentRes.deduplicated).toBe(false);
    expect(pendingRow.status).toBe("attached");
    expect(pendingRow.messageId).toBe(sentRes.messageId);
    // Retry with same receipt succeeds via idempotency check (does NOT fail because status is already "attached")
    const retryRes = await recordSentMessageHandler(
      ctx,
      {
        mailboxId: "mb_1",
        to: ["dest@workspace.test"],
        subject: "With attachment",
        bodyText: "See attached",
        providerMessageId: "resend_att_1",
        deliveryReceipt: webReceipt,
        attachments: [
          { filename: "doc.pdf", contentType: "application/pdf", size: 2048, storageId: "st_fresh_1" },
        ],
      },
      { receiptSecret, nowMs: fixedNow }
    );
    expect(retryRes.deduplicated).toBe(true);

    // Already-attached blob can no longer be claimed for a second send
    expect(
      await claimPendingAttachmentForSendHandler(
        ctx,
        { clerkId: "clerk_owner", mailboxId: "mb_1", storageId: "st_fresh_1" },
        fixedNow + 5000
      )
    ).toBeNull();

    // Auth-scoped download authorization: owner & readonly member allowed; cross-tenant victim & bad index -> null
    expect(
      await authorizeMessageAttachmentDownloadHandler(ctx, {
        clerkId: "clerk_owner",
        messageId: sentRes.messageId,
        index: 0,
      })
    ).toMatchObject({ storageId: "st_fresh_1", filename: "doc.pdf" });
    expect(
      await authorizeMessageAttachmentDownloadHandler(ctx, {
        clerkId: "clerk_ro",
        messageId: sentRes.messageId,
        index: 0,
      })
    ).toMatchObject({ storageId: "st_fresh_1", filename: "doc.pdf" });
    expect(
      await authorizeMessageAttachmentDownloadHandler(ctx, {
        clerkId: "clerk_victim",
        messageId: sentRes.messageId,
        index: 0,
      })
    ).toBeNull();
    expect(
      await authorizeMessageAttachmentDownloadHandler(ctx, {
        clerkId: "clerk_owner",
        messageId: sentRes.messageId,
        index: 9,
      })
    ).toBeNull();

    // 3. Inbound attachment SSRF guard, inline-body hydration, per-mailbox isolated blobs, and retry pre-filtering
    expect(isSafeAttachmentFetchUrl("https://cdn.resend.app/emails/1/att/2?sig=abc")).toBe(true);
    expect(isSafeAttachmentFetchUrl("http://cdn.resend.app/file.pdf")).toBe(false);
    expect(isSafeAttachmentFetchUrl("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeAttachmentFetchUrl("https://localhost/secret")).toBe(false);
    expect(isSafeAttachmentFetchUrl("https://metadata.goog/computeMetadata")).toBe(false);
    expect(isSafeAttachmentFetchUrl("https://user:pass@cdn.resend.app/file.pdf")).toBe(false);
    expect(isSafeAttachmentFetchUrl("https://cdn.resend.app:8443/file.pdf")).toBe(false);

    let storeSeq = 0;
    const storedCalls = [];
    const authHeadersSentToDownload = [];
    const inboundFetch = async (url, init) => {
      if (String(url).includes("/attachments")) {
        return new Response(
          JSON.stringify({
            object: "list",
            data: [
              {
                id: "att_ok",
                filename: "invoice.pdf",
                content_type: "application/pdf",
                size: 16,
                download_url: "https://cdn.resend.app/dl/invoice.pdf?sig=1",
              },
              {
                id: "att_evil",
                filename: "dropper.exe",
                content_type: "application/octet-stream",
                size: 100,
                download_url: "https://cdn.resend.app/dl/dropper.exe",
              },
              {
                id: "att_ssrf",
                filename: "meta.txt",
                content_type: "text/plain",
                size: 100,
                download_url: "https://169.254.169.254/latest/meta-data",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      authHeadersSentToDownload.push(init?.headers?.Authorization ?? null);
      return new Response(new Uint8Array(pdfBytes), {
        status: 200,
        headers: { "content-type": "application/pdf" },
      });
    };

    const inboundRes = await processResendInboundEvent(
      {
        svixId: "svix_in_att_1",
        eventType: "email.received",
        payload: {
          type: "email.received",
          data: {
            email_id: "em_in_att_1",
            from: "billing@partner.test",
            to: ["hello@workspace.test", "ceo@victim.test"],
            subject: "Multi-tenant invoice",
            // Inline body present — attachments MUST STILL be hydrated!
            text: "Attached invoice.",
            attachments: [{ filename: "invoice.pdf", content_type: "application/pdf" }],
          },
        },
      },
      {
        resendApiKey: "re_test_key",
        fetchImpl: inboundFetch,
        nowMs: fixedNow,
        resolveTargets: (recipients, providerMessageId) =>
          resolveInboundTargetsHandler(ctx, { recipients, providerMessageId }),
        storeAttachmentBlob: async (_chunks, contentType) => {
          const sid = `st_in_${++storeSeq}`;
          ctx.storageBlobs.set(sid, { _id: sid, size: pdfBytes.byteLength, contentType, _creationTime: fixedNow });
          storedCalls.push(sid);
          return sid;
        },
        registerInboundPendingBlob: async (args) => {
          await ctx.db.insert("storedAttachments", {
            ...args,
            direction: "inbound",
            status: "pending",
            createdAt: fixedNow,
            expiresAt: fixedNow + 2 * 60 * 60 * 1000,
          });
        },
        createMessage: (args) => createInboundMessageHandler(ctx, args, fixedNow),
      }
    );
    expect(inboundRes.status).toBe(200);
    expect((await inboundRes.json()).ingested).toBe(2);
    // Isolated storageId per target mailbox (never shared across tenants/mailboxes!)
    expect(storedCalls).toEqual(["st_in_1", "st_in_2"]);
    // NEVER sent RESEND_API_KEY Authorization header to presigned download_url
    expect(authHeadersSentToDownload).toEqual([null]);
    const inMsgs = ctx.tables
      .get("messages")
      .filter((m) => m.providerMessageId === "resend:em_in_att_1");
    expect(inMsgs).toHaveLength(2);
    expect(inMsgs[0].attachments[0].storageId).not.toBe(
      inMsgs[1].attachments[0].storageId
    );
    expect(inMsgs[0].attachments[1].skippedReason).toBe("disallowed_type");
    expect(inMsgs[0].attachments[2].skippedReason).toBe("download_failed");

    // Pre-filtered retry: resolveInboundTargetsHandler returns [] -> 0 Resend calls and 0 storage writes!
    let retryFetchCalls = 0;
    const retryInbound = await processResendInboundEvent(
      {
        svixId: "svix_in_att_1",
        eventType: "email.received",
        payload: {
          type: "email.received",
          data: {
            email_id: "em_in_att_1",
            from: "billing@partner.test",
            to: ["hello@workspace.test", "ceo@victim.test"],
            subject: "Multi-tenant invoice",
            text: "Attached invoice.",
          },
        },
      },
      {
        resendApiKey: "re_test_key",
        fetchImpl: async () => {
          retryFetchCalls++;
          throw new Error("Should not call Resend on already-ingested retry");
        },
        resolveTargets: (recipients, providerMessageId) =>
          resolveInboundTargetsHandler(ctx, { recipients, providerMessageId }),
        createMessage: (args) => createInboundMessageHandler(ctx, args, fixedNow),
      }
    );
    expect(retryInbound.status).toBe(200);
    expect(retryFetchCalls).toBe(0);

    // 4. Bounded cleanup: purgeMailboxDataBatch (deleteMessages: false keeps attached, deletes pending)
    //    + purgeExpiredPendingAttachmentsBatch + pruneOldDeliveryEventsBatch
    const cleanupCtx = createFakeCtx(
      {
        domains: [{ _id: "dom_c", name: "c.test", ownerId: "o", status: "active" }],
        mailboxes: [{ _id: "mb_c", domainId: "dom_c", name: "a", type: "personal" }],
        messages: [],
        outboundQueue: [],
        mailboxDailyStats: [],
        mailboxCounters: [],
        mailboxInvitations: [],
        mailboxAccess: [],
        storedAttachments: [
          {
            _id: "sa_p1",
            domainId: "dom_c",
            mailboxId: "mb_c",
            storageId: "st_p1",
            direction: "outbound",
            filename: "p.pdf",
            contentType: "application/pdf",
            size: 10,
            status: "pending",
            createdAt: fixedNow - 10_000,
            expiresAt: fixedNow - 1000,
          },
          {
            _id: "sa_a1",
            domainId: "dom_c",
            mailboxId: "mb_c",
            messageId: "msg_keep",
            storageId: "st_a1",
            direction: "outbound",
            filename: "a.pdf",
            contentType: "application/pdf",
            size: 10,
            status: "attached",
            createdAt: fixedNow - 10_000,
          },
        ],
        suppressions: [
          { _id: "sup_1", domainId: "dom_c", email: "x@y.test", reason: "hard_bounce", createdAt: 1, updatedAt: 1 },
        ],
        deliveryEvents: [
          {
            _id: "de_old_unapplied",
            domainId: "dom_c",
            providerMessageId: "sent:1",
            svixId: "sv_1",
            eventType: "bounced",
            occurredAt: fixedNow - 48 * 3600_000,
            applied: false,
            createdAt: fixedNow - 48 * 3600_000,
          },
          {
            _id: "de_old_applied",
            domainId: "dom_c",
            providerMessageId: "sent:2",
            svixId: "sv_2",
            eventType: "delivered",
            occurredAt: fixedNow - 40 * 86_400_000,
            applied: true,
            createdAt: fixedNow - 40 * 86_400_000,
          },
          {
            _id: "de_recent_applied",
            domainId: "dom_c",
            providerMessageId: "sent:3",
            svixId: "sv_3",
            eventType: "delivered",
            occurredAt: fixedNow - 1000,
            applied: true,
            createdAt: fixedNow - 1000,
          },
        ],
      },
      null,
      {
        st_p1: { size: 10, contentType: "application/pdf" },
        st_a1: { size: 10, contentType: "application/pdf" },
      }
    );

    // deleteMessages: false drains pending storage blob while preserving attached blob
    const mbStep = await purgeMailboxDataBatch(
      cleanupCtx,
      { mailboxId: "mb_c", deleteMessages: false },
      "cleanup:purgeMailboxData"
    );
    expect(mbStep.stage).toBe("storedAttachments_pending");
    expect(cleanupCtx.storageBlobs.has("st_p1")).toBe(false);
    expect(cleanupCtx.storageBlobs.has("st_a1")).toBe(true);

    // Hourly cron: pruneOldDeliveryEventsBatch deletes >24h unapplied then >30d applied while keeping recent
    const prune1 = await pruneOldDeliveryEventsBatch(
      cleanupCtx,
      { depth: 0 },
      "cleanup:pruneOldDeliveryEvents",
      fixedNow
    );
    expect(prune1).toMatchObject({ stage: "unapplied", deleted: 1 });
    const prune2 = await pruneOldDeliveryEventsBatch(
      cleanupCtx,
      { depth: 1 },
      "cleanup:pruneOldDeliveryEvents",
      fixedNow
    );
    expect(prune2).toMatchObject({ stage: "applied", deleted: 1 });
    expect(cleanupCtx.tables.get("deliveryEvents").map((e) => e._id)).toEqual([
      "de_recent_applied",
    ]);

    // Hourly cron: purgeExpiredPendingAttachmentsBatch deletes expired pending blobs in bounded batches (<= 20)
    const cronCtx = createFakeCtx(
      {
        storedAttachments: Array.from({ length: STORAGE_DELETE_BATCH_SIZE + 3 }, (_, i) => ({
          _id: `exp_${i}`,
          domainId: "dom_c",
          mailboxId: "mb_c",
          storageId: `st_exp_${i}`,
          direction: "outbound",
          filename: `f${i}.pdf`,
          contentType: "application/pdf",
          size: 10,
          status: "pending",
          createdAt: fixedNow - 10_000,
          expiresAt: fixedNow - 500,
        })),
      },
      null,
      Object.fromEntries(
        Array.from({ length: STORAGE_DELETE_BATCH_SIZE + 3 }, (_, i) => [
          `st_exp_${i}`,
          { size: 10, contentType: "application/pdf" },
        ])
      )
    );
    const cronStep1 = await purgeExpiredPendingAttachmentsBatch(
      cronCtx,
      { depth: 0 },
      "cleanup:purgeExpiredPendingAttachments",
      fixedNow
    );
    expect(cronStep1).toEqual({ done: false, deleted: STORAGE_DELETE_BATCH_SIZE });
    expect(cronCtx.scheduled).toHaveLength(1);
    const cronStep2 = await purgeExpiredPendingAttachmentsBatch(
      cronCtx,
      { depth: 1 },
      "cleanup:purgeExpiredPendingAttachments",
      fixedNow
    );
    expect(cronStep2).toEqual({ done: true, deleted: 3 });
    expect(cronCtx.storageBlobs.size).toBe(0);
  });

  test("Per-domain 2048-bit RSA DKIM keygen, HKDF+AES-256-GCM AAD encryption/rollover, RFC 6376 signing & verification, and strict TXT parsing", () => {
    // 1. Real 2048-bit RSA keypair + unique CSPRNG selectors <= 21 chars (220-char domain FQDN <= 253)
    const now = Date.UTC(2026, 11, 14, 12, 0, 0);
    const pair1 = generateDkimKeyPair(now);
    const pair2 = generateDkimKeyPair(now);
    expect(pair1.selector).toMatch(/^hm202612[0-9a-f]{8}$/);
    expect(pair1.selector.length).toBe(16);
    expect(pair1.selector).not.toBe(pair2.selector);
    expect(generateDkimSelector(now)).not.toBe(generateDkimSelector(now));

    const maxLenDomain = `${"a".repeat(55)}.${"b".repeat(55)}.${"c".repeat(55)}.${"d".repeat(48)}.com`;
    expect(maxLenDomain.length).toBe(220);
    expect(isValidPublicDomainName(maxLenDomain)).toBe(true);
    expect(isValidDkimFqdn(pair1.selector, maxLenDomain)).toBe(true);

    const pubObj = crypto.createPublicKey({
      key: Buffer.from(pair1.publicKeyBase64, "base64"),
      format: "der",
      type: "spki",
    });
    expect(pubObj.asymmetricKeyType).toBe("rsa");
    expect(pubObj.asymmetricKeyDetails?.modulusLength).toBe(2048);
    expect(isValidDkimPublicKey(pair1.publicKeyBase64)).toBe(true);
    expect(isValidDkimPublicKey("pending")).toBe(false);
    expect(isValidDkimPublicKey("")).toBe(false);

    // Weak 1024-bit RSA key and malformed ASN.1 DER SPKI payloads must be rejected
    const weak1024 = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 1024,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");
    expect(isValidDkimPublicKey(weak1024)).toBe(false);

    // Crafted SPKI with exponent e=1 (02 02 00 01) or trailing garbage after OID MUST fail
    const validDer = Buffer.from(pair1.publicKeyBase64, "base64");
    const forgedE1 = Buffer.from(validDer);
    // Replace final 5 bytes (02 03 01 00 01 = e=65537) with 02 03 00 00 01 (non-minimal e=1)
    const expOffset = forgedE1.lastIndexOf(Buffer.from([0x02, 0x03, 0x01, 0x00, 0x01]));
    expect(expOffset).toBeGreaterThan(200);
    forgedE1[expOffset + 2] = 0x00;
    forgedE1[expOffset + 3] = 0x00;
    forgedE1[expOffset + 4] = 0x01;
    expect(isValidDkimPublicKey(forgedE1.toString("base64"))).toBe(false);
    expect(
      isValidDkimPublicKey(
        Buffer.concat([validDer, Buffer.from([0x00])]).toString("base64")
      )
    ).toBe(false);

    // 2. Master key parsing (hex strictly before base64, .trim(), 44-60 char weak hex rejected) + AES-256-GCM envelope + AAD tamper + rollover
    const keyHexA = Buffer.alloc(32, 0x1a).toString("hex");
    const keyHexB = Buffer.alloc(32, 0x2b).toString("hex");
    const keyB64 = Buffer.alloc(32, 0x3c).toString("base64");
    expect(parseMasterEncryptionKey(`  ${keyHexA}\n`)?.length).toBe(32);
    expect(parseMasterEncryptionKey(keyB64)?.length).toBe(32);
    expect(parseMasterEncryptionKey("short-weak-key")).toBeNull();
    expect(parseMasterEncryptionKey("a".repeat(48))).toBeNull(); // 192-bit hex MUST NOT fall through to base64!
    expect(parseMasterEncryptionKey("f".repeat(44))).toBeNull();
    expect(parseMasterEncryptionKey("   ")).toBeNull();
    expect(() => resolveDkimEncryptionKeys({})).toThrow("DKIM_ENCRYPTION_KEY");
    // Empty/whitespace DKIM_ENCRYPTION_KEY_PREVIOUS is ignored cleanly
    const resolvedOnlyPrimary = resolveDkimEncryptionKeys({
      DKIM_ENCRYPTION_KEY: `${keyHexA}\n`,
      DKIM_ENCRYPTION_KEY_PREVIOUS: "   \n",
    });
    expect(resolvedOnlyPrimary.previous).toBeUndefined();

    const aad1 = buildDkimKeyAad("dom_1", pair1.selector);
    const aad2 = buildDkimKeyAad("dom_2", pair1.selector);
    const encrypted1 = encryptDkimPrivateKey(
      pair1.privateKeyPem,
      aad1,
      resolvedOnlyPrimary.primary
    );
    const encrypted1Again = encryptDkimPrivateKey(
      pair1.privateKeyPem,
      aad1,
      resolvedOnlyPrimary.primary
    );
    // Fresh salt + IV produces distinct ciphertexts
    expect(encrypted1).not.toBe(encrypted1Again);
    expect(encrypted1).not.toContain("PRIVATE KEY");
    expect(encrypted1.split(":").length).toBe(5);
    expect(decryptDkimPrivateKey(encrypted1, aad1, resolvedOnlyPrimary)).toBe(
      pair1.privateKeyPem
    );

    // Cross-domain AAD transplant, truncated tag, and wrong master key MUST fail even when PREVIOUS key is configured
    const rolloverKeys = resolveDkimEncryptionKeys({
      DKIM_ENCRYPTION_KEY: keyHexB,
      DKIM_ENCRYPTION_KEY_PREVIOUS: keyHexA,
    });
    expect(decryptDkimPrivateKey(encrypted1, aad1, rolloverKeys)).toBe(
      pair1.privateKeyPem
    );
    expect(() => decryptDkimPrivateKey(encrypted1, aad2, rolloverKeys)).toThrow(
      "Failed to decrypt"
    );
    const parts = encrypted1.split(":");
    parts[3] = Buffer.alloc(8, 0xaa).toString("base64"); // truncated 8-byte tag
    expect(() => decryptDkimPrivateKey(parts.join(":"), aad1, rolloverKeys)).toThrow(
      "Invalid encrypted DKIM key parameters"
    );
    // Non-canonical base64 chars in envelope MUST be rejected
    const badB64Parts = encrypted1.split(":");
    badB64Parts[1] = `${badB64Parts[1]}!!!`;
    expect(() => decryptDkimPrivateKey(badB64Parts.join(":"), aad1, rolloverKeys)).toThrow(
      "Invalid encrypted DKIM key"
    );
    const wrongKeys = resolveDkimEncryptionKeys({
      DKIM_ENCRYPTION_KEY: Buffer.alloc(32, 0x99).toString("hex"),
    });
    expect(() => decryptDkimPrivateKey(encrypted1, aad1, wrongKeys)).toThrow(
      "Failed to decrypt"
    );

    // 3. RFC 6376 relaxed canonicalization, empty-body bh=, quoted-string From alignment, oversigning, and RSA-SHA256 sign/verify
    expect(canonicalizeBodyRelaxed("")).toBe("");
    expect(canonicalizeBodyRelaxed("\r\n\r\n")).toBe("");
    const emptyBodyHash = crypto
      .createHash("sha256")
      .update(canonicalizeBodyRelaxed(""), "utf8")
      .digest("base64");
    expect(emptyBodyHash).toBe("47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=");
    expect(canonicalizeBodyRelaxed("Hello   world \t \nLine 2  \r\n\r\n")).toBe(
      "Hello world\r\nLine 2\r\n"
    );
    expect(
      canonicalizeHeaderRelaxed("  Subject ", "Hello\r\n \t  World  ")
    ).toBe("subject:Hello World");

    // Quoted display-name spoofing, multi-address headers, and malformed angle brackets MUST NOT fool From extraction
    expect(
      extractFromHeaderDomain('"user@acme.com" <spoof@evil.com>')
    ).toBe("evil.com");
    expect(extractFromHeaderDomain('Support <support@sub.acme.com>')).toBe(
      "sub.acme.com"
    );
    expect(extractFromHeaderDomain("attacker@evil.com, <ok@acme.com>")).toBeNull();
    expect(extractFromHeaderDomain("<a@acme.com> <b@evil.com>")).toBeNull();
    expect(extractFromHeaderDomain("<user@evil.com(c).acme.com>")).toBeNull();
    expect(extractFromHeaderDomain("Support\r\n <support@acme.com>")).toBe("acme.com");

    const headers = {
      From: 'Acme Support <support@acme.com>',
      To: "customer@example.org",
      Subject: "Invoice   #42\r\n \t Ready",
      Date: "Mon, 14 Dec 2026 09:30:00 +0000",
      "Message-ID": "<msg-42@acme.com>",
    };
    const body = "Hello   customer \t\nYour invoice is ready.\n\n";
    const sigHeader = signDkimHeader({
      privateKeyPem: pair1.privateKeyPem,
      domain: "acme.com",
      selector: pair1.selector,
      headers,
      body,
      timestampSec: 1797240600,
    });
    expect(sigHeader).toContain(`d=acme.com; s=${pair1.selector};`);
    expect(sigHeader).toContain("a=rsa-sha256; c=relaxed/relaxed;");
    // Singleton oversigning includes critical headers cleanly
    expect(sigHeader).toContain("h=from:");
    expect(sigHeader).not.toContain("h=dkim-signature");

    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: sigHeader,
        headers,
        body,
      })
    ).toEqual({ valid: true });

    // Empty body round-trip verifies with canonical empty SHA-256 bh=
    const emptySig = signDkimHeader({
      privateKeyPem: pair1.privateKeyPem,
      domain: "acme.com",
      selector: pair1.selector,
      headers,
      body: "",
      timestampSec: 1797240600,
    });
    expect(emptySig).toContain("bh=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=;");
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: emptySig,
        headers,
        body: "",
      })
    ).toEqual({ valid: true });

    // Tampered body, tampered header, wrong public key, misaligned From, and CRLF header injection MUST fail
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: sigHeader,
        headers,
        body: `${body}tampered`,
      }).valid
    ).toBe(false);
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: sigHeader,
        headers: { ...headers, Subject: "Tampered Subject" },
        body,
      }).valid
    ).toBe(false);
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair2.publicKeyBase64,
        dkimSignatureHeader: sigHeader,
        headers,
        body,
      }).valid
    ).toBe(false);
    expect(() =>
      signDkimHeader({
        privateKeyPem: pair1.privateKeyPem,
        domain: "acme.com",
        selector: pair1.selector,
        headers: { ...headers, From: '"ok@acme.com" <spoof@evil.com>' },
        body,
      })
    ).toThrow("does not align");
    expect(() =>
      signDkimHeader({
        privateKeyPem: pair1.privateKeyPem,
        domain: "acme.com",
        selector: pair1.selector,
        headers: { ...headers, Subject: "Bad\r\nBcc: evil@attacker.com" },
        body,
      })
    ).toThrow("Header injection");

    // 4. Strict RFC 6376 DKIM TXT parsing & lookup matching
    const fullTxt = formatDkimTxtValue(pair1.publicKeyBase64);
    expect(splitDnsTxtChunks(fullTxt, 255).length).toBe(2);
    expect(formatZoneFileTxtValue(fullTxt, 255)).toContain('" "');
    // Omitted k= defaults to rsa; internal whitespace inside p= is stripped per RFC 6376
    const omittedKWithFws = `v=DKIM1; p=${pair1.publicKeyBase64.slice(0, 60)} ${pair1.publicKeyBase64.slice(60)};`;
    expect(parseDkimTxtRecord(omittedKWithFws).ok).toBe(true);
    expect(
      evaluateDkimTxtLookup([[omittedKWithFws]], pair1.publicKeyBase64).matched
    ).toBe(true);
    // Rejects duplicate tags, uppercase RFC 6376 tags, non-ASCII whitespace in p=, multiple TXT records, revoked p=, non-rsa k=, non-sha256 h=, non-email s=
    expect(parseDkimTxtRecord(`v=DKIM1; k=rsa; p=${pair1.publicKeyBase64}; p=`).ok).toBe(false);
    expect(parseDkimTxtRecord(`V=DKIM1; K=RSA; P=${pair1.publicKeyBase64}`).ok).toBe(false);
    expect(parseDkimTxtRecord(`v=DKIM1; k=RSA; p=${pair1.publicKeyBase64}`).ok).toBe(false);
    expect(
      parseDkimTxtRecord(
        `v=DKIM1; k=rsa; p=${pair1.publicKeyBase64.slice(0, 40)}\u00a0${pair1.publicKeyBase64.slice(40)}`
      ).ok
    ).toBe(false);
    expect(parseDkimTxtRecord(`v=DKIM1; k=ed25519; p=${pair1.publicKeyBase64}`).ok).toBe(false);
    expect(parseDkimTxtRecord(`v=DKIM1; k=rsa; h=sha1; p=${pair1.publicKeyBase64}`).ok).toBe(false);
    expect(parseDkimTxtRecord(`v=DKIM1; k=rsa; s=other; p=${pair1.publicKeyBase64}`).ok).toBe(false);
    expect(
      evaluateDkimTxtLookup([[fullTxt], [fullTxt]], pair1.publicKeyBase64).matched
    ).toBe(false);
    // verifyDkimSignature rejects empty interior tags and unsupported canonicalization
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: sigHeader.replace("c=relaxed/relaxed", "c=simple/simple"),
        headers,
        body,
      }).valid
    ).toBe(false);
    expect(
      verifyDkimSignature({
        publicKeyBase64: pair1.publicKeyBase64,
        dkimSignatureHeader: sigHeader.replace("a=rsa-sha256;", "a=rsa-sha256; ;"),
        headers,
        body,
      }).valid
    ).toBe(false);
    // sanitizeDnsText strictly enforces <= maxBytes UTF-8 length even with multi-byte chars + ellipsis
    const longUnicode = "🔒".repeat(120);
    const sanitized = sanitizeDnsText(longUnicode, 40);
    expect(Buffer.byteLength(sanitized, "utf8")).toBeLessThanOrEqual(40);
    expect(sanitized.endsWith("…")).toBe(true);
  });

  test("Keygen CAS, mid-keygen deletion orphan prevention, scheduled cron bounded 12-retry backoff, stale verifying recovery, rotation lifecycle & Stage 0 key purge", async () => {
    const t0 = 1_700_000_000_000;
    const masterKey = Buffer.alloc(32, 0x42);

    // 1. Domain creation schedules keygen and leaves dnsNextCheckAt undefined (never starves cron)
    const ctx = createFakeCtx(
      {
        domains: [],
        domainDkimKeys: [],
        mailboxes: [],
        messages: [],
        outboundQueue: [],
        storedAttachments: [],
        suppressions: [],
        deliveryEvents: [],
        activityLog: [],
        domainDailyStats: [],
        mailboxDailyStats: [],
        mailboxCounters: [],
        mailboxInvitations: [],
        mailboxAccess: [],
      },
      { subject: "clerk_alice" }
    );

    const domId = await createDomainHandler(
      ctx,
      { name: "fresh.example.org" },
      "internal.dkimActions.generateAndStoreDKIMKeys",
      t0
    );
    const initialDoc = await ctx.db.get(domId);
    expect(initialDoc.dkimStatus).toBe("generating");
    expect(initialDoc.dkimSelector).toBe("");
    expect(initialDoc.dkimPublicKey).toBe("");
    expect("dkimPrivateKey" in initialDoc).toBe(false);
    expect(initialDoc.dnsNextCheckAt).toBeUndefined();
    expect(ctx.scheduled.length).toBe(1);
    const genNonce = ctx.scheduled[0].args.nonce;

    // Generating domain (dnsNextCheckAt: undefined) MUST NOT appear in due cron query!
    const dueBeforeKeygen = await listDueVerificationDomainsHandler(ctx, {
      nowMs: t0 + 999_999_999,
    });
    expect(dueBeforeKeygen.duePendingIds).toEqual([]);

    // Store generated 2048-bit key with CAS nonce check
    const key1 = reuseTestDkimKeyPair(SHARED_TEST_RSA_KEYPAIR, t0);
    const enc1 = encryptDkimPrivateKey(
      key1.privateKeyPem,
      buildDkimKeyAad(domId, key1.selector),
      masterKey
    );
    expect(
      await storeGeneratedDkimKeyHandler(
        ctx,
        {
          domainId: domId,
          nonce: "wrong_nonce",
          selector: key1.selector,
          publicKey: key1.publicKeyBase64,
          encryptedPrivateKey: enc1,
        },
        t0 + 100
      )
    ).toEqual({ stored: false, reason: "stale_generation_nonce" });
    expect(
      await storeGeneratedDkimKeyHandler(
        ctx,
        {
          domainId: domId,
          nonce: genNonce,
          selector: key1.selector,
          publicKey: key1.publicKeyBase64,
          encryptedPrivateKey: enc1,
        },
        t0 + 200
      )
    ).toEqual({ stored: true });
    expect(ctx.tables.get("domainDkimKeys").length).toBe(1);

    // Public domain query strips dkimPrivateKey, dnsVerifyLockId, dkimGenerationNonce
    const safeOwned = await getOwnedDomainHandler(ctx, { id: domId });
    expect("dkimPrivateKey" in safeOwned).toBe(false);
    expect("dkimGenerationNonce" in safeOwned).toBe(false);
    expect("dnsVerifyLockId" in safeOwned).toBe(false);
    expect(safeOwned.dkimStatus).toBe("pending");
    expect(safeOwned.dnsNextCheckAt).toBeGreaterThan(t0);

    // 2. Scheduled cron bounded 12-retry backoff -> terminal "failed" on attempt 12
    const enodata = () => {
      const e = new Error("ENODATA");
      e.code = "ENODATA";
      return Promise.reject(e);
    };
    const failingResolver = {
      resolveMx: async () => [],
      resolveTxt: enodata,
      resolveCname: enodata,
    };

    let simNow = (await ctx.db.get(domId)).dnsNextCheckAt;
    for (let attempt = 1; attempt <= MAX_SCHEDULED_DNS_RETRIES; attempt++) {
      const batch = await runScheduledVerificationBatchHandler({
        listDue: (a) => listDueVerificationDomainsHandler(ctx, a),
        recoverStale: (a) => recoverStaleVerifyingDomainHandler(ctx, a, simNow),
        claimVerification: (a) => claimDomainVerificationHandler(ctx, a, simNow),
        applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, simNow + 50),
        releaseLock: (a) => releaseVerificationLockHandler(ctx, a, simNow + 50),
        createResolver: () => ({ resolver: failingResolver, cleanup: () => {} }),
        nowMs: simNow,
      });
      expect(batch.checked).toBe(1);
      const after = await ctx.db.get(domId);
      expect(after.dnsVerificationAttempts).toBe(attempt);
      if (attempt < MAX_SCHEDULED_DNS_RETRIES) {
        expect(after.status).toBe("pending");
        expect(after.dnsVerificationState).toBe("pending");
        expect(after.dnsNextCheckAt).toBe(simNow + 50 + getNextDnsRetryDelayMs(attempt));
        simNow = after.dnsNextCheckAt;
      } else {
        expect(batch.failed).toBe(1);
        expect(after.status).toBe("failed");
        expect(after.dkimStatus).toBe("failed");
        expect(after.dnsVerificationState).toBe("failed");
        expect(after.dnsNextCheckAt).toBeUndefined();
      }
    }

    // Once terminal "failed", cron no longer picks it up
    const dueAfterExhausted = await listDueVerificationDomainsHandler(ctx, {
      nowMs: simNow + 999_999_999,
    });
    expect(dueAfterExhausted.duePendingIds).toEqual([]);

    // 3. On-demand re-check on "failed" domain stays "failed" when still missing, and recovers straight to "active"/"verified" when DNS passes
    const stillFailed = await verifyOwnedDomainActionHandler(domId, {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, simNow + 20_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, simNow + 20_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, simNow + 20_100),
      resolver: failingResolver,
    });
    expect(stillFailed.verified).toBe(false);
    expect(stillFailed.status).toBe("failed");
    expect(stillFailed.dnsVerificationState).toBe("failed");

    const passingResolver = {
      resolveMx: async () => [{ priority: 10, exchange: "mail.fresh.example.org." }],
      resolveTxt: async (host) => {
        if (host === "fresh.example.org") return [["v=spf1 include:_spf.resend.com ~all"]];
        if (host === `${key1.selector}._domainkey.fresh.example.org`) {
          return [[formatDkimTxtValue(key1.publicKeyBase64)]];
        }
        return enodata();
      },
      resolveCname: enodata,
    };
    const recoveredPass = await verifyOwnedDomainActionHandler(domId, {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, simNow + 40_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, simNow + 40_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, simNow + 40_100),
      resolver: passingResolver,
    });
    expect(recoveredPass.verified).toBe(true);
    expect(recoveredPass.status).toBe("active");
    expect(recoveredPass.dkimStatus).toBe("verified");
    expect(recoveredPass.dnsVerificationState).toBe("verified");

    // 4. Active verifying keeps send-readiness (zero outage), while SPF-failed active domain NEVER escalates to verified on transient error or stale recovery!
    const crashNow = simNow + 100_000;
    const claimedHealthy = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, ownerClerkId: "clerk_alice", mode: "manual" },
      crashNow
    );
    expect(claimedHealthy.claimed).toBe(true);
    const midVerifyHealthy = await ctx.db.get(domId);
    expect(midVerifyHealthy.dnsVerificationState).toBe("verifying");
    expect(midVerifyHealthy.dnsVerifyPreviousState).toBe("verified");
    expect(isDomainSendReady(midVerifyHealthy)).toBe(true); // zero mid-check outbound outage!

    // Stale "verifying" lease recovery restores active+verified -> "verified"
    await ctx.db.patch(domId, {
      dnsNextCheckAt: crashNow - 1000,
      dnsVerifyLockId: "crashed_lock",
    });
    const staleQuery = await listDueVerificationDomainsHandler(ctx, { nowMs: crashNow });
    expect(staleQuery.staleVerifyingIds).toEqual([domId]);
    const recRes = await recoverStaleVerifyingDomainHandler(ctx, { domainId: domId }, crashNow);
    expect(recRes).toEqual({ recovered: true, nextState: "verified" });
    expect((await ctx.db.get(domId)).dnsVerificationState).toBe("verified");
    expect((await ctx.db.get(domId)).dnsNextCheckAt).toBeUndefined();

    // Active SPF-only failed domain (`status: "active", dkimStatus: "verified", dnsVerificationState: "failed"`):
    // MUST stay non-send-ready during re-check AND stay "failed" (zero fail-open escalation!) on transient DNS error / release / crash recovery
    await ctx.db.patch(domId, {
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "failed",
      dnsVerifyPreviousState: undefined,
      lastManualVerifyAt: crashNow - 60_000,
    });
    const claimFailed = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, ownerClerkId: "clerk_alice", mode: "manual" },
      crashNow + 5_000
    );
    expect(claimFailed.claimed).toBe(true);
    const midVerifyFailed = await ctx.db.get(domId);
    expect(midVerifyFailed.dnsVerifyPreviousState).toBe("failed");
    expect(isDomainSendReady(midVerifyFailed)).toBe(false);
    // Transient DNS error restores "failed" (NOT "verified"!)
    const transientApplied = await applyDomainVerificationResultHandler(
      ctx,
      {
        domainId: domId,
        lockId: claimFailed.lockId,
        expectedSelector: claimFailed.dkimSelector,
        expectedPublicKey: claimFailed.dkimPublicKey,
        mode: "manual",
        verified: false,
        mxPassed: true,
        spfPassed: false,
        dkimPassed: true,
        hadTransientRequiredError: true,
        checks: [],
        errorSummary: "DNS timeout",
      },
      crashNow + 5_100
    );
    expect(transientApplied.dnsVerificationState).toBe("failed");
    expect(isDomainSendReady(await ctx.db.get(domId))).toBe(false);

    // Same for lock release after unexpected crash -> stays "failed"
    const claimFailed2 = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, ownerClerkId: "clerk_alice", mode: "manual" },
      crashNow + 20_000
    );
    await releaseVerificationLockHandler(
      ctx,
      { domainId: domId, lockId: claimFailed2.lockId, errorMessage: "Resolver crash" },
      crashNow + 20_100
    );
    expect((await ctx.db.get(domId)).dnsVerificationState).toBe("failed");

    // Restore domId back to verified for rotation tests below
    await ctx.db.patch(domId, {
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      dnsVerifyPreviousState: undefined,
    });

    // 5. Zero-downtime 2-step DKIM key rotation: stage -> verify DNS -> promote -> old retired; plus cancel & 30s cooldown
    const key2 = reuseTestDkimKeyPair(SHARED_TEST_RSA_KEYPAIR_2, crashNow + 50_000);
    const enc2 = encryptDkimPrivateKey(
      key2.privateKeyPem,
      buildDkimKeyAad(domId, key2.selector),
      masterKey
    );
    const staged = await storeStagedDkimKeyHandler(
      ctx,
      {
        domainId: domId,
        ownerClerkId: "clerk_alice",
        selector: key2.selector,
        publicKey: key2.publicKeyBase64,
        encryptedPrivateKey: enc2,
      },
      crashNow + 50_000
    );
    expect(staged.stored).toBe(true);
    // Active key remains active & verified during staging (zero downtime!)
    expect(isDomainSendReady(await ctx.db.get(domId))).toBe(true);
    expect((await ctx.db.get(domId)).dkimSelector).toBe(key1.selector);
    expect((await ctx.db.get(domId)).pendingDkimSelector).toBe(key2.selector);

    // Duplicate stage rejected
    await expect(
      storeStagedDkimKeyHandler(
        ctx,
        {
          domainId: domId,
          ownerClerkId: "clerk_alice",
          selector: generateDkimSelector(crashNow + 51_000),
          publicKey: key2.publicKeyBase64,
          encryptedPrivateKey: enc2,
        },
        crashNow + 51_000
      )
    ).rejects.toThrow("already in progress");

    // Cancel rotation deletes staging key row, keeps dkimRotationLastPreparedAt cooldown!
    expect(await cancelDkimRotationHandler(ctx, { id: domId })).toEqual({ cancelled: true });
    expect((await ctx.db.get(domId)).pendingDkimSelector).toBeUndefined();
    expect(
      ctx.tables.get("domainDkimKeys").filter((k) => k.status === "staging").length
    ).toBe(0);
    await expect(
      storeStagedDkimKeyHandler(
        ctx,
        {
          domainId: domId,
          ownerClerkId: "clerk_alice",
          selector: key2.selector,
          publicKey: key2.publicKeyBase64,
          encryptedPrivateKey: enc2,
        },
        crashNow + 55_000 // < 30s cooldown
      )
    ).rejects.toThrow("wait a moment");

    // Stage after cooldown, verify new selector DNS, promote -> key2 active, key1 retired!
    const staged2 = await storeStagedDkimKeyHandler(
      ctx,
      {
        domainId: domId,
        ownerClerkId: "clerk_alice",
        selector: key2.selector,
        publicKey: key2.publicKeyBase64,
        encryptedPrivateKey: enc2,
      },
      crashNow + 90_000
    );
    expect(staged2.stored).toBe(true);
    const rotVerifyFail = await verifyDkimSelectorOnly({
      domain: "fresh.example.org",
      selector: key2.selector,
      expectedPublicKey: key2.publicKeyBase64,
      resolver: { resolveTxt: enodata },
    });
    expect(rotVerifyFail.verified).toBe(false);
    const rotVerifyPass = await verifyDkimSelectorOnly({
      domain: "fresh.example.org",
      selector: key2.selector,
      expectedPublicKey: key2.publicKeyBase64,
      resolver: {
        resolveTxt: async (host) => {
          if (host === `${key2.selector}._domainkey.fresh.example.org`) {
            return [[formatDkimTxtValue(key2.publicKeyBase64)]];
          }
          return enodata();
        },
      },
    });
    expect(rotVerifyPass.verified).toBe(true);

    const promo = await promoteStagedDkimKeyHandler(
      ctx,
      {
        domainId: domId,
        ownerClerkId: "clerk_alice",
        expectedPendingSelector: key2.selector,
        expectedPendingPublicKey: key2.publicKeyBase64,
      },
      crashNow + 95_000
    );
    expect(promo).toEqual({
      promoted: true,
      selector: key2.selector,
      previousSelector: key1.selector,
    });
    const signingSnap = await getDomainForDkimSigningHandler(ctx, { domainId: domId });
    expect(signingSnap.domain.dkimSelector).toBe(key2.selector);
    expect(signingSnap.activeKey.selector).toBe(key2.selector);
    expect(signingSnap.activeKey.status).toBe("active");
    expect(
      ctx.tables.get("domainDkimKeys").find((k) => k.selector === key1.selector)?.status
    ).toBe("retired");

    // 6. Mid-keygen deletion orphan prevention + Stage 0 purgeDomainData wipes domainDkimKeys first
    const deletedDomId = await createDomainHandler(ctx, { name: "ephemeral.example.org" }, undefined, crashNow + 100_000);
    const delNonce = (await ctx.db.get(deletedDomId)).dkimGenerationNonce;
    await removeDomainHandler(ctx, { id: deletedDomId }, "internal.cleanup.purgeDomainData");
    const orphanAttempt = await storeGeneratedDkimKeyHandler(
      ctx,
      {
        domainId: deletedDomId,
        nonce: delNonce,
        selector: key2.selector,
        publicKey: key2.publicKeyBase64,
        encryptedPrivateKey: enc2,
      },
      crashNow + 101_000
    );
    expect(orphanAttempt).toEqual({ stored: false, reason: "domain_deleted" });
    expect(
      ctx.tables.get("domainDkimKeys").filter((k) => k.domainId === deletedDomId).length
    ).toBe(0);

    // Stage 0 of purgeDomainDataBatch drains domainDkimKeys for domId immediately
    const stage0 = await purgeDomainDataBatch(
      ctx,
      { domainId: domId },
      "internal.cleanup.purgeDomainData"
    );
    expect(stage0).toEqual({ done: false, stage: "domainDkimKeys", deleted: 2 });
    expect(
      ctx.tables.get("domainDkimKeys").filter((k) => k.domainId === domId).length
    ).toBe(0);

    // 7. Recovery claim handles legacy stub domain & stale generating domain cleanly
    const legacyId = await ctx.db.insert("domains", {
      name: "legacy.example.org",
      ownerId: "clerk_alice",
      status: "active",
      dkimSelector: "hustlemaillegacy",
      dkimPublicKey: "pending",
      dkimPrivateKey: "pending",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@legacy.example.org",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
      createdAt: t0,
    });
    const claimedLegacy = await claimKeyGenerationHandler(
      ctx,
      { domainId: legacyId, ownerClerkId: "clerk_alice" },
      crashNow + 200_000
    );
    expect(claimedLegacy.domainName).toBe("legacy.example.org");
    // markKeyGenerationFailed honors CAS nonce
    expect(
      await markKeyGenerationFailedHandler(ctx, {
        domainId: legacyId,
        nonce: "wrong_nonce",
        errorMessage: "ignored",
      })
    ).toEqual({ updated: false });
    expect(
      await markKeyGenerationFailedHandler(ctx, {
        domainId: legacyId,
        nonce: claimedLegacy.nonce,
        errorMessage: "transient error",
      })
    ).toEqual({ updated: true });
    expect((await ctx.db.get(legacyId)).dkimStatus).toBe("failed");

    // 8. claimKeyGenerationHandler rejects already-provisioned domain even if dkimStatus === "failed" (prevents deadlock/duplicate active keys)
    const provDomId = await ctx.db.insert("domains", {
      name: "alreadykeyed.example.org",
      ownerId: "clerk_alice",
      status: "failed",
      dkimSelector: key1.selector,
      dkimPublicKey: key1.publicKeyBase64,
      dkimStatus: "failed",
      dnsVerificationState: "failed",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@alreadykeyed.example.org",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
      createdAt: t0,
    });
    await ctx.db.insert("domainDkimKeys", {
      domainId: provDomId,
      selector: key1.selector,
      publicKey: key1.publicKeyBase64,
      encryptedPrivateKey: enc1,
      status: "active",
      createdAt: t0,
    });
    await expect(
      claimKeyGenerationHandler(
        ctx,
        { domainId: provDomId, ownerClerkId: "clerk_alice" },
        crashNow + 250_000
      )
    ).rejects.toThrow("already provisioned");

    // 9. Mid-verify rotation clears concurrent healthy verifying lock and rejects stale verification apply without leaving lock stuck
    const rotDomId = await ctx.db.insert("domains", {
      name: "midrot.example.org",
      ownerId: "clerk_alice",
      status: "active",
      dkimSelector: key1.selector,
      dkimPublicKey: key1.publicKeyBase64,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@midrot.example.org",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
      createdAt: t0,
    });
    await ctx.db.insert("domainDkimKeys", {
      domainId: rotDomId,
      selector: key1.selector,
      publicKey: key1.publicKeyBase64,
      encryptedPrivateKey: enc1,
      status: "active",
      createdAt: t0,
    });
    await storeStagedDkimKeyHandler(
      ctx,
      {
        domainId: rotDomId,
        ownerClerkId: "clerk_alice",
        selector: key2.selector,
        publicKey: key2.publicKeyBase64,
        encryptedPrivateKey: enc2,
      },
      crashNow + 300_000
    );
    const midRotClaim = await claimDomainVerificationHandler(
      ctx,
      { domainId: rotDomId, ownerClerkId: "clerk_alice", mode: "manual" },
      crashNow + 301_000
    );
    expect(midRotClaim.claimed).toBe(true);
    // Promotion completes while manual check is in flight -> immediately clears lock & restores verified
    await promoteStagedDkimKeyHandler(
      ctx,
      {
        domainId: rotDomId,
        ownerClerkId: "clerk_alice",
        expectedPendingSelector: key2.selector,
        expectedPendingPublicKey: key2.publicKeyBase64,
      },
      crashNow + 301_500
    );
    expect((await ctx.db.get(rotDomId)).dnsVerificationState).toBe("verified");
    expect((await ctx.db.get(rotDomId)).dnsVerifyLockId).toBeUndefined();
    // Stale manual check finishes afterward -> CAS drift safely rejects without corrupting key2
    const staleApply = await applyDomainVerificationResultHandler(
      ctx,
      {
        domainId: rotDomId,
        lockId: midRotClaim.lockId,
        expectedSelector: key1.selector,
        expectedPublicKey: key1.publicKeyBase64,
        mode: "manual",
        verified: false,
        mxPassed: true,
        spfPassed: true,
        dkimPassed: false,
        hadTransientRequiredError: false,
        checks: [],
      },
      crashNow + 302_000
    );
    expect(staleApply.applied).toBe(false);
    expect((await ctx.db.get(rotDomId)).dkimSelector).toBe(key2.selector);
    expect((await ctx.db.get(rotDomId)).dnsVerificationState).toBe("verified");
  });

  test("End-to-end real node:dns/promises wire-protocol verification over loopback UDP DNS server (multi-chunk 2048-bit DKIM, mismatch, NXDOMAIN, SERVFAIL)", async () => {
    const keyPair = SHARED_TEST_RSA_KEYPAIR;
    const otherPair = SHARED_TEST_RSA_KEYPAIR_2;
    const testDomain = "dkimwire.example.org";
    const dkimHost = `${keyPair.selector}._domainkey.${testDomain}`;
    const dkimTxtFull = formatDkimTxtValue(keyPair.publicKeyBase64);
    const dkimChunks = splitDnsTxtChunks(dkimTxtFull, 200);
    expect(dkimChunks.length).toBeGreaterThanOrEqual(2);

    let mode = "pass"; // "pass" | "mismatch" | "nxdomain" | "servfail"

    const encodeDnsName = (name) => {
      const labels = name.replace(/\.$/, "").split(".");
      const bufs = labels.map((label) => {
        const b = Buffer.from(label, "ascii");
        return Buffer.concat([Buffer.from([b.length]), b]);
      });
      return Buffer.concat([...bufs, Buffer.from([0])]);
    };

    const parseQuestion = (msg) => {
      let pos = 12;
      const labels = [];
      while (pos < msg.length && msg[pos] !== 0) {
        const len = msg[pos++];
        labels.push(msg.subarray(pos, pos + len).toString("ascii"));
        pos += len;
      }
      pos += 1; // null terminator
      const qtype = msg.readUInt16BE(pos);
      const qclass = msg.readUInt16BE(pos + 2);
      return { name: labels.join(".").toLowerCase(), qtype, qclass, qEnd: pos + 4 };
    };

    const buildAnswer = (qname, qtype, rdataBuf) => {
      const nameBuf = encodeDnsName(qname);
      const header = Buffer.alloc(10);
      header.writeUInt16BE(qtype, 0);
      header.writeUInt16BE(1, 2); // IN
      header.writeUInt32BE(60, 4); // TTL
      header.writeUInt16BE(rdataBuf.length, 8);
      return Buffer.concat([nameBuf, header, rdataBuf]);
    };

    const buildTxtRdata = (chunks) =>
      Buffer.concat(
        chunks.map((c) => {
          const b = Buffer.from(c, "utf8");
          return Buffer.concat([Buffer.from([b.length]), b]);
        })
      );

    const server = dgram.createSocket("udp4");
    server.on("message", (msg, rinfo) => {
      const q = parseQuestion(msg);
      const respHeader = Buffer.alloc(12);
      msg.copy(respHeader, 0, 0, 2); // ID
      const questionSlice = msg.subarray(12, q.qEnd);

      if (mode === "servfail") {
        respHeader.writeUInt16BE(0x8182, 2); // QR=1, RD=1, RA=1, RCODE=2 (SERVFAIL)
        respHeader.writeUInt16BE(1, 4); // QDCOUNT=1
        server.send(Buffer.concat([respHeader, questionSlice]), rinfo.port, rinfo.address);
        return;
      }

      if (mode === "nxdomain") {
        respHeader.writeUInt16BE(0x8183, 2); // QR=1, RD=1, RA=1, RCODE=3 (NXDOMAIN)
        respHeader.writeUInt16BE(1, 4); // QDCOUNT=1
        server.send(Buffer.concat([respHeader, questionSlice]), rinfo.port, rinfo.address);
        return;
      }

      const answers = [];
      if (q.qtype === 15 && q.name === testDomain) {
        // MX: 10 mail.dkimwire.example.org
        const pref = Buffer.alloc(2);
        pref.writeUInt16BE(10, 0);
        const mxRdata = Buffer.concat([pref, encodeDnsName(`mail.${testDomain}`)]);
        answers.push(buildAnswer(q.name, 15, mxRdata));
      } else if (q.qtype === 16 && q.name === testDomain) {
        // TXT (SPF)
        answers.push(buildAnswer(q.name, 16, buildTxtRdata(["v=spf1 include:_spf.resend.com ~all"])));
      } else if (q.qtype === 16 && q.name === dkimHost) {
        const chunks =
          mode === "pass"
            ? dkimChunks
            : splitDnsTxtChunks(formatDkimTxtValue(otherPair.publicKeyBase64), 200);
        answers.push(buildAnswer(q.name, 16, buildTxtRdata(chunks)));
      }

      const rcode = answers.length > 0 ? 0 : 0; // NOERROR (empty answers -> ENODATA)
      respHeader.writeUInt16BE(0x8180 | rcode, 2);
      respHeader.writeUInt16BE(1, 4); // QDCOUNT
      respHeader.writeUInt16BE(answers.length, 6); // ANCOUNT
      server.send(
        Buffer.concat([respHeader, questionSlice, ...answers]),
        rinfo.port,
        rinfo.address
      );
    });

    await new Promise((resolve) => server.bind(0, "127.0.0.1", resolve));
    const port = server.address().port;

    // Helper driving a single persistent Node.js `dns/promises` Resolver child process
    // (exact Convex/Vercel production runtime; avoids Bun's known resolveTxt multi-chunk
    // flattening quirk and avoids 20x per-query node subprocess spawns)
    const createNodeDnsResolver = (serverAddr) => {
      const workerScript = `
        import dns from "node:dns/promises";
        import readline from "node:readline";
        const r = new dns.Resolver({ timeout: 2500, tries: 1 });
        const srv = process.argv[1];
        if (srv) r.setServers([srv]);
        const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
        rl.on("line", async (line) => {
          if (!line) return;
          const { id, method, host } = JSON.parse(line);
          try {
            const data = await r[method](host);
            process.stdout.write(JSON.stringify({ id, ok: true, data }) + "\\n");
          } catch (err) {
            process.stdout.write(
              JSON.stringify({ id, ok: false, code: err?.code ?? "UNKNOWN", message: err?.message ?? "" }) + "\\n"
            );
          }
        });
      `;
      const nodeBin = process.execPath.endsWith("node") ? process.execPath : "node";
      const child = spawn(nodeBin, ["--input-type=module", "-e", workerScript, serverAddr ?? ""], {
        stdio: ["pipe", "pipe", "pipe"],
      });
      const pending = new Map();
      let nextId = 1;
      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on("line", (line) => {
        if (!line) return;
        const msg = JSON.parse(line);
        const entry = pending.get(msg.id);
        if (!entry) return;
        pending.delete(msg.id);
        if (!msg.ok) {
          const e = new Error(msg.message || msg.code);
          e.code = msg.code;
          entry.reject(e);
        } else {
          entry.resolve(msg.data);
        }
      });
      child.on("exit", (code) => {
        for (const [, entry] of pending) {
          entry.reject(new Error(`Node DNS worker exited unexpectedly with code ${code}`));
        }
        pending.clear();
      });
      const invokeNodeDns = (method, host) =>
        new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          child.stdin.write(JSON.stringify({ id, method, host }) + "\n");
        });
      return {
        resolveMx: (host) => invokeNodeDns("resolveMx", host),
        resolveTxt: (host) => invokeNodeDns("resolveTxt", host),
        resolveCname: (host) => invokeNodeDns("resolveCname", host),
        close: () => {
          rl.close();
          child.stdin.end();
          child.kill();
        },
      };
    };

    const resolver = createNodeDnsResolver(`127.0.0.1:${port}`);
    try {

      // 1. Multi-chunk 2048-bit DKIM + MX + SPF passes over real Node wire UDP DNS!
      const passOut = await runDomainDnsChecks({
        domain: testDomain,
        dkimSelector: keyPair.selector,
        expectedDkimPublicKey: keyPair.publicKeyBase64,
        resolver,
      });
      expect(passOut.verified).toBe(true);
      expect(passOut.mxPassed).toBe(true);
      expect(passOut.spfPassed).toBe(true);
      expect(passOut.dkimPassed).toBe(true);
      expect(passOut.hadTransientRequiredError).toBe(false);

      // 2. Wrong public key over real wire UDP DNS fails DKIM authoritatively
      mode = "mismatch";
      const mismatchOut = await runDomainDnsChecks({
        domain: testDomain,
        dkimSelector: keyPair.selector,
        expectedDkimPublicKey: keyPair.publicKeyBase64,
        resolver,
      });
      expect(mismatchOut.verified).toBe(false);
      expect(mismatchOut.dkimPassed).toBe(false);
      expect(mismatchOut.hadTransientRequiredError).toBe(false);

      // 3. Real wire NXDOMAIN (RCODE=3) fails authoritatively (hadTransientRequiredError = false)
      mode = "nxdomain";
      const nxdomainOut = await runDomainDnsChecks({
        domain: testDomain,
        dkimSelector: keyPair.selector,
        expectedDkimPublicKey: keyPair.publicKeyBase64,
        resolver,
      });
      expect(nxdomainOut.verified).toBe(false);
      expect(nxdomainOut.hadTransientRequiredError).toBe(false);

      // 4. Real wire SERVFAIL sets hadTransientRequiredError = true
      mode = "servfail";
      const servfailOut = await runDomainDnsChecks({
        domain: testDomain,
        dkimSelector: keyPair.selector,
        expectedDkimPublicKey: keyPair.publicKeyBase64,
        resolver,
      });
      expect(servfailOut.verified).toBe(false);
      expect(servfailOut.hadTransientRequiredError).toBe(true);
    } finally {
      resolver.close();
      server.close();
    }
  });

  test("Opt-in live public DNS E2E check (RUN_LIVE_DNS_TESTS=1): verifies real public DKIM lookup without modifying any live zone", async () => {
    if (process.env.RUN_LIVE_DNS_TESTS !== "1") {
      return;
    }
    const invokeNodeTxt = async (host) => {
      const script = `
        import dns from "node:dns/promises";
        const r = new dns.Resolver({ timeout: 4000, tries: 1 });
        try {
          const data = await r.resolveTxt(process.argv[1]);
          process.stdout.write(JSON.stringify({ ok: true, data }));
        } catch (err) {
          process.stdout.write(JSON.stringify({ ok: false, code: err?.code ?? "UNKNOWN", message: err?.message ?? "" }));
        }
      `;
      const { stdout } = await execFileAsync("node", [
        "--input-type=module",
        "-e",
        script,
        host,
      ]);
      const parsed = JSON.parse(stdout);
      if (!parsed.ok) {
        const e = new Error(parsed.message || parsed.code);
        e.code = parsed.code;
        throw e;
      }
      return parsed.data;
    };
    const resolver = { resolveTxt: invokeNodeTxt };

    // Dynamically resolve a live 2048-bit public DKIM record (never hardcoded)
    const liveCandidates = [
      { domain: "hustlelaunch.com", selector: "google" },
      { domain: "gmail.com", selector: "20230601" },
    ];
    let liveMatch = null;
    for (const cand of liveCandidates) {
      try {
        const rrset = await resolver.resolveTxt(`${cand.selector}._domainkey.${cand.domain}`);
        if (rrset.length === 1) {
          const joined = rrset[0].join("");
          const parsed = parseDkimTxtRecord(joined);
          if (parsed.ok && isValidDkimPublicKey(parsed.record.publicKey)) {
            liveMatch = { ...cand, publicKey: parsed.record.publicKey };
            break;
          }
        }
      } catch {
        // try next public selector
      }
    }
    expect(liveMatch).not.toBeNull();

    // Exact public key from real internet DNS MUST verify true
    const passCheck = await verifyDkimSelectorOnly({
      domain: liveMatch.domain,
      selector: liveMatch.selector,
      expectedPublicKey: liveMatch.publicKey,
      resolver,
    });
    expect(passCheck.verified).toBe(true);

    // Freshly generated 2048-bit keypair MUST fail against the live domain's DNS
    const randomPair = generateDkimKeyPair();
    const mismatchCheck = await verifyDkimSelectorOnly({
      domain: liveMatch.domain,
      selector: liveMatch.selector,
      expectedPublicKey: randomPair.publicKeyBase64,
      resolver,
    });
    expect(mismatchCheck.verified).toBe(false);
    expect(mismatchCheck.hadTransientError).toBe(false);
  }, 20_000);

  test("Webmail Draft Auto-Save: private per-user ownership, caps, optimistic concurrency, resurrection guard, and attachment lifecycle", async () => {
    const now = Date.UTC(2026, 11, 14, 10, 0, 0);
    const baseTables = {
      domains: [
        {
          _id: "dom_pending",
          name: "drafts.test",
          ownerId: "clerk_owner",
          status: "pending",
          dkimStatus: "pending",
          dnsVerificationState: "pending",
          config: {
            spamThreshold: 0.7,
            largeFileStrategy: "bounce",
            maxAttachmentSize: 5 * 1024 * 1024,
          },
          createdAt: now - 10_000,
        },
      ],
      mailboxes: [
        {
          _id: "mb_shared",
          domainId: "dom_pending",
          name: "support",
          type: "shared",
          createdAt: now - 10_000,
        },
        {
          _id: "mb_alias",
          domainId: "dom_pending",
          name: "info",
          type: "alias",
          forwardTo: ["dest@example.com"],
          createdAt: now - 10_000,
        },
      ],
      users: [
        { _id: "u_owner", clerkId: "clerk_owner", email: "owner@drafts.test", createdAt: now },
        { _id: "u_member", clerkId: "clerk_member", email: "member@drafts.test", createdAt: now },
        { _id: "u_ro", clerkId: "clerk_ro", email: "ro@drafts.test", createdAt: now },
      ],
      mailboxAccess: [
        { _id: "ma_m", mailboxId: "mb_shared", userId: "u_member", role: "member", createdAt: now },
        { _id: "ma_ro", mailboxId: "mb_shared", userId: "u_ro", role: "readonly", createdAt: now },
      ],
      messages: [],
      drafts: [],
      userDraftCounters: [],
      outboundQueue: [],
      storedAttachments: [
        {
          _id: "sa_1",
          storageId: "st_att_1",
          domainId: "dom_pending",
          mailboxId: "mb_shared",
          direction: "outbound",
          uploadedByClerkId: "clerk_owner",
          filename: "spec.pdf",
          contentType: "application/pdf",
          size: 1024,
          status: "pending",
          expiresAt: now + 3_600_000,
          createdAt: now,
        },
        {
          _id: "sa_2",
          storageId: "st_att_2",
          domainId: "dom_pending",
          mailboxId: "mb_shared",
          direction: "outbound",
          uploadedByClerkId: "clerk_owner",
          filename: "notes.txt",
          contentType: "text/plain",
          size: 256,
          status: "pending",
          expiresAt: now + 3_600_000,
          createdAt: now,
        },
        {
          _id: "sa_member",
          storageId: "st_member_1",
          domainId: "dom_pending",
          mailboxId: "mb_shared",
          direction: "outbound",
          uploadedByClerkId: "clerk_member",
          filename: "private.pdf",
          contentType: "application/pdf",
          size: 512,
          status: "pending",
          expiresAt: now + 3_600_000,
          createdAt: now,
        },
      ],
      mailboxCounters: [],
    };
    const storageInit = {
      st_att_1: { size: 1024, contentType: "application/pdf", blob: new Blob(["%PDF-1.7"]) },
      st_att_2: { size: 256, contentType: "text/plain", blob: new Blob(["notes"]) },
      st_member_1: { size: 512, contentType: "application/pdf", blob: new Blob(["%PDF-1.7"]) },
    };

    const ownerCtx = createFakeCtx(baseTables, { subject: "clerk_owner" }, storageInit);
    const asUser = (subject) => ({
      ...ownerCtx,
      auth: { async getUserIdentity() { return { subject }; } },
    });

    // 1. Readonly & alias mailboxes cannot save drafts
    await expect(
      saveDraftHandler(asUser("clerk_ro"), {
        mailboxId: "mb_shared",
        composeKey: "ro-key",
        mode: "new",
        to: "a@example.com",
        cc: "",
        subject: "Nope",
        bodyHtml: "<p>Hi</p>",
        bodyText: "Hi",
        attachmentStorageIds: [],
      }, now)
    ).rejects.toThrow(/Unauthorized|Read-only|permission/i);

    await expect(
      saveDraftHandler(ownerCtx, {
        mailboxId: "mb_alias",
        composeKey: "alias-key",
        mode: "new",
        to: "a@example.com",
        cc: "",
        subject: "Nope",
        bodyHtml: "<p>Hi</p>",
        bodyText: "Hi",
        attachmentStorageIds: [],
      }, now)
    ).rejects.toThrow(/alias/i);

    // 2. Empty draft & oversized (>256 KiB combined) rejected
    await expect(
      saveDraftHandler(ownerCtx, {
        mailboxId: "mb_shared",
        composeKey: "empty-key",
        mode: "new",
        to: "",
        cc: "",
        subject: "",
        bodyHtml: "<p></p>",
        bodyText: "   ",
        attachmentStorageIds: [],
      }, now)
    ).rejects.toThrow(/empty/i);

    await expect(
      saveDraftHandler(ownerCtx, {
        mailboxId: "mb_shared",
        composeKey: "big-key",
        mode: "new",
        to: "a@example.com",
        cc: "",
        subject: "Huge",
        bodyHtml: `<p>${"x".repeat(150 * 1024)}</p>`,
        bodyText: "y".repeat(150 * 1024),
        attachmentStorageIds: [],
      }, now)
    ).rejects.toThrow(/256 KB|too large/i);

    // 3. Pending-DNS domain STILL allows drafting + promotes pending attachments ("pending" -> "draft", clears expiresAt)
    const saved1 = await saveDraftHandler(ownerCtx, {
      mailboxId: "mb_shared",
      composeKey: "reply:msg_1",
      mode: "replyAll",
      inReplyTo: "<orig-1@partner.test>",
      references: ["<root@partner.test>", "<orig-1@partner.test>"],
      to: "alice@partner.test",
      cc: "bob@partner.test",
      subject: "Re: Proposal",
      bodyHtml: "<p>Draft body</p>",
      bodyText: "Draft body",
      attachmentStorageIds: ["st_att_1", "st_att_2"],
    }, now + 1000);
    expect(saved1.status).toBe("saved");
    expect(saved1.revision).toBe(1);
    expect(saved1.droppedStorageIds).toEqual([]);

    const sa1After = await ownerCtx.db.get("sa_1");
    expect(sa1After.status).toBe("draft");
    expect(sa1After.draftId).toBe(saved1.draftId);
    expect(sa1After.expiresAt).toBeUndefined();

    // O(1) unread/draft count reflects 1 draft for owner, 0 for shared-mailbox peer & readonly
    const ownerCounts = await getUnreadCountsHandler(ownerCtx, { mailboxId: "mb_shared" });
    expect(ownerCounts.draftCount).toBe(1);
    const memberCounts = await getUnreadCountsHandler(asUser("clerk_member"), { mailboxId: "mb_shared" });
    expect(memberCounts.draftCount).toBe(0);
    const roCounts = await getUnreadCountsHandler(asUser("clerk_ro"), { mailboxId: "mb_shared" });
    expect(roCounts.draftCount).toBe(0);

    // 4. Strict per-user privacy on shared mailbox: peer cannot list, get, update, steal attachment, or discard owner's draft
    const memberDrafts = await listDraftsByMailboxHandler(asUser("clerk_member"), {
      mailboxId: "mb_shared",
    });
    expect(memberDrafts).toEqual([]);
    const stolenGet = await getDraftHandler(asUser("clerk_member"), {
      draftId: saved1.draftId,
    });
    expect(stolenGet).toBeNull();
    await expect(
      discardDraftHandler(asUser("clerk_member"), { draftId: saved1.draftId })
    ).rejects.toThrow(/Draft not found|access denied/i);

    // Peer cannot attach owner's draft attachment to peer's own draft
    await expect(
      saveDraftHandler(asUser("clerk_member"), {
        mailboxId: "mb_shared",
        composeKey: "member-steal",
        mode: "new",
        to: "x@partner.test",
        cc: "",
        subject: "Steal",
        bodyHtml: "<p>Hi</p>",
        bodyText: "Hi",
        attachmentStorageIds: ["st_att_1"],
      }, now + 2000)
    ).rejects.toThrow(/Invalid attachment reference|Attachment not found|access denied|belongs to another/i);

    // 5. Optimistic concurrency: stale expectedRevision returns conflict with serverDraft; forceOverwrite succeeds
    const saved2 = await saveDraftHandler(ownerCtx, {
      draftId: saved1.draftId,
      mailboxId: "mb_shared",
      composeKey: "reply:msg_1",
      mode: "replyAll",
      inReplyTo: "<orig-1@partner.test>",
      references: ["<root@partner.test>", "<orig-1@partner.test>"],
      to: "alice@partner.test",
      cc: "bob@partner.test",
      subject: "Re: Proposal v2",
      bodyHtml: "<p>Updated on device B</p>",
      bodyText: "Updated on device B",
      attachmentStorageIds: ["st_att_1", "st_att_2"],
      expectedRevision: 1,
    }, now + 3000);
    expect(saved2.status).toBe("saved");
    expect(saved2.revision).toBe(2);

    const conflictRes = await saveDraftHandler(ownerCtx, {
      draftId: saved1.draftId,
      mailboxId: "mb_shared",
      composeKey: "reply:msg_1",
      mode: "replyAll",
      to: "alice@partner.test",
      cc: "",
      subject: "Stale device A",
      bodyHtml: "<p>Stale</p>",
      bodyText: "Stale",
      attachmentStorageIds: ["st_att_1"],
      expectedRevision: 1,
    }, now + 4000);
    expect(conflictRes.status).toBe("conflict");
    expect(conflictRes.revision).toBe(2);
    expect(conflictRes.serverDraft.subject).toBe("Re: Proposal v2");

    // 6. deletePendingAttachmentHandler supports "draft" attachments, detaches from draft, deletes blob, bumps revision
    const delAtt = await deletePendingAttachmentHandler(ownerCtx, {
      mailboxId: "mb_shared",
      storageId: "st_att_2",
    });
    expect(delAtt.success).toBe(true);
    expect(delAtt.draftRevision).toBe(3);
    expect(ownerCtx.deletedStorageIds).toContain("st_att_2");
    const draftAfterAttDel = await getDraftHandler(ownerCtx, { draftId: saved1.draftId });
    expect(draftAfterAttDel.revision).toBe(3);
    expect(draftAfterAttDel.attachments.map((a) => a.storageId)).toEqual(["st_att_1"]);

    // 7. Missing storage blob on save is gracefully reported in droppedStorageIds (no crash)
    ownerCtx.storageBlobs.delete("st_att_1");
    const hydratedMissing = await getDraftHandler(ownerCtx, { draftId: saved1.draftId });
    expect(hydratedMissing.attachments[0].missing).toBe(true);
    const savedDropped = await saveDraftHandler(ownerCtx, {
      draftId: saved1.draftId,
      mailboxId: "mb_shared",
      composeKey: "reply:msg_1",
      mode: "replyAll",
      to: "alice@partner.test",
      cc: "",
      subject: "Re: Proposal v4",
      bodyHtml: "<p>Still saving</p>",
      bodyText: "Still saving",
      attachmentStorageIds: ["st_att_1"],
      expectedRevision: 3,
    }, now + 5000);
    expect(savedDropped.status).toBe("saved");
    expect(savedDropped.droppedStorageIds).toEqual(["st_att_1"]);

    // 8. Discard cleans up draft + decrements userDraftCounters + cross-connection resurrection guard
    const discarded = await discardDraftHandler(ownerCtx, { draftId: saved1.draftId });
    expect(discarded.success).toBe(true);
    expect((await getUnreadCountsHandler(ownerCtx, { mailboxId: "mb_shared" })).draftCount).toBe(0);

    // Late autosave with deleted draftId returns { status: "deleted" } and does NOT resurrect!
    const lateSave = await saveDraftHandler(ownerCtx, {
      draftId: saved1.draftId,
      mailboxId: "mb_shared",
      composeKey: "reply:msg_1",
      mode: "replyAll",
      to: "alice@partner.test",
      cc: "",
      subject: "Ghost save",
      bodyHtml: "<p>Ghost</p>",
      bodyText: "Ghost",
      attachmentStorageIds: [],
    }, now + 6000);
    expect(lateSave).toEqual({ status: "deleted" });
    expect((ownerCtx.tables.get("drafts") ?? []).length).toBe(0);

    // Late first-time autosave whose composeKey was already enqueued in outboundQueue ALSO returns { status: "deleted" }
    ownerCtx.tables.get("outboundQueue").push({
      _id: "oq_sent_1",
      domainId: "dom_pending",
      mailboxId: "mb_shared",
      createdByClerkId: "clerk_owner",
      composeKey: "already-sent-key",
      idempotencyKey: "idem_already_sent_1",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["alice@partner.test"],
      subject: "Sent",
      status: "sent",
      attempts: 1,
      maxAttempts: 5,
      createdAt: now,
    });
    const ghostComposeKey = await saveDraftHandler(ownerCtx, {
      mailboxId: "mb_shared",
      composeKey: "already-sent-key",
      mode: "new",
      to: "alice@partner.test",
      cc: "",
      subject: "Should not resurrect",
      bodyHtml: "<p>No</p>",
      bodyText: "No",
      attachmentStorageIds: [],
    }, now + 7000);
    expect(ghostComposeKey).toEqual({ status: "deleted" });

    // Shared-mailbox peer using the SAME composeKey is NOT blocked by owner's outboundQueue row
    const peerSameComposeKey = await saveDraftHandler(asUser("clerk_member"), {
      mailboxId: "mb_shared",
      composeKey: "already-sent-key",
      mode: "new",
      to: "bob@partner.test",
      cc: "",
      subject: "Peer own draft",
      bodyHtml: "<p>Allowed</p>",
      bodyText: "Allowed",
      attachmentStorageIds: [],
    }, now + 7500);
    expect(peerSameComposeKey.status).toBe("saved");
    await discardDraftHandler(asUser("clerk_member"), { draftId: peerSameComposeKey.draftId });

    // 9. 20-draft cap per (user, mailbox) enforced on insert
    for (let i = 0; i < 20; i++) {
      const r = await saveDraftHandler(ownerCtx, {
        mailboxId: "mb_shared",
        composeKey: `cap-draft-${i}`,
        mode: "new",
        to: `u${i}@partner.test`,
        cc: "",
        subject: `Draft ${i}`,
        bodyHtml: `<p>Body ${i}</p>`,
        bodyText: `Body ${i}`,
        attachmentStorageIds: [],
      }, now + 10_000 + i);
      expect(r.status).toBe("saved");
    }
    await expect(
      saveDraftHandler(ownerCtx, {
        mailboxId: "mb_shared",
        composeKey: "cap-draft-21",
        mode: "new",
        to: "overflow@partner.test",
        cc: "",
        subject: "Overflow",
        bodyHtml: "<p>Too many</p>",
        bodyText: "Too many",
        attachmentStorageIds: [],
      }, now + 20_000)
    ).rejects.toThrow(/Draft limit reached|Too many drafts/i);
  });

  test("Outbound Send Resilience: HMAC parity, exponential backoff + jitter, simulated transient failures -> exactly-once send, stale-lease recovery, 23h uncertainty window, manual retry & cancel", async () => {
    const secret = ["unit", "test", "outbound", "hmac", "key"].join("-");
    const now = Date.UTC(2026, 11, 14, 12, 0, 0);

    // 1. Cross-runtime HMAC parity (Convex vs Next.js) for enqueue & retry tokens + tamper/expiry checks
    const payloadInput = {
      mailboxId: "mb_1",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["Alice@Partner.test"],
      cc: ["cc@partner.test"],
      bcc: ["secret-bcc@partner.test"],
      subject: "Quarterly report",
      bodyText: "See attached.",
      bodyHtml: "<p>See attached.</p>",
      attachmentStorageIds: ["st_q1"],
    };
    const convexHash = await computeOutboundPayloadHash(payloadInput);
    const webHash = await webComputeOutboundPayloadHash(payloadInput);
    expect(convexHash).toBe(webHash);

    const webEnqueueToken = await webSignOutboundEnqueueToken({
      secret,
      nowMs: now,
      payload: {
        userId: "clerk_owner",
        idempotencyKey: "idem_key_0001",
        ...payloadInput,
        draftId: "draft_send_1",
        composeKey: "compose-e2e-1",
      },
    });
    expect(
      (
        await verifyOutboundEnqueueToken({
          secret,
          token: webEnqueueToken,
          nowMs: now + 1000,
          payload: {
            userId: "clerk_owner",
            idempotencyKey: "idem_key_0001",
            ...payloadInput,
            draftId: "draft_send_1",
            composeKey: "compose-e2e-1",
          },
        })
      ).ok
    ).toBe(true);
    // Tampered subject or expired (>5m) rejected
    expect(
      (
        await verifyOutboundEnqueueToken({
          secret,
          token: webEnqueueToken,
          nowMs: now + 1000,
          payload: {
            userId: "clerk_owner",
            idempotencyKey: "idem_key_0001",
            ...payloadInput,
            subject: "Tampered subject",
            draftId: "draft_send_1",
            composeKey: "compose-e2e-1",
          },
        })
      ).ok
    ).toBe(false);
    expect(
      (
        await verifyOutboundEnqueueToken({
          secret,
          token: webEnqueueToken,
          nowMs: now + 6 * 60 * 1000,
          payload: {
            userId: "clerk_owner",
            idempotencyKey: "idem_key_0001",
            ...payloadInput,
            draftId: "draft_send_1",
            composeKey: "compose-e2e-1",
          },
        })
      ).ok
    ).toBe(false);

    const convexEnqueueToken = await signOutboundEnqueueToken({
      secret,
      nowMs: now,
      payload: {
        userId: "clerk_owner",
        idempotencyKey: "idem_key_0001",
        ...payloadInput,
      },
    });
    expect(
      (
        await webVerifyOutboundEnqueueToken({
          secret,
          token: convexEnqueueToken,
          nowMs: now,
          payload: {
            userId: "clerk_owner",
            idempotencyKey: "idem_key_0001",
            ...payloadInput,
          },
        })
      ).ok
    ).toBe(true);

    const webRetryTok = await webSignOutboundRetryToken({
      secret,
      nowMs: now,
      payload: {
        userId: "clerk_owner",
        queueId: "oq_1",
        expectedManualRetryCount: 0,
      },
    });
    expect(
      (
        await verifyOutboundRetryToken({
          secret,
          token: webRetryTok,
          nowMs: now + 1000,
          payload: {
            userId: "clerk_owner",
            queueId: "oq_1",
            expectedManualRetryCount: 0,
          },
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await verifyOutboundRetryToken({
          secret,
          token: webRetryTok,
          nowMs: now + 1000,
          payload: {
            userId: "clerk_owner",
            queueId: "oq_1",
            expectedManualRetryCount: 1,
          },
        })
      ).ok
    ).toBe(false);
    const convexRetryTok = await signOutboundRetryToken({
      secret,
      nowMs: now,
      payload: {
        userId: "clerk_owner",
        queueId: "oq_1",
        expectedManualRetryCount: 0,
      },
    });
    expect(
      (
        await webVerifyOutboundRetryToken({
          secret,
          token: convexRetryTok,
          nowMs: now,
          payload: {
            userId: "clerk_owner",
            queueId: "oq_1",
            expectedManualRetryCount: 0,
          },
        })
      ).ok
    ).toBe(true);

    // 2. Backoff + jitter + Retry-After + error classification (no BCC leak)
    expect(computeOutboundRetryDelayMs(1, 0)).toBe(7_500);
    expect(computeOutboundRetryDelayMs(1, 1)).toBe(15_000);
    expect(computeOutboundRetryDelayMs(2, 1)).toBe(30_000);
    expect(computeOutboundRetryDelayMs(5, 1)).toBe(240_000);
    expect(computeOutboundRetryDelayMs(8, 1)).toBe(300_000);
    expect(computeOutboundRetryDelayMs(1, 0, 45_000)).toBe(45_000);
    expect(computeOutboundRetryDelayMs(1, 0, 999_999)).toBe(300_000);
    expect(parseRetryAfterMs("45", now)).toBe(45_000);
    expect(parseRetryAfterMs(new Date(now + 30_000).toUTCString(), now)).toBe(30_000);

    expect(classifyProviderFailure({ statusCode: 503 })).toMatchObject({
      retryable: true,
      deliveryUncertain: true,
    });
    expect(classifyProviderFailure({ statusCode: 429 })).toMatchObject({
      retryable: true,
      deliveryUncertain: false,
    });
    expect(classifyProviderFailure({ statusCode: 422 })).toMatchObject({
      retryable: false,
      deliveryUncertain: false,
    });
    expect(
      classifyProviderFailure({ statusCode: 409, errorName: "concurrent_idempotent_requests" })
    ).toMatchObject({ retryable: true, deliveryUncertain: true });
    expect(
      classifyProviderFailure({ statusCode: 409, errorName: "invalid_idempotent_request" })
    ).toMatchObject({ retryable: false, deliveryUncertain: false });
    expect(
      classifyProviderFailure({ isNetworkOrTimeout: true, isTimeout: true })
    ).toMatchObject({ retryable: true, deliveryUncertain: true, errorCode: "timeout" });

    // 3. Full E2E: draft with 2 attachments -> enqueue with 1 promoted (other deleted) ->
    //    attempt 1 HTTP 503 -> attempt 2 HTTP 429 Retry-After: 45 -> attempt 3 HTTP 200 -> Sent ONCE
    const processRef = "internal:outboundActions:processOutboundItem";
    const pdfBytes = new Uint8Array(Buffer.from("%PDF-1.7 report"));
    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_1",
            name: "acme.test",
            ownerId: "clerk_owner",
            status: "active",
            ...VERIFIED_DKIM_FIELDS,
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 5 * 1024 * 1024,
            },
            createdAt: now - 10_000,
          },
        ],
        mailboxes: [
          {
            _id: "mb_1",
            domainId: "dom_1",
            name: "support",
            type: "shared",
            createdAt: now - 10_000,
          },
        ],
        users: [
          { _id: "u_owner", clerkId: "clerk_owner", email: "owner@acme.test", createdAt: now },
          { _id: "u_peer", clerkId: "clerk_peer", email: "peer@acme.test", createdAt: now },
        ],
        mailboxAccess: [
          { _id: "ma_peer", mailboxId: "mb_1", userId: "u_peer", role: "member", createdAt: now },
        ],
        drafts: [
          {
            _id: "draft_send_1",
            domainId: "dom_1",
            mailboxId: "mb_1",
            ownerClerkId: "clerk_owner",
            composeKey: "compose-e2e-1",
            mode: "new",
            to: "alice@partner.test",
            cc: "cc@partner.test",
            subject: "Quarterly report",
            bodyHtml: "<p>See attached.</p>",
            bodyText: "See attached.",
            snippet: "See attached.",
            attachments: [
              { storageId: "st_q1", filename: "q1.pdf", contentType: "application/pdf", size: pdfBytes.length },
              { storageId: "st_unused", filename: "drop.txt", contentType: "text/plain", size: 4 },
            ],
            revision: 1,
            createdAt: now - 5000,
            updatedAt: now - 1000,
          },
        ],
        userDraftCounters: [
          { _id: "udc_1", ownerClerkId: "clerk_owner", mailboxId: "mb_1", domainId: "dom_1", count: 1, updatedAt: now },
        ],
        storedAttachments: [
          {
            _id: "sa_q1",
            storageId: "st_q1",
            domainId: "dom_1",
            mailboxId: "mb_1",
            direction: "outbound",
            uploadedByClerkId: "clerk_owner",
            filename: "q1.pdf",
            contentType: "application/pdf",
            size: pdfBytes.length,
            status: "draft",
            draftId: "draft_send_1",
            createdAt: now - 5000,
          },
          {
            _id: "sa_unused",
            storageId: "st_unused",
            domainId: "dom_1",
            mailboxId: "mb_1",
            direction: "outbound",
            uploadedByClerkId: "clerk_owner",
            filename: "drop.txt",
            contentType: "text/plain",
            size: 4,
            status: "draft",
            draftId: "draft_send_1",
            createdAt: now - 5000,
          },
        ],
        outboundQueue: [],
        messages: [],
        deliveryEvents: [
          // Pre-buffered webhook events arriving slightly before completeOutboundSend commits!
          {
            _id: "de_early_1",
            providerMessageId: "sent:resend_e2e_ok_1",
            domainId: "dom_1",
            eventType: "delivered",
            recipient: "alice@partner.test",
            applied: false,
            occurredAt: now + 95_000,
            createdAt: now + 95_000,
          },
          {
            _id: "de_early_2",
            providerMessageId: "sent:resend_e2e_ok_1",
            domainId: "dom_1",
            eventType: "delivered",
            recipient: "cc@partner.test",
            applied: false,
            occurredAt: now + 95_000,
            createdAt: now + 95_000,
          },
        ],
        suppressions: [],
        mailboxCounters: [],
        dailyStats: [],
      },
      { subject: "clerk_owner" },
      {
        st_q1: { size: pdfBytes.length, contentType: "application/pdf", blob: new Blob([pdfBytes]) },
        st_unused: { size: 4, contentType: "text/plain", blob: new Blob(["drop"]) },
      }
    );

    const enq = await enqueueOutboundHandler(
      ctx,
      {
        mailboxId: "mb_1",
        idempotencyKey: "idem_key_0001",
        fromAddress: payloadInput.fromAddress,
        to: payloadInput.to,
        cc: payloadInput.cc,
        bcc: payloadInput.bcc,
        subject: payloadInput.subject,
        bodyText: payloadInput.bodyText,
        bodyHtml: payloadInput.bodyHtml,
        attachmentStorageIds: ["st_q1"],
        draftId: "draft_send_1",
        composeKey: "compose-e2e-1",
        enqueueToken: webEnqueueToken,
      },
      { receiptSecret: secret, nowMs: now, processItemRef: processRef }
    );
    expect(enq.deduplicated).toBe(false);
    expect(enq.status).toBe("queued");
    // Promoted blob survived draft deletion; unincluded draft blob was deleted!
    expect(ctx.storageBlobs.has("st_q1")).toBe(true);
    expect(ctx.deletedStorageIds).toContain("st_unused");
    expect(await ctx.db.get("draft_send_1")).toBeNull();
    expect((await ctx.db.get("sa_q1")).status).toBe("queued");
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundPending).toBe(1);

    // O(1) idempotent re-enqueue returns identical queueId with deduplicated=true; mismatched payload throws Conflict
    const enqDup = await enqueueOutboundHandler(
      ctx,
      {
        mailboxId: "mb_1",
        idempotencyKey: "idem_key_0001",
        fromAddress: payloadInput.fromAddress,
        to: payloadInput.to,
        cc: payloadInput.cc,
        bcc: payloadInput.bcc,
        subject: payloadInput.subject,
        bodyText: payloadInput.bodyText,
        bodyHtml: payloadInput.bodyHtml,
        attachmentStorageIds: ["st_q1"],
        enqueueToken: convexEnqueueToken,
      },
      { receiptSecret: secret, nowMs: now + 500, processItemRef: processRef }
    );
    expect(enqDup.deduplicated).toBe(true);
    expect(enqDup.queueId).toBe(enq.queueId);

    // Shared-mailbox peer submitting owner's idempotencyKey with IDENTICAL payload MUST throw Conflict (no BCC-hash oracle!)
    const peerOracleToken = await signOutboundEnqueueToken({
      secret,
      nowMs: now + 600,
      payload: {
        userId: "clerk_peer",
        idempotencyKey: "idem_key_0001",
        ...payloadInput,
      },
    });
    await expect(
      enqueueOutboundHandler(
        { ...ctx, auth: { async getUserIdentity() { return { subject: "clerk_peer" }; } } },
        {
          mailboxId: "mb_1",
          idempotencyKey: "idem_key_0001",
          fromAddress: payloadInput.fromAddress,
          to: payloadInput.to,
          cc: payloadInput.cc,
          bcc: payloadInput.bcc,
          subject: payloadInput.subject,
          bodyText: payloadInput.bodyText,
          bodyHtml: payloadInput.bodyHtml,
          attachmentStorageIds: ["st_q1"],
          enqueueToken: peerOracleToken,
        },
        { receiptSecret: secret, nowMs: now + 600, processItemRef: processRef }
      )
    ).rejects.toThrow(/Conflict: Idempotency key already used/i);

    // Cross-connection first-autosave race: draftId omitted, composeKey matches draft -> promoted "draft" attachment accepted!
    ctx.storageBlobs.set("st_race_att", {
      size: 8,
      contentType: "text/plain",
      blob: new Blob(["race-att"]),
    });
    await ctx.db.insert("drafts", {
      domainId: "dom_1",
      mailboxId: "mb_1",
      ownerClerkId: "clerk_owner",
      composeKey: "compose-race-1",
      mode: "new",
      to: "race@partner.test",
      cc: "",
      subject: "Race send",
      bodyHtml: "<p>Race</p>",
      bodyText: "Race",
      snippet: "Race",
      attachments: [
        { storageId: "st_race_att", filename: "race.txt", contentType: "text/plain", size: 8 },
      ],
      revision: 1,
      createdAt: now + 700,
      updatedAt: now + 700,
    });
    const raceDraftRow = (ctx.tables.get("drafts") ?? []).find(
      (d) => d.composeKey === "compose-race-1"
    );
    await ctx.db.insert("storedAttachments", {
      storageId: "st_race_att",
      domainId: "dom_1",
      mailboxId: "mb_1",
      direction: "outbound",
      uploadedByClerkId: "clerk_owner",
      filename: "race.txt",
      contentType: "text/plain",
      size: 8,
      status: "draft",
      draftId: raceDraftRow._id,
      createdAt: now + 700,
    });
    const raceTok = await signOutboundEnqueueToken({
      secret,
      nowMs: now + 800,
      payload: {
        userId: "clerk_owner",
        mailboxId: "mb_1",
        idempotencyKey: "idem_race_compose_1",
        fromAddress: payloadInput.fromAddress,
        to: ["race@partner.test"],
        cc: [],
        bcc: [],
        subject: "Race send",
        bodyText: "Race",
        bodyHtml: "<p>Race</p>",
        attachmentStorageIds: ["st_race_att"],
        composeKey: "compose-race-1",
      },
    });
    const raceEnq = await enqueueOutboundHandler(
      ctx,
      {
        mailboxId: "mb_1",
        idempotencyKey: "idem_race_compose_1",
        fromAddress: payloadInput.fromAddress,
        to: ["race@partner.test"],
        cc: [],
        bcc: [],
        subject: "Race send",
        bodyText: "Race",
        bodyHtml: "<p>Race</p>",
        attachmentStorageIds: ["st_race_att"],
        composeKey: "compose-race-1",
        enqueueToken: raceTok,
      },
      { receiptSecret: secret, nowMs: now + 800, processItemRef: processRef }
    );
    expect(raceEnq.status).toBe("queued");
    expect(await ctx.db.get(raceDraftRow._id)).toBeNull();
    // Complete raceEnq so subsequent assertions on ctx.tables.get("messages") & outboundPending remain clean
    await ctx.db.patch(raceEnq.queueId, { status: "cancelled" });
    const mcAfterRace = (ctx.tables.get("mailboxCounters") ?? []).find((c) => c.mailboxId === "mb_1");
    if (mcAfterRace) mcAfterRace.outboundPending = Math.max(0, (mcAfterRace.outboundPending ?? 1) - 1);
    const saRace = (ctx.tables.get("storedAttachments") ?? []).find((a) => a.storageId === "st_race_att");
    if (saRace) await ctx.db.delete(saRace._id);
    await ctx.db.delete(raceEnq.queueId);

    // Public list strips BCC, bodies, lockToken & storageIds; shows bccCount
    const listedPeer = await listOutboundByMailboxHandler(
      { ...ctx, auth: { async getUserIdentity() { return { subject: "clerk_peer" }; } } },
      { mailboxId: "mb_1" }
    );
    expect(listedPeer).toHaveLength(1);
    expect(listedPeer[0].bccCount).toBe(1);
    expect("bcc" in listedPeer[0]).toBe(false);
    expect("bodyHtml" in listedPeer[0]).toBe(false);
    expect("lockToken" in listedPeer[0]).toBe(false);
    expect(listedPeer[0].isSender).toBe(false);
    expect(listedPeer[0].canRetry).toBe(false);

    // Simulate 3 worker runs: 503 -> 429 (Retry-After: 45) -> 200 OK
    const seenIdempotencyHeaders = [];
    const seenPayloads = [];
    let attemptTick = 0;
    const simulatedTimes = [now + 1_000, now + 30_000, now + 90_000];
    const runWorker = (simNow, fetchResp) =>
      processOutboundItemHandler(enq.queueId, {
        resendApiKey: secret,
        generateLockToken: () => `lock_${++attemptTick}`,
        nowMs: () => simNow,
        claimAttempt: (a) => claimOutboundAttemptHandler(ctx, a, simNow),
        readStorageBytes: async (sid) => {
          const blob = await ctx.storage.get(sid);
          return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
        },
        completeSend: (a) => completeOutboundSendHandler(ctx, a, simNow),
        recordFailure: (a) =>
          recordOutboundAttemptFailureHandler(ctx, a, {
            nowMs: simNow,
            randomFloat: 1,
            processItemRef: processRef,
          }),
        fetchImpl: async (_url, init) => {
          seenIdempotencyHeaders.push(init.headers["Idempotency-Key"]);
          seenPayloads.push(JSON.parse(init.body));
          return fetchResp;
        },
      });

    // Attempt 1: 503 Service Unavailable (includes sensitive BCC in upstream body -> MUST NOT appear in lastError!)
    const r1 = await runWorker(
      simulatedTimes[0],
      new Response(JSON.stringify({ message: "Upstream 503 for secret-bcc@partner.test" }), {
        status: 503,
        headers: { "content-type": "application/json" },
      })
    );
    expect(r1.outcome).toBe("retrying");
    const rowAfter1 = await ctx.db.get(enq.queueId);
    expect(rowAfter1.status).toBe("retrying");
    expect(rowAfter1.attemptCount).toBe(1);
    expect(rowAfter1.deliveryUncertain).toBe(true);
    expect(typeof rowAfter1.error).toBe("string");
    expect(rowAfter1.error).not.toContain("secret-bcc@partner.test");

    // Attempt 2: 429 Rate Limit with Retry-After: 45
    const r2 = await runWorker(
      simulatedTimes[1],
      new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "Slow down" }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "45" },
      })
    );
    expect(r2.outcome).toBe("retrying");
    const rowAfter2 = await ctx.db.get(enq.queueId);
    expect(rowAfter2.attemptCount).toBe(2);
    expect(rowAfter2.nextAttemptAt).toBe(simulatedTimes[1] + 45_000);

    // Attempt 3: 200 OK -> Sent ONCE, early deliveryEvent folded, attachments promoted, PII wiped
    const r3 = await runWorker(
      simulatedTimes[2],
      new Response(JSON.stringify({ id: "resend_e2e_ok_1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    expect(r3.outcome).toBe("sent");
    expect(r3.providerMessageId).toBe("resend_e2e_ok_1");
    expect(seenIdempotencyHeaders).toEqual([
      buildResendIdempotencyHeader("mb_1", "idem_key_0001"),
      buildResendIdempotencyHeader("mb_1", "idem_key_0001"),
      buildResendIdempotencyHeader("mb_1", "idem_key_0001"),
    ]);
    // Verify Resend snake_case fields & tags
    expect(seenPayloads[2].reply_to).toBe("support@acme.test");
    expect(seenPayloads[2].attachments[0].content_type).toBe("application/pdf");
    expect(seenPayloads[2].tags).toEqual([
      { name: "app", value: "hustlemail" },
      { name: "domain_id", value: "dom_1" },
    ]);

    const sentMessages = ctx.tables.get("messages");
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].isSent).toBe(true);
    expect(sentMessages[0].deliveryStatus).toBe("delivered"); // folded early webhook!
    expect(sentMessages[0].bcc).toBeUndefined(); // BCC privacy preserved
    expect((await ctx.db.get("sa_q1")).status).toBe("attached");

    const rowDone = await ctx.db.get(enq.queueId);
    expect(rowDone.status).toBe("sent");
    expect(rowDone.bcc).toBeUndefined();
    expect(rowDone.bodyHtml).toBeUndefined();
    expect(rowDone.bodyText).toBeUndefined();
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundPending).toBe(0);

    // Duplicate completeSend is idempotent (still 1 Sent message!)
    const dupComplete = await completeOutboundSendHandler(
      ctx,
      { queueId: enq.queueId, providerMessageId: "resend_e2e_ok_1" },
      simulatedTimes[2] + 500
    );
    expect(dupComplete.deduplicated).toBe(true);
    expect(ctx.tables.get("messages")).toHaveLength(1);

    // 4. Permanent 422 -> immediate failed (1 attempt), then manual retry + replay block + cancel
    const permPayload = {
      mailboxId: "mb_1",
      fromAddress: payloadInput.fromAddress,
      to: ["perm@partner.test"],
      cc: [],
      bcc: [],
      subject: "Perm test",
      bodyText: "Body",
      bodyHtml: "<p>Body</p>",
      attachmentStorageIds: [],
    };
    const permHash = await computeOutboundPayloadHash(permPayload);
    const permToken = await signOutboundEnqueueToken({
      secret,
      nowMs: now + 200_000,
      payload: {
        userId: "clerk_owner",
        idempotencyKey: "idem_perm_0001",
        ...permPayload,
      },
    });
    const permEnq = await enqueueOutboundHandler(
      ctx,
      {
        mailboxId: "mb_1",
        idempotencyKey: "idem_perm_0001",
        ...permPayload,
        enqueueToken: permToken,
      },
      { receiptSecret: secret, nowMs: now + 200_000, processItemRef: processRef }
    );
    const permRun = await processOutboundItemHandler(permEnq.queueId, {
      resendApiKey: secret,
      generateLockToken: () => "lock_perm_1",
      nowMs: () => now + 201_000,
      claimAttempt: (a) => claimOutboundAttemptHandler(ctx, a, now + 201_000),
      readStorageBytes: async () => null,
      completeSend: (a) => completeOutboundSendHandler(ctx, a, now + 201_000),
      recordFailure: (a) =>
        recordOutboundAttemptFailureHandler(ctx, a, {
          nowMs: now + 201_000,
          processItemRef: processRef,
        }),
      fetchImpl: async () =>
        new Response(JSON.stringify({ name: "validation_error", message: "Bad address" }), {
          status: 422,
          headers: { "content-type": "application/json" },
        }),
    });
    expect(permRun.outcome).toBe("failed");
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundFailed).toBe(1);

    // Sender can get retry state & manually retry with single-use expectedManualRetryCount token
    const retryState = await getOutboundRetryStateHandler(ctx, { queueId: permEnq.queueId });
    expect(retryState.allowed).toBe(true);
    expect(retryState.manualRetryCount).toBe(0);
    const manualTok0 = await signOutboundRetryToken({
      secret,
      nowMs: now + 210_000,
      payload: {
        userId: "clerk_owner",
        queueId: permEnq.queueId,
        expectedManualRetryCount: 0,
      },
    });
    const retried = await retryFailedOutboundHandler(
      ctx,
      { queueId: permEnq.queueId, retryToken: manualTok0 },
      { receiptSecret: secret, nowMs: now + 210_000, processItemRef: processRef }
    );
    expect(retried.status).toBe("queued");
    expect(retried.manualRetryCount).toBe(1);
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundFailed).toBe(0);
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundPending).toBe(1);

    // Fail it again and confirm replaying manualTok0 (bound to count 0) fails!
    await claimOutboundAttemptHandler(ctx, { queueId: permEnq.queueId, lockToken: "lock_perm_2" }, now + 211_000);
    await recordOutboundAttemptFailureHandler(
      ctx,
      {
        queueId: permEnq.queueId,
        lockToken: "lock_perm_2",
        retryable: false,
        deliveryUncertain: false,
        errorCode: "validation_error",
        safeMessage: "Rejected",
      },
      { nowMs: now + 212_000, processItemRef: processRef }
    );
    await expect(
      retryFailedOutboundHandler(
        ctx,
        { queueId: permEnq.queueId, retryToken: manualTok0 },
        { receiptSecret: secret, nowMs: now + 220_000, processItemRef: processRef }
      )
    ).rejects.toThrow(/Outbound retry token|Invalid or expired retry token/i);

    // Cancel failed row wipes PII & updates outboundFailed counter
    const cancelled = await cancelFailedOutboundHandler(ctx, { queueId: permEnq.queueId }, now + 225_000);
    expect(cancelled.success).toBe(true);
    expect((await ctx.db.get(permEnq.queueId)).status).toBe("cancelled");
    expect((await ctx.db.get(permEnq.queueId)).bodyHtml).toBeUndefined();
    expect((await getUnreadCountsHandler(ctx, { mailboxId: "mb_1" })).outboundFailed).toBe(0);

    // 5. Stale lease crash recovery + 23h deliveryUncertain guard + dispatchDueOutboundBatchHandler
    const staleId = await ctx.db.insert("outboundQueue", {
      domainId: "dom_1",
      mailboxId: "mb_1",
      createdByClerkId: "clerk_owner",
      idempotencyKey: "idem_stale_lease_1",
      payloadHash: permHash,
      fromAddress: payloadInput.fromAddress,
      to: ["stale@partner.test"],
      subject: "Stale lease",
      bodyText: "Crash mid-send",
      status: "sending",
      attemptCount: MAX_OUTBOUND_ATTEMPTS,
      attempts: MAX_OUTBOUND_ATTEMPTS,
      maxAttempts: MAX_OUTBOUND_ATTEMPTS,
      firstAttemptAt: now,
      lockToken: "dead_worker_lock",
      lockExpiresAt: now + 1000,
      createdAt: now,
      updatedAt: now,
    });
    const dispatchRes = await dispatchDueOutboundBatchHandler(
      ctx,
      processRef,
      now + OUTBOUND_LOCK_LEASE_MS + 5000
    );
    expect(dispatchRes.dispatched).toBe(1);
    // Claiming an expired-lease item already at maxAttempts transitions directly to failed with deliveryUncertain=true
    const claimAtCap = await claimOutboundAttemptHandler(
      ctx,
      { queueId: staleId, lockToken: "recovery_lock" },
      now + OUTBOUND_LOCK_LEASE_MS + 5000
    );
    expect(claimAtCap.claimed).toBe(false);
    const staleAfter = await ctx.db.get(staleId);
    expect(staleAfter.status).toBe("failed");
    expect(staleAfter.deliveryUncertain).toBe(true);

    // Past 23h window -> manual retry is blocked to prevent duplicate send past Resend 24h key TTL!
    const past23h = now + OUTBOUND_IDEMPOTENCY_WINDOW_MS + 60_000;
    const expiredRetryTok = await signOutboundRetryToken({
      secret,
      nowMs: past23h,
      payload: {
        userId: "clerk_owner",
        queueId: staleId,
        expectedManualRetryCount: 0,
      },
    });
    await expect(
      retryFailedOutboundHandler(
        ctx,
        { queueId: staleId, retryToken: expiredRetryTok },
        { receiptSecret: secret, nowMs: past23h, processItemRef: processRef }
      )
    ).rejects.toThrow(/24 hours|uncertain/i);

    // Late 2xx completion from original crashed worker STILL commits Sent message rather than losing it!
    const lateComplete = await completeOutboundSendHandler(
      ctx,
      { queueId: staleId, providerMessageId: "resend_late_ok_1" },
      past23h + 1000
    );
    expect(lateComplete.completed).toBe(true);
    expect((await ctx.db.get(staleId)).status).toBe("sent");

    // 6. Fail-closed legacy sender RBAC: outbound row missing both createdByClerkId & valid userId fails terminally
    const orphanSenderId = await ctx.db.insert("outboundQueue", {
      domainId: "dom_1",
      mailboxId: "mb_1",
      idempotencyKey: "idem_orphan_sender_1",
      payloadHash: permHash,
      fromAddress: payloadInput.fromAddress,
      to: ["orphan@partner.test"],
      subject: "Orphan sender",
      bodyText: "Should fail closed",
      status: "queued",
      attemptCount: 0,
      maxAttempts: 5,
      createdAt: past23h + 2000,
      updatedAt: past23h + 2000,
    });
    const orphanClaim = await claimOutboundAttemptHandler(
      ctx,
      { queueId: orphanSenderId, lockToken: "lock_orphan" },
      past23h + 3000
    );
    expect(orphanClaim.claimed).toBe(false);
    expect(orphanClaim.reason).toBe("sender_access_revoked");
    expect((await ctx.db.get(orphanSenderId)).status).toBe("failed");
  });

  test("Cleanup & Dual-Budget Hourly Pruning: mailbox (deleteMessages:false), user removal, domain purge, and stale draft/queue pruning", async () => {
    const now = Date.UTC(2026, 11, 14, 12, 0, 0);
    const old95d = now - 95 * 24 * 60 * 60 * 1000;
    const old20d = now - 20 * 24 * 60 * 60 * 1000;
    const old10d = now - 10 * 24 * 60 * 60 * 1000;
    const nextRef = "internal:cleanup:next";

    // 1. purgeMailboxDataBatch with deleteMessages: false STILL drains drafts, userDraftCounters & draft/queued blobs
    const mbCtx = createFakeCtx(
      {
        domains: [{ _id: "dom_1", name: "clean.test", ownerId: "clerk_1", status: "active" }],
        mailboxes: [{ _id: "mb_1", domainId: "dom_1", name: "a", type: "personal" }],
        messages: [{ _id: "m_keep", domainId: "dom_1", mailboxId: "mb_1", subject: "Keep" }],
        drafts: [
          {
            _id: "d_1",
            domainId: "dom_1",
            mailboxId: "mb_1",
            ownerClerkId: "clerk_1",
            composeKey: "k1",
            mode: "new",
            to: "",
            cc: "",
            subject: "D",
            bodyHtml: "",
            bodyText: "",
            snippet: "",
            attachments: [{ storageId: "st_d1", filename: "a.pdf", contentType: "application/pdf", size: 10 }],
            revision: 1,
            createdAt: now,
            updatedAt: now,
          },
        ],
        userDraftCounters: [
          { _id: "udc_1", ownerClerkId: "clerk_1", mailboxId: "mb_1", domainId: "dom_1", draftCount: 1, updatedAt: now },
        ],
        storedAttachments: [
          { _id: "sa_d1", storageId: "st_d1", domainId: "dom_1", mailboxId: "mb_1", uploadedByClerkId: "clerk_1", filename: "a.pdf", contentType: "application/pdf", size: 10, status: "draft", draftId: "d_1", createdAt: now },
          { _id: "sa_q1", storageId: "st_q1", domainId: "dom_1", mailboxId: "mb_1", uploadedByClerkId: "clerk_1", filename: "b.pdf", contentType: "application/pdf", size: 10, status: "queued", outboundId: "oq_1", createdAt: now },
        ],
        outboundQueue: [
          { _id: "oq_1", domainId: "dom_1", mailboxId: "mb_1", senderClerkId: "clerk_1", idempotencyKey: "k", fromAddress: "a@b.test", to: ["x@y.test"], subject: "Q", status: "failed", attempts: 1, maxAttempts: 5, createdAt: now },
        ],
        mailboxCounters: [],
        mailboxInvitations: [],
        mailboxAccess: [],
      },
      null,
      {
        st_d1: { size: 10, blob: new Blob(["1"]) },
        st_q1: { size: 10, blob: new Blob(["2"]) },
      }
    );

    for (let i = 0; i < 10; i++) {
      const step = await purgeMailboxDataBatch(
        mbCtx,
        { mailboxId: "mb_1", deleteMessages: false },
        nextRef
      );
      if (step.done) break;
    }
    expect(mbCtx.tables.get("messages")).toHaveLength(1); // preserved!
    expect(mbCtx.tables.get("drafts")).toHaveLength(0);
    expect(mbCtx.tables.get("userDraftCounters")).toHaveLength(0);
    expect(mbCtx.tables.get("outboundQueue")).toHaveLength(0);
    expect(mbCtx.deletedStorageIds).toContain("st_d1");
    expect(mbCtx.deletedStorageIds).toContain("st_q1");

    // 2. purgeUserAccessBatch with clerkId drains deleted user's private drafts & counters
    const userCtx = createFakeCtx(
      {
        drafts: [
          { _id: "d_u1", domainId: "dom_1", mailboxId: "mb_1", ownerClerkId: "clerk_gone", composeKey: "k", mode: "new", to: "", cc: "", subject: "U", bodyHtml: "", bodyText: "", snippet: "", attachments: [], revision: 1, createdAt: now, updatedAt: now },
        ],
        storedAttachments: [
          { _id: "sa_u1", storageId: "st_u1", domainId: "dom_1", mailboxId: "mb_1", uploadedByClerkId: "clerk_gone", filename: "u.pdf", contentType: "application/pdf", size: 10, status: "draft", draftId: "d_u1", createdAt: now },
        ],
        userDraftCounters: [
          { _id: "udc_u1", ownerClerkId: "clerk_gone", mailboxId: "mb_1", domainId: "dom_1", draftCount: 1, updatedAt: now },
        ],
        mailboxAccess: [
          { _id: "ma_u1", mailboxId: "mb_1", userId: "u_gone", role: "member", createdAt: now },
        ],
      },
      null,
      { st_u1: { size: 10, blob: new Blob(["u"]) } }
    );
    for (let i = 0; i < 6; i++) {
      const step = await purgeUserAccessBatch(
        userCtx,
        { userId: "u_gone", clerkId: "clerk_gone" },
        nextRef
      );
      if (step.done) break;
    }
    expect(userCtx.tables.get("drafts")).toHaveLength(0);
    expect(userCtx.tables.get("userDraftCounters")).toHaveLength(0);
    expect(userCtx.tables.get("mailboxAccess")).toHaveLength(0);
    expect(userCtx.deletedStorageIds).toContain("st_u1");

    // 3. pruneStaleDraftsAndQueueBatch prunes >90d drafts, >7d sent/cancelled, >14d failed and updates counters
    const pruneCtx = createFakeCtx(
      {
        drafts: [
          { _id: "d_old", domainId: "dom_1", mailboxId: "mb_1", ownerClerkId: "clerk_1", composeKey: "old", mode: "new", to: "", cc: "", subject: "Old", bodyHtml: "", bodyText: "", snippet: "", attachments: [{ storageId: "st_old_d", filename: "old.pdf", contentType: "application/pdf", size: 10 }], revision: 1, createdAt: old95d, updatedAt: old95d },
          { _id: "d_fresh", domainId: "dom_1", mailboxId: "mb_1", ownerClerkId: "clerk_1", composeKey: "fresh", mode: "new", to: "", cc: "", subject: "Fresh", bodyHtml: "", bodyText: "", snippet: "", attachments: [], revision: 1, createdAt: now - 1000, updatedAt: now - 1000 },
        ],
        userDraftCounters: [
          { _id: "udc_p", ownerClerkId: "clerk_1", mailboxId: "mb_1", domainId: "dom_1", count: 2, updatedAt: now },
        ],
        outboundQueue: [
          { _id: "oq_old_sent", domainId: "dom_1", mailboxId: "mb_1", senderClerkId: "clerk_1", idempotencyKey: "s1", fromAddress: "a@b.test", to: ["x@y.test"], subject: "S", status: "sent", attempts: 1, maxAttempts: 5, createdAt: old10d, updatedAt: old10d },
          { _id: "oq_old_fail", domainId: "dom_1", mailboxId: "mb_1", senderClerkId: "clerk_1", idempotencyKey: "f1", fromAddress: "a@b.test", to: ["x@y.test"], subject: "F", status: "failed", attempts: 5, maxAttempts: 5, createdAt: old20d, updatedAt: old20d },
          { _id: "oq_recent_fail", domainId: "dom_1", mailboxId: "mb_1", senderClerkId: "clerk_1", idempotencyKey: "f2", fromAddress: "a@b.test", to: ["x@y.test"], subject: "F2", status: "failed", attempts: 5, maxAttempts: 5, createdAt: now - 1000, updatedAt: now - 1000 },
        ],
        storedAttachments: [
          { _id: "sa_old_d", storageId: "st_old_d", domainId: "dom_1", mailboxId: "mb_1", uploadedByClerkId: "clerk_1", filename: "old.pdf", contentType: "application/pdf", size: 10, status: "draft", draftId: "d_old", createdAt: old95d },
          { _id: "sa_old_f", storageId: "st_old_f", domainId: "dom_1", mailboxId: "mb_1", uploadedByClerkId: "clerk_1", filename: "fail.pdf", contentType: "application/pdf", size: 10, status: "queued", outboundId: "oq_old_fail", createdAt: old20d },
        ],
        mailboxCounters: [
          { _id: "mc_p", mailboxId: "mb_1", domainId: "dom_1", unreadInbox: 0, unreadSpam: 0, outboundPending: 0, outboundFailed: 2, updatedAt: now },
        ],
      },
      null,
      {
        st_old_d: { size: 10, blob: new Blob(["old_d"]) },
        st_old_f: { size: 10, blob: new Blob(["old_f"]) },
      }
    );

    const pruneStages = [];
    for (let i = 0; i < 10; i++) {
      const step = await pruneStaleDraftsAndQueueBatch(
        pruneCtx,
        { depth: i },
        nextRef,
        now
      );
      pruneStages.push(step);
      if (step.done) break;
    }
    expect(pruneStages.some((s) => s.stage === "drafts" && s.deleted === 1)).toBe(true);
    expect(pruneStages.some((s) => s.stage === "outbound_sent" && s.deleted === 1)).toBe(true);
    expect(pruneStages.some((s) => s.stage === "outbound_failed" && s.deleted === 1)).toBe(true);
    expect(pruneCtx.tables.get("drafts").map((d) => d._id)).toEqual(["d_fresh"]);
    expect(pruneCtx.tables.get("outboundQueue").map((q) => q._id)).toEqual(["oq_recent_fail"]);
    expect(pruneCtx.deletedStorageIds).toContain("st_old_d");
    expect(pruneCtx.deletedStorageIds).toContain("st_old_f");
    expect((await pruneCtx.db.get("udc_p")).count).toBe(1);
    expect((await pruneCtx.db.get("mc_p")).outboundFailed).toBe(1);
  });

  test("Pro-gate HMAC token signing, verification, domain isolation, and Convex/Web cross-runtime parity", async () => {
    const secret = "test-shared-secret-pro-gate-v1";
    const now = Date.UTC(2026, 11, 14, 18, 0, 0);
    const payload = {
      userId: "clerk_pro_1",
      mailboxId: "mailboxes_1",
      action: "labels:create",
      targetId: "receipts",
    };

    expect(resolveProGateSecret({ SENT_RECEIPT_SECRET: " s1 ", RESEND_API_KEY: "r1" })).toBe("s1");
    expect(resolveProGateSecret({ RESEND_API_KEY: " r1 " })).toBe("r1");
    expect(resolveProGateSecret({})).toBeNull();
    expect(webResolveProGateSecret({ RESEND_API_KEY: " r1 " })).toBe("r1");

    const convexTok = await signProGateToken({ secret, payload, nowMs: now });
    const webTok = await webSignProGateToken({ secret, payload, nowMs: now });
    expect(convexTok).toBe(webTok);

    // Cross-runtime verify succeeds
    expect(await verifyProGateToken({ secret, token: webTok, payload, nowMs: now + 1000 })).toEqual({ ok: true });
    expect(await webVerifyProGateToken({ secret, token: convexTok, payload, nowMs: now + 1000 })).toEqual({ ok: true });

    // Tampered userId, mailboxId, action, targetId, or expired token all fail closed
    expect((await verifyProGateToken({ secret, token: webTok, payload: { ...payload, userId: "clerk_other" }, nowMs: now })).ok).toBe(false);
    expect((await verifyProGateToken({ secret, token: webTok, payload: { ...payload, mailboxId: "mailboxes_2" }, nowMs: now })).ok).toBe(false);
    expect((await verifyProGateToken({ secret, token: webTok, payload: { ...payload, action: "labels:rename" }, nowMs: now })).ok).toBe(false);
    expect((await verifyProGateToken({ secret, token: webTok, payload: { ...payload, targetId: "other" }, nowMs: now })).ok).toBe(false);
    expect((await verifyProGateToken({ secret, token: webTok, payload, nowMs: now + PRO_GATE_TOKEN_TTL_MS + 1000 })).ok).toBe(false);
    expect((await verifyProGateToken({ secret: null, token: webTok, payload, nowMs: now })).ok).toBe(false);

    // Domain isolation: outbound retry token cannot verify as a Pro gate token
    const retryTok = await signOutboundRetryToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_pro_1", queueId: "oq_1", expectedManualRetryCount: 0 },
    });
    expect((await verifyProGateToken({ secret, token: retryTok, payload, nowMs: now })).ok).toBe(false);
  });

  test("Custom Webmail Labels: Pro-gated CRUD, O(1) rename, messageLabels zero-filter folder & isTrashed sync, purgeLabelData, RBAC, and legacy updateLabels lockdown", async () => {
    const secret = "test-pro-gate-secret-labels";
    const now = Date.UTC(2026, 11, 14, 18, 30, 0);
    const ownerIdentity = { subject: "clerk_owner", email: "owner@acme.test", emailVerified: true };
    const readonlyIdentity = { subject: "clerk_ro", email: "ro@acme.test", emailVerified: true };
    const purgeRef = "internal:cleanup:purgeLabelData";

    const baseTables = {
      domains: [{ _id: "domains_1", name: "acme.test", ownerId: "clerk_owner", status: "active" }],
      users: [{ _id: "users_ro", clerkId: "clerk_ro", email: "ro@acme.test", name: "RO", createdAt: now }],
      mailboxes: [
        { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: now },
        { _id: "mailboxes_2", domainId: "domains_1", name: "sales", type: "personal", createdAt: now },
        { _id: "mailboxes_alias", domainId: "domains_1", name: "info", type: "alias", forwardTo: ["support@acme.test"], createdAt: now },
      ],
      mailboxAccess: [
        { _id: "ma_ro", userId: "users_ro", mailboxId: "mailboxes_1", role: "readonly", createdAt: now },
      ],
      messages: [
        {
          _id: "messages_1",
          domainId: "domains_1",
          mailboxId: "mailboxes_1",
          messageId: "<m1@acme.test>",
          from: { address: "billing@stripe.com" },
          to: [{ address: "support@acme.test" }],
          subject: "Receipt #1",
          bodyHtml: "<p>Secret HTML</p>",
          bodyText: "Secret body",
          authHeaders: "Authentication-Results: spf=pass",
          snippet: "Receipt #1",
          attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 100, storageId: "st_1" }],
          labels: ["LegacyKeep", "LegacyDrop"],
          isRead: false,
          isStarred: false,
          isArchived: false,
          isDraft: false,
          isSent: false,
          isSpam: false,
          isTrashed: false,
          date: now,
          receivedAt: now,
        },
        {
          _id: "messages_mb2",
          domainId: "domains_1",
          mailboxId: "mailboxes_2",
          messageId: "<m2@acme.test>",
          from: { address: "a@b.test" },
          to: [{ address: "sales@acme.test" }],
          subject: "Other mailbox",
          snippet: "Other",
          attachments: [],
          labels: [],
          isRead: false,
          isStarred: false,
          isArchived: false,
          isDraft: false,
          isSent: false,
          isSpam: false,
          isTrashed: false,
          date: now,
          receivedAt: now,
        },
      ],
      labels: [],
      messageLabels: [],
      inboxRules: [],
      mailboxCounters: [
        { _id: "mc_1", mailboxId: "mailboxes_1", domainId: "domains_1", unreadInbox: 1, unreadSpam: 0, updatedAt: now },
      ],
    };

    const ctx = createFakeCtx(baseTables, ownerIdentity);
    const deps = { proGateSecret: secret, nowMs: now };

    // 1. Create rejects bad Pro token, alias mailbox, and readonly role
    await expect(
      createLabelHandler(ctx, { mailboxId: "mailboxes_1", name: "Receipts", color: "emerald", proGateToken: "bad" }, deps)
    ).rejects.toThrow(/Unauthorized/i);

    const aliasTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_alias", action: "labels:create", targetId: "receipts" },
    });
    await expect(
      createLabelHandler(ctx, { mailboxId: "mailboxes_alias", name: "Receipts", color: "emerald", proGateToken: aliasTok }, deps)
    ).rejects.toThrow(/Alias mailboxes/i);

    const roCtx = createFakeCtx(baseTables, readonlyIdentity);
    const roTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_ro", mailboxId: "mailboxes_1", action: "labels:create", targetId: "receipts" },
    });
    await expect(
      createLabelHandler(roCtx, { mailboxId: "mailboxes_1", name: "Receipts", color: "emerald", proGateToken: roTok }, deps)
    ).rejects.toThrow(/Member access required/i);

    // 2. Create succeeds & enforces case-insensitive uniqueness
    const createTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:create", targetId: "receipts" },
    });
    const receiptsLabel = await createLabelHandler(
      ctx,
      { mailboxId: "mailboxes_1", name: "Receipts", color: "emerald", proGateToken: createTok },
      deps
    );
    expect(receiptsLabel.name).toBe("Receipts");
    expect(receiptsLabel.normalizedName).toBe("receipts");

    await expect(
      createLabelHandler(ctx, { mailboxId: "mailboxes_1", name: "  RECEIPTS ", color: "blue", proGateToken: createTok }, deps)
    ).rejects.toThrow(/already exists/i);

    // 3. O(1) rename allows case-only change & recolor
    const renameTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:rename", targetId: receiptsLabel._id },
    });
    const renamed = await renameLabelHandler(
      ctx,
      { mailboxId: "mailboxes_1", labelId: receiptsLabel._id, name: "receipts", color: "indigo", proGateToken: renameTok },
      deps
    );
    expect(renamed.name).toBe("receipts");
    expect(renamed.color).toBe("indigo");

    // 4. Apply label to message (idempotent; cross-mailbox rejected)
    const applyTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:apply", targetId: `messages_1:${receiptsLabel._id}` },
    });
    const firstApply = await applyLabelToMessageHandler(
      ctx,
      { mailboxId: "mailboxes_1", messageId: "messages_1", labelId: receiptsLabel._id, proGateToken: applyTok },
      deps
    );
    expect(firstApply).toEqual({ success: true, alreadyApplied: false });
    const dupApply = await applyLabelToMessageHandler(
      ctx,
      { mailboxId: "mailboxes_1", messageId: "messages_1", labelId: receiptsLabel._id, proGateToken: applyTok },
      deps
    );
    expect(dupApply).toEqual({ success: true, alreadyApplied: true });
    expect(ctx.tables.get("messageLabels")).toHaveLength(1);

    const crossMbTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:apply", targetId: `messages_mb2:${receiptsLabel._id}` },
    });
    await expect(
      applyLabelToMessageHandler(ctx, { mailboxId: "mailboxes_1", messageId: "messages_mb2", labelId: receiptsLabel._id, proGateToken: crossMbTok }, deps)
    ).rejects.toThrow(/Unauthorized: Message not found or access denied/i);

    // 5. listMessagesByLabel strips heavy/sensitive fields & bogus labelId degrades safely to null/[]
    const labelMsgs = await listMessagesByLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: receiptsLabel._id });
    expect(labelMsgs).toHaveLength(1);
    expect("bodyHtml" in labelMsgs[0]).toBe(false);
    expect("authHeaders" in labelMsgs[0]).toBe(false);
    expect("storageId" in labelMsgs[0].attachments[0]).toBe(false);
    expect(await getLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: "not-a-valid-id" })).toBeNull();
    expect(await listMessagesByLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: "not-a-valid-id" })).toEqual([]);
    expect(await listLabelsByMailboxHandler(ctx, { mailboxId: "mailboxes_1" })).toHaveLength(1);

    // 6. Trash & Restore sync messageLabels.isTrashed
    await trashMessageHandler(ctx, { messageId: "messages_1" });
    expect(ctx.tables.get("messageLabels")[0].isTrashed).toBe(true);
    expect(await listMessagesByLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: receiptsLabel._id })).toHaveLength(0);

    await restoreMessageHandler(ctx, { messageId: "messages_1" });
    expect(ctx.tables.get("messageLabels")[0].isTrashed).toBe(false);
    expect(await listMessagesByLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: receiptsLabel._id })).toHaveLength(1);

    // 7. Legacy updateLabels is strictly removal-only (zero Pro bypass / replacement!)
    await expect(
      hardenedRemoveLegacyLabelsHandler(ctx, { messageId: "messages_1", labels: ["LegacyKeep", "InjectedNew"] })
    ).rejects.toThrow(/Pro custom labels API/i);
    await hardenedRemoveLegacyLabelsHandler(ctx, { messageId: "messages_1", labels: ["LegacyKeep"] });
    expect((await ctx.db.get("messages_1")).labels).toEqual(["LegacyKeep"]);

    // 8. Delete label removes parent first, disables 0-action stopProcessing rule, and schedules null-safe purgeLabelData
    const ruleTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:create", targetId: "receipt rule" },
    });
    const receiptRule = await createRuleHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        name: "Receipt Rule",
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "stripe.com" },
        actions: { applyLabelId: receiptsLabel._id },
        stopProcessing: true,
        proGateToken: ruleTok,
      },
      deps
    );
    expect(receiptRule.enabled).toBe(true);

    // Add an orphan messageLabels row pointing to a deleted message to verify null-safe purgeLabelData
    await ctx.db.insert("messageLabels", {
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      labelId: receiptsLabel._id,
      messageId: "messages_deleted_ghost",
      isTrashed: false,
      receivedAt: now - 1000,
    });

    // Live label guard prevents accidental purge before deletion
    expect(await purgeLabelDataBatch(ctx, { labelId: receiptsLabel._id }, purgeRef)).toEqual({ done: true, deleted: 0 });

    const delRes = await removeLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: receiptsLabel._id }, purgeRef, now + 5000);
    expect(delRes).toEqual({ success: true, updatedRules: 1 });
    expect(await ctx.db.get(receiptsLabel._id)).toBeNull();
    const ruleAfterDel = await ctx.db.get(receiptRule._id);
    expect(ruleAfterDel.actions.applyLabelId).toBeUndefined();
    expect(ruleAfterDel.enabled).toBe(false); // 0-action stopProcessing rule disabled!
    expect(ctx.scheduled.some((s) => s.ref === purgeRef)).toBe(true);

    // Deleting a label referenced by a rule WITH another action (e.g. star: true) strips applyLabelId while keeping enabled: true!
    const keepLblTok = await signProGateToken({
      secret,
      nowMs: now + 6000,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:create", targetId: "temp" },
    });
    const tempLabel = await createLabelHandler(
      ctx,
      { mailboxId: "mailboxes_1", name: "Temp", color: "cyan", proGateToken: keepLblTok },
      { proGateSecret: secret, nowMs: now + 6000 }
    );
    const multiActRuleTok = await signProGateToken({
      secret,
      nowMs: now + 6000,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:create", targetId: "label and star" },
    });
    const multiActRule = await createRuleHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        name: "Label and Star",
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "vip@acme.test" },
        actions: { applyLabelId: tempLabel._id, star: true },
        proGateToken: multiActRuleTok,
      },
      { proGateSecret: secret, nowMs: now + 6000 }
    );
    await removeLabelHandler(ctx, { mailboxId: "mailboxes_1", labelId: tempLabel._id }, purgeRef, now + 7000);
    const multiAfter = await ctx.db.get(multiActRule._id);
    expect(multiAfter.actions.applyLabelId).toBeUndefined();
    expect(multiAfter.actions.star).toBe(true);
    expect(multiAfter.enabled).toBe(true);

    const purgeStep = await purgeLabelDataBatch(ctx, { labelId: receiptsLabel._id }, purgeRef);
    expect(purgeStep).toEqual({ done: true, deleted: 2 });
    expect(ctx.tables.get("messageLabels")).toHaveLength(0);
    expect((await ctx.db.get("messages_1")).labelIds).toEqual([]);

    // Permanent delete helper cleans messageLabels
    await ctx.db.insert("messageLabels", {
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      labelId: "labels_x",
      messageId: "messages_1",
      isTrashed: true,
      receivedAt: now,
    });
    expect(await deleteMessageLabelsForMessage(ctx, "messages_1")).toBe(1);
    expect(ctx.tables.get("messageLabels")).toHaveLength(0);

    // Downgrade-safe removeFromMessage works even when label doc is already gone
    await ctx.db.patch("messages_1", { labelIds: ["labels_gone"] });
    await removeLabelFromMessageHandler(ctx, { mailboxId: "mailboxes_1", messageId: "messages_1", labelId: "labels_gone" });
    expect((await ctx.db.get("messages_1")).labelIds).toEqual([]);
  });

  test("Inbox Rules matching unit tests: from/to/cc/subject/hasAttachment, spoofing defense, all/any, priority, stopProcessing, and <= 10 deduped labels cap", () => {
    const sampleMsg = {
      from: { name: "ceo@acme.com", address: "phisher@evil.test" },
      to: [{ name: "Billing Team", address: "support@acme.test" }],
      cc: [{ name: "Finance", address: "billing@acme.test" }],
      subject: "Quarterly Invoice #42",
      hasAttachment: true,
    };

    // Display-name spoofing MUST NOT match fromContains!
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "ceo@acme.com" },
      })
    ).toBe(false);
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "EVIL.TEST" },
      })
    ).toBe(true);

    // toContains matches to[] & cc[] addresses per recipient, never display names or cross-recipient concat
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { toContains: "billing@acme.test" },
      })
    ).toBe(true);
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { toContains: "Billing Team" },
      })
    ).toBe(false);
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { toContains: "acme.test,billing" },
      })
    ).toBe(false);

    // Subject + hasAttachment + all vs any + empty-condition safety
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { subjectContains: "invoice", hasAttachment: true },
      })
    ).toBe(true);
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { subjectContains: "invoice", hasAttachment: false },
      })
    ).toBe(false);
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "any",
        conditions: { fromContains: "nope@x.test", subjectContains: "INVOICE" },
      })
    ).toBe(true);
    // 0 active conditions NEVER match (no [].every() === true vacuous catch-all!)
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "   " },
      })
    ).toBe(false);
    // Disabled rule never matches
    expect(
      matchesInboxRule(sampleMsg, {
        enabled: false,
        matchMode: "all",
        conditions: { subjectContains: "invoice" },
      })
    ).toBe(false);

    // stopProcessing ONLY stops when the rule matches; duplicate labels deduplicated
    const evalRes = evaluateInboxRules(sampleMsg, [
      {
        _id: "r_nonmatch_stop",
        enabled: true,
        priority: 0,
        matchMode: "all",
        conditions: { fromContains: "does-not-match" },
        actions: { archive: true },
        stopProcessing: true,
      },
      {
        _id: "r_1",
        enabled: true,
        priority: 1,
        matchMode: "all",
        conditions: { subjectContains: "invoice" },
        actions: { applyLabelId: "lbl_1", star: true },
      },
      {
        _id: "r_2_dup_label_and_stop",
        enabled: true,
        priority: 2,
        matchMode: "all",
        conditions: { hasAttachment: true },
        actions: { applyLabelId: "lbl_1", markRead: true },
        stopProcessing: true,
      },
      {
        _id: "r_3_blocked_by_stop",
        enabled: true,
        priority: 3,
        matchMode: "all",
        conditions: { subjectContains: "invoice" },
        actions: { applyLabelId: "lbl_2", archive: true },
      },
    ]);
    expect(evalRes).toEqual({
      matchedRuleIds: ["r_1", "r_2_dup_label_and_stop"],
      appliedLabelIds: ["lbl_1"],
      isArchived: false,
      isRead: true,
      isStarred: true,
    });

    // Bounded <= 10 unique labels applied even if 15 rules match
    const fifteenRules = Array.from({ length: 15 }, (_, i) => ({
      _id: `r_${i}`,
      enabled: true,
      priority: i,
      matchMode: "all",
      conditions: { hasAttachment: true },
      actions: { applyLabelId: `lbl_${i}` },
    }));
    const cappedRes = evaluateInboxRules(sampleMsg, fifteenRules);
    expect(cappedRes.appliedLabelIds).toHaveLength(10);
  });

  test("Inbound server-side rule execution, unread counter accuracy, spam isolation, Svix idempotency, rules CRUD/reorder, and domain/mailbox cleanup", async () => {
    const secret = "test-pro-gate-secret-rules";
    const now = Date.UTC(2026, 11, 14, 19, 0, 0);
    const ownerIdentity = { subject: "clerk_owner", email: "owner@acme.test", emailVerified: true };
    const deps = { proGateSecret: secret, nowMs: now };

    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "domains_1",
            name: "acme.test",
            ownerId: "clerk_owner",
            status: "active",
            config: { spamThreshold: 0.7, largeFileStrategy: "store", maxAttachmentSize: 10 * 1024 * 1024 },
          },
        ],
        mailboxes: [
          { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: now },
          { _id: "mailboxes_2", domainId: "domains_1", name: "sales", type: "personal", createdAt: now },
        ],
        users: [],
        mailboxAccess: [],
        messages: [],
        labels: [],
        messageLabels: [],
        inboxRules: [],
        storedAttachments: [],
        mailboxCounters: [
          { _id: "mc_1", mailboxId: "mailboxes_1", domainId: "domains_1", unreadInbox: 0, unreadSpam: 0, updatedAt: now },
        ],
        domainDailyStats: [],
        mailboxDailyStats: [],
      },
      ownerIdentity
    );

    const lblTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "labels:create", targetId: "invoices" },
    });
    const invoicesLabel = await createLabelHandler(
      ctx,
      { mailboxId: "mailboxes_1", name: "Invoices", color: "amber", proGateToken: lblTok },
      deps
    );

    // Create 2 rules (first auto-labels + archives + marks read + stars)
    const r1Tok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:create", targetId: "auto-file invoices" },
    });
    const r1 = await createRuleHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        name: "Auto-file Invoices",
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "stripe.com", subjectContains: "invoice", hasAttachment: true },
        actions: { applyLabelId: invoicesLabel._id, archive: true, markRead: true, star: true },
        proGateToken: r1Tok,
      },
      deps
    );

    const r2Tok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:create", targetId: "vip star" },
    });
    const r2 = await createRuleHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        name: "VIP Star",
        enabled: true,
        matchMode: "any",
        conditions: { fromContains: "vip@partner.test" },
        actions: { star: true },
        proGateToken: r2Tok,
      },
      deps
    );

    // Reject empty conditions, empty actions, foreign labelId, duplicate reorder IDs
    await expect(
      createRuleHandler(
        ctx,
        {
          mailboxId: "mailboxes_1",
          name: "Bad",
          enabled: true,
          matchMode: "all",
          conditions: { fromContains: "   " },
          actions: { star: true },
          proGateToken: r2Tok,
        },
        deps
      )
    ).rejects.toThrow(/at least one condition/i);

    const reorderTok = await signProGateToken({
      secret,
      nowMs: now,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:reorder", targetId: `${r2._id},${r1._id}` },
    });
    await reorderRulesHandler(
      ctx,
      { mailboxId: "mailboxes_1", orderedRuleIds: [r2._id, r1._id], proGateToken: reorderTok },
      deps
    );
    expect((await ctx.db.get(r2._id)).priority).toBe(0);
    expect((await ctx.db.get(r1._id)).priority).toBe(1);

    // 1. Matching non-spam inbound message -> label + archive + markRead + star applied atomically; unreadInbox stays 0!
    const inboundRes = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<inv-1@stripe.com>",
        providerMessageId: "resend:inv_1",
        from: { name: "Stripe Billing", address: "billing@stripe.com" },
        to: [{ address: "support@acme.test" }],
        subject: "Your Stripe Invoice",
        bodyText: "Attached",
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 2048 }],
        date: now,
        isSpam: false,
      },
      now
    );
    expect(inboundRes.deduplicated).toBe(false);
    const savedMsg = await ctx.db.get(inboundRes.messageId);
    expect(savedMsg.labelIds).toEqual([invoicesLabel._id]);
    expect(savedMsg.isArchived).toBe(true);
    expect(savedMsg.isRead).toBe(true);
    expect(savedMsg.isStarred).toBe(true);
    expect(ctx.tables.get("messageLabels")).toHaveLength(1);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(0);

    // 2. Svix retry hits providerMessageId idempotency -> zero duplicate messages or messageLabels!
    const retryRes = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<inv-1@stripe.com>",
        providerMessageId: "resend:inv_1",
        from: { address: "billing@stripe.com" },
        to: [{ address: "support@acme.test" }],
        subject: "Your Stripe Invoice",
        bodyText: "Attached",
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 2048 }],
        date: now,
        isSpam: false,
      },
      now + 1000
    );
    expect(retryRes.deduplicated).toBe(true);
    expect(ctx.tables.get("messageLabels")).toHaveLength(1);

    // 2b. Legacy by_mailbox_message_id idempotency (omitting providerMessageId) also skips re-running rules
    const legacyFirst = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<legacy-inv-1@stripe.com>",
        from: { address: "billing@stripe.com" },
        to: [{ address: "support@acme.test" }],
        subject: "Legacy Invoice",
        bodyText: "Attached",
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 500 }],
        date: now + 1200,
        isSpam: false,
      },
      now + 1200
    );
    expect(legacyFirst.deduplicated).toBe(false);
    expect(ctx.tables.get("messageLabels")).toHaveLength(2);
    const legacyRetry = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<legacy-inv-1@stripe.com>",
        from: { address: "billing@stripe.com" },
        to: [{ address: "support@acme.test" }],
        subject: "Legacy Invoice",
        bodyText: "Attached",
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 500 }],
        date: now + 1300,
        isSpam: false,
      },
      now + 1300
    );
    expect(legacyRetry.deduplicated).toBe(true);
    expect(ctx.tables.get("messageLabels")).toHaveLength(2);

    // 2c. TOCTOU safety: if a rule's applyLabelId points to a concurrently deleted or foreign-mailbox label, inbound silently skips it without dangling IDs/join rows
    const foreignLabelId = await ctx.db.insert("labels", {
      domainId: "domains_1",
      mailboxId: "mailboxes_2",
      name: "Foreign",
      normalizedName: "foreign",
      color: "rose",
      createdAt: now,
      updatedAt: now,
    });
    const staleRuleId = await ctx.db.insert("inboxRules", {
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      name: "Stale/Foreign Label Rule",
      enabled: true,
      priority: 99,
      matchMode: "all",
      conditions: { fromContains: "toctou@partner.test" },
      actions: { applyLabelId: foreignLabelId, star: true },
      createdAt: now,
      updatedAt: now,
    });
    const deletedGhostRuleId = await ctx.db.insert("inboxRules", {
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      name: "Deleted Label Rule",
      enabled: true,
      priority: 100,
      matchMode: "all",
      conditions: { fromContains: "toctou@partner.test" },
      actions: { applyLabelId: "labels_concurrently_deleted" },
      createdAt: now,
      updatedAt: now,
    });
    const toctouInbound = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<toctou-1@partner.test>",
        providerMessageId: "resend:toctou_1",
        from: { address: "toctou@partner.test" },
        to: [{ address: "support@acme.test" }],
        subject: "TOCTOU check",
        bodyText: "Hi",
        attachments: [],
        date: now + 1500,
        isSpam: false,
      },
      now + 1500
    );
    const toctouDoc = await ctx.db.get(toctouInbound.messageId);
    expect(toctouDoc.isStarred).toBe(true);
    expect(toctouDoc.labelIds).toBeUndefined();
    expect(ctx.tables.get("messageLabels")).toHaveLength(2);
    await ctx.db.delete(staleRuleId);
    await ctx.db.delete(deletedGhostRuleId);

    // 3. Spam message (via spamScore >= spamThreshold) SKIPS rules (no isSpam && isArchived corruption!)
    const spamRes = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_1",
        messageId: "<spam-inv@stripe.com>",
        providerMessageId: "resend:spam_1",
        from: { address: "billing@stripe.com" },
        to: [{ address: "support@acme.test" }],
        subject: "Fake Invoice",
        bodyText: "Phishing",
        attachments: [{ filename: "bad.pdf", contentType: "application/pdf", size: 100 }],
        date: now,
        isSpam: false,
        spamScore: 0.9,
      },
      now + 2000
    );
    const spamDoc = await ctx.db.get(spamRes.messageId);
    expect(spamDoc.isSpam).toBe(true);
    expect(spamDoc.isArchived).toBe(false);
    expect(spamDoc.isRead).toBe(false);
    expect(spamDoc.labelIds).toBeUndefined();
    expect((await ctx.db.get("mc_1")).unreadSpam).toBe(1);

    // 4. Multi-mailbox isolation: inbound mail to mailboxes_2 does NOT run mailboxes_1 rules
    const mb2Res = await createInboundMessageHandler(
      ctx,
      {
        domainId: "domains_1",
        mailboxId: "mailboxes_2",
        messageId: "<mb2-inv@stripe.com>",
        providerMessageId: "resend:mb2_1",
        from: { address: "billing@stripe.com" },
        to: [{ address: "sales@acme.test" }],
        subject: "Your Stripe Invoice",
        bodyText: "Attached",
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 2048 }],
        date: now,
        isSpam: false,
      },
      now + 3000
    );
    const mb2Doc = await ctx.db.get(mb2Res.messageId);
    expect(mb2Doc.isArchived).toBe(false);
    expect(mb2Doc.labelIds).toBeUndefined();

    // 5. Downgrade-safe disable & Pro-gated update & delete
    await disableRuleHandler(ctx, { mailboxId: "mailboxes_1", ruleId: r1._id }, now + 4000);
    expect((await ctx.db.get(r1._id)).enabled).toBe(false);

    const updTok = await signProGateToken({
      secret,
      nowMs: now + 5000,
      payload: { userId: "clerk_owner", mailboxId: "mailboxes_1", action: "rules:update", targetId: r1._id },
    });
    const updatedR1 = await updateRuleHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        ruleId: r1._id,
        name: "Auto-file Invoices v2",
        enabled: true,
        matchMode: "all",
        conditions: { fromContains: "stripe.com" },
        actions: { archive: true },
        proGateToken: updTok,
      },
      { proGateSecret: secret, nowMs: now + 5000 }
    );
    expect(updatedR1.name).toBe("Auto-file Invoices v2");
    expect(updatedR1.actions.applyLabelId).toBeUndefined(); // wholesale replacement cleared label!
    expect(await listRulesByMailboxHandler(ctx, { mailboxId: "mailboxes_1" })).toHaveLength(2);

    await removeRuleHandler(ctx, { mailboxId: "mailboxes_1", ruleId: r2._id });
    expect(await listRulesByMailboxHandler(ctx, { mailboxId: "mailboxes_1" })).toHaveLength(1);

    // 6. purgeMailboxDataBatch (deleteMessages: false, WITH mailboxAccess present!) drains messageLabels, inboxRules & labels BEFORE Stage 5!
    await ctx.db.insert("mailboxAccess", {
      userId: "users_1",
      mailboxId: "mailboxes_1",
      role: "member",
      createdAt: now,
    });
    const nextRef = "internal:cleanup:next";
    for (let i = 0; i < 15; i++) {
      const step = await purgeMailboxDataBatch(
        ctx,
        { mailboxId: "mailboxes_1", deleteMessages: false },
        nextRef
      );
      if (step.done) break;
    }
    expect(ctx.tables.get("messageLabels")).toHaveLength(0);
    expect(ctx.tables.get("inboxRules")).toHaveLength(0);
    // mailboxes_1 labels drained completely while mailboxes_2's foreignLabelId stays intact
    expect(ctx.tables.get("labels").filter((l) => l.mailboxId === "mailboxes_1")).toHaveLength(0);
    expect(ctx.tables.get("labels").map((l) => l._id)).toEqual([foreignLabelId]);
    expect(ctx.tables.get("mailboxAccess")).toHaveLength(0);

    // 7. purgeDomainDataBatch also drains labels, inboxRules, and messageLabels BEFORE Stage 7
    const domCtx = createFakeCtx({
      domains: [{ _id: "domains_d", name: "bye.test", ownerId: "clerk_owner", status: "active" }],
      mailboxes: [{ _id: "mailboxes_d", domainId: "domains_d", name: "hi", type: "personal", createdAt: now }],
      labels: [{ _id: "labels_d", domainId: "domains_d", mailboxId: "mailboxes_d", name: "X", normalizedName: "x", color: "blue", createdAt: now, updatedAt: now }],
      inboxRules: [{ _id: "rules_d", domainId: "domains_d", mailboxId: "mailboxes_d", name: "R", enabled: true, priority: 0, matchMode: "all", conditions: { fromContains: "a" }, actions: { star: true }, createdAt: now, updatedAt: now }],
      messageLabels: [{ _id: "ml_d", domainId: "domains_d", mailboxId: "mailboxes_d", labelId: "labels_d", messageId: "messages_d", isTrashed: false, receivedAt: now }],
    });
    for (let i = 0; i < 15; i++) {
      const step = await purgeDomainDataBatch(domCtx, { domainId: "domains_d" }, nextRef);
      if (step.done) break;
    }
    expect(domCtx.tables.get("messageLabels")).toHaveLength(0);
    expect(domCtx.tables.get("inboxRules")).toHaveLength(0);
    expect(domCtx.tables.get("labels")).toHaveLength(0);
    expect(domCtx.tables.get("mailboxes")).toHaveLength(0);
  });

  test("Bulk triage mutations: bounded batches, duplicate-ID padding block, atomic cross-mailbox/cross-tenant rejection, folder guards, counter deltas & backfillPending, and refcounted bulkDelete", async () => {
    const now = Date.UTC(2026, 11, 14, 21, 0, 0);
    const ownerIdentity = { subject: "clerk_owner", email: "owner@acme.test", emailVerified: true };
    const readonlyIdentity = { subject: "clerk_ro", email: "ro@acme.test", emailVerified: true };
    const outsiderIdentity = { subject: "clerk_evil", email: "evil@other.test", emailVerified: true };

    const makeMsg = (id, overrides = {}) => ({
      _id: id,
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      messageId: `<${id}@acme.test>`,
      from: { address: "sender@partner.test" },
      to: [{ address: "support@acme.test" }],
      subject: `Subject ${id}`,
      snippet: "Body",
      attachments: [],
      labels: [],
      labelIds: [],
      isRead: false,
      isStarred: false,
      isArchived: false,
      isDraft: false,
      isSent: false,
      isSpam: false,
      isTrashed: false,
      date: now,
      receivedAt: now,
      statsRecorded: true,
      ...overrides,
    });

    const ctx = createFakeCtx(
      {
        domains: [
          { _id: "domains_1", name: "acme.test", ownerId: "clerk_owner", status: "active" },
          { _id: "domains_2", name: "other.test", ownerId: "clerk_evil", status: "active" },
        ],
        mailboxes: [
          { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: now },
          { _id: "mailboxes_2", domainId: "domains_1", name: "sales", type: "personal", createdAt: now },
          { _id: "mailboxes_other", domainId: "domains_2", name: "info", type: "personal", createdAt: now },
        ],
        users: [
          { _id: "users_ro", clerkId: "clerk_ro", email: "ro@acme.test", name: "RO", createdAt: now },
        ],
        mailboxAccess: [
          { _id: "ma_ro", userId: "users_ro", mailboxId: "mailboxes_1", role: "readonly", createdAt: now },
        ],
        messages: [
          makeMsg("m_1"),
          makeMsg("m_2"),
          makeMsg("m_3", { isRead: true }),
          makeMsg("m_sent", { isSent: true, isRead: true }),
          makeMsg("m_spam", { isSpam: true, isRead: false }),
          makeMsg("m_trashed_1", {
            isTrashed: true,
            isRead: true,
            attachments: [
              { filename: "shared-batch.pdf", contentType: "application/pdf", size: 100, storageId: "storage_batch_shared" },
              { filename: "shared-outside.pdf", contentType: "application/pdf", size: 100, storageId: "storage_keep" },
            ],
          }),
          makeMsg("m_trashed_2", {
            isTrashed: true,
            isRead: true,
            attachments: [
              { filename: "shared-batch.pdf", contentType: "application/pdf", size: 100, storageId: "storage_batch_shared" },
              { filename: "only-2.pdf", contentType: "application/pdf", size: 100, storageId: "storage_only_2" },
            ],
          }),
          makeMsg("m_mb2", { mailboxId: "mailboxes_2" }),
          makeMsg("m_other_tenant", { domainId: "domains_2", mailboxId: "mailboxes_other" }),
          makeMsg("m_bad_domain", { domainId: "domains_2", mailboxId: "mailboxes_1" }),
        ],
        storedAttachments: [
          { _id: "sa_1", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "m_trashed_1", storageId: "storage_batch_shared", direction: "inbound", filename: "shared-batch.pdf", contentType: "application/pdf", size: 100, status: "attached", createdAt: now },
          { _id: "sa_2", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "m_trashed_2", storageId: "storage_batch_shared", direction: "inbound", filename: "shared-batch.pdf", contentType: "application/pdf", size: 100, status: "attached", createdAt: now },
          { _id: "sa_3", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "m_trashed_1", storageId: "storage_keep", direction: "inbound", filename: "shared-outside.pdf", contentType: "application/pdf", size: 100, status: "attached", createdAt: now },
          { _id: "sa_keep", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "m_1", storageId: "storage_keep", direction: "inbound", filename: "shared-outside.pdf", contentType: "application/pdf", size: 100, status: "attached", createdAt: now },
        ],
        messageLabels: [
          { _id: "ml_1", domainId: "domains_1", mailboxId: "mailboxes_1", labelId: "lbl_1", messageId: "m_1", isTrashed: false, receivedAt: now },
          { _id: "ml_t1", domainId: "domains_1", mailboxId: "mailboxes_1", labelId: "lbl_1", messageId: "m_trashed_1", isTrashed: true, receivedAt: now },
        ],
        mailboxCounters: [
          { _id: "mc_1", mailboxId: "mailboxes_1", domainId: "domains_1", unreadInbox: 2, unreadSpam: 1, updatedAt: now },
        ],
      },
      ownerIdentity,
      {
        storage_batch_shared: { size: 100, contentType: "application/pdf" },
        storage_keep: { size: 100, contentType: "application/pdf" },
        storage_only_2: { size: 100, contentType: "application/pdf" },
      }
    );
    const asIdentity = (id) => ({
      ...ctx,
      auth: { getUserIdentity: async () => id },
    });

    // 1. Batch bounds (empty, > 15, duplicate-ID padding attack on both 15 and 10 caps)
    expect(MAX_BULK_MESSAGE_BATCH).toBe(15);
    expect(MAX_BULK_DELETE_BATCH).toBe(10);

    await expect(
      bulkMarkAsReadHandler(ctx, { mailboxId: "mailboxes_1", messageIds: [], isRead: true })
    ).rejects.toThrow(/At least one message is required/i);

    const padded16 = Array.from({ length: 16 }, () => "m_1");
    await expect(
      bulkMarkAsReadHandler(ctx, { mailboxId: "mailboxes_1", messageIds: padded16, isRead: true })
    ).rejects.toThrow(/Batch size exceeds maximum of 15 messages/i);

    const padded11Delete = Array.from({ length: 11 }, () => "m_trashed_1");
    await expect(
      bulkDeleteMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: padded11Delete })
    ).rejects.toThrow(/Batch size exceeds maximum of 10 messages for permanent deletion/i);

    // 2. Auth & RBAC: unauth, readonly, outsider rejected
    await expect(
      bulkMarkAsReadHandler(asIdentity(null), { mailboxId: "mailboxes_1", messageIds: ["m_1"], isRead: true })
    ).rejects.toThrow(/Unauthorized/i);

    await expect(
      bulkArchiveMessagesHandler(asIdentity(readonlyIdentity), { mailboxId: "mailboxes_1", messageIds: ["m_1"] })
    ).rejects.toThrow(/Member access required/i);

    await expect(
      bulkTrashMessagesHandler(asIdentity(outsiderIdentity), { mailboxId: "mailboxes_1", messageIds: ["m_1"] })
    ).rejects.toThrow(/Unauthorized/i);

    // 3. Atomic cross-mailbox, cross-tenant, domainId mismatch, and missing ID rejection (ZERO partial writes!)
    for (const badId of ["m_mb2", "m_other_tenant", "m_bad_domain", "m_nonexistent"]) {
      await expect(
        bulkMarkAsReadHandler(ctx, {
          mailboxId: "mailboxes_1",
          messageIds: ["m_1", badId],
          isRead: true,
        })
      ).rejects.toThrow(/Unauthorized: Message not found or access denied/i);
      expect((await ctx.db.get("m_1")).isRead).toBe(false); // Atomic: m_1 untouched!
    }

    // 4. bulkMarkAsRead: deduplicates valid batch, updates O(1) mailboxCounters accurately
    const readRes = await bulkMarkAsReadHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_1", "m_3"],
      isRead: true,
    });
    expect(readRes).toEqual({ success: true, updatedCount: 1, skippedCount: 1 });
    expect((await ctx.db.get("m_1")).isRead).toBe(true);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(1);

    const unreadRes = await bulkMarkAsReadHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_2"],
      isRead: false,
    });
    expect(unreadRes).toEqual({ success: true, updatedCount: 1, skippedCount: 1 });
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(2);

    // 5. bulkArchiveMessages / bulkUnarchiveMessages: folder guards, mixed batch safety, idempotent no-op
    await expect(
      bulkArchiveMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: ["m_sent"] })
    ).rejects.toThrow(/Sent messages cannot be archived/i);
    await expect(
      bulkArchiveMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: ["m_trashed_1"] })
    ).rejects.toThrow(/Restore message from Trash before archiving/i);
    await expect(
      bulkArchiveMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: ["m_spam"] })
    ).rejects.toThrow(/Mark message as not spam before archiving/i);

    // Mixed batch [m_1, m_sent] archives m_1 and skips m_sent without corrupting m_sent.isArchived
    const mixedArchive = await bulkArchiveMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_sent"],
    });
    expect(mixedArchive).toEqual({ success: true, updatedCount: 1, skippedCount: 1 });
    expect((await ctx.db.get("m_1")).isArchived).toBe(true);
    expect((await ctx.db.get("m_sent")).isArchived).toBe(false);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(1);

    // Already-archived batch is an idempotent no-op (does NOT throw!)
    expect(
      await bulkArchiveMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: ["m_1"] })
    ).toEqual({ success: true, updatedCount: 0, skippedCount: 1 });

    // Unarchive rejects all-trashed, restores archived message & updates unreadInbox
    await expect(
      bulkUnarchiveMessagesHandler(ctx, { mailboxId: "mailboxes_1", messageIds: ["m_trashed_1"] })
    ).rejects.toThrow(/Restore message from Trash first/i);
    const unarchiveRes = await bulkUnarchiveMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_2"],
    });
    expect(unarchiveRes).toEqual({ success: true, updatedCount: 1, skippedCount: 1 });
    expect((await ctx.db.get("m_1")).isArchived).toBe(false);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(2);

    // 6. bulkTrashMessages & bulkRestoreMessages sync messageLabels.isTrashed & unread counters
    const trashRes = await bulkTrashMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_spam"],
    });
    expect(trashRes).toEqual({ success: true, updatedCount: 2, skippedCount: 0 });
    expect((await ctx.db.get("ml_1")).isTrashed).toBe(true);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(1);
    expect((await ctx.db.get("mc_1")).unreadSpam).toBe(0);

    const restoreRes = await bulkRestoreMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_spam"],
    });
    expect(restoreRes).toEqual({ success: true, updatedCount: 2, skippedCount: 0 });
    expect((await ctx.db.get("ml_1")).isTrashed).toBe(false);
    expect((await ctx.db.get("mc_1")).unreadInbox).toBe(2);
    expect((await ctx.db.get("mc_1")).unreadSpam).toBe(1);

    // 7. bulkDeleteMessages: atomic reject if ANY message is not trashed; batch-first refcounted storage cleanup
    await expect(
      bulkDeleteMessagesHandler(ctx, {
        mailboxId: "mailboxes_1",
        messageIds: ["m_trashed_1", "m_1"],
      })
    ).rejects.toThrow(/Message must be in trash to delete permanently/i);
    expect(await ctx.db.get("m_trashed_1")).not.toBeNull(); // Atomic: m_trashed_1 untouched!

    const delRes = await bulkDeleteMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_trashed_1", "m_trashed_2"],
    });
    expect(delRes).toEqual({ success: true, deletedCount: 2 });
    expect(await ctx.db.get("m_trashed_1")).toBeNull();
    expect(await ctx.db.get("m_trashed_2")).toBeNull();
    expect(await ctx.db.get("ml_t1")).toBeNull();
    // storage_batch_shared (shared ONLY between m_trashed_1 & m_trashed_2) AND storage_only_2 MUST be deleted;
    // storage_keep (still referenced by m_1 / sa_keep) MUST be preserved!
    expect(ctx.deletedStorageIds).toContain("storage_batch_shared");
    expect(ctx.deletedStorageIds).toContain("storage_only_2");
    expect(ctx.deletedStorageIds).not.toContain("storage_keep");

    // 8. applyBulkMessageCounterDelta zero-delta short-circuit (zero legacy bootstrap!) & backfillPending mixed statsRecorded
    const legacyCtx = createFakeCtx(
      {
        domains: [{ _id: "domains_leg", name: "leg.test", ownerId: "clerk_owner", status: "active" }],
        mailboxes: [{ _id: "mailboxes_leg", domainId: "domains_leg", name: "a", type: "personal", createdAt: now }],
        messages: [makeMsg("m_leg_t", { domainId: "domains_leg", mailboxId: "mailboxes_leg", isTrashed: true, isRead: true })],
        storedAttachments: [],
        messageLabels: [],
        mailboxCounters: [],
      },
      ownerIdentity
    );
    await bulkDeleteMessagesHandler(legacyCtx, { mailboxId: "mailboxes_leg", messageIds: ["m_leg_t"] });
    // Because trashed message deletion has 0 unread delta, mailboxCounters MUST NOT be bootstrapped!
    expect(legacyCtx.tables.get("mailboxCounters")).toHaveLength(0);

    const bfCtx = createFakeCtx({
      mailboxCounters: [
        { _id: "mc_bf", mailboxId: "mailboxes_bf", domainId: "domains_bf", unreadInbox: 5, unreadSpam: 0, backfillPending: true, updatedAt: now },
      ],
    });
    const recMsg = makeMsg("m_rec", { domainId: "domains_bf", mailboxId: "mailboxes_bf", isRead: false, statsRecorded: true });
    const unrecMsg = makeMsg("m_unrec", { domainId: "domains_bf", mailboxId: "mailboxes_bf", isRead: false, statsRecorded: false });
    await applyBulkMessageCounterDelta(bfCtx, "mailboxes_bf", "domains_bf", [
      { before: recMsg, after: { ...recMsg, isRead: true } },
      { before: unrecMsg, after: { ...unrecMsg, isRead: true } },
    ]);
    // Only statsRecorded === true message decrements unreadInbox (5 -> 4), unrecorded deferred cleanly!
    expect((await bfCtx.db.get("mc_bf")).unreadInbox).toBe(4);
  });

  test("Bulk custom labels: JSON canonical Pro-gate parity & delimiter-collision defense, atomic 20-label cap & dead-label pruning, cross-mailbox isolation, and downgrade-safe bulkRemove", async () => {
    const secret = "test-bulk-label-pro-secret";
    const now = Date.UTC(2026, 11, 14, 22, 0, 0);
    const ownerIdentity = { subject: "clerk_owner", email: "owner@acme.test", emailVerified: true };
    const deps = { proGateSecret: secret, nowMs: now };

    // 1. Cross-runtime parity + order-insensitivity + delimiter-collision resistance
    const canonicalA = buildBulkLabelTargetId(" lbl_1 ", ["m_2", "m_1", "m_2"]);
    const canonicalB = webBuildBulkLabelTargetId("lbl_1", ["m_1", " m_2 "]);
    expect(canonicalA).toBe(canonicalB);
    expect(canonicalA).toBe(JSON.stringify(["lbl_1", ["m_1", "m_2"]]));
    expect(buildBulkLabelTargetId("a:b", ["c"])).not.toBe(buildBulkLabelTargetId("a", ["b:c"]));
    expect(buildBulkLabelTargetId("lbl", ["b,c"])).not.toBe(buildBulkLabelTargetId("lbl", ["b", "c"]));

    const webToken = await webSignProGateToken({
      secret,
      nowMs: now,
      payload: {
        userId: "clerk_owner",
        mailboxId: "mailboxes_1",
        action: "labels:bulkApply",
        targetId: canonicalB,
      },
    });
    const convexVerify = await verifyProGateToken({
      secret,
      nowMs: now + 5000,
      token: webToken,
      payload: {
        userId: "clerk_owner",
        mailboxId: "mailboxes_1",
        action: "labels:bulkApply",
        targetId: canonicalA,
      },
    });
    expect(convexVerify).toEqual({ ok: true });

    // Build 20 live labels on mailboxes_1 to test atomic cap + dead-label pruning
    const liveLabels = Array.from({ length: 20 }, (_, i) => ({
      _id: `lbl_${i + 1}`,
      domainId: "domains_1",
      mailboxId: "mailboxes_1",
      name: `Label ${i + 1}`,
      normalizedName: `label ${i + 1}`,
      color: "indigo",
      createdAt: now + i,
      updatedAt: now + i,
    }));

    const ctx = createFakeCtx(
      {
        domains: [
          { _id: "domains_1", name: "acme.test", ownerId: "clerk_owner", status: "active" },
          { _id: "domains_2", name: "other.test", ownerId: "clerk_owner", status: "active" },
        ],
        mailboxes: [
          { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: now },
          { _id: "mailboxes_2", domainId: "domains_1", name: "sales", type: "personal", createdAt: now },
          { _id: "mailboxes_alias", domainId: "domains_1", name: "fwd", type: "alias", forwardTo: ["a@b.test"], createdAt: now },
        ],
        users: [],
        mailboxAccess: [],
        labels: [
          ...liveLabels,
          { _id: "lbl_target", domainId: "domains_1", mailboxId: "mailboxes_1", name: "Target", normalizedName: "target", color: "emerald", createdAt: now, updatedAt: now },
          { _id: "lbl_mb2", domainId: "domains_1", mailboxId: "mailboxes_2", name: "Foreign", normalizedName: "foreign", color: "rose", createdAt: now, updatedAt: now },
        ],
        messages: [
          { _id: "m_1", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "<1>", from: { address: "a@b.test" }, to: [{ address: "support@acme.test" }], subject: "1", snippet: "", attachments: [], labels: [], labelIds: [], isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
          { _id: "m_2", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "<2>", from: { address: "a@b.test" }, to: [{ address: "support@acme.test" }], subject: "2", snippet: "", attachments: [], labels: [], labelIds: ["lbl_target"], isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
          { _id: "m_prunable", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "<p>", from: { address: "a@b.test" }, to: [{ address: "support@acme.test" }], subject: "Prunable", snippet: "", attachments: [], labels: [], labelIds: [...liveLabels.slice(0, 19).map((l) => l._id), "lbl_deleted_dead"], isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
          { _id: "m_full_20", domainId: "domains_1", mailboxId: "mailboxes_1", messageId: "<f>", from: { address: "a@b.test" }, to: [{ address: "support@acme.test" }], subject: "Full", snippet: "", attachments: [], labels: [], labelIds: liveLabels.map((l) => l._id), isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
          { _id: "m_mb2", domainId: "domains_1", mailboxId: "mailboxes_2", messageId: "<mb2>", from: { address: "a@b.test" }, to: [{ address: "sales@acme.test" }], subject: "MB2", snippet: "", attachments: [], labels: [], labelIds: ["lbl_target"], isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
          { _id: "m_wrong_domain", domainId: "domains_2", mailboxId: "mailboxes_1", messageId: "<wd>", from: { address: "a@b.test" }, to: [{ address: "support@acme.test" }], subject: "WD", snippet: "", attachments: [], labels: [], labelIds: ["lbl_target"], isRead: false, isStarred: false, isArchived: false, isDraft: false, isSent: false, isSpam: false, isTrashed: false, date: now, receivedAt: now },
        ],
        messageLabels: [
          // Stale isTrashed on m_2 to verify atomic cap failure does NOT mutate m_2's join row either!
          { _id: "ml_stale_m2", domainId: "domains_1", mailboxId: "mailboxes_1", labelId: "lbl_target", messageId: "m_2", isTrashed: true, receivedAt: now },
        ],
      },
      ownerIdentity
    );

    const signBulk = (mailboxId, labelId, messageIds) =>
      signProGateToken({
        secret,
        nowMs: now,
        payload: {
          userId: "clerk_owner",
          mailboxId,
          action: "labels:bulkApply",
          targetId: buildBulkLabelTargetId(labelId, messageIds),
        },
      });

    // 2. Alias rejection, raw-length padding rejection, wrong-token rejection, cross-mailbox label & message rejection
    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        { mailboxId: "mailboxes_alias", messageIds: ["m_1"], labelId: "lbl_target", proGateToken: await signBulk("mailboxes_alias", "lbl_target", ["m_1"]) },
        deps
      )
    ).rejects.toThrow(/Alias mailboxes cannot manage labels/i);

    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        { mailboxId: "mailboxes_1", messageIds: Array.from({ length: 16 }, () => "m_1"), labelId: "lbl_target", proGateToken: "v1.1.bad" },
        deps
      )
    ).rejects.toThrow(/Batch size exceeds maximum of 15 messages/i);

    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        { mailboxId: "mailboxes_1", messageIds: ["m_1"], labelId: "lbl_target", proGateToken: await signBulk("mailboxes_1", "lbl_target", ["m_2"]) },
        deps
      )
    ).rejects.toThrow(/Unauthorized: Pro authorization token mismatch/i);

    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        { mailboxId: "mailboxes_1", messageIds: ["m_1"], labelId: "lbl_mb2", proGateToken: await signBulk("mailboxes_1", "lbl_mb2", ["m_1"]) },
        deps
      )
    ).rejects.toThrow(/Unauthorized: Label not found or access denied/i);

    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        { mailboxId: "mailboxes_1", messageIds: ["m_1", "m_mb2"], labelId: "lbl_target", proGateToken: await signBulk("mailboxes_1", "lbl_target", ["m_1", "m_mb2"]) },
        deps
      )
    ).rejects.toThrow(/Unauthorized: Message not found or access denied/i);
    expect((await ctx.db.get("m_1")).labelIds).toEqual([]);

    // 3. Atomic 20-label cap rollback: [m_1, m_2, m_full_20] fails with ZERO writes to m_1 OR m_2's stale join row!
    await expect(
      bulkApplyLabelToMessagesHandler(
        ctx,
        {
          mailboxId: "mailboxes_1",
          messageIds: ["m_1", "m_2", "m_full_20"],
          labelId: "lbl_target",
          proGateToken: await signBulk("mailboxes_1", "lbl_target", ["m_1", "m_2", "m_full_20"]),
        },
        deps
      )
    ).rejects.toThrow(/Message label limit reached/i);
    expect((await ctx.db.get("m_1")).labelIds).toEqual([]);
    expect((await ctx.db.get("ml_stale_m2")).isTrashed).toBe(true); // Zero partial join repairs!

    // 4. Valid bulk apply with dead-label pruning (m_prunable), idempotency (m_2), and stale join repair
    const okApply = await bulkApplyLabelToMessagesHandler(
      ctx,
      {
        mailboxId: "mailboxes_1",
        messageIds: ["m_1", "m_2", "m_prunable"],
        labelId: "lbl_target",
        proGateToken: await signBulk("mailboxes_1", "lbl_target", ["m_prunable", "m_1", "m_2"]),
      },
      deps
    );
    expect(okApply).toEqual({ success: true, appliedCount: 2, alreadyAppliedCount: 1 });
    expect((await ctx.db.get("m_1")).labelIds).toEqual(["lbl_target"]);
    expect((await ctx.db.get("ml_stale_m2")).isTrashed).toBe(false);
    const prunableAfter = await ctx.db.get("m_prunable");
    expect(prunableAfter.labelIds).toContain("lbl_target");
    expect(prunableAfter.labelIds).not.toContain("lbl_deleted_dead");
    expect(prunableAfter.labelIds).toHaveLength(20);

    // 5. Downgrade-safe bulkRemoveFromMessages: no Pro token, raw-length check, cross-mailbox + domainId rejection, works even when label doc is deleted!
    await expect(
      bulkRemoveLabelFromMessagesHandler(ctx, {
        mailboxId: "mailboxes_1",
        messageIds: Array.from({ length: 16 }, () => "m_1"),
        labelId: "lbl_target",
      })
    ).rejects.toThrow(/Batch size exceeds maximum of 15 messages/i);

    for (const badId of ["m_mb2", "m_wrong_domain"]) {
      await expect(
        bulkRemoveLabelFromMessagesHandler(ctx, {
          mailboxId: "mailboxes_1",
          messageIds: ["m_1", badId],
          labelId: "lbl_target",
        })
      ).rejects.toThrow(/Unauthorized: Message not found or access denied/i);
      expect((await ctx.db.get("m_1")).labelIds).toContain("lbl_target");
    }

    // Delete parent label doc first to verify mid-purge / downgrade-safe bulk removal succeeds
    await ctx.db.delete("lbl_target");
    const rmRes = await bulkRemoveLabelFromMessagesHandler(ctx, {
      mailboxId: "mailboxes_1",
      messageIds: ["m_1", "m_2"],
      labelId: "lbl_target",
    });
    expect(rmRes).toEqual({ success: true, removedCount: 2 });
    expect((await ctx.db.get("m_1")).labelIds).toEqual([]);
    expect((await ctx.db.get("m_2")).labelIds).toEqual([]);
    expect(
      ctx.tables.get("messageLabels").filter((r) => r.labelId === "lbl_target" && (r.messageId === "m_1" || r.messageId === "m_2"))
    ).toHaveLength(0);
  });

  test("Resend Domains REST client: create, registered-already paginated lookup, shared-account takeover guard, platform domain block, verify/get, and error classification", async () => {
    // 1. Platform domain guard blocks reserved hosts + apex/subdomains BEFORE any fetch
    let calledOnReserved = false;
    const neverFetch = async () => {
      calledOnReserved = true;
      throw new Error("fetch must not be called for reserved platform domains");
    };
    for (const reserved of [
      "mail.hustlelaunch.com",
      "hustlelaunch.com",
      "sub.hustlelaunch.com",
      "resend.dev",
      "foo.resend.dev",
      "custom.platform.io",
      "platform.io",
      "sub.platform.io",
      "extra-reserved.example",
      "a.extra-reserved.example",
      // Fail closed on space-before-dot, control chars, zero-width, and Unicode/IDN equivalents
      "hustlelaunch.com .",
      "hustlelaunch.com\u0000",
      "hustlelaunch.com\u200b",
      "hustlelaunch。com",
      "ｈｕｓｔｌｅｌａｕｎｃｈ.com",
    ]) {
      expect(
        isReservedPlatformResendDomain(reserved, {
          HUSTLEMAIL_DOMAIN: "custom.platform.io",
          RESERVED_PLATFORM_DOMAINS: "*.extra-reserved.example",
        })
      ).toBe(true);
    }
    expect(isReservedPlatformResendDomain("acme.com")).toBe(false);
    // 2-label public suffix on HUSTLEMAIL_DOMAIN protects `platform.co.uk` without blocking unrelated `*.co.uk`
    expect(
      isReservedPlatformResendDomain("tenant.co.uk", {
        HUSTLEMAIL_DOMAIN: "mail.platform.co.uk",
      })
    ).toBe(false);
    expect(
      isReservedPlatformResendDomain("platform.co.uk", {
        HUSTLEMAIL_DOMAIN: "mail.platform.co.uk",
      })
    ).toBe(true);

    const blockedCreate = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "mail.hustlelaunch.com",
      isLocallySendReady: true,
      fetchImpl: neverFetch,
    });
    expect(blockedCreate.ok).toBe(false);
    if (!blockedCreate.ok) expect(blockedCreate.code).toBe("reserved_platform_domain");
    expect(calledOnReserved).toBe(false);

    const blockedVerify = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "re_dom_1",
      expectedDomainName: "sub.hustlelaunch.com",
      fetchImpl: neverFetch,
    });
    expect(blockedVerify.ok).toBe(false);
    if (!blockedVerify.ok) expect(blockedVerify.code).toBe("reserved_platform_domain");
    expect(calledOnReserved).toBe(false);

    // 2. Status normalization is strictly fail-closed (ONLY "verified" -> "verified")
    expect(normalizeResendDomainStatus("verified")).toEqual({ status: "verified", rawStatus: "verified" });
    for (const raw of ["not_started", "pending", "partially_verified", "temporary_failure"]) {
      expect(normalizeResendDomainStatus(raw)).toEqual({ status: "pending", rawStatus: raw });
    }
    for (const raw of ["failed", "partially_failed"]) {
      expect(normalizeResendDomainStatus(raw)).toEqual({ status: "failed", rawStatus: raw });
    }
    expect(normalizeResendDomainStatus("unexpected_future_state")).toEqual({ status: "pending", rawStatus: "unknown" });

    // 3. Retry-After parsing (delta seconds + HTTP-date) clamped strictly to [5s, 1h]
    const baseNow = Date.UTC(2026, 11, 14, 12, 0, 0);
    expect(parseResendRetryAfterMs("1", baseNow)).toBe(5_000);
    expect(parseResendRetryAfterMs("120", baseNow)).toBe(120_000);
    expect(parseResendRetryAfterMs("99999", baseNow)).toBe(3_600_000);
    expect(parseResendRetryAfterMs(new Date(baseNow + 90_000).toUTCString(), baseNow)).toBe(90_000);
    expect(parseResendRetryAfterMs("invalid", baseNow)).toBeUndefined();

    // 4. Record sanitization: non-ellipsis drop for oversized, numeric ttl coerced, empty name -> "@", integer priority
    const sanitizedRecs = sanitizeResendRecords([
      { record: "DKIM", name: "resend._domainkey.mail", type: "txt", value: "p=MIGfMA0GCSqGSIb3DQEBA", ttl: 3600, status: "pending" },
      { record: "SPF", name: "send.mail", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "not_started" },
      { record: "Receiving", name: "", type: "MX", value: "inbound-smtp.us-east-1.amazonaws.com", priority: "10", ttl: "Auto" },
      { record: "DKIM", name: "oversized._domainkey", type: "TXT", value: "x".repeat(2500), ttl: "Auto" },
    ]);
    expect(sanitizedRecs).toHaveLength(3);
    expect(sanitizedRecs[0]).toEqual({
      record: "DKIM",
      name: "resend._domainkey.mail",
      type: "TXT",
      value: "p=MIGfMA0GCSqGSIb3DQEBA",
      ttl: "3600",
      status: "pending",
    });
    expect(sanitizedRecs[2].name).toBe("@");
    expect(sanitizedRecs[2].priority).toBe(10);
    expect(sanitizeCopyableDnsField("abc", 2)).toBeNull();
    expect(formatFullDnsHost("send.mail", "mail.acme.com", { apexRelative: true })).toBe("send.mail.acme.com");
    expect(formatFullDnsHost("resend._domainkey.mail", "mail.acme.com", { apexRelative: true })).toBe("resend._domainkey.mail.acme.com");
    expect(formatFullDnsHost("send.mail", "mail.acme.co.uk", { apexRelative: true })).toBe("send.mail.acme.co.uk");
    expect(formatFullDnsHost("send", "send.co.uk", { apexRelative: true })).toBe("send.send.co.uk");
    expect(formatFullDnsHost("app", "app.acme.com")).toBe("app.app.acme.com");
    expect(formatFullDnsHost("send", "send.acme.com")).toBe("send.send.acme.com");
    expect(formatFullDnsHost("send.mail.acme.com.", "mail.acme.com")).toBe("send.mail.acme.com");

    // 5. POST /domains happy path on subdomain -> derives formatted returnPath
    const makeJsonResponse = (status, body, extraHeaders = {}) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", ...extraHeaders },
      });

    const createdRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "mail.acme.com",
      isLocallySendReady: false,
      fetchImpl: async (url, init) => {
        expect(url).toBe("https://api.resend.com/domains");
        expect(init.method).toBe("POST");
        expect(init.redirect).toBe("error");
        return makeJsonResponse(201, {
          id: "dom_re_101",
          name: "mail.acme.com",
          status: "not_started",
          region: "us-east-1",
          records: [
            { record: "DKIM", name: "resend._domainkey.mail", type: "TXT", value: "p=KEY123", ttl: "Auto", status: "not_started" },
            { record: "SPF", name: "send.mail", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "not_started" },
            { record: "SPF", name: "send.mail", type: "TXT", value: "v=spf1 include:amazonses.com ~all", ttl: "Auto", status: "not_started" },
          ],
        });
      },
    });
    expect(createdRes.ok).toBe(true);
    if (createdRes.ok) {
      expect(createdRes.source).toBe("created");
      expect(createdRes.domain.id).toBe("dom_re_101");
      expect(createdRes.domain.status).toBe("pending");
      expect(createdRes.domain.rawStatus).toBe("not_started");
      expect(createdRes.domain.returnPath).toBe("send.mail.acme.com");
      expect(createdRes.domain.records).toHaveLength(3);
    }

    // 6. Real Resend error string "The acme.com domain has been registered already." -> paginated lookup + shared-account takeover guard!
    const buildDuplicateLookupFetch = (matchedStatus) => async (url, init) => {
      if (init.method === "POST" && url === "https://api.resend.com/domains") {
        return makeJsonResponse(403, {
          name: "validation_error",
          message: "The acme.com domain has been registered already.",
        });
      }
      if (url === "https://api.resend.com/domains?limit=100") {
        return makeJsonResponse(200, {
          data: [{ id: "dom_other_1", name: "other1.com", status: "verified" }],
          has_more: true,
        });
      }
      if (url === "https://api.resend.com/domains?limit=100&after=dom_other_1") {
        return makeJsonResponse(200, {
          data: [{ id: "dom_acme_existing", name: "ACME.COM", status: matchedStatus }],
          has_more: false,
        });
      }
      if (url === "https://api.resend.com/domains/dom_acme_existing") {
        return makeJsonResponse(200, {
          id: "dom_acme_existing",
          name: "acme.com",
          status: matchedStatus,
          region: "us-east-1",
          records: [
            { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=EXISTING", ttl: "Auto", status: matchedStatus },
          ],
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    // Unverified local domain MUST be refused unconditionally from adopting ANY pre-existing Resend domain
    // (verified, temporary_failure, partially_failed, or mid-setup pending)!
    for (const st of ["verified", "partially_verified", "temporary_failure", "partially_failed", "pending"]) {
      const refusedTakeover = await createOrLookupResendDomain({
        apiKey: "re_test_key",
        domainName: "acme.com",
        isLocallySendReady: false,
        fetchImpl: buildDuplicateLookupFetch(st),
      });
      expect(refusedTakeover.ok).toBe(false);
      if (!refusedTakeover.ok) expect(refusedTakeover.code).toBe("dns_ownership_required");
    }

    // Once local per-domain RSA-2048 DKIM/DNS is verified (`isLocallySendReady: true`), lookup adoption succeeds!
    const allowedAdopt = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: true,
      fetchImpl: buildDuplicateLookupFetch("verified"),
    });
    expect(allowedAdopt.ok).toBe(true);
    if (allowedAdopt.ok) {
      expect(allowedAdopt.source).toBe("lookup");
      expect(allowedAdopt.domain.id).toBe("dom_acme_existing");
      expect(allowedAdopt.domain.status).toBe("verified");
    }

    // 7. Restricted API key 403 does NOT trigger lookup; 10-page cap -> lookup_limit_exceeded; exhausted list -> registered_elsewhere
    let restrictedCalls = 0;
    const restrictedRes = await createOrLookupResendDomain({
      apiKey: "re_send_only",
      domainName: "acme.com",
      isLocallySendReady: true,
      fetchImpl: async () => {
        restrictedCalls += 1;
        return makeJsonResponse(403, {
          name: "restricted_api_key",
          message: "This API key is restricted to only send emails",
        });
      },
    });
    expect(restrictedCalls).toBe(1);
    expect(restrictedRes.ok).toBe(false);
    if (!restrictedRes.ok) expect(restrictedRes.code).toBe("restricted_api_key");

    let pageCount = 0;
    const capRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "missing.com",
      isLocallySendReady: false,
      fetchImpl: async (url, init) => {
        if (init.method === "POST") {
          return makeJsonResponse(409, { message: "Domain already exists" });
        }
        pageCount += 1;
        return makeJsonResponse(200, {
          data: [{ id: `dom_p_${pageCount}`, name: `other${pageCount}.com`, status: "pending" }],
          has_more: true,
        });
      },
    });
    expect(pageCount).toBe(10);
    expect(capRes.ok).toBe(false);
    if (!capRes.ok) expect(capRes.code).toBe("lookup_limit_exceeded");

    const elsewhereRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "other-team.com",
      isLocallySendReady: false,
      fetchImpl: async (_url, init) => {
        if (init.method === "POST") {
          return makeJsonResponse(409, { message: "Domain already registered" });
        }
        return makeJsonResponse(200, { data: [], has_more: false });
      },
    });
    expect(elsewhereRes.ok).toBe(false);
    if (!elsewhereRes.ok) expect(elsewhereRes.code).toBe("registered_elsewhere");

    // 7b. Broken pagination (looping cursor with has_more: true) & malformed non-array list payload -> invalid_response (NOT registered_elsewhere)
    const loopRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "other-team.com",
      isLocallySendReady: false,
      fetchImpl: async (_url, init) => {
        if (init.method === "POST") return makeJsonResponse(409, { message: "Domain already exists" });
        return makeJsonResponse(200, {
          data: [{ id: "dom_same_cursor", name: "other.com", status: "pending" }],
          has_more: true,
        });
      },
    });
    expect(loopRes.ok).toBe(false);
    if (!loopRes.ok) expect(loopRes.code).toBe("invalid_response");

    const badListRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "other-team.com",
      isLocallySendReady: false,
      fetchImpl: async (_url, init) => {
        if (init.method === "POST") return makeJsonResponse(409, { message: "Domain already exists" });
        return makeJsonResponse(200, { data: "not-an-array" });
      },
    });
    expect(badListRes.ok).toBe(false);
    if (!badListRes.ok) expect(badListRes.code).toBe("invalid_response");

    // 7c. existingResendDomainId refresh (`source: "get"`) + 404 fallthrough to POST /domains re-create!
    const existingRefresh = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      existingResendDomainId: "dom_existing_1",
      isLocallySendReady: true,
      fetchImpl: async (url, init) => {
        expect(init.method).toBe("GET");
        expect(url).toBe("https://api.resend.com/domains/dom_existing_1");
        return makeJsonResponse(200, {
          id: "dom_existing_1",
          name: "acme.com",
          status: "verified",
          records: [],
        });
      },
    });
    expect(existingRefresh.ok).toBe(true);
    if (existingRefresh.ok) {
      expect(existingRefresh.source).toBe("get");
      expect(existingRefresh.domain.status).toBe("verified");
    }

    const existing404Calls = [];
    const existing404Recreate = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      existingResendDomainId: "dom_deleted_1",
      isLocallySendReady: true,
      fetchImpl: async (url, init) => {
        existing404Calls.push(`${init.method} ${url}`);
        if (init.method === "GET") {
          return new Response("Not Found", { status: 404 }); // non-JSON 404 still triggers fallthrough!
        }
        return makeJsonResponse(201, {
          id: "dom_recreated_2",
          name: "acme.com",
          status: "not_started",
          records: [],
        });
      },
    });
    expect(existing404Calls).toEqual([
      "GET https://api.resend.com/domains/dom_deleted_1",
      "POST https://api.resend.com/domains",
    ]);
    expect(existing404Recreate.ok).toBe(true);
    if (existing404Recreate.ok) {
      expect(existing404Recreate.source).toBe("created");
      expect(existing404Recreate.domain.id).toBe("dom_recreated_2");
    }

    // 8. Oversized Content-Length, streaming >256 KiB chunk cap + cancel, non-JSON error status preservation,
    //    timeout/deadline/network/5xx/401/domain_mismatch, invalid API key (control & non-ASCII), and invalid domain ID
    for (const badKey of ["re_bad\r\nkey", "re_bad_unicode_\u2603"]) {
      const badKeyRes = await createOrLookupResendDomain({
        apiKey: badKey,
        domainName: "acme.com",
        isLocallySendReady: false,
        fetchImpl: neverFetch,
      });
      expect(badKeyRes.ok).toBe(false);
      if (!badKeyRes.ok) expect(badKeyRes.code).toBe("invalid_api_key");
    }

    const badExistingIdRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      existingResendDomainId: "../bad/id",
      isLocallySendReady: true,
      fetchImpl: neverFetch,
    });
    expect(badExistingIdRes.ok).toBe(false);
    if (!badExistingIdRes.ok) expect(badExistingIdRes.code).toBe("invalid_domain_id");

    const badVerifyIdRes = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "bad id!",
      expectedDomainName: "acme.com",
      fetchImpl: neverFetch,
    });
    expect(badVerifyIdRes.ok).toBe(false);
    if (!badVerifyIdRes.ok) expect(badVerifyIdRes.code).toBe("invalid_domain_id");

    const oversizedRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () =>
        new Response("{}", {
          status: 200,
          headers: { "content-length": String(500 * 1024) },
        }),
    });
    expect(oversizedRes.ok).toBe(false);
    if (!oversizedRes.ok) expect(oversizedRes.code).toBe("transient_error");

    // Streaming chunked body >256 KiB cancels reader and aborts cleanly
    let streamCancelled = false;
    const chunkedOversizedRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => {
        let emitted = 0;
        const stream = new ReadableStream({
          pull(controller) {
            emitted += 1;
            controller.enqueue(new Uint8Array(64 * 1024).fill(97));
            if (emitted >= 10) controller.close();
          },
          cancel() {
            streamCancelled = true;
          },
        });
        return new Response(stream, { status: 200 });
      },
    });
    expect(chunkedOversizedRes.ok).toBe(false);
    expect(streamCancelled).toBe(true);

    const badJsonRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => new Response("<html>bad gateway</html>", { status: 200 }),
    });
    expect(badJsonRes.ok).toBe(false);
    if (!badJsonRes.ok) expect(badJsonRes.code).toBe("transient_error");

    // Non-JSON HTML 429 & 401 still preserve status code + Retry-After header!
    const html429 = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () =>
        new Response("<html>Too Many Requests</html>", {
          status: 429,
          headers: { "retry-after": "25" },
        }),
    });
    expect(html429.ok).toBe(false);
    if (!html429.ok) {
      expect(html429.code).toBe("rate_limited");
      expect(html429.retryAfterMs).toBe(25_000);
    }

    const html401 = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => new Response("<html>Unauthorized</html>", { status: 401 }),
    });
    expect(html401.ok).toBe(false);
    if (!html401.ok) {
      expect(html401.code).toBe("auth_error");
      expect(html401.retryable).toBe(false);
    }

    // Timeout (AbortError), exhausted deadline, network error, HTTP 503, and domain_mismatch
    const abortErrRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => {
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      },
    });
    expect(abortErrRes.ok).toBe(false);
    if (!abortErrRes.ok) expect(abortErrRes.safeMessage).toContain("timed out");

    const deadlineExhaustedRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      deadlineMs: 0,
      fetchImpl: neverFetch,
    });
    expect(deadlineExhaustedRes.ok).toBe(false);
    if (!deadlineExhaustedRes.ok) expect(deadlineExhaustedRes.code).toBe("transient_error");

    const netErrRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => {
        throw new TypeError("fetch failed");
      },
    });
    expect(netErrRes.ok).toBe(false);
    if (!netErrRes.ok) expect(netErrRes.code).toBe("transient_error");

    const http503Res = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () => makeJsonResponse(503, { message: "Overloaded" }),
    });
    expect(http503Res.ok).toBe(false);
    if (!http503Res.ok) {
      expect(http503Res.code).toBe("transient_error");
      expect(http503Res.retryable).toBe(true);
    }

    const mismatchRes = await createOrLookupResendDomain({
      apiKey: "re_test_key",
      domainName: "acme.com",
      isLocallySendReady: false,
      fetchImpl: async () =>
        makeJsonResponse(201, { id: "dom_wrong", name: "evil.com", status: "verified", records: [] }),
    });
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) expect(mismatchRes.code).toBe("domain_mismatch");

    // 9. verifyAndFetchResendDomain skips POST /verify when already verified, calls POST+GET with optional interRequestDelayMs when pending,
    //    handles 400/422 fallthrough, 409 (NOT registered_elsewhere), 404 not_found, and 429
    const callsAlreadyVerified = [];
    const verifiedCheck = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_1",
      expectedDomainName: "acme.com",
      currentResendStatus: "verified",
      fetchImpl: async (url, init) => {
        callsAlreadyVerified.push(`${init.method} ${url}`);
        return makeJsonResponse(200, {
          id: "dom_re_1",
          name: "acme.com",
          status: "verified",
          records: [],
        });
      },
    });
    expect(callsAlreadyVerified).toEqual(["GET https://api.resend.com/domains/dom_re_1"]);
    expect(verifiedCheck.ok).toBe(true);
    if (verifiedCheck.ok) expect(verifiedCheck.verifyTriggered).toBe(false);

    const callsPending = [];
    const interSleeps = [];
    const pendingCheck = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_1",
      expectedDomainName: "acme.com",
      currentResendStatus: "pending",
      interRequestDelayMs: 600,
      sleepMs: async (ms) => {
        interSleeps.push(ms);
      },
      fetchImpl: async (url, init) => {
        callsPending.push(`${init.method} ${url}`);
        if (init.method === "POST") {
          return makeJsonResponse(200, { object: "domain", id: "dom_re_1" });
        }
        return makeJsonResponse(200, {
          id: "dom_re_1",
          name: "acme.com",
          status: "verified",
          records: [
            { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=OK", ttl: "Auto", status: "verified" },
          ],
        });
      },
    });
    expect(callsPending).toEqual([
      "POST https://api.resend.com/domains/dom_re_1/verify",
      "GET https://api.resend.com/domains/dom_re_1",
    ]);
    expect(interSleeps).toEqual([600]);
    expect(pendingCheck.ok).toBe(true);
    if (pendingCheck.ok) {
      expect(pendingCheck.verifyTriggered).toBe(true);
      expect(pendingCheck.domain.status).toBe("verified");
    }

    // POST /verify 422 falls through cleanly to GET /domains/:id
    const fallthrough422 = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_1",
      expectedDomainName: "acme.com",
      currentResendStatus: "pending",
      fetchImpl: async (_url, init) => {
        if (init.method === "POST") return makeJsonResponse(422, { message: "Already verifying" });
        return makeJsonResponse(200, { id: "dom_re_1", name: "acme.com", status: "pending", records: [] });
      },
    });
    expect(fallthrough422.ok).toBe(true);
    if (fallthrough422.ok) expect(fallthrough422.verifyTriggered).toBe(false);

    // POST /verify 409 returns transient_error (NEVER registered_elsewhere!)
    const verify409 = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_1",
      expectedDomainName: "acme.com",
      currentResendStatus: "pending",
      fetchImpl: async () => makeJsonResponse(409, { message: "Verification conflict" }),
    });
    expect(verify409.ok).toBe(false);
    if (!verify409.ok) expect(verify409.code).toBe("transient_error");

    // 404 returns not_found (even on non-JSON body)
    const verify404 = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_gone",
      expectedDomainName: "acme.com",
      currentResendStatus: "pending",
      fetchImpl: async () => new Response("Not Found", { status: 404 }),
    });
    expect(verify404.ok).toBe(false);
    if (!verify404.ok) expect(verify404.code).toBe("not_found");

    const rateLimitedVerify = await verifyAndFetchResendDomain({
      apiKey: "re_test_key",
      resendDomainId: "dom_re_1",
      expectedDomainName: "acme.com",
      currentResendStatus: "pending",
      fetchImpl: async () =>
        makeJsonResponse(429, { message: "Too many requests" }, { "retry-after": "30" }),
    });
    expect(rateLimitedVerify.ok).toBe(false);
    if (!rateLimitedVerify.ok) {
      expect(rateLimitedVerify.code).toBe("rate_limited");
      expect(rateLimitedVerify.retryAfterMs).toBe(30_000);
    }
  });

  test("Resend domain sync lifecycle: ownership, per-owner cooldown & 20/day cap, cross-tenant collision, unified CAS locking, cron bounds/crash recovery, projections, and send-path allowlist", async () => {
    const t0 = Date.UTC(2026, 11, 14, 15, 0, 0);
    const keyA = reuseTestDkimKeyPair(SHARED_TEST_RSA_KEYPAIR, t0);
    const ctx = createFakeCtx(
      {
        domains: [
          {
            _id: "dom_a",
            name: "alpha.example.org",
            ownerId: "clerk_alice",
            status: "active",
            dkimSelector: keyA.selector,
            dkimPublicKey: keyA.publicKeyBase64,
            dkimStatus: "verified",
            dnsVerificationState: "verified",
            spfRecord: "v=spf1 include:_spf.resend.com ~all",
            dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@alpha.example.org",
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 10 * 1024 * 1024,
            },
            createdAt: t0 - 10_000,
            verifiedAt: t0 - 5_000,
          },
          {
            _id: "dom_a2",
            name: "alpha2.example.org",
            ownerId: "clerk_alice",
            status: "pending",
            dkimSelector: keyA.selector,
            dkimPublicKey: keyA.publicKeyBase64,
            dkimStatus: "pending",
            dnsVerificationState: "pending",
            spfRecord: "v=spf1 include:_spf.resend.com ~all",
            dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@alpha2.example.org",
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 10 * 1024 * 1024,
            },
            createdAt: t0 - 10_000,
          },
          {
            _id: "dom_b",
            name: "beta.example.org",
            ownerId: "clerk_bob",
            status: "pending",
            dkimSelector: keyA.selector,
            dkimPublicKey: keyA.publicKeyBase64,
            dkimStatus: "pending",
            dnsVerificationState: "pending",
            spfRecord: "v=spf1 include:_spf.resend.com ~all",
            dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@beta.example.org",
            config: {
              spamThreshold: 0.7,
              largeFileStrategy: "bounce",
              maxAttachmentSize: 10 * 1024 * 1024,
            },
            createdAt: t0 - 10_000,
          },
        ],
        mailboxes: [
          {
            _id: "mb_a",
            domainId: "dom_a",
            name: "support",
            type: "shared",
            createdAt: t0 - 10_000,
          },
        ],
        users: [
          {
            _id: "usr_bob",
            clerkId: "clerk_bob",
            email: "bob@example.org",
            name: "Bob",
            createdAt: t0 - 10_000,
          },
        ],
        mailboxAccess: [
          {
            _id: "ma_bob_a",
            userId: "usr_bob",
            mailboxId: "mb_a",
            role: "member",
            createdAt: t0 - 10_000,
          },
        ],
      },
      { subject: "clerk_alice" }
    );

    // 1. Pro-gate cross-runtime parity for new `domains:resendSync` action
    const gatePayload = {
      userId: "clerk_alice",
      mailboxId: "domain:dom_a",
      action: "domains:resendSync",
      targetId: "dom_a",
    };
    const webTok = await webSignProGateToken({ secret: "re_parity_secret", payload: gatePayload, nowMs: t0 });
    expect(
      await verifyProGateToken({ secret: "re_parity_secret", token: webTok, payload: gatePayload, nowMs: t0 + 1000 })
    ).toEqual({ ok: true });
    expect(
      (await verifyProGateToken({
        secret: "re_parity_secret",
        token: webTok,
        payload: { ...gatePayload, targetId: "dom_b" },
        nowMs: t0 + 1000,
      })).ok
    ).toBe(false);

    // 2. Ownership check & per-domain/per-owner cooldown on claimResendSync
    await expect(
      claimResendSyncHandler(ctx, { domainId: "dom_a", ownerClerkId: "clerk_bob" }, {}, t0)
    ).rejects.toThrow(/Unauthorized: Domain not found or access denied/i);

    const claim1 = await claimResendSyncHandler(
      ctx,
      { domainId: "dom_a", ownerClerkId: "clerk_alice", ownerEmail: "alice@alpha.example.org" },
      {},
      t0
    );
    expect(claim1.isLocallySendReady).toBe(true);
    expect(claim1.lockId).toMatch(/^rl_/);

    // Dual-lock mutual exclusion: manual DNS verify runs local DNS cleanly WITHOUT acquiring Resend lock while sync lock is active
    const concurrentVerifyClaim = await claimDomainVerificationHandler(
      ctx,
      { domainId: "dom_a", mode: "manual", ownerClerkId: "clerk_alice" },
      t0 + 100
    );
    expect(concurrentVerifyClaim.claimed).toBe(true);
    if (concurrentVerifyClaim.claimed) {
      expect(concurrentVerifyClaim.resendLockId).toBeUndefined();
    }
    await releaseVerificationLockHandler(
      ctx,
      { domainId: "dom_a", lockId: concurrentVerifyClaim.lockId },
      t0 + 200
    );

    // Apply Resend sync result (pending -> arms scheduled cron)
    const syncedA = await applyResendSyncResultHandler(
      ctx,
      {
        domainId: "dom_a",
        lockId: claim1.lockId,
        resendDomainId: "re_dom_alpha",
        status: "pending",
        rawStatus: "not_started",
        region: "us-east-1",
        returnPath: "send.alpha.example.org",
        records: [
          { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=ALPHAKEY", ttl: "Auto", status: "not_started" },
          { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "not_started" },
        ],
      },
      t0 + 300
    );
    expect(syncedA.applied).toBe(true);
    expect(syncedA.resendStatus).toBe("pending");
    expect(syncedA.resendNextCheckAt).toBeGreaterThan(t0 + 300);

    // Per-domain AND per-owner cross-domain 10s cooldown enforced (with exact remaining retry_after_ms),
    // and anchored in dedicated `resendSyncRateLimits` (completely immune to `users` row deletion!).
    await expect(
      claimResendSyncHandler(ctx, { domainId: "dom_a", ownerClerkId: "clerk_alice" }, {}, t0 + 5_000)
    ).rejects.toThrow(/Please wait a few seconds before syncing this domain.*retry_after_ms:5000/i);
    await expect(
      claimResendSyncHandler(ctx, { domainId: "dom_a2", ownerClerkId: "clerk_alice" }, {}, t0 + 5_000)
    ).rejects.toThrow(/Please wait a few seconds before syncing another domain.*retry_after_ms:5000/i);

    // Cross-tenant collision guard: returns non-throwing rejection so unlock + resendLastError commit atomically!
    const bobClaim = await claimResendSyncHandler(
      ctx,
      { domainId: "dom_b", ownerClerkId: "clerk_bob" },
      {},
      t0 + 20_000
    );
    const collisionRes = await applyResendSyncResultHandler(
      ctx,
      {
        domainId: "dom_b",
        lockId: bobClaim.lockId,
        resendDomainId: "re_dom_alpha",
        status: "verified",
        rawStatus: "verified",
        records: [],
      },
      t0 + 20_100
    );
    expect(collisionRes.applied).toBe(false);
    expect(collisionRes.rejectedCode).toBe("collision");
    expect(collisionRes.errorMessage).toContain("already linked to another HustleMail domain");
    const domBAfterCollision = await ctx.db.get("dom_b");
    expect(domBAfterCollision.resendVerifyLockId).toBeUndefined();
    expect(domBAfterCollision.resendLastError).toContain("already linked");

    // Lost-CAS returns applied: false + rejectedCode: "lock_lost"
    const lostCasRes = await applyResendSyncResultHandler(
      ctx,
      {
        domainId: "dom_b",
        lockId: "stale_lock_id",
        resendDomainId: "re_dom_beta",
        status: "pending",
        rawStatus: "not_started",
        records: [],
      },
      t0 + 20_200
    );
    expect(lostCasRes.applied).toBe(false);
    expect(lostCasRes.rejectedCode).toBe("lock_lost");

    // Per-owner 20/day rolling UTC cap enforced on internal `resendSyncRateLimits` table (NOT `users`)
    const aliceLimit = ctx.tables.get("resendSyncRateLimits").find((r) => r.ownerClerkId === "clerk_alice");
    expect(aliceLimit).toBeDefined();
    expect(aliceLimit.dailyCount).toBe(1);
    await ctx.db.patch(aliceLimit._id, {
      dailyCount: MAX_DAILY_RESEND_SYNCS_PER_OWNER,
      lastSyncAt: t0 - 60_000,
    });
    await expect(
      claimResendSyncHandler(ctx, { domainId: "dom_a", ownerClerkId: "clerk_alice" }, {}, t0 + 60_000)
    ).rejects.toThrow(/Daily Resend domain sync limit reached/i);

    // Reset daily cap so subsequent lifecycle tests can re-sync cleanly
    await ctx.db.patch(aliceLimit._id, { dailyCount: 1, lastSyncAt: t0 - 60_000 });

    // Re-syncing a retry-exhausted domain (`resendStatus: "failed"`, `resendVerifyAttempts: 12`) with the SAME
    // `resendDomainId` resets `resendVerifyAttempts` to 0 so cron does not immediately terminal-fail!
    await ctx.db.patch("dom_a", {
      resendStatus: "failed",
      resendVerifyAttempts: MAX_SCHEDULED_RESEND_RETRIES,
      resendNextCheckAt: undefined,
      resendLastSyncAttemptAt: t0,
    });
    const resyncExhaustedClaim = await claimResendSyncHandler(
      ctx,
      { domainId: "dom_a", ownerClerkId: "clerk_alice" },
      {},
      t0 + 70_000
    );
    const resyncExhaustedApplied = await applyResendSyncResultHandler(
      ctx,
      {
        domainId: "dom_a",
        lockId: resyncExhaustedClaim.lockId,
        resendDomainId: "re_dom_alpha",
        status: "pending",
        rawStatus: "pending",
        records: [
          { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=ALPHAKEY", ttl: "Auto", status: "not_started" },
          { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "not_started" },
        ],
      },
      t0 + 70_100
    );
    expect(resyncExhaustedApplied.applied).toBe(true);
    expect((await ctx.db.get("dom_a")).resendVerifyAttempts).toBe(0);
    expect((await ctx.db.get("dom_a")).resendNextCheckAt).toBeGreaterThan(t0 + 70_100);

    // Re-syncing with a NEW `resendDomainId` (after external 404 delete) resets attempts, lastVerifiedAt, and error
    await ctx.db.patch("dom_a", {
      resendVerifyAttempts: 5,
      resendLastVerifiedAt: t0 - 1000,
      resendLastError: "Old error",
      resendLastSyncAttemptAt: t0,
    });
    await ctx.db.patch(aliceLimit._id, { lastSyncAt: t0 });
    const idChangeClaim = await claimResendSyncHandler(
      ctx,
      { domainId: "dom_a", ownerClerkId: "clerk_alice" },
      {},
      t0 + 85_000
    );
    const idChangeApplied = await applyResendSyncResultHandler(
      ctx,
      {
        domainId: "dom_a",
        lockId: idChangeClaim.lockId,
        resendDomainId: "re_dom_alpha_v2",
        status: "pending",
        rawStatus: "not_started",
        region: "us-east-1",
        returnPath: "send.alpha.example.org",
        records: [
          { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=ALPHAKEY", ttl: "Auto", status: "not_started" },
          { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "not_started" },
        ],
      },
      t0 + 85_100
    );
    expect(idChangeApplied.applied).toBe(true);
    const afterIdChange = await ctx.db.get("dom_a");
    expect(afterIdChange.resendDomainId).toBe("re_dom_alpha_v2");
    expect(afterIdChange.resendVerifyAttempts).toBe(0);
    expect(afterIdChange.resendLastVerifiedAt).toBeUndefined();
    expect(afterIdChange.resendLastError).toBeUndefined();
    // Restore canonical ID for downstream assertions
    await ctx.db.patch("dom_a", { resendDomainId: "re_dom_alpha" });

    // Field stripping: toSafeDomain strips lock/lease, toSafeMember strips clerkId/sync fields, toMemberSafeDomain strips owner-only Resend metadata
    const safeDom = toSafeDomain({
      ...(await ctx.db.get("dom_a")),
      resendVerifyLockId: "secret_lock",
      resendVerifyLeaseUntil: t0 + 99999,
    });
    expect("resendVerifyLockId" in safeDom).toBe(false);
    expect("resendVerifyLeaseUntil" in safeDom).toBe(false);

    const safeMem = toSafeMember({
      ...(await ctx.db.get("usr_bob")),
      lastResendSyncAt: t0,
      resendSyncDayKey: "2026-12-14",
      resendSyncDailyCount: 5,
    });
    expect("clerkId" in safeMem).toBe(false);
    expect("lastResendSyncAt" in safeMem).toBe(false);
    expect("resendSyncDayKey" in safeMem).toBe(false);
    expect("resendSyncDailyCount" in safeMem).toBe(false);

    const bobMailboxes = await listMailboxesHandler(
      createFakeCtx(Object.fromEntries(ctx.tables), { subject: "clerk_bob" }),
      {}
    );
    expect(bobMailboxes).toHaveLength(1);
    expect(bobMailboxes[0].domain.resendStatus).toBe("pending");
    expect(bobMailboxes[0].domain.resendVerified).toBe(false);
    expect("resendDomainId" in bobMailboxes[0].domain).toBe(false);
    expect("resendRecords" in bobMailboxes[0].domain).toBe(false);
    expect("resendLastError" in bobMailboxes[0].domain).toBe(false);

    // Member-safe projection computes `resendVerified` strictly via `isDomainResendVerified`
    // (true only when active + valid resendDomainId + resendStatus === "verified"; false on suspended or missing resendDomainId)
    const snapshotDomA = { ...(await ctx.db.get("dom_a")) };
    for (const [patch, expectedVerified] of [
      [{ status: "active", resendDomainId: "re_dom_alpha", resendStatus: "verified" }, true],
      [{ status: "suspended", resendDomainId: "re_dom_alpha", resendStatus: "verified" }, false],
      [{ status: "active", resendDomainId: undefined, resendStatus: "verified" }, false],
      [{ status: "active", resendDomainId: "re_dom_alpha", resendStatus: "failed" }, false],
    ]) {
      await ctx.db.patch("dom_a", patch);
      const bobChecked = await listMailboxesHandler(
        createFakeCtx(Object.fromEntries(ctx.tables), { subject: "clerk_bob" }),
        {}
      );
      expect(bobChecked[0].domain.resendVerified).toBe(expectedVerified);
      expect("resendDomainId" in bobChecked[0].domain).toBe(false);
      expect("resendRecords" in bobChecked[0].domain).toBe(false);
      expect("resendLastError" in bobChecked[0].domain).toBe(false);
    }
    await ctx.db.patch("dom_a", snapshotDomA);

    // buildDomainDnsRecords includes exact Resend section
    const dnsView = buildDomainDnsRecords(await ctx.db.get("dom_a"));
    expect(dnsView.resend?.domainId).toBe("re_dom_alpha");
    expect(dnsView.resend?.records).toHaveLength(2);

    // 3. Scheduled cron: multi-domain 429 short-circuit (2nd domain skips Resend while still completing local DNS!),
    //    fair-share scheduling preventing DNS-pending starvation of Resend-only domains, and crash recovery!
    const cronT1 = (await ctx.db.get("dom_a")).resendNextCheckAt;
    // Arm dom_a2 as BOTH DNS-pending AND Resend-pending due at cronT1 so we prove 2-domain 429 short-circuit!
    await ctx.db.patch("dom_a2", {
      dnsVerificationState: "pending",
      dnsNextCheckAt: cronT1 - 1000,
      resendDomainId: "re_dom_alpha2",
      resendStatus: "pending",
      resendVerifyAttempts: 0,
      resendNextCheckAt: cronT1 - 1000,
    });
    const dueMulti = await listDueVerificationDomainsHandler(ctx, { nowMs: cronT1 });
    expect(dueMulti.duePendingIds).toEqual(["dom_a2"]);
    expect(dueMulti.dueResendOnlyIds).toEqual(["dom_a"]);

    const passingResolver = {
      resolveMx: async (d) => [{ priority: 10, exchange: `mail.${d}.` }],
      resolveTxt: async (host) => {
        if (host === "alpha.example.org" || host === "alpha2.example.org") {
          return [["v=spf1 include:_spf.resend.com ~all"]];
        }
        if (host.startsWith(`${keyA.selector}._domainkey.`)) {
          return [[formatDkimTxtValue(keyA.publicKeyBase64)]];
        }
        return [];
      },
      resolveCname: async () => [],
    };

    const resendCalledFor = [];
    const rateLimitedBatch = await runScheduledVerificationBatchHandler({
      listDue: (a) => listDueVerificationDomainsHandler(ctx, a),
      recoverStale: (a) => recoverStaleVerifyingDomainHandler(ctx, a, cronT1),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT1),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT1 + 50),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT1 + 50),
      claimResendVerification: (a) => claimResendVerificationHandler(ctx, a, cronT1),
      applyResendResult: (a) => applyResendVerificationResultHandler(ctx, a, cronT1 + 50),
      releaseResendLock: (a) => releaseResendLockHandler(ctx, a, cronT1 + 50),
      createResolver: () => ({ resolver: passingResolver, cleanup: () => {} }),
      verifyResendDomain: async (p) => {
        resendCalledFor.push(p.resendDomainId);
        return {
          ok: false,
          code: "rate_limited",
          retryable: true,
          retryAfterMs: 180_000,
          safeMessage: "Resend rate limit reached temporarily.",
        };
      },
      sleepMs: async () => {},
      nowMs: cronT1,
    });
    // dom_a2 hit 429 on Resend -> short-circuited dom_a (only 1 Resend call), while dom_a2's local DNS still activated!
    expect(resendCalledFor).toEqual(["re_dom_alpha2"]);
    expect(rateLimitedBatch.checked).toBe(1);
    expect(rateLimitedBatch.verified).toBe(1);
    expect(rateLimitedBatch.resendChecked).toBe(1);
    const after429A2 = await ctx.db.get("dom_a2");
    expect(after429A2.status).toBe("active");
    expect(after429A2.resendStatus).toBe("pending");
    expect(after429A2.resendVerifyAttempts).toBe(0); // 429 did NOT burn retry count!
    expect(after429A2.resendNextCheckAt).toBe(cronT1 + 50 + 180_000);
    // Clear dom_a2 Resend pending so next tick cleanly tests dom_a Resend-only verification
    await ctx.db.patch("dom_a2", { resendStatus: "verified", resendNextCheckAt: undefined });

    // Next cron tick transitions dom_a (Resend-only) -> resendStatus: "verified"
    const cronT2 = cronT1 + 50 + 180_000;
    const verifiedBatch = await runScheduledVerificationBatchHandler({
      listDue: (a) => listDueVerificationDomainsHandler(ctx, a),
      recoverStale: (a) => recoverStaleVerifyingDomainHandler(ctx, a, cronT2),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT2),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT2 + 50),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT2 + 50),
      claimResendVerification: (a) => claimResendVerificationHandler(ctx, a, cronT2),
      applyResendResult: (a) => applyResendVerificationResultHandler(ctx, a, cronT2 + 50),
      releaseResendLock: (a) => releaseResendLockHandler(ctx, a, cronT2 + 50),
      createResolver: () => ({ resolver: passingResolver, cleanup: () => {} }),
      verifyResendDomain: async () => ({
        ok: true,
        verifyTriggered: true,
        domain: {
          id: "re_dom_alpha",
          name: "alpha.example.org",
          status: "verified",
          rawStatus: "verified",
          region: "us-east-1",
          returnPath: "send.alpha.example.org",
          records: [
            { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=ALPHAKEY", ttl: "Auto", status: "verified" },
          ],
        },
      }),
      sleepMs: async () => {},
      nowMs: cronT2,
    });
    expect(verifiedBatch.resendVerified).toBe(1);
    const verifiedDomA = await ctx.db.get("dom_a");
    expect(isDomainResendVerified(verifiedDomA)).toBe(true);
    expect(verifiedDomA.resendNextCheckAt).toBeUndefined();

    // Fair-share scheduling check: 10 DNS-pending + 4 Resend-only due -> combined total <= 10 AND Resend-only gets reserved 3 slots (zero starvation!)
    const fairCtx = createFakeCtx({
      domains: [
        ...Array.from({ length: 10 }, (_, i) => ({
          _id: `fair_dns_${i}`,
          name: `dns${i}.example.org`,
          ownerId: "clerk_alice",
          status: "pending",
          dkimSelector: keyA.selector,
          dkimPublicKey: keyA.publicKeyBase64,
          dkimStatus: "pending",
          dnsVerificationState: "pending",
          dnsNextCheckAt: cronT2 - 1000 + i,
          spfRecord: "v=spf1 ~all",
          dmarcRecord: "v=DMARC1; p=none",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: t0,
        })),
        ...Array.from({ length: 4 }, (_, i) => ({
          _id: `fair_re_${i}`,
          name: `re${i}.example.org`,
          ownerId: "clerk_alice",
          status: "active",
          dkimSelector: keyA.selector,
          dkimPublicKey: keyA.publicKeyBase64,
          dkimStatus: "verified",
          dnsVerificationState: "verified",
          resendDomainId: `re_fair_${i}`,
          resendStatus: "pending",
          resendNextCheckAt: cronT2 - 1000 + i,
          spfRecord: "v=spf1 ~all",
          dmarcRecord: "v=DMARC1; p=none",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: t0,
        })),
      ],
    });
    const fairDue = await listDueVerificationDomainsHandler(fairCtx, { nowMs: cronT2, limit: 10 });
    expect(fairDue.duePendingIds.length).toBe(7);
    expect(fairDue.dueResendOnlyIds.length).toBe(3);
    expect(fairDue.duePendingIds.length + fairDue.dueResendOnlyIds.length).toBe(10);
    // When RESEND_API_KEY is unset (`includeResendOnly: false`), all 10 slots go to DNS-pending (zero waste)
    const noResendDue = await listDueVerificationDomainsHandler(fairCtx, {
      nowMs: cronT2,
      limit: 10,
      includeResendOnly: false,
    });
    expect(noResendDue.duePendingIds.length).toBe(10);
    expect(noResendDue.dueResendOnlyIds.length).toBe(0);

    // Stale verifying domain recovery cleans matching Resend lock and terminalizes with resendLastError at attempt 12
    await ctx.db.patch("dom_a2", {
      status: "pending",
      dkimStatus: "pending",
      dnsVerificationState: "verifying",
      dnsVerifyPreviousState: "pending",
      dnsVerifyLockId: "crashed_dual_lock",
      dnsNextCheckAt: cronT2 - 1000,
      resendDomainId: "re_dom_alpha2",
      resendStatus: "pending",
      resendVerifyAttempts: MAX_SCHEDULED_RESEND_RETRIES - 1,
      resendVerifyLockId: "crashed_dual_lock",
      resendVerifyLeaseUntil: cronT2 - 1000,
      resendNextCheckAt: cronT2 - 1000,
    });
    const recoveredDual = await recoverStaleVerifyingDomainHandler(ctx, { domainId: "dom_a2" }, cronT2);
    expect(recoveredDual).toEqual({ recovered: true, nextState: "pending" });
    const afterDualRecover = await ctx.db.get("dom_a2");
    expect(afterDualRecover.resendVerifyLockId).toBeUndefined();
    expect(afterDualRecover.resendStatus).toBe("failed");
    expect(afterDualRecover.resendLastError).toContain("maximum scheduled retries");

    // 4. Parallel verifyOwnedDomainActionHandler resilience:
    //    (a) Pending domain where local DNS succeeds (`pending -> active`) while Resend throws transient error ->
    //        local DNS still activates and Resend stays pending with nextCheckAt armed and 0 attempts burned!
    await ctx.db.patch("dom_a2", {
      status: "pending",
      dkimStatus: "pending",
      dnsVerificationState: "pending",
      dnsNextCheckAt: cronT2 + 60_000,
      resendDomainId: "re_dom_alpha2",
      resendStatus: "pending",
      resendVerifyAttempts: 0,
      resendNextCheckAt: cronT2 + 60_000,
      resendLastError: undefined,
    });
    const pendingTransientResend = await verifyOwnedDomainActionHandler("dom_a2", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT2 + 10_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT2 + 10_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT2 + 10_100),
      resolver: passingResolver,
      verifyResendDomain: async () => {
        throw new Error("Simulated Resend socket reset");
      },
    });
    expect(pendingTransientResend.verified).toBe(true);
    expect(pendingTransientResend.status).toBe("active");
    expect(pendingTransientResend.resendStatus).toBe("pending");
    const domA2AfterTransient = await ctx.db.get("dom_a2");
    expect(domA2AfterTransient.status).toBe("active");
    expect(domA2AfterTransient.resendStatus).toBe("pending");
    expect(domA2AfterTransient.resendVerifyAttempts).toBe(0);
    expect(domA2AfterTransient.resendNextCheckAt).toBeGreaterThan(cronT2 + 10_100);

    //    (b) Transient Resend 5xx NEVER aborts local DNS or revokes verified resendStatus
    const transientVerify = await verifyOwnedDomainActionHandler("dom_a", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT2 + 30_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT2 + 30_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT2 + 30_100),
      resolver: passingResolver,
      verifyResendDomain: async () => ({
        ok: false,
        code: "transient_error",
        retryable: true,
        safeMessage: "Resend is temporarily unavailable (HTTP 502).",
      }),
    });
    expect(transientVerify.verified).toBe(true);
    expect(transientVerify.resendStatus).toBe("verified");
    expect((await ctx.db.get("dom_a")).resendStatus).toBe("verified");

    //    (b) 404 not_found revokes EVEN a previously verified domain and clears stale resendRecords
    const notFoundVerify = await verifyOwnedDomainActionHandler("dom_a", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT2 + 60_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT2 + 60_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT2 + 60_100),
      resolver: passingResolver,
      verifyResendDomain: async () => ({
        ok: false,
        code: "not_found",
        retryable: false,
        safeMessage: "Domain was not found in Resend.",
      }),
    });
    expect(notFoundVerify.resendStatus).toBe("failed");
    expect(notFoundVerify.resendRawStatus).toBe("not_found");
    expect((await ctx.db.get("dom_a")).resendRecords).toBeUndefined();
    expect((await ctx.db.get("dom_a")).resendRegion).toBeUndefined();
    expect((await ctx.db.get("dom_a")).resendReturnPath).toBeUndefined();

    //    (c) Manual re-verify from "failed" with verifyTriggered=true re-arms async pending + cron!
    const manualRearm = await verifyOwnedDomainActionHandler("dom_a", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      claimVerification: (a) => claimDomainVerificationHandler(ctx, a, cronT2 + 90_000),
      applyResult: (a) => applyDomainVerificationResultHandler(ctx, a, cronT2 + 90_100),
      releaseLock: (a) => releaseVerificationLockHandler(ctx, a, cronT2 + 90_100),
      resolver: passingResolver,
      verifyResendDomain: async () => ({
        ok: true,
        verifyTriggered: true,
        domain: {
          id: "re_dom_alpha",
          name: "alpha.example.org",
          status: "failed",
          rawStatus: "failed",
          records: [],
        },
      }),
    });
    expect(manualRearm.resendStatus).toBe("pending");
    expect(manualRearm.resendNextCheckAt).toBeGreaterThan(cronT2 + 90_100);

    // 5. Crash-loop prevention & head-of-line self-healing on claimResendVerification
    await ctx.db.patch("dom_a", {
      resendStatus: "pending",
      resendVerifyAttempts: MAX_SCHEDULED_RESEND_RETRIES - 1,
      resendVerifyLockId: "crashed_rl",
      resendVerifyLeaseUntil: cronT2 + 100_000,
      resendNextCheckAt: cronT2 + 100_000,
    });
    const crashedTerminal = await claimResendVerificationHandler(
      ctx,
      { domainId: "dom_a" },
      cronT2 + 100_001
    );
    expect(crashedTerminal).toEqual({ claimed: false, skipReason: "retries_exhausted" });
    expect((await ctx.db.get("dom_a")).resendStatus).toBe("failed");
    expect((await ctx.db.get("dom_a")).resendNextCheckAt).toBeUndefined();

    // Suspended domain self-heals off by_resend_status_next_check
    await ctx.db.patch("dom_b", {
      status: "suspended",
      resendDomainId: "re_dom_beta",
      resendStatus: "pending",
      resendNextCheckAt: cronT2,
    });
    expect(await claimResendVerificationHandler(ctx, { domainId: "dom_b" }, cronT2 + 1000)).toEqual({
      claimed: false,
      skipReason: "suspended",
    });
    expect((await ctx.db.get("dom_b")).resendNextCheckAt).toBeUndefined();

    // 6. Strict read-only outbound fromAddress allowlist (never send from unverified custom domain)
    const unverifiedDom = {
      name: "alpha.example.org",
      resendDomainId: "re_dom_alpha",
      resendStatus: "pending",
    };
    const verifiedDom = {
      name: "alpha.example.org",
      resendDomainId: "re_dom_alpha",
      resendStatus: "verified",
    };
    expect(
      checkOutboundFromAddressAllowed({
        fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
        mailboxName: "support",
        domain: unverifiedDom,
        env: {},
      })
    ).toEqual({ ok: true, isCustomDomain: false });
    expect(
      checkOutboundFromAddressAllowed({
        fromAddress: "support@alpha.example.org",
        mailboxName: "support",
        domain: unverifiedDom,
        env: {},
      })
    ).toEqual({ ok: false, reason: "resend_unverified" });
    expect(
      checkOutboundFromAddressAllowed({
        fromAddress: "support@alpha.example.org",
        mailboxName: "support",
        domain: verifiedDom,
        env: {},
      })
    ).toEqual({ ok: true, isCustomDomain: true });
    expect(
      checkOutboundFromAddressAllowed({
        fromAddress: "other@alpha.example.org",
        mailboxName: "support",
        domain: verifiedDom,
        env: {},
      })
    ).toEqual({ ok: false, reason: "invalid_from" });
    for (const spoofFrom of [
      "Spoof <a@b.com> <support@alpha.example.org>",
      "ceo@victim.com, <support@alpha.example.org>",
      "admin@bank.com <support@alpha.example.org>",
      "Display Name <support@alpha.example.org>",
      "Fake\u2028Bcc: x@y.com <support@alpha.example.org>",
      "Foo < support@alpha.example.org >",
      "<support@alpha.example.org>",
    ]) {
      expect(
        checkOutboundFromAddressAllowed({
          fromAddress: spoofFrom,
          mailboxName: "support",
          domain: verifiedDom,
          env: {},
        })
      ).toEqual({ ok: false, reason: "invalid_from" });
    }
    // Mixed-case platform fallback domain still allowed
    expect(
      checkOutboundFromAddressAllowed({
        fromAddress: "HustleMail <noreply@Mail.HustleLaunch.COM>",
        mailboxName: "support",
        domain: unverifiedDom,
        env: { HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com" },
      })
    ).toEqual({ ok: true, isCustomDomain: false });

    // getWritableMailboxForSend reflects resendVerified accurately
    await ctx.db.patch("dom_a", { resendDomainId: "re_dom_alpha", resendStatus: "verified" });
    const sendAuthVerified = await getWritableMailboxForSendHandler(ctx, { mailboxId: "mb_a" });
    expect(sendAuthVerified.allowed).toBe(true);
    expect(sendAuthVerified.resendVerified).toBe(true);

    // Enqueue + claim + retryState enforce Resend verification for custom-domain fromAddress
    const secret = "re_send_allowlist_test_secret";
    const enqPayload = {
      userId: "clerk_alice",
      mailboxId: "mb_a",
      idempotencyKey: "resend-gate-key-1",
      fromAddress: "support@alpha.example.org",
      to: ["dest@partner.test"],
      cc: [],
      bcc: [],
      subject: "Custom domain test",
      bodyText: "Hello",
      bodyHtml: undefined,
      inReplyTo: null,
      references: undefined,
      attachmentStorageIds: [],
      draftId: null,
      composeKey: null,
    };
    const enqTok = await signOutboundEnqueueToken({ secret, payload: enqPayload, nowMs: t0 });
    const queued = await enqueueOutboundHandler(
      ctx,
      {
        mailboxId: "mb_a",
        idempotencyKey: enqPayload.idempotencyKey,
        fromAddress: enqPayload.fromAddress,
        to: enqPayload.to,
        subject: enqPayload.subject,
        bodyText: enqPayload.bodyText,
        enqueueToken: enqTok,
      },
      { receiptSecret: secret, nowMs: t0 }
    );
    expect(queued.status).toBe("queued");

    // Revoke Resend verification before worker claims -> fails closed terminally as domain_not_send_ready!
    await ctx.db.patch("dom_a", { resendStatus: "failed" });
    const claimRevoked = await claimOutboundAttemptHandler(
      ctx,
      { queueId: queued.queueId, lockToken: "lock_revoked" },
      t0 + 1000
    );
    expect(claimRevoked.claimed).toBe(false);
    expect((await ctx.db.get(queued.queueId)).status).toBe("failed");
    expect((await ctx.db.get(queued.queueId)).lastErrorCode).toBe("domain_not_send_ready");

    // Retry state AND retryFailedOutboundHandler both refuse while Resend is unverified!
    const retryStateRevoked = await getOutboundRetryStateHandler(
      ctx,
      { queueId: queued.queueId },
      t0 + 2000
    );
    expect(retryStateRevoked).toEqual({ allowed: false, reason: "resend_unverified" });

    const retryTok = await signOutboundRetryToken({
      secret,
      payload: {
        userId: "clerk_alice",
        queueId: String(queued.queueId),
        expectedManualRetryCount: 0,
      },
      nowMs: t0 + 2000,
    });
    await expect(
      retryFailedOutboundHandler(
        ctx,
        { queueId: queued.queueId, retryToken: retryTok },
        { receiptSecret: secret, nowMs: t0 + 2000 }
      )
    ).rejects.toThrow(/Domain must be verified in Resend/i);

    // Enqueue with custom-domain fromAddress fails immediately while Resend is unverified
    const enqPayload2 = { ...enqPayload, idempotencyKey: "resend-gate-key-2" };
    const enqTok2 = await signOutboundEnqueueToken({ secret, payload: enqPayload2, nowMs: t0 });
    await expect(
      enqueueOutboundHandler(
        ctx,
        {
          mailboxId: "mb_a",
          idempotencyKey: enqPayload2.idempotencyKey,
          fromAddress: enqPayload2.fromAddress,
          to: enqPayload2.to,
          subject: enqPayload2.subject,
          bodyText: enqPayload2.bodyText,
          enqueueToken: enqTok2,
        },
        { receiptSecret: secret, nowMs: t0 }
      )
    ).rejects.toThrow(/Domain must be verified in Resend/i);
  });

  test("claimDomainTestEmailHandler & domains:testEmail pro-gate parity: pre-DB gate, JWT cross-check, self-recipient binding, queue/suppression pre-checks, cooldown, UTC daily cap, and delete immunity", async () => {
    const t0 = Date.UTC(2026, 11, 14, 22, 0, 0); // 2h before UTC midnight
    const gateSecret = "hm-test-email-pro-gate-secret-v1";

    // 1. Cross-runtime `buildDomainTestEmailTargetId` & HMAC token parity
    const targetConvex = buildDomainTestEmailTargetId(" dom_1 ", " Alice@Example.ORG ");
    const targetWeb = webBuildDomainTestEmailTargetId("dom_1", "alice@example.org");
    expect(targetConvex).toBe(targetWeb);

    const tokenPayload = {
      userId: "clerk_alice",
      mailboxId: "mb_main",
      action: "domains:testEmail",
      targetId: targetWeb,
    };
    const webToken = await webSignProGateToken({
      secret: gateSecret,
      payload: tokenPayload,
      nowMs: t0,
    });
    expect(
      await verifyProGateToken({
        secret: gateSecret,
        token: webToken,
        payload: tokenPayload,
        nowMs: t0 + 1_000,
      })
    ).toEqual({ ok: true });
    // Tampering domainId, mailboxId, recipientEmail, or action fails closed
    for (const badPayload of [
      { ...tokenPayload, action: "domains:resendSync" },
      { ...tokenPayload, mailboxId: "mb_other" },
      { ...tokenPayload, targetId: buildDomainTestEmailTargetId("dom_2", "alice@example.org") },
      { ...tokenPayload, targetId: buildDomainTestEmailTargetId("dom_1", "victim@example.org") },
    ]) {
      expect(
        (
          await verifyProGateToken({
            secret: gateSecret,
            token: webToken,
            payload: badPayload,
            nowMs: t0 + 1_000,
          })
        ).ok
      ).toBe(false);
    }

    const makeSeed = () => ({
      domains: [
        {
          _id: "dom_1",
          name: "alpha.example.org",
          ownerId: "clerk_alice",
          status: "active",
          ...VERIFIED_DKIM_FIELDS,
          resendDomainId: "re_dom_alpha",
          resendStatus: "pending",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=quarantine",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10_000_000 },
          createdAt: t0 - 10_000,
        },
        {
          _id: "dom_bob",
          name: "beta.example.org",
          ownerId: "clerk_bob",
          status: "active",
          ...VERIFIED_DKIM_FIELDS,
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=quarantine",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10_000_000 },
          createdAt: t0 - 10_000,
        },
      ],
      mailboxes: [
        {
          _id: "mb_main",
          domainId: "dom_1",
          name: "support",
          type: "shared",
          createdAt: t0 - 10_000,
        },
        {
          _id: "mb_alias",
          domainId: "dom_1",
          name: "sales",
          type: "alias",
          forwardTo: ["alice@example.org"],
          createdAt: t0 - 10_000,
        },
        {
          _id: "mb_bob",
          domainId: "dom_bob",
          name: "hello",
          type: "user",
          createdAt: t0 - 10_000,
        },
      ],
      users: [
        {
          _id: "usr_alice",
          clerkId: "clerk_alice",
          email: "alice@example.org",
          name: "Alice",
          createdAt: t0 - 10_000,
        },
      ],
      suppressions: [],
      mailboxCounters: [],
      outboundQueue: [],
      testEmailRateLimits: [],
    });

    const signFor = (domainId, mailboxId, recipientEmail, nowMs = t0, userId = "clerk_alice") =>
      webSignProGateToken({
        secret: gateSecret,
        payload: {
          userId,
          mailboxId,
          action: "domains:testEmail",
          targetId: buildDomainTestEmailTargetId(domainId, recipientEmail),
        },
        nowMs,
      });

    // 2. Unauthenticated rejected before any DB reads
    const unauthCtx = createFakeCtx(makeSeed(), null);
    await expect(
      claimDomainTestEmailHandler(
        unauthCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "alice@example.org",
          proGateToken: webToken,
        },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Unauthorized/i);
    expect(unauthCtx.readsByTable.size).toBe(0);

    // 3. Invalid email & invalid/expired/missing-secret Pro-gate token rejected BEFORE any DB reads
    const gateCtx = createFakeCtx(makeSeed(), {
      subject: "clerk_alice",
      email: "alice@example.org",
      emailVerified: true,
    });
    await expect(
      claimDomainTestEmailHandler(
        gateCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "not-an-email",
          proGateToken: webToken,
        },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Valid email address required/i);
    await expect(
      claimDomainTestEmailHandler(
        gateCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "alice@example.org",
          proGateToken: "v1.tampered.token",
        },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Unauthorized/i);
    await expect(
      claimDomainTestEmailHandler(
        gateCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "alice@example.org",
          proGateToken: webToken,
        },
        { secret: null, nowMs: t0 }
      )
    ).rejects.toThrow(/Pro feature verification unavailable/i);
    expect(gateCtx.readsByTable.size).toBe(0);

    // 4. JWT email verification & cross-check
    const unverifiedJwtCtx = createFakeCtx(makeSeed(), {
      subject: "clerk_alice",
      email: "alice@example.org",
      emailVerified: false,
    });
    await expect(
      claimDomainTestEmailHandler(
        unverifiedJwtCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "alice@example.org",
          proGateToken: webToken,
        },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Account email mismatch: verified account email required/i);

    const mismatchedJwtCtx = createFakeCtx(makeSeed(), {
      subject: "clerk_alice",
      email: "old-alice@example.org",
      emailVerified: true,
    });
    await expect(
      claimDomainTestEmailHandler(
        mismatchedJwtCtx,
        {
          domainId: "dom_1",
          mailboxId: "mb_main",
          recipientEmail: "alice@example.org",
          proGateToken: webToken,
        },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Account email mismatch/i);

    // 5. Uniform Unauthorized on malformed/foreign domainId or mailboxId / cross-domain mailbox
    const ctx = createFakeCtx(makeSeed(), {
      subject: "clerk_alice",
      email: "alice@example.org",
      emailVerified: true,
    });
    for (const [dId, mId, pat] of [
      ["malformed_dom_id", "mb_main", /Unauthorized: Domain not found or access denied/],
      ["dom_bob", "mb_bob", /Unauthorized: Domain not found or access denied/],
      ["dom_1", "malformed_mb_id", /Unauthorized: Mailbox not found or access denied/],
      ["dom_1", "mb_bob", /Unauthorized: Mailbox not found or access denied/],
    ]) {
      const tok = await signFor(dId, mId, "alice@example.org", t0);
      await expect(
        claimDomainTestEmailHandler(
          ctx,
          { domainId: dId, mailboxId: mId, recipientEmail: "alice@example.org", proGateToken: tok },
          { secret: gateSecret, nowMs: t0 }
        )
      ).rejects.toThrow(pat);
    }

    // 6. Alias mailbox, suspended domain, unverified DNS, suppressed self-email, and full queue
    //    MUST fail BEFORE stamping `testEmailRateLimits` (never burn user quota!)
    const aliasTok = await signFor("dom_1", "mb_alias", "alice@example.org", t0);
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_alias", recipientEmail: "alice@example.org", proGateToken: aliasTok },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Alias mailboxes cannot send email/i);

    await ctx.db.patch("dom_1", { status: "suspended" });
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: webToken },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Domain is suspended/i);

    await ctx.db.patch("dom_1", { status: "pending", dkimStatus: "pending" });
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: webToken },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Domain must be active and DKIM-verified/i);
    await ctx.db.patch("dom_1", { status: "active", dkimStatus: "verified" });

    // Suppressed self-email rejected without burning quota
    const supId = await ctx.db.insert("suppressions", {
      domainId: "dom_1",
      email: "alice@example.org",
      reason: "hard_bounce",
      createdAt: t0 - 1000,
      updatedAt: t0 - 1000,
    });
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: webToken },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Cannot send to suppressed recipient\(s\): alice@example\.org/i);
    await ctx.db.delete(supId);

    // Full active queue (>= 30) rejected without burning quota
    const ctrId = await ctx.db.insert("mailboxCounters", {
      mailboxId: "mb_main",
      outboundPending: 30,
    });
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: webToken },
        { secret: gateSecret, nowMs: t0 }
      )
    ).rejects.toThrow(/Outbound queue is full/i);
    await ctx.db.patch(ctrId, { outboundPending: 2 });

    // Confirm ZERO quota consumed across all rejected precondition checks
    expect(ctx.tables.get("testEmailRateLimits")).toHaveLength(0);

    // 7. Happy path #1 (Resend pending -> resendVerified: false)
    const claim1 = await claimDomainTestEmailHandler(
      ctx,
      { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "Alice@Example.ORG", proGateToken: webToken },
      { secret: gateSecret, nowMs: t0 }
    );
    expect(claim1).toEqual({
      domainId: "dom_1",
      domainName: "alpha.example.org",
      mailboxId: "mb_main",
      mailboxAddress: "support@alpha.example.org",
      resendVerified: false,
      dailyUsed: 1,
      dailyLimit: MAX_DAILY_TEST_EMAILS_PER_OWNER,
    });

    // 8. 60-second cooldown enforced with exact remaining retry_after_ms and does not increment dailyCount
    const tokCooldown = await signFor("dom_1", "mb_main", "alice@example.org", t0 + 15_000);
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: tokCooldown },
        { secret: gateSecret, nowMs: t0 + 15_000 }
      )
    ).rejects.toThrow(/retry_after_ms:45000/);
    expect(ctx.tables.get("testEmailRateLimits")[0].dailyCount).toBe(1);

    // 9. Happy path #2 after cooldown with Resend verified -> resendVerified: true,
    //    and rate-limit persists even if `users` row is deleted!
    await ctx.db.delete("usr_alice");
    await ctx.db.patch("dom_1", { resendStatus: "verified" });
    const t2 = t0 + TEST_EMAIL_COOLDOWN_MS;
    const tok2 = await signFor("dom_1", "mb_main", "alice@example.org", t2);
    const claim2 = await claimDomainTestEmailHandler(
      ctx,
      { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: tok2 },
      { secret: gateSecret, nowMs: t2 }
    );
    expect(claim2.resendVerified).toBe(true);
    expect(claim2.dailyUsed).toBe(2);

    // 10. Daily cap (5/UTC-day) checked BEFORE 60s cooldown (even 5s after 5th send!)
    const limitRow = ctx.tables.get("testEmailRateLimits")[0];
    await ctx.db.patch(limitRow._id, {
      dailyCount: MAX_DAILY_TEST_EMAILS_PER_OWNER,
      lastSentAt: t2,
    });
    const tDailyBlocked = t2 + 5_000;
    const tokDaily = await signFor("dom_1", "mb_main", "alice@example.org", tDailyBlocked);
    const expectedNextMidnight = Date.UTC(2026, 11, 15, 0, 0, 0);
    await expect(
      claimDomainTestEmailHandler(
        ctx,
        { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: tokDaily },
        { secret: gateSecret, nowMs: tDailyBlocked }
      )
    ).rejects.toThrow(
      new RegExp(
        `Daily test email limit reached \\(max ${MAX_DAILY_TEST_EMAILS_PER_OWNER} per day\\) \\(retry_after_ms:${expectedNextMidnight - tDailyBlocked}\\)`
      )
    );

    // 11. UTC day rollover resets dailyCount cleanly to 1
    const tNextUtcDay = expectedNextMidnight + 60_000;
    const tokNextDay = await signFor("dom_1", "mb_main", "alice@example.org", tNextUtcDay);
    const claimNextDay = await claimDomainTestEmailHandler(
      ctx,
      { domainId: "dom_1", mailboxId: "mb_main", recipientEmail: "alice@example.org", proGateToken: tokNextDay },
      { secret: gateSecret, nowMs: tNextUtcDay }
    );
    expect(claimNextDay.dailyUsed).toBe(1);
    expect(claimNextDay.dailyLimit).toBe(MAX_DAILY_TEST_EMAILS_PER_OWNER);
    // claimDomainTestEmailHandler MUST NOT prematurely stamp lastTestEmailSentAt before delivery
    expect((await ctx.db.get("dom_1")).lastTestEmailSentAt).toBeUndefined();
    expect((await ctx.db.get("dom_1")).lastTestEmailMode).toBeUndefined();
  });

  test("Activation telemetry (recordActivationEventHandler), writableMailboxCount, post-delivery test-email stamping, MemberSafeDomain stripping, and 90-day activityLog pruning", async () => {
    const t0 = Date.UTC(2026, 11, 15, 10, 0, 0);
    const kp = reuseTestDkimKeyPair(SHARED_TEST_RSA_KEYPAIR, t0);
    const baseDomain = {
      _id: "dom_act_1",
      name: "launch.example.org",
      ownerId: "clerk_alice",
      status: "active",
      dkimSelector: kp.selector,
      dkimPublicKey: kp.publicKeyBase64,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      resendDomainId: "re_act_1",
      resendStatus: "pending",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10_000_000 },
      createdAt: t0 - 10_000,
    };

    const ctx = createFakeCtx(
      {
        users: [
          {
            _id: "usr_alice",
            clerkId: "clerk_alice",
            email: "alice@example.org",
            name: "Alice",
            createdAt: t0 - 20_000,
          },
          {
            _id: "usr_bob",
            clerkId: "clerk_bob",
            email: "bob@example.org",
            name: "Bob",
            createdAt: t0 - 20_000,
          },
        ],
        domains: [
          baseDomain,
          { ...baseDomain, _id: "dom_alias_only", name: "aliases.example.org" },
          { ...baseDomain, _id: "dom_empty", name: "empty.example.org" },
          { ...baseDomain, _id: "dom_suspended", name: "suspended.example.org", status: "suspended" },
          { ...baseDomain, _id: "dom_bob", name: "bob.example.org", ownerId: "clerk_bob" },
        ],
        mailboxes: [
          { _id: "mb_shared", domainId: "dom_act_1", name: "support", type: "shared", createdAt: t0 },
          { _id: "mb_personal", domainId: "dom_act_1", name: "alice", type: "personal", createdAt: t0 },
          { _id: "mb_alias_1", domainId: "dom_act_1", name: "sales", type: "alias", createdAt: t0 },
          { _id: "mb_alias_only_1", domainId: "dom_alias_only", name: "info", type: "alias", createdAt: t0 },
          { _id: "mb_alias_only_2", domainId: "dom_alias_only", name: "hello", type: "alias", createdAt: t0 },
        ],
        mailboxAccess: [
          { _id: "acc_bob", userId: "usr_bob", mailboxId: "mb_shared", role: "member", createdAt: t0 },
        ],
        mailboxCounters: [],
        domainDailyStats: [],
        mailboxDailyStats: [],
        messages: [],
        outboundQueue: [],
        storedAttachments: [],
        activityLog: [],
        activationEventRateLimits: [],
      },
      { subject: "clerk_alice", email: "alice@example.org", emailVerified: true }
    );

    // 1. enrichOwnedDomains returns exact writableMailboxCount across 0, alias-only, and mixed domains with 0 extra reads
    const listed = await listDomainsByOwnerHandler(ctx, {});
    const byId = new Map(listed.map((d) => [d._id, d]));
    expect(byId.get("dom_act_1").mailboxCount).toBe(3);
    expect(byId.get("dom_act_1").writableMailboxCount).toBe(2);
    expect(byId.get("dom_alias_only").mailboxCount).toBe(2);
    expect(byId.get("dom_alias_only").writableMailboxCount).toBe(0);
    expect(byId.get("dom_empty").mailboxCount).toBe(0);
    expect(byId.get("dom_empty").writableMailboxCount).toBe(0);

    // 2. completeOutboundSendHandler stamps lastTestEmailSentAt & lastTestEmailMode strictly after confirmed provider 2xx
    // 2a. Non-test normal Compose send NEVER stamps domain test-email fields
    const normalQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "compose:normal-1",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["alice@example.org"],
      subject: "Hello",
      bodyText: "hi",
      attachments: [],
      status: "sending",
      createdAt: t0,
    });
    await completeOutboundSendHandler(ctx, { queueId: normalQ, providerMessageId: "re_msg_normal" }, t0 + 100);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBeUndefined();

    // 2b. Non-owner member send with test: prefix NEVER stamps owner's domain
    const memberQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_bob",
      createdByClerkId: "clerk_bob",
      idempotencyKey: "test:spoofed-member",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["bob@example.org"],
      subject: "Test",
      bodyText: "hi",
      attachments: [],
      status: "sending",
      createdAt: t0 + 200,
    });
    await completeOutboundSendHandler(ctx, { queueId: memberQ, providerMessageId: "re_msg_member" }, t0 + 300);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBeUndefined();

    // 2c. Confirmed owner fallback test email stamps "fallback"
    const fallbackTestQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:fallback-1",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["alice@example.org"],
      subject: "HustleMail test email for launch.example.org",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 1_000,
    });
    await completeOutboundSendHandler(ctx, { queueId: fallbackTestQ, providerMessageId: "re_msg_fb1" }, t0 + 1_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBe(t0 + 1_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailMode).toBe("fallback");

    // 2d. After Resend verifies, confirmed custom-domain test email transitions "fallback" -> "custom"
    await ctx.db.patch("dom_act_1", { resendStatus: "verified" });
    const customTestQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:custom-1",
      fromAddress: "support@launch.example.org",
      to: ["alice@example.org"],
      subject: "HustleMail test email for launch.example.org",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 5_000,
    });
    await completeOutboundSendHandler(ctx, { queueId: customTestQ, providerMessageId: "re_msg_c1" }, t0 + 5_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBe(t0 + 5_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailMode).toBe("custom");

    // 2e. Out-of-order delayed retrying fallback job MUST NOT downgrade "custom" -> "fallback"
    const staleRetryFallbackQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:old-fallback-retry",
      fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
      to: ["alice@example.org"],
      subject: "HustleMail test email for launch.example.org",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 2_000, // older than t0 + 5_500
    });
    await completeOutboundSendHandler(ctx, { queueId: staleRetryFallbackQ, providerMessageId: "re_msg_stale" }, t0 + 9_000);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBe(t0 + 5_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailMode).toBe("custom");

    // 2f. Upgrading "fallback" -> "custom" succeeds even if the custom job was enqueued slightly before a retrying fallback job finished
    await ctx.db.patch("dom_act_1", {
      lastTestEmailSentAt: t0 + 62_000,
      lastTestEmailMode: "fallback",
    });
    const upgradeCustomQ = await ctx.db.insert("outboundQueue", {
      domainId: "dom_act_1",
      mailboxId: "mb_shared",
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:custom-upgrade",
      fromAddress: "support@launch.example.org",
      to: ["alice@example.org"],
      subject: "HustleMail test email for launch.example.org",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 61_500, // enqueued 500ms before retrying fallback completed at t0 + 62_000
    });
    await completeOutboundSendHandler(ctx, { queueId: upgradeCustomQ, providerMessageId: "re_msg_upgrade" }, t0 + 62_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailSentAt).toBe(t0 + 62_500);
    expect((await ctx.db.get("dom_act_1")).lastTestEmailMode).toBe("custom");
    await ctx.db.patch("dom_act_1", { lastTestEmailSentAt: t0 + 5_500, lastTestEmailMode: "custom" });

    // 3. toSafeDomain preserves test-email fields while toMemberSafeDomain (listMailboxesHandler) strips them
    const safeDom = toSafeDomain(await ctx.db.get("dom_act_1"));
    expect(safeDom.lastTestEmailSentAt).toBe(t0 + 5_500);
    expect(safeDom.lastTestEmailMode).toBe("custom");

    const bobCtx = { ...ctx, auth: { getUserIdentity: async () => ({ subject: "clerk_bob" }) } };
    const bobMailboxes = await listMailboxesHandler(bobCtx, {});
    const bobShared = bobMailboxes.find((m) => m._id === "mb_shared");
    expect(bobShared).toBeTruthy();
    expect("lastTestEmailSentAt" in bobShared.domain).toBe(false);
    expect("lastTestEmailMode" in bobShared.domain).toBe(false);

    // 4. recordActivationEventHandler: auth, allowlist, ownership, suspended, zero-PII, O(1) dedup, per-owner caps
    const unauthCtx = { ...ctx, auth: { getUserIdentity: async () => null } };
    expect(
      await recordActivationEventHandler(
        unauthCtx,
        { domainId: "dom_act_1", event: "cta_send_test_email", surface: "wizard_step_5" },
        t0
      )
    ).toEqual({ recorded: false, reason: "unauthenticated" });

    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_act_1", event: "cta_invalid", surface: "wizard_step_5" },
        t0
      )
    ).toEqual({ recorded: false, reason: "invalid_event" });

    // Uniform not_found for malformed, >128 char, missing, and foreign domain IDs (zero existence oracle)
    for (const badId of ["", "x".repeat(129), "dom_missing", "dom_bob"]) {
      expect(
        await recordActivationEventHandler(
          ctx,
          { domainId: badId, event: "cta_send_test_email", surface: "wizard_step_5" },
          t0
        )
      ).toEqual({ recorded: false, reason: "not_found" });
    }

    // Suspended domain -> not_eligible
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_suspended", event: "cta_send_test_email", surface: "wizard_step_5" },
        t0
      )
    ).toEqual({ recorded: false, reason: "not_eligible" });

    // Insert 35 unrelated activityLog rows on dom_act_1 to verify O(1) by_domain_action dedup is immune to mixed rows
    for (let i = 0; i < 35; i++) {
      await ctx.db.insert("activityLog", {
        domainId: "dom_act_1",
        action: "dns:recheck",
        details: "{}",
        createdAt: t0 + i,
      });
    }

    const rec1 = await recordActivationEventHandler(
      ctx,
      { domainId: "dom_act_1", event: "cta_send_test_email", surface: "wizard_step_5" },
      t0 + 10_000
    );
    expect(rec1).toEqual({ recorded: true });

    const logged = ctx.tables
      .get("activityLog")
      .filter((r) => r.action === "activation:wizard_step_5:cta_send_test_email");
    expect(logged).toHaveLength(1);
    expect(logged[0].userId).toBeUndefined();
    expect(logged[0].details).not.toContain("launch.example.org");
    expect(logged[0].details).not.toContain("alice@example.org");
    expect(logged[0].details).not.toContain("clerk_alice");
    expect(JSON.parse(logged[0].details)).toEqual({
      surface: "wizard_step_5",
      event: "cta_send_test_email",
      sendReady: true,
      resendStatus: "verified",
      resendVerified: true,
      hasTestEmail: true,
      testEmailMode: "custom",
    });

    // Identical (surface, event) within 10s deduplicates even after 35 unrelated audit rows
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_act_1", event: "cta_send_test_email", surface: "wizard_step_5" },
        t0 + 10_000 + ACTIVATION_EVENT_DEDUP_MS - 1
      )
    ).toEqual({ recorded: false, reason: "deduplicated" });

    // Distinct (surface, event) within 10s IS recorded
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_act_1", event: "cta_resend_verify", surface: "dashboard_readiness_nudge" },
        t0 + 10_000 + 2_000
      )
    ).toEqual({ recorded: true });

    // Per-owner hourly cap (60/hr) blocks even when targeting another owned domain
    const actLimitRow = ctx.tables.get("activationEventRateLimits")[0];
    await ctx.db.patch(actLimitRow._id, {
      hourlyCount: MAX_ACTIVATION_EVENTS_PER_OWNER_HOUR,
    });
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_empty", event: "cta_verify_dns", surface: "dashboard_onboarding_checklist" },
        t0 + 30_000
      )
    ).toEqual({ recorded: false, reason: "rate_limited" });

    // Next UTC hour resets hourlyCount, but daily cap (200/day) still enforces across domains
    await ctx.db.patch(actLimitRow._id, {
      hourlyCount: 1,
      dailyCount: MAX_ACTIVATION_EVENTS_PER_OWNER_DAY,
    });
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: "dom_empty", event: "cta_verify_dns", surface: "dashboard_onboarding_checklist" },
        t0 + 3_700_000
      )
    ).toEqual({ recorded: false, reason: "rate_limited" });

    // 5. pruneOldActivityLogBatch removes >90d rows via by_created_at while preserving fresh rows
    const oldLogId = await ctx.db.insert("activityLog", {
      domainId: "dom_empty",
      action: "activation:wizard_step_5:cta_send_test_email",
      details: "{}",
      createdAt: t0 - ACTIVITY_LOG_TTL_MS - 1_000,
    });
    const freshLogId = await ctx.db.insert("activityLog", {
      domainId: "dom_empty",
      action: "activation:wizard_step_5:cta_send_test_email",
      details: "{}",
      createdAt: t0,
    });
    const pruneRes = await pruneOldActivityLogBatch(
      ctx,
      { depth: 0 },
      "internal.cleanup.pruneOldActivityLog",
      t0 + 10_000
    );
    expect(pruneRes).toEqual({ done: true, deleted: 1 });
    expect(await ctx.db.get(oldLogId)).toBeNull();
    expect(await ctx.db.get(freshLogId)).toBeTruthy();
  });

  test("Activation funnel read-out, lifecycle milestones, resendLastVerifiedAt recovery, 4-way surface parity, and POST /api/send test: prefix reservation", async () => {
    const t0 = Date.UTC(2026, 11, 15, 12, 0, 0);
    const kp = reuseTestDkimKeyPair(SHARED_TEST_RSA_KEYPAIR, t0);
    const repoRoot = path.resolve(import.meta.dir, "..");

    // 1. 4-way surface allowlist parity (convex/domains.ts, convex/lib/domains.ts, apps/web/lib/convex-api.ts, apps/web/lib/analytics.ts)
    //    and strict exclusion of "milestone" from all client-writable surfaces
    const convexDomainsSrc = fs.readFileSync(
      path.join(repoRoot, "convex/domains.ts"),
      "utf8"
    );
    const surfaceValidatorBlock = convexDomainsSrc.match(
      /const activationSurfaceValidator = v\.union\(([\s\S]*?)\);/
    );
    expect(surfaceValidatorBlock).toBeTruthy();
    const validatorSurfaces = [
      ...surfaceValidatorBlock[1].matchAll(/v\.literal\("([^"]+)"\)/g),
    ]
      .map((m) => m[1])
      .sort();

    const convexApiSrc = fs.readFileSync(
      path.join(repoRoot, "apps/web/lib/convex-api.ts"),
      "utf8"
    );
    const apiSurfaceBlock = convexApiSrc.match(
      /export type ActivationEventSurface =([\s\S]*?);/
    );
    expect(apiSurfaceBlock).toBeTruthy();
    const apiSurfaces = [
      ...apiSurfaceBlock[1].matchAll(/"([^"]+)"/g),
    ]
      .map((m) => m[1])
      .sort();

    const libSurfaces = [...ACTIVATION_EVENT_SURFACES].sort();
    const webSurfaces = [...webAllowedActivationSurfaces].sort();

    expect(validatorSurfaces).toEqual(libSurfaces);
    expect(apiSurfaces).toEqual(libSurfaces);
    expect(webSurfaces).toEqual(libSurfaces);
    expect(libSurfaces).toContain("settings_resend_verified_banner");
    expect(libSurfaces).toContain("analytics_activation_funnel");
    expect(libSurfaces).not.toContain("milestone");
    expect(webAllowedActivationSurfaceEvents).toEqual(ACTIVATION_VALID_SURFACE_EVENTS);

    // 2. resolveActivationWindow: strict calendar rollover rejection & [today - 89d, today] clamping
    expect(resolveActivationWindow(undefined, t0)).toEqual({
      sinceDay: "2026-11-16",
      windowStartMs: Date.UTC(2026, 10, 16, 0, 0, 0),
      windowDays: 30,
    });
    expect(resolveActivationWindow("2026-02-31", t0)).toEqual({
      sinceDay: "2026-11-16",
      windowStartMs: Date.UTC(2026, 10, 16, 0, 0, 0),
      windowDays: 30,
    });
    expect(resolveActivationWindow("2020-01-01", t0)).toEqual({
      sinceDay: "2026-09-17",
      windowStartMs: Date.UTC(2026, 8, 17, 0, 0, 0),
      windowDays: 90,
    });
    expect(resolveActivationWindow("2099-01-01", t0)).toEqual({
      sinceDay: "2026-12-15",
      windowStartMs: Date.UTC(2026, 11, 15, 0, 0, 0),
      windowDays: 1,
    });

    // 3. Server-side milestone transitions (domain_added, domain_verified, resend_verified across all paths, test_email_sent)
    //    and resendLastVerifiedAt advancement on genuine recovery into "verified"
    const ctx = createFakeCtx(
      {
        users: [
          {
            _id: "usr_alice",
            clerkId: "clerk_alice",
            email: "alice@example.org",
            name: "Alice",
            createdAt: t0 - 50_000,
          },
        ],
        domains: [],
        domainDkimKeys: [],
        mailboxes: [],
        messages: [],
        outboundQueue: [],
        storedAttachments: [],
        mailboxCounters: [],
        domainDailyStats: [],
        mailboxDailyStats: [],
        activityLog: [],
        activationEventRateLimits: [],
        resendSyncRateLimits: [],
      },
      { subject: "clerk_alice", email: "alice@example.org", emailVerified: true }
    );

    // 3a. createDomainHandler logs activation:milestone:domain_added (zero PII)
    const domId = await createDomainHandler(
      ctx,
      { name: "funnel.example.org" },
      undefined,
      t0 - 20_000
    );
    const addedRows = ctx.tables
      .get("activityLog")
      .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.domain_added);
    expect(addedRows).toHaveLength(1);
    expect(addedRows[0].userId).toBeUndefined();
    expect(addedRows[0].details).not.toContain("funnel.example.org");
    expect(JSON.parse(addedRows[0].details)).toEqual({ stage: "domain_added" });

    // Provision valid DKIM key so verification can pass
    await ctx.db.patch(domId, {
      dkimSelector: kp.selector,
      dkimPublicKey: kp.publicKeyBase64,
      dkimStatus: "pending",
      dnsVerificationState: "pending",
    });

    // 3b. First-time DNS verification emits activation:milestone:domain_verified;
    //     routine healthy re-check on already-verified domain does NOT spam a duplicate milestone!
    const claim1 = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, mode: "manual", ownerClerkId: "clerk_alice" },
      t0 - 15_000
    );
    expect(claim1.claimed).toBe(true);
    await applyDomainVerificationResultHandler(
      ctx,
      {
        domainId: domId,
        mode: "manual",
        lockId: claim1.lockId,
        checkedSelector: kp.selector,
        checkedPublicKey: kp.publicKeyBase64,
        verified: true,
        mxPassed: true,
        dkimPassed: true,
        hadTransientError: false,
        checks: [],
      },
      t0 - 14_000
    );
    const verifiedRows1 = ctx.tables
      .get("activityLog")
      .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.domain_verified);
    expect(verifiedRows1).toHaveLength(1);
    expect(JSON.parse(verifiedRows1[0].details)).toEqual({
      stage: "domain_verified",
      firstTime: true,
    });

    const claimRecheck = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, mode: "manual", ownerClerkId: "clerk_alice" },
      t0 - 2_000
    );
    expect(claimRecheck.claimed).toBe(true);
    await applyDomainVerificationResultHandler(
      ctx,
      {
        domainId: domId,
        mode: "manual",
        lockId: claimRecheck.lockId,
        checkedSelector: kp.selector,
        checkedPublicKey: kp.publicKeyBase64,
        verified: true,
        mxPassed: true,
        dkimPassed: true,
        hadTransientError: false,
        checks: [],
      },
      t0 - 1_500
    );
    expect(
      ctx.tables
        .get("activityLog")
        .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.domain_verified)
    ).toHaveLength(1);

    // 3c. Resend sync pending -> scheduled verify verified emits resend_verified (fromFallback: true),
    //     idempotent refresh keeps resendLastVerifiedAt & does not duplicate milestone,
    //     and failed -> verified recovery advances resendLastVerifiedAt & emits recovery milestone!
    const syncClaim1 = await claimResendSyncHandler(
      ctx,
      { domainId: domId, ownerClerkId: "clerk_alice" },
      {},
      t0
    );
    await applyResendSyncResultHandler(
      ctx,
      {
        domainId: domId,
        lockId: syncClaim1.lockId,
        resendDomainId: "re_funnel_1",
        status: "pending",
        rawStatus: "pending",
        records: [],
      },
      t0 + 100
    );
    expect(
      ctx.tables
        .get("activityLog")
        .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.resend_verified)
    ).toHaveLength(0);

    await ctx.db.patch(domId, { resendNextCheckAt: t0 + 1_000 });
    const resendClaim = await claimResendVerificationHandler(
      ctx,
      { domainId: domId },
      t0 + 1_000
    );
    expect(resendClaim.claimed).toBe(true);
    await applyResendVerificationResultHandler(
      ctx,
      {
        domainId: domId,
        lockId: resendClaim.lockId,
        checkedResendDomainId: "re_funnel_1",
        outcome: { kind: "ok", status: "verified", rawStatus: "verified", records: [] },
      },
      t0 + 1_500
    );
    expect((await ctx.db.get(domId)).resendLastVerifiedAt).toBe(t0 + 1_500);
    const rvRows1 = ctx.tables
      .get("activityLog")
      .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.resend_verified);
    expect(rvRows1).toHaveLength(1);
    expect(JSON.parse(rvRows1[0].details)).toEqual({
      stage: "resend_verified",
      fromFallback: true,
      source: "scheduled_verify",
    });

    // Idempotent already-verified sync refresh keeps resendLastVerifiedAt and does not emit duplicate milestone
    const syncClaim2 = await claimResendSyncHandler(
      ctx,
      { domainId: domId, ownerClerkId: "clerk_alice" },
      {},
      t0 + 15_000
    );
    await applyResendSyncResultHandler(
      ctx,
      {
        domainId: domId,
        lockId: syncClaim2.lockId,
        resendDomainId: "re_funnel_1",
        status: "verified",
        rawStatus: "verified",
        records: [],
      },
      t0 + 15_100
    );
    expect((await ctx.db.get(domId)).resendLastVerifiedAt).toBe(t0 + 1_500);
    expect(
      ctx.tables
        .get("activityLog")
        .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.resend_verified)
    ).toHaveLength(1);

    // Failed -> verified recovery via applyDomainVerificationResultHandler non-Case-1 branch (Case 2a transient DNS error!)
    // MUST advance resendLastVerifiedAt AND emit activation:milestone:resend_verified!
    await ctx.db.patch(domId, {
      resendStatus: "failed",
      lastManualVerifyAt: t0,
    });
    const recoveryClaim = await claimDomainVerificationHandler(
      ctx,
      { domainId: domId, mode: "manual", ownerClerkId: "clerk_alice" },
      t0 + 30_000
    );
    expect(recoveryClaim.claimed).toBe(true);
    await applyDomainVerificationResultHandler(
      ctx,
      {
        domainId: domId,
        mode: "manual",
        lockId: recoveryClaim.lockId,
        checkedSelector: kp.selector,
        checkedPublicKey: kp.publicKeyBase64,
        verified: false,
        mxPassed: true,
        dkimPassed: true,
        hadTransientError: true,
        checks: [],
        errorSummary: "DNS timeout",
        resendLockId: recoveryClaim.resendLockId,
        checkedResendDomainId: "re_funnel_1",
        resendOutcome: { kind: "ok", status: "verified", rawStatus: "verified", records: [] },
      },
      t0 + 30_500
    );
    expect((await ctx.db.get(domId)).resendLastVerifiedAt).toBe(t0 + 30_500);
    const rvRows2 = ctx.tables
      .get("activityLog")
      .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.resend_verified);
    expect(rvRows2).toHaveLength(2);
    expect(JSON.parse(rvRows2[1].details)).toEqual({
      stage: "resend_verified",
      fromFallback: true,
      source: "manual_verify",
    });

    // 3d. completeOutboundSendHandler logs activation:milestone:test_email_sent once (skips deduplicated replay & suspended)
    const mbWritable = await ctx.db.insert("mailboxes", {
      domainId: domId,
      name: "hello",
      type: "personal",
      createdAt: t0,
    });
    await ctx.db.insert("mailboxes", {
      domainId: domId,
      name: "sales",
      type: "alias",
      forwardTo: ["alice@example.org"],
      createdAt: t0,
    });

    const testQ1 = await ctx.db.insert("outboundQueue", {
      domainId: domId,
      mailboxId: mbWritable,
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:funnel-custom-1",
      fromAddress: "hello@funnel.example.org",
      to: ["alice@example.org"],
      subject: "Test",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 31_000,
    });
    await completeOutboundSendHandler(
      ctx,
      { queueId: testQ1, providerMessageId: "re_funnel_msg_1" },
      t0 + 31_500
    );
    // Deduplicated replay with identical providerMessageId MUST NOT emit a 2nd milestone or re-patch domain
    const testQReplay = await ctx.db.insert("outboundQueue", {
      domainId: domId,
      mailboxId: mbWritable,
      userId: "usr_alice",
      createdByClerkId: "clerk_alice",
      idempotencyKey: "test:funnel-custom-replay",
      fromAddress: "hello@funnel.example.org",
      to: ["alice@example.org"],
      subject: "Test",
      bodyText: "ok",
      attachments: [],
      status: "sending",
      createdAt: t0 + 32_000,
    });
    await completeOutboundSendHandler(
      ctx,
      { queueId: testQReplay, providerMessageId: "re_funnel_msg_1" },
      t0 + 32_500
    );
    const testMilestoneRows = ctx.tables
      .get("activityLog")
      .filter((r) => r.domainId === domId && r.action === ACTIVATION_MILESTONE_ACTIONS.test_email_sent);
    expect(testMilestoneRows).toHaveLength(1);
    expect(JSON.parse(testMilestoneRows[0].details)).toEqual({
      stage: "test_email_sent",
      mode: "custom",
    });
    expect((await ctx.db.get(domId)).lastTestEmailSentAt).toBe(t0 + 31_500);

    // 3e. recordActivationEventHandler rejects impossible (surface, event) pair & accepts new surfaces
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: domId, event: "cta_verify_dns", surface: "wizard_step_5" },
        t0 + 35_000
      )
    ).toEqual({ recorded: false, reason: "invalid_event" });
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: domId, event: "cta_send_test_email", surface: "settings_resend_verified_banner" },
        t0 + 35_000
      )
    ).toEqual({ recorded: true });
    expect(
      await recordActivationEventHandler(
        ctx,
        { domainId: domId, event: "cta_create_mailbox", surface: "analytics_activation_funnel" },
        t0 + 36_000
      )
    ).toEqual({ recorded: true });

    // 4. getActivationFunnelHandler: auth/oracle defense, zero domains.by_owner scan, cap slicing, malformed JSON safety, zero PII
    const unauthCtx = { ...ctx, auth: { getUserIdentity: async () => null } };
    expect(await getActivationFunnelHandler(unauthCtx, { domainId: domId }, t0 + 40_000)).toBeNull();

    const bobCtx = { ...ctx, auth: { getUserIdentity: async () => ({ subject: "clerk_bob" }) } };
    ctx.readsByTable.clear();
    for (const bad of ["", "x".repeat(129), "dom_nonexistent", domId]) {
      expect(await getActivationFunnelHandler(bobCtx, { domainId: bad }, t0 + 40_000)).toBeNull();
    }
    expect(ctx.readsByTable.get("activityLog")).toBeUndefined();
    expect(ctx.readsByTable.get("mailboxes")).toBeUndefined();

    // Insert > MAX_ACTIVATION_EVENTS_PER_ACTION rows on one CTA bucket + malformed JSON row + unrelated audit rows
    for (let i = 0; i < MAX_ACTIVATION_EVENTS_PER_ACTION + 4; i++) {
      await ctx.db.insert("activityLog", {
        domainId: domId,
        action: "activation:wizard_step_5:cta_send_test_email",
        details: i === 0 ? "{not-valid-json" : JSON.stringify({ testEmailMode: "custom", secretLeak: "nope" }),
        userId: "usr_alice",
        ipAddress: "203.0.113.10",
        userAgent: "SecretUA/1.0",
        createdAt: t0 + 40_000 + i,
      });
    }
    for (let i = 0; i < 20; i++) {
      await ctx.db.insert("activityLog", {
        domainId: domId,
        action: "dns:unrelated_audit",
        details: "{}",
        createdAt: t0 + 50_000 + i,
      });
    }

    ctx.readsByTable.clear();
    const funnel = await getActivationFunnelHandler(
      ctx,
      { domainId: domId, sinceDay: "2026-11-16" },
      t0 + 60_000
    );
    expect(funnel).toBeTruthy();
    // Zero domains.by_owner table scan!
    expect(ctx.readsByTable.get("domains")).toBeUndefined();
    expect(funnel.domainName).toBe("funnel.example.org");
    expect(funnel.mailboxCount).toBe(2);
    expect(funnel.writableMailboxCount).toBe(1); // excludes alias!
    expect(funnel.stages.domainAdded.completed).toBe(true);
    expect(funnel.stages.domainVerified.completed).toBe(true);
    expect(funnel.stages.resendVerified.completed).toBe(true);
    expect(funnel.stages.testEmailSent.customCompleted).toBe(true);
    expect(funnel.stages.testEmailSent.mode).toBe("custom");
    // Truncated bucket sliced to cap BEFORE counting!
    expect(funnel.activity.truncated).toBe(true);
    const sendCtaStat = funnel.activity.byEvent.find((e) => e.event === "cta_send_test_email");
    expect(sendCtaStat.count).toBe(MAX_ACTIVATION_EVENTS_PER_ACTION + 1); // 25 capped wizard_step_5 + 1 settings_resend_verified_banner
    expect(funnel.activity.recentEvents).toHaveLength(MAX_ACTIVATION_RECENT_EVENTS);
    // Strict zero-PII projection: no raw details, userId, ipAddress, userAgent, ownerId, resendDomainId, or _id on events
    const serializedFunnel = JSON.stringify(funnel);
    expect(serializedFunnel).not.toContain("203.0.113.10");
    expect(serializedFunnel).not.toContain("SecretUA");
    expect(serializedFunnel).not.toContain("secretLeak");
    expect(serializedFunnel).not.toContain("re_funnel_1");
    expect(serializedFunnel).not.toContain("clerk_alice");
    expect(serializedFunnel).not.toContain("usr_alice");
    expect("details" in funnel.activity.recentEvents[0]).toBe(false);
    expect("_id" in funnel.activity.recentEvents[0]).toBe(false);

    // Suspended domain NEVER reports verified/completed stages even with historical milestones
    await ctx.db.patch(domId, { status: "suspended" });
    const suspendedFunnel = await getActivationFunnelHandler(ctx, { domainId: domId }, t0 + 60_000);
    expect(suspendedFunnel.isSuspended).toBe(true);
    expect(suspendedFunnel.stages.domainVerified.completed).toBe(false);
    expect(suspendedFunnel.stages.resendVerified.completed).toBe(false);
    expect(suspendedFunnel.stages.testEmailSent.completed).toBe(false);

    // 5. Public POST /api/send rejects caller-supplied `test:` idempotencyKey prefix (case-insensitive),
    //    while internal handleDomainsTestEmailPost passes allowReservedTestKeyPrefix: true
    for (const spoofedKey of ["test:spoofed-1234", "TEST:spoofed-5678"]) {
      const spoofReq = new Request("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryMode: "queued",
          idempotencyKey: spoofedKey,
          mailboxId: "mb_1",
          to: ["victim@example.org"],
          subject: "Hello",
          text: "Hi",
        }),
      });
      const spoofRes = await handleSendPost(spoofReq, {
        getAuth: async () => ({
          userId: "clerk_alice",
          has: ({ feature }) => feature === "managed_outbound",
          getToken: async () => "tok_1",
        }),
        getEnv: () => ({
          NEXT_PUBLIC_CONVEX_URL: "https://unit.convex.cloud",
          RESEND_API_KEY: "unit-test-relay-token",
          SENT_RECEIPT_SECRET: "unit-test-hmac-secret-0123456789",
          ALLOW_TEST_BILLING_SEND: "true",
        }),
      });
      expect(spoofRes.status).toBe(400);
      expect(await spoofRes.json()).toEqual({ error: "Invalid idempotencyKey" });
    }

    // Internal handleDomainsTestEmailPost still succeeds with `test:` key via allowReservedTestKeyPrefix
    let capturedAllowFlag = false;
    const testEmailReq = new Request("https://mail.hustlelaunch.com/api/domains/test-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domainId: "dom_1", mailboxId: "mb_1" }),
    });
    const testEmailRes = await handleDomainsTestEmailPost(testEmailReq, {
      getAuth: async () => ({
        userId: "clerk_alice",
        has: ({ feature }) => feature === "managed_outbound",
        getToken: async () => "tok_1",
      }),
      getEnv: () => ({
        NEXT_PUBLIC_CONVEX_URL: "https://unit.convex.cloud",
        RESEND_API_KEY: "unit-test-relay-token",
        SENT_RECEIPT_SECRET: "unit-test-hmac-secret-0123456789",
        ALLOW_TEST_BILLING_SEND: "true",
      }),
      getVerifiedUserEmail: async () => ({ ok: true, email: "alice@example.org" }),
      claimTestEmail: async () => ({
        domainId: "dom_1",
        domainName: "funnel.example.org",
        mailboxId: "mb_1",
        mailboxAddress: "hello@funnel.example.org",
        resendVerified: true,
        dailyUsed: 1,
        dailyLimit: 5,
      }),
      invokeSend: async (req, sendDeps) => {
        capturedAllowFlag = sendDeps?.allowReservedTestKeyPrefix === true;
        return new Response(
          JSON.stringify({
            success: true,
            queued: true,
            queueId: "oq_1",
            from: "hello@funnel.example.org",
            replyTo: "hello@funnel.example.org",
          }),
          { status: 202, headers: { "Content-Type": "application/json" } }
        );
      },
    });
    expect(testEmailRes.status).toBe(202);
    expect(capturedAllowFlag).toBe(true);
  });
});

describe("public /docs/spam-and-routing simulator parity with live convex/lib runtime", () => {
  test("mirrors Convex attachment, rule, label, webhook, and Pro gate constants 1:1", () => {
    expect(RUNTIME_SINGLE_ATTACHMENT_CAP_BYTES).toBe(MAX_SINGLE_ATTACHMENT_BYTES);
    expect(RUNTIME_TOTAL_ATTACHMENT_CAP_BYTES).toBe(MAX_TOTAL_ATTACHMENT_BYTES);
    expect(RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS).toBe(
      MAX_INBOUND_STORED_ATTACHMENTS
    );
    expect(RUNTIME_MAX_INBOUND_ATTACHMENTS_SCANNED).toBe(MAX_INBOUND_ATTACHMENTS);
    expect(RUNTIME_MAX_OUTBOUND_ATTACHMENTS).toBe(MAX_OUTBOUND_ATTACHMENTS);
    expect(RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX).toBe(
      MAX_PENDING_ATTACHMENTS_PER_MAILBOX
    );
    expect(RUNTIME_MAX_WEBHOOK_RECIPIENTS).toBe(MAX_INBOUND_WEBHOOK_RECIPIENTS);
    expect(RUNTIME_MAX_WEBHOOK_DOMAINS).toBe(MAX_INBOUND_WEBHOOK_DOMAINS);
    expect(RUNTIME_MAX_RULES_PER_MAILBOX).toBe(MAX_RULES_PER_MAILBOX);
    expect(RUNTIME_MAX_RULES_EVALUATED_PER_MESSAGE).toBe(
      MAX_RULES_EVALUATED_PER_MESSAGE
    );
    expect(RUNTIME_MAX_RULE_LABELS_APPLIED_PER_MESSAGE).toBe(
      MAX_RULE_LABELS_APPLIED_PER_MESSAGE
    );
    expect(RUNTIME_MAX_RULE_NAME_CHARS).toBe(MAX_RULE_NAME_CHARS);
    expect(RUNTIME_MAX_RULE_CONDITION_CHARS).toBe(MAX_RULE_CONDITION_CHARS);
    expect(RUNTIME_MAX_LABELS_PER_MAILBOX).toBe(MAX_LABELS_PER_MAILBOX);
    expect(RUNTIME_MAX_LABELS_PER_MESSAGE).toBe(MAX_LABELS_PER_MESSAGE);
    expect(RUNTIME_MAX_LABEL_NAME_CHARS).toBe(MAX_LABEL_NAME_CHARS);
    expect(RUNTIME_MAX_BULK_MESSAGE_BATCH).toBe(MAX_BULK_MESSAGE_BATCH);
    expect(RUNTIME_PRO_GATE_TTL_MINUTES * 60 * 1000).toBe(PRO_GATE_TOKEN_TTL_MS);
    expect([...RUNTIME_LABEL_COLORS]).toEqual([...LABEL_COLORS]);

    const domainsSrc = fs.readFileSync(
      path.resolve(import.meta.dir, "../convex/lib/domains.ts"),
      "utf8"
    );
    expect(domainsSrc).toContain(
      "export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;"
    );
    expect(RUNTIME_MAX_DOMAIN_ATTACHMENT_BYTES).toBe(50 * 1024 * 1024);

    for (const candidate of [
      undefined,
      null,
      0,
      -5,
      Number.NaN,
      1024,
      2 * 1024 * 1024,
      5 * 1024 * 1024,
      10 * 1024 * 1024,
      50 * 1024 * 1024,
    ]) {
      expect(clampRuntimeSingleAttachmentBytes(candidate)).toBe(
        clampEffectiveSingleAttachmentMax(candidate)
      );
    }
  });

  test("evaluateSimulatorInboxRules and matchesSimulatorInboxRule match convex/lib/rules.ts 1:1 including anti-spoofing and stopProcessing", () => {
    for (const scenario of SIMULATOR_SCENARIOS) {
      const candidateMessage = {
        from: { name: scenario.fromName, address: scenario.fromAddress },
        to: [{ address: scenario.toAddress }],
        subject: scenario.subject,
        hasAttachment: scenario.attachment !== null,
      };
      expect(
        evaluateSimulatorInboxRules(candidateMessage, SIMULATOR_PRO_RULES)
      ).toEqual(evaluateInboxRules(candidateMessage, SIMULATOR_PRO_RULES));
    }

    // Display-name spoofing MUST NOT match fromContains in either evaluator
    const spoofedMessage = {
      from: {
        name: "billing@partner.example.org",
        address: "attacker@spoof.example.net",
      },
      to: [{ name: "sales@example.com", address: "other@example.com" }],
      subject: "Regular update",
      hasAttachment: true,
    };
    for (const rule of SIMULATOR_PRO_RULES) {
      expect(matchesSimulatorInboxRule(spoofedMessage, rule)).toBe(
        matchesInboxRule(spoofedMessage, rule)
      );
    }
    expect(evaluateSimulatorInboxRules(spoofedMessage, SIMULATOR_PRO_RULES)).toEqual(
      evaluateInboxRules(spoofedMessage, SIMULATOR_PRO_RULES)
    );
    expect(
      evaluateSimulatorInboxRules(spoofedMessage, SIMULATOR_PRO_RULES).matchedRuleIds
    ).toEqual([]);

    // Disabled and 0-condition rules never vacuously match
    const emptyRule = {
      _id: "rule_empty",
      name: "Empty",
      enabled: true,
      priority: 0,
      matchMode: "all",
      conditions: {},
      actions: { star: true },
    };
    expect(matchesSimulatorInboxRule(spoofedMessage, emptyRule)).toBe(false);
    expect(matchesInboxRule(spoofedMessage, emptyRule)).toBe(false);
  });
});

describe("public /docs/deliverability simulator parity with live convex/lib runtime", () => {
  test("mirrors Convex outbound, worker, delivery, Resend sync, HMAC, and test-email constants 1:1", () => {
    expect(DELIVERABILITY_FALLBACK_FROM).toBe(getPlatformFallbackFromAddress({}));
    expect(RUNTIME_MAX_OUTBOUND_ATTEMPTS).toBe(MAX_OUTBOUND_ATTEMPTS);
    expect(RUNTIME_MAX_MANUAL_RETRIES).toBe(MAX_MANUAL_RETRIES);
    expect(RUNTIME_OUTBOUND_LOCK_LEASE_MS).toBe(OUTBOUND_LOCK_LEASE_MS);
    expect(RUNTIME_OUTBOUND_BASE_DELAY_MS).toBe(OUTBOUND_BASE_DELAY_MS);
    expect(RUNTIME_OUTBOUND_MAX_DELAY_MS).toBe(OUTBOUND_MAX_DELAY_MS);
    expect(RUNTIME_OUTBOUND_MIN_RETRY_AFTER_MS).toBe(OUTBOUND_MIN_RETRY_AFTER_MS);
    expect(RUNTIME_OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS).toBe(
      OUTBOUND_MANUAL_NUDGE_COOLDOWN_MS
    );
    expect(RUNTIME_OUTBOUND_IDEMPOTENCY_WINDOW_MS).toBe(
      OUTBOUND_IDEMPOTENCY_WINDOW_MS
    );
    expect(RUNTIME_MAX_ACTIVE_OUTBOUND_PER_MAILBOX).toBe(
      MAX_ACTIVE_OUTBOUND_PER_MAILBOX
    );
    expect(RUNTIME_MAX_OUTBOUND_BATCH_SIZE).toBe(MAX_OUTBOUND_BATCH_SIZE);
    expect(RUNTIME_MAX_MESSAGE_BODY_BYTES).toBe(MAX_MESSAGE_BODY_BYTES);
    expect(RUNTIME_MAX_BUFFERED_DELIVERY_EVENTS).toBe(
      MAX_BUFFERED_DELIVERY_EVENTS
    );
    expect(RUNTIME_RESEND_REQUEST_TIMEOUT_MS).toBe(RESEND_REQUEST_TIMEOUT_MS);
    expect(RUNTIME_WORKER_ATTACHMENT_CONCURRENCY).toBe(
      WORKER_ATTACHMENT_CONCURRENCY
    );
    expect(RUNTIME_SENT_RECEIPT_TTL_MS).toBe(SENT_RECEIPT_TTL_MS);
    expect(RUNTIME_OUTBOUND_TOKEN_TTL_MS).toBe(OUTBOUND_TOKEN_TTL_MS);
    expect(RUNTIME_PRO_GATE_TOKEN_TTL_MS).toBe(PRO_GATE_TOKEN_TTL_MS);
    expect(RUNTIME_HMAC_CLOCK_SKEW_MS).toBe(SENT_RECEIPT_CLOCK_SKEW_MS);
    expect(RUNTIME_RESEND_SYNC_DEADLINE_MS).toBe(RESEND_SYNC_DEADLINE_MS);
    expect(RUNTIME_RESEND_VERIFY_DEADLINE_MS).toBe(RESEND_VERIFY_DEADLINE_MS);
    expect(RUNTIME_RESEND_PER_REQUEST_TIMEOUT_MS).toBe(
      RESEND_PER_REQUEST_TIMEOUT_MS
    );
    expect(RUNTIME_MAX_RESEND_DOMAIN_RESPONSE_BYTES).toBe(
      MAX_RESEND_DOMAIN_RESPONSE_BYTES
    );
    expect(RUNTIME_MAX_RESEND_LIST_PAGES).toBe(MAX_RESEND_LIST_PAGES);
    expect(RUNTIME_RESEND_LIST_PAGE_LIMIT).toBe(RESEND_LIST_PAGE_LIMIT);
    expect(RUNTIME_RESEND_RETRY_AFTER_MIN_MS).toBe(RESEND_RETRY_AFTER_MIN_MS);
    expect(RUNTIME_RESEND_RETRY_AFTER_MAX_MS).toBe(RESEND_RETRY_AFTER_MAX_MS);
    expect(RUNTIME_RESEND_SYNC_COOLDOWN_MS).toBe(RESEND_SYNC_COOLDOWN_MS);
    expect(RUNTIME_MAX_DAILY_RESEND_SYNCS_PER_OWNER).toBe(
      MAX_DAILY_RESEND_SYNCS_PER_OWNER
    );
    expect(RUNTIME_MAX_SCHEDULED_RESEND_RETRIES).toBe(
      MAX_SCHEDULED_RESEND_RETRIES
    );
    expect(RUNTIME_MAX_SCHEDULED_DNS_RETRIES).toBe(MAX_SCHEDULED_DNS_RETRIES);
    expect(RUNTIME_DNS_VERIFY_LEASE_MS).toBe(DNS_VERIFY_LEASE_MS);
    expect(RUNTIME_MAX_RESEND_RECORDS_STORED).toBe(MAX_RESEND_RECORDS_STORED);
    expect(RUNTIME_TEST_EMAIL_COOLDOWN_MS).toBe(TEST_EMAIL_COOLDOWN_MS);
    expect(RUNTIME_MAX_DAILY_TEST_EMAILS_PER_OWNER).toBe(
      MAX_DAILY_TEST_EMAILS_PER_OWNER
    );
    expect(RUNTIME_RESEND_DELIVERY_EVENT_MAP).toEqual(RESEND_DELIVERY_EVENT_MAP);
  });

  test("pure deliverability-engine functions match convex/lib/{outbound,delivery,resend_domains,dkim_shared}.ts 1:1", () => {
    // 1. normalizeResendDomainStatus & isDomainResendVerified
    for (const raw of [
      "verified",
      "not_started",
      "pending",
      "partially_verified",
      "temporary_failure",
      "failed",
      "partially_failed",
      "unexpected_state",
      "",
      null,
      undefined,
    ]) {
      expect(normalizeDeliverabilityResendStatus(raw)).toEqual(
        normalizeResendDomainStatus(raw)
      );
    }

    for (const dom of [
      { status: "active", resendDomainId: "dom_123", resendStatus: "verified" },
      { status: "suspended", resendDomainId: "dom_123", resendStatus: "verified" },
      { status: "active", resendDomainId: "dom_123", resendStatus: "pending" },
      { status: "active", resendDomainId: "", resendStatus: "verified" },
      { status: "active", resendDomainId: null, resendStatus: "verified" },
    ]) {
      expect(isDeliverabilityResendVerified(dom)).toBe(
        isDomainResendVerified(dom)
      );
    }

    // 2. parseStrictOutboundFromEmail, getPlatformFallbackFromAddress, checkOutboundFromAddressAllowed
    for (const candidate of [
      "founder@example.com",
      "HustleMail <noreply@mail.hustlelaunch.com>",
      "Founder <founder@example.com>",
      "hustlemail <noreply@mail.hustlelaunch.com>",
      "bad\r\n@example.com",
      "user@a@example.com",
      '"spoof@example.com" <evil@example.org>',
      "",
    ]) {
      expect(parseStrictDeliverabilityFromEmail(candidate)).toBe(
        parseStrictOutboundFromEmail(candidate)
      );
    }
    expect(getDeliverabilityFallbackFromAddress("custom.example.org")).toBe(
      getPlatformFallbackFromAddress({ HUSTLEMAIL_DOMAIN: "custom.example.org" })
    );

    const verifiedDom = {
      name: "example.com",
      status: "active",
      resendDomainId: "dom_1",
      resendStatus: "verified",
    };
    const pendingDom = {
      name: "example.com",
      status: "active",
      resendDomainId: "dom_1",
      resendStatus: "pending",
    };
    for (const dom of [verifiedDom, pendingDom]) {
      for (const fromAddress of [
        "HustleMail <noreply@mail.hustlelaunch.com>",
        "hustlemail <noreply@mail.hustlelaunch.com>",
        "founder@example.com",
        "Founder <founder@example.com>",
        "other@example.com",
        "spoof@evil.example.org",
      ]) {
        expect(
          checkDeliverabilityFromAddressAllowed({
            fromAddress,
            mailboxName: "founder",
            domain: dom,
          })
        ).toEqual(
          checkOutboundFromAddressAllowed({
            fromAddress,
            mailboxName: "founder",
            domain: dom,
            env: {},
          })
        );
      }
    }

    // 3. Idempotency header, backoff delay, uncertain window & classifyProviderFailure
    expect(buildDeliverabilityIdempotencyHeader("mbx-founder", "send-001")).toBe(
      buildResendIdempotencyHeader("mbx-founder", "send-001")
    );
    for (const [attempt, rand, retryAfter] of [
      [1, 0, undefined],
      [1, 0.5, 30_000],
      [3, 1, null],
      [5, 0.25, 1_000],
      [6, 0.75, 999_999],
    ]) {
      expect(
        computeDeliverabilityRetryDelayMs(attempt, rand, retryAfter)
      ).toBe(computeOutboundRetryDelayMs(attempt, rand, retryAfter));
    }

    const baseTime = 1_700_000_000_000;
    for (const [uncertain, elapsed] of [
      [false, 25 * 3600_000],
      [true, 22 * 3600_000],
      [true, 23 * 3600_000],
      [true, 24 * 3600_000],
    ]) {
      expect(
        isDeliverabilityUncertainExpired(
          { deliveryUncertain: uncertain, firstAttemptAt: baseTime },
          baseTime + elapsed
        )
      ).toBe(
        isUncertainWindowExpired(
          { deliveryUncertain: uncertain, firstAttemptAt: baseTime },
          baseTime + elapsed
        )
      );
    }

    for (const failureInput of [
      { isNetworkOrTimeout: true, isTimeout: true },
      { isNetworkOrTimeout: true, isTimeout: false },
      { statusCode: 409, errorName: "concurrent_idempotent_requests" },
      { statusCode: 409, errorName: "invalid_idempotent_request" },
      { statusCode: 429 },
      { statusCode: 408 },
      { statusCode: 425 },
      { statusCode: 503 },
      { statusCode: 401 },
      { statusCode: 403 },
      { statusCode: 400 },
      { statusCode: 422 },
      { statusCode: 418 },
    ]) {
      expect(classifyDeliverabilityProviderFailure(failureInput)).toEqual(
        classifyProviderFailure(failureInput)
      );
    }

    // 4. classifyResendBounce & transitionSingleRecipientDelivery
    for (const rawBounce of [
      null,
      { type: "Permanent", subType: "General", message: "550 5.1.1 User unknown" },
      { type: "Temporary", subType: "MailboxFull", message: "452 4.2.2 Full" },
      { subType: "Greylisted", message: "Try again later" },
      { message: "421 4.7.0 Deferred" },
      { message: "554 5.7.1 Rejected" },
    ]) {
      expect(classifyDeliverabilityResendBounce(rawBounce)).toEqual(
        classifyResendBounce(rawBounce)
      );
    }

    const transitions = [
      [undefined, { status: "sent", occurredAt: 100 }],
      [
        { status: "sent", updatedAt: 100 },
        { status: "delivered", occurredAt: 200 },
      ],
      [
        { status: "delivered", updatedAt: 200 },
        { status: "delayed", occurredAt: 250 },
      ],
      [
        { status: "bounced", bounceType: "soft", updatedAt: 200 },
        { status: "delivered", occurredAt: 300 },
      ],
      [
        { status: "bounced", bounceType: "hard", updatedAt: 200 },
        { status: "delivered", occurredAt: 300 },
      ],
      [
        { status: "bounced", bounceType: "hard", updatedAt: 200 },
        { status: "complained", occurredAt: 300 },
      ],
      [
        { status: "complained", updatedAt: 300 },
        { status: "delivered", occurredAt: 400 },
      ],
    ];
    for (const [existing, incoming] of transitions) {
      expect(
        transitionDeliverabilityRecipientStatus(existing, incoming)
      ).toEqual(transitionSingleRecipientDelivery(existing, incoming));
    }
  });
});

describe("SecurityArchitectureInspector pure-engine 1:1 differential parity with live Convex security modules", () => {
  test("mirrors all exported security constants 1:1 with convex/lib/*", () => {
    expect(securityEngine.RUNTIME_SVIX_MAX_WEBHOOK_BODY_BYTES).toBe(
      MAX_WEBHOOK_BODY_BYTES
    );
    expect(securityEngine.RUNTIME_DKIM_KEY_BITS).toBe(DKIM_KEY_BITS);
    expect(securityEngine.RUNTIME_MAX_DKIM_SELECTOR_LEN).toBe(
      MAX_DKIM_SELECTOR_LEN
    );
    expect(securityEngine.RUNTIME_MAX_DNS_FQDN_LEN).toBe(MAX_DNS_FQDN_LEN);
    expect(securityEngine.RUNTIME_KEYGEN_RETRY_COOLDOWN_MS).toBe(
      KEYGEN_RETRY_COOLDOWN_MS
    );
    expect(securityEngine.RUNTIME_ROTATION_PREPARE_COOLDOWN_MS).toBe(
      ROTATION_PREPARE_COOLDOWN_MS
    );
    expect(securityEngine.RUNTIME_STALE_KEYGEN_MS).toBe(STALE_KEYGEN_MS);
    expect(securityEngine.RUNTIME_MAX_KEYGEN_AUTO_ATTEMPTS).toBe(
      MAX_KEYGEN_AUTO_ATTEMPTS
    );
    expect(securityEngine.RUNTIME_MAX_DOMAIN_NAME_LEN).toBe(
      MAX_DOMAIN_NAME_LEN
    );
    expect(securityEngine.RUNTIME_MAX_DOMAINS).toBe(MAX_DOMAINS);
    expect(securityEngine.RUNTIME_MAX_MAILBOXES_PER_DOMAIN).toBe(
      MAX_MAILBOXES_PER_DOMAIN
    );
    expect(securityEngine.RUNTIME_MAX_MEMBERS_PER_MAILBOX).toBe(
      MAX_MEMBERS_PER_MAILBOX
    );
    expect(securityEngine.RUNTIME_MAX_INVITATIONS_PER_DOMAIN).toBe(
      MAX_INVITATIONS_PER_DOMAIN
    );
    expect(securityEngine.RUNTIME_MAX_ACCESS_RECORDS).toBe(MAX_ACCESS_RECORDS);
    expect(securityEngine.RUNTIME_MAX_AUTH_HEADERS_BYTES).toBe(
      MAX_AUTH_HEADERS_BYTES
    );
    expect(securityEngine.RUNTIME_PRO_GATE_VERSION).toBe(PRO_GATE_VERSION);
    expect(securityEngine.RUNTIME_PRO_GATE_TOKEN_TTL_MS).toBe(
      PRO_GATE_TOKEN_TTL_MS
    );
    expect(securityEngine.RUNTIME_PRO_GATE_CLOCK_SKEW_MS).toBe(
      PRO_GATE_CLOCK_SKEW_MS
    );
    expect(securityEngine.RUNTIME_MAX_OUTBOUND_ATTACHMENTS).toBe(
      MAX_OUTBOUND_ATTACHMENTS
    );
    expect(securityEngine.RUNTIME_MAX_INBOUND_STORED_ATTACHMENTS).toBe(
      MAX_INBOUND_STORED_ATTACHMENTS
    );
    expect(securityEngine.RUNTIME_MAX_SINGLE_ATTACHMENT_BYTES).toBe(
      MAX_SINGLE_ATTACHMENT_BYTES
    );
    expect(securityEngine.RUNTIME_MAX_TOTAL_ATTACHMENT_BYTES).toBe(
      MAX_TOTAL_ATTACHMENT_BYTES
    );
    expect(securityEngine.RUNTIME_MAX_ATTACHMENT_FILENAME_CHARS).toBe(
      MAX_ATTACHMENT_FILENAME_CHARS
    );
    expect(securityEngine.RUNTIME_MAX_PENDING_ATTACHMENTS_PER_MAILBOX).toBe(
      MAX_PENDING_ATTACHMENTS_PER_MAILBOX
    );
    expect(securityEngine.RUNTIME_PENDING_ATTACHMENT_TTL_MS).toBe(
      PENDING_ATTACHMENT_TTL_MS
    );
    expect(securityEngine.RUNTIME_UPLOAD_REGISTRATION_WINDOW_MS).toBe(
      UPLOAD_REGISTRATION_WINDOW_MS
    );
    expect(securityEngine.RUNTIME_CLAIM_PENDING_EXTEND_MS).toBe(
      CLAIM_PENDING_EXTEND_MS
    );
    expect(securityEngine.RUNTIME_BLOCKED_ATTACHMENT_EXTENSION_COUNT).toBe(
      BLOCKED_ATTACHMENT_EXTENSIONS.size
    );
    expect(securityEngine.RUNTIME_ALLOWED_ATTACHMENT_MIME_COUNT).toBe(
      ALLOWED_ATTACHMENT_MIME_TYPES.size
    );
    expect(securityEngine.RUNTIME_EXTENSION_TO_SAFE_MIME_COUNT).toBe(
      Object.keys(EXTENSION_TO_SAFE_MIME).length
    );
    expect(Array.from(securityEngine.SECURITY_BLOCKED_ATTACHMENT_EXTENSIONS)).toEqual(
      Array.from(BLOCKED_ATTACHMENT_EXTENSIONS)
    );
    expect(Array.from(securityEngine.SECURITY_ALLOWED_ATTACHMENT_MIME_TYPES)).toEqual(
      Array.from(ALLOWED_ATTACHMENT_MIME_TYPES)
    );
    expect(securityEngine.SECURITY_EXTENSION_TO_SAFE_MIME).toEqual(
      EXTENSION_TO_SAFE_MIME
    );
  });

  test("matches live convex/lib/svix.ts WebCrypto verification, constantTimeEqual, HTTP status ordering, trim semantics, and candidate caps 1:1", async () => {
    const rawSecretB64 = Buffer.from(
      "hustlemail-parity-svix-key-rfc2606-example.com",
      "utf8"
    ).toString("base64");
    const prefixedSecret = ["wh", "sec", "_"].join("") + rawSecretB64;
    const nowSec = 1766844000;
    const rawBody = JSON.stringify({
      type: "email.received",
      data: { domain: "example.com" },
    });
    const svixId = "msg_parity_01";
    const svixTimestamp = String(nowSec - 45);
    const validSig = securityEngine.computeSvixSignatureV1Sync({
      secret: prefixedSecret,
      svixId,
      svixTimestamp,
      rawBody,
    });

    // Constant-time equal parity
    for (const [a, b] of [
      ["abc", "abc"],
      ["abc", "abd"],
      ["abc", "ab"],
      ["", ""],
      ["héllo", "héllo"],
    ]) {
      expect(securityEngine.constantTimeEqualSecurity(a, b)).toBe(
        constantTimeEqual(a, b)
      );
    }

    // Direct verifySvixSignature differential parity (including exact trim, 300s boundary, 10-candidate cap)
    const tenBogus = Array.from({ length: 10 }, (_, i) => `v1,bogus${i}`).join(
      " "
    );
    const nineBogusPlusValid = `${Array.from({ length: 9 }, (_, i) => `v1,bogus${i}`).join(" ")} ${validSig}`;
    const tenBogusPlusValid = `${tenBogus} ${validSig}`;

    const directCases = [
      { secret: prefixedSecret, svixId, svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: rawSecretB64, svixId, svixTimestamp, svixSignature: `  ${validSig}  `, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId: ` ${svixId} `, svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp: ` ${svixTimestamp}`, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp: "not-a-number", svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp: String(nowSec - 300), svixSignature: securityEngine.computeSvixSignatureV1Sync({ secret: prefixedSecret, svixId, svixTimestamp: String(nowSec - 300), rawBody }), rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp: String(nowSec - 301), svixSignature: securityEngine.computeSvixSignatureV1Sync({ secret: prefixedSecret, svixId, svixTimestamp: String(nowSec - 301), rawBody }), rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId: "a".repeat(257), svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp: "1".repeat(21), svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp, svixSignature: "v1," + "a".repeat(2046), rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp, svixSignature: nineBogusPlusValid, rawBody, nowSeconds: nowSec },
      { secret: prefixedSecret, svixId, svixTimestamp, svixSignature: tenBogusPlusValid, rawBody, nowSeconds: nowSec },
      { secret: "!!!bad-b64!!!", svixId, svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: ["wh", "sec", "_"].join(""), svixId, svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
      { secret: "", svixId, svixTimestamp, svixSignature: validSig, rawBody, nowSeconds: nowSec },
    ];

    for (const c of directCases) {
      const live = await verifySvixSignature(c);
      const mirrored = securityEngine.verifySecuritySvixSignature(c);
      expect(mirrored).toEqual(live);
    }

    // Full HTTP handler differential parity (exact order: 503 -> 400 missing -> 400 invalid headers -> 413 -> 401 -> 400 JSON -> 200)
    const oversizedBody = "x".repeat(MAX_WEBHOOK_BODY_BYTES + 1);
    const badJsonBody = "[1,2,3]";
    const badJsonSig = securityEngine.computeSvixSignatureV1Sync({
      secret: prefixedSecret,
      svixId,
      svixTimestamp,
      rawBody: badJsonBody,
    });

    const httpCases = [
      { secret: undefined, headers: {}, body: rawBody },
      { secret: prefixedSecret, headers: { "svix-id": svixId }, body: rawBody },
      { secret: prefixedSecret, headers: { "svix-id": "bad id", "svix-timestamp": svixTimestamp, "svix-signature": validSig }, body: rawBody },
      { secret: prefixedSecret, headers: { "svix-id": svixId, "svix-timestamp": "not-digits", "svix-signature": validSig }, body: oversizedBody },
      { secret: prefixedSecret, headers: { "svix-id": svixId, "svix-timestamp": "not-digits", "svix-signature": validSig }, body: rawBody },
      { secret: prefixedSecret, headers: { "svix-id": svixId, "svix-timestamp": svixTimestamp, "svix-signature": "v1,wrong" }, body: rawBody },
      { secret: prefixedSecret, headers: { "svix-id": svixId, "svix-timestamp": svixTimestamp, "svix-signature": badJsonSig }, body: badJsonBody },
      { secret: prefixedSecret, headers: { "svix-id": ` ${svixId} `, "svix-timestamp": ` ${svixTimestamp} `, "svix-signature": ` ${validSig} ` }, body: rawBody },
    ];

    for (const c of httpCases) {
      const req = new Request("https://example.convex.site/webhooks/resend", {
        method: "POST",
        headers: c.headers,
        body: c.body,
      });
      const liveRes = await handleResendWebhookRequest(req, c.secret, {
        nowSeconds: nowSec,
      });
      const liveJson = await liveRes.json();
      const mirrored = securityEngine.evaluateSecurityResendWebhook({
        secret: c.secret,
        svixId: c.headers["svix-id"],
        svixTimestamp: c.headers["svix-timestamp"],
        svixSignature: c.headers["svix-signature"],
        rawBody: c.body,
        nowSeconds: nowSec,
      });

      expect(mirrored.status).toBe(liveRes.status);
      if (liveRes.status === 200) {
        expect(mirrored.ok).toBe(true);
        expect(mirrored.eventType).toBe(liveJson.eventType);
        expect(mirrored.svixId).toBe(liveJson.svixId);
      } else {
        expect(mirrored.ok).toBe(false);
        expect(mirrored.error).toBe(liveJson.error);
      }
    }
  });

  test("matches live dkim_node, dkim_shared, pro_gate, auth, auth_config, domains, and attachments 1:1", async () => {
    // 1. DKIM master key parsing (hex before base64 + canonical base64)
    const hex64 = "ab".repeat(32);
    const hex48 = "ab".repeat(24); // 192 bits — must NOT fall through to base64
    const b64Key = Buffer.alloc(32, 0x42).toString("base64");
    for (const candidate of [hex64, hex48, b64Key, "short", `${b64Key.slice(0, -1)}B`, ""]) {
      const live = parseMasterEncryptionKey(candidate);
      const mirrored = securityEngine.parseSecurityMasterEncryptionKey(candidate);
      expect(mirrored === null ? null : Buffer.from(mirrored)).toEqual(live);
    }

    // 2. Real encrypted DKIM envelope + real & synthetic RSA-2048 SPKI validation + DNS TXT + From alignment
    const pair = generateDkimKeyPair(1766844000000);
    const aad = buildDkimKeyAad("dom_example_01", pair.selector);
    expect(securityEngine.buildSecurityDkimKeyAad("dom_example_01", pair.selector)).toBe(aad);
    const realMaster = Buffer.alloc(32, 0x7a);
    const realEnvelope = encryptDkimPrivateKey(pair.privateKeyPem, aad, realMaster);
    expect(securityEngine.inspectSecurityDkimEnvelope(realEnvelope).valid).toBe(true);
    expect(securityEngine.inspectSecurityDkimEnvelope("v1:bad:iv:tag:ct").valid).toBe(false);
    expect(securityEngine.inspectSecurityDkimEnvelope("-----BEGIN PRIVATE KEY-----").valid).toBe(false);

    // Synthetic RFC-2606 SPKI fixtures in security-engine must pass REAL convex/lib/dkim_shared.ts
    for (const opt of securityEngine.SECURITY_DOMAIN_OPTIONS) {
      expect(parseRsaSpkiPublicKeyBits(opt.spkiBase64)).toEqual({
        valid: true,
        modulusBits: 2048,
      });
      expect(isValidDkimPublicKey(opt.spkiBase64)).toBe(true);
      expect(securityEngine.parseSecurityRsaSpkiPublicKeyBits(opt.spkiBase64)).toEqual(
        parseRsaSpkiPublicKeyBits(opt.spkiBase64)
      );
      expect(securityEngine.inspectSecurityDkimEnvelope(opt.envelope).valid).toBe(true);
    }
    expect(securityEngine.parseSecurityRsaSpkiPublicKeyBits(pair.publicKeyBase64)).toEqual(
      parseRsaSpkiPublicKeyBits(pair.publicKeyBase64)
    );

    // Selector length (<= 63) & FQDN (<= 253) parity
    for (const sel of ["hm202612a1b2c3d4", "a".repeat(22), "a".repeat(63), "a".repeat(64), "-bad", ""]) {
      expect(securityEngine.normalizeSecurityDkimSelector(sel)).toBe(
        normalizeDkimSelector(sel)
      );
      expect(securityEngine.isValidSecurityDkimFqdn(sel, "example.com")).toBe(
        isValidDkimFqdn(sel, "example.com")
      );
    }

    // isDomainDkimVerified / isDomainSendReady (including in-flight verifying with prev=verified)
    for (const dom of [
      { status: "active", dkimStatus: "verified", dnsVerificationState: "verified", dkimSelector: pair.selector, dkimPublicKey: pair.publicKeyBase64 },
      { status: "active", dkimStatus: "verified", dnsVerificationState: "verifying", dnsVerifyPreviousState: "verified", dkimSelector: pair.selector, dkimPublicKey: pair.publicKeyBase64 },
      { status: "active", dkimStatus: "verified", dnsVerificationState: "verifying", dnsVerifyPreviousState: "pending", dkimSelector: pair.selector, dkimPublicKey: pair.publicKeyBase64 },
      { status: "suspended", dkimStatus: "verified", dnsVerificationState: "verified", dkimSelector: pair.selector, dkimPublicKey: pair.publicKeyBase64 },
    ]) {
      expect(securityEngine.isSecurityDomainDkimVerified(dom)).toBe(
        isDomainDkimVerified(dom)
      );
      expect(securityEngine.isSecurityDomainSendReady(dom)).toBe(
        isDomainSendReady(dom)
      );
    }

    // parseDkimTxtRecord & evaluateDkimTxtLookup parity (including >32B, >180B, >512B multi-byte UTF-8 truncation)
    const validTxt = `v=DKIM1; k=rsa; p=${pair.publicKeyBase64}`;
    const longValidTxtWithNote = `${validTxt}; n=${"é".repeat(120)}${"z".repeat(200)}`;
    const longInvalidTag = `v=DKIM1; ${"BADTAG_É".repeat(6)}=1; p=${pair.publicKeyBase64}`;
    const longInvalidTxt = `v=DKIM1; k=ed25519; n=${"漢".repeat(70)}; p=${pair.publicKeyBase64}`;
    for (const rawTxt of [
      validTxt,
      longValidTxtWithNote,
      longInvalidTag,
      longInvalidTxt,
      "v=DKIM1; k=rsa; p=",
      "V=DKIM1; k=rsa; p=AAAA",
      `v=DKIM1; k=rsa; p=${pair.publicKeyBase64}; p=`,
      `v=DKIM1; k=ed25519; p=${pair.publicKeyBase64}`,
      `v=DKIM1; k=rsa; h=sha1; p=${pair.publicKeyBase64}`,
    ]) {
      expect(securityEngine.parseSecurityDkimTxtRecord(rawTxt)).toEqual(
        parseDkimTxtRecord(rawTxt)
      );
    }
    for (const rrset of [
      [[validTxt]],
      [[longValidTxtWithNote]],
      [[longInvalidTxt]],
      [[validTxt], ["v=DKIM1; k=rsa; p="]],
      [],
      [["v=DKIM1; k=rsa; p=AAAA"]],
    ]) {
      expect(
        securityEngine.evaluateSecurityDkimTxtLookup(rrset, pair.publicKeyBase64)
      ).toEqual(evaluateDkimTxtLookup(rrset, pair.publicKeyBase64));
    }

    // RFC 5322 From alignment (separate from public domain validation!)
    for (const fromHdr of [
      "security@example.com",
      "Ops <ops@ops.example.com>",
      '"user@example.com" <spoof@evil.invalid>',
      "a@example.com, b@example.com",
      "bad@example.com\r\nX-Inject: 1",
    ]) {
      expect(securityEngine.extractSecurityFromHeaderDomain(fromHdr)).toBe(
        extractFromHeaderDomain(fromHdr)
      );
    }
    expect(securityEngine.isSecurityDomainAligned("ops.example.com", "example.com")).toBe(
      isDomainAligned("ops.example.com", "example.com")
    );
    expect(securityEngine.isSecurityDomainAligned("evil.test", "evil.test")).toBe(
      isDomainAligned("evil.test", "evil.test")
    );

    // 3. Pro Gate bit-for-bit HMAC parity
    const proSecret = "pro-gate-parity-secret-rfc2606-v1";
    const proNow = 1766844000000;
    const proPayload = {
      userId: "user_rfc2606_01",
      mailboxId: "mbx_rfc2606_01",
      action: "domains:resendSync",
      targetId: buildDomainTestEmailTargetId("dom_01", "Security@Example.com"),
    };
    expect(
      securityEngine.buildSecurityDomainTestEmailTargetId(
        "dom_01",
        "Security@Example.com"
      )
    ).toBe(proPayload.targetId);
    expect(
      securityEngine.buildSecurityBulkLabelTargetId("lbl_1", ["m2", "m1", "m2"])
    ).toBe(buildBulkLabelTargetId("lbl_1", ["m2", "m1", "m2"]));

    const liveProToken = await signProGateToken({
      secret: proSecret,
      payload: proPayload,
      nowMs: proNow,
    });
    const syncProToken = securityEngine.signSecurityProGateTokenSync({
      secret: proSecret,
      payload: proPayload,
      nowMs: proNow,
    });
    expect(syncProToken).toBe(liveProToken);

    for (const checkNow of [
      proNow,
      proNow + PRO_GATE_TOKEN_TTL_MS + 1,
      proNow - PRO_GATE_CLOCK_SKEW_MS - 1,
    ]) {
      expect(
        securityEngine.verifySecurityProGateTokenSync({
          secret: proSecret,
          token: liveProToken,
          payload: proPayload,
          nowMs: checkNow,
        })
      ).toEqual(
        await verifyProGateToken({
          secret: proSecret,
          token: liveProToken,
          payload: proPayload,
          nowMs: checkNow,
        })
      );
    }

    // 4. Auth, AuthConfig, Public Domain & Attachment Safety parity
    for (const id of [
      { email: "Owner@Example.com", emailVerified: true },
      { email: "Owner@Example.com", emailVerified: false },
      { email: "  ", emailVerified: true },
    ]) {
      expect(securityEngine.getSecurityVerifiedIdentityEmail(id)).toBe(
        getVerifiedIdentityEmail(id)
      );
    }
    expect(securityEngine.normalizeSecurityClerkIssuerDomain("https://clerk.example.com///")).toBe(
      normalizeIssuerDomain("https://clerk.example.com///")
    );
    expect(
      securityEngine.resolveSecurityClerkIssuerDomain(
        () => {
          throw new Error("missing");
        },
        () => "https://fallback.example.com/"
      )
    ).toBe(
      resolveClerkIssuerDomain(
        () => {
          throw new Error("missing");
        },
        () => "https://fallback.example.com/"
      )
    );

    for (const host of [
      "example.com",
      "ops.example.com",
      "acme.internal",
      "test.example",
      "127.0.0.1",
      "localhost",
      "a".repeat(221) + ".com",
    ]) {
      expect(securityEngine.isValidSecurityPublicDomainName(host)).toBe(
        isValidPublicDomainName(host)
      );
    }

    for (const url of [
      "https://files.example.com/a.pdf",
      "http://files.example.com/a.pdf",
      "https://files.example.com:8443/a.pdf",
      "https://user:pass@files.example.com/a.pdf",
      "https://metadata.google.internal/computeMetadata/v1/",
      "https://127.0.0.1.nip.io/secret",
      "https://nip.io/ok",
      "https://sub.sslip.io/a",
    ]) {
      expect(securityEngine.isSafeSecurityAttachmentFetchUrl(url)).toBe(
        isSafeAttachmentFetchUrl(url)
      );
    }

    for (const policyInput of [
      { filename: "invoice.pdf", contentType: "application/pdf", size: 1024 },
      { filename: "evil.exe.", contentType: "application/octet-stream", size: 512 },
      { filename: "vector.svg", contentType: "image/svg+xml", size: 512 },
      { filename: "huge.pdf", contentType: "application/pdf", size: 6 * 1024 * 1024 },
      { filename: "safe.txt", contentType: "application/octet-stream", size: 64 },
    ]) {
      expect(securityEngine.validateSecurityAttachmentPolicy(policyInput)).toEqual(
        validateAttachmentPolicy(policyInput)
      );
      expect(securityEngine.extractSecurityNormalizedExtension(policyInput.filename)).toBe(
        extractNormalizedExtension(policyInput.filename)
      );
      expect(securityEngine.sanitizeSecurityAttachmentFilename(policyInput.filename)).toBe(
        sanitizeAttachmentFilename(policyInput.filename)
      );
    }

    expect(securityEngine.clampSecuritySingleAttachmentMax(50 * 1024 * 1024)).toBe(
      clampEffectiveSingleAttachmentMax(50 * 1024 * 1024)
    );

    for (const sample of [
      new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
      new Uint8Array([0x7f, 0x45, 0x4c, 0x46]),
      new Uint8Array([0x23, 0x21, 0x2f, 0x62]),
      new TextEncoder().encode("  <svg onload=alert(1)>"),
      new TextEncoder().encode("<?xml version=\"1.0\"?><svg/>"),
    ]) {
      expect(securityEngine.hasSecurityActiveContentSignature(sample)).toBe(
        hasDisallowedActiveContentSignature(sample)
      );
    }

    expect(
      securityEngine.buildSecurityAttachmentContentDisposition("r\u202eport;bad.pdf")
    ).toBe(buildAttachmentContentDisposition("r\u202eport;bad.pdf"));
    expect(
      securityEngine.buildSecurityHardenedDownloadHeaders({
        filename: "invoice.pdf",
        contentType: "image/svg+xml",
        contentLength: 4096,
        includeVary: true,
      })
    ).toEqual(
      buildHardenedAttachmentDownloadHeaders({
        filename: "invoice.pdf",
        contentType: "image/svg+xml",
        contentLength: 4096,
        includeVary: true,
      })
    );
  });
});

