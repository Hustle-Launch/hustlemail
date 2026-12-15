/**
 * Strongly typed Convex function references constructed via `makeFunctionReference`.
 * Keeps `apps/web` completely self-contained (zero out-of-root `../../convex/*` imports),
 * avoiding Next.js 16 Turbopack / Vercel Root Directory `apps/web` bundling failures and
 * cross-tsconfig typecheck coupling. Verified against `convex/*.ts` exports in `tests/convex.test.js`.
 */

import { makeFunctionReference } from "convex/server";
import type {
  DkimStatus,
  DnsVerificationState,
  DomainStatus,
  ResendDnsRecord,
  ResendDomainStatus,
} from "@/lib/domains";
import type { LabelColor, RuleMatchMode } from "@/lib/labels";

export type MailboxType = "personal" | "shared" | "alias";
export type MailboxRole = "owner" | "member" | "readonly";

export interface SafeDomainRecord {
  _id: string;
  _creationTime?: number;
  name: string;
  ownerId: string;
  status: DomainStatus;
  dkimSelector: string;
  dkimPublicKey: string;
  dkimStatus?: DkimStatus;
  dkimKeyCreatedAt?: number;
  dkimVerifiedAt?: number;
  dkimGenerationStartedAt?: number;
  dkimRotationLastPreparedAt?: number;
  pendingDkimSelector?: string;
  pendingDkimPublicKey?: string;
  pendingDkimCreatedAt?: number;
  dnsVerificationState?: DnsVerificationState;
  dnsVerifyPreviousState?: "pending" | "verified" | "failed";
  dnsVerificationAttempts?: number;
  dnsLastCheckedAt?: number;
  dnsNextCheckAt?: number;
  lastManualVerifyAt?: number;
  dnsLastError?: string;
  dnsLastChecks?: DomainVerificationCheck[];
  spfRecord: string;
  dmarcRecord: string;
  resendDomainId?: string;
  resendRegion?: string;
  resendStatus?: ResendDomainStatus;
  resendRawStatus?: string;
  resendReturnPath?: string;
  resendRecords?: ResendDnsRecord[];
  resendSyncedAt?: number;
  resendLastVerifiedAt?: number;
  resendVerifyAttempts?: number;
  resendNextCheckAt?: number;
  resendLastSyncAttemptAt?: number;
  resendLastError?: string;
  lastTestEmailSentAt?: number;
  lastTestEmailMode?: "custom" | "fallback";
  config: {
    spamThreshold: number;
    largeFileStrategy: "store" | "bounce" | "byo";
    maxAttachmentSize: number;
    catchAllMailbox?: string;
  };
  createdAt: number;
  verifiedAt?: number;
}

export type MemberSafeDomainRecord = Omit<
  SafeDomainRecord,
  | "ownerId"
  | "dkimGenerationStartedAt"
  | "dkimRotationLastPreparedAt"
  | "pendingDkimSelector"
  | "pendingDkimPublicKey"
  | "pendingDkimCreatedAt"
  | "dnsVerificationAttempts"
  | "dnsLastCheckedAt"
  | "dnsNextCheckAt"
  | "lastManualVerifyAt"
  | "dnsLastError"
  | "dnsLastChecks"
  | "resendDomainId"
  | "resendRegion"
  | "resendRawStatus"
  | "resendReturnPath"
  | "resendRecords"
  | "resendSyncedAt"
  | "resendLastVerifiedAt"
  | "resendVerifyAttempts"
  | "resendNextCheckAt"
  | "resendLastSyncAttemptAt"
  | "resendLastError"
  | "lastTestEmailSentAt"
  | "lastTestEmailMode"
> & {
  resendVerified?: boolean;
};

export interface AccessibleMailboxItem extends MailboxSummary {
  domain: MemberSafeDomainRecord;
  role: MailboxRole;
}

export interface WritableMailboxForSendResult {
  allowed: boolean;
  role: MailboxRole | null;
  address: string | null;
  type: MailboxType | null;
  domainId?: string;
  dkimVerified?: boolean;
  dkimSelector?: string;
  resendVerified?: boolean;
  maxAttachmentSize?: number;
  suppressedRecipients?: string[];
  reason?: "unauthorized" | "alias" | "domain_inactive" | "dkim_unverified";
}

export interface MailAddress {
  name?: string;
  address: string;
}

export type DeliveryStatus =
  | "sent"
  | "delivered"
  | "delayed"
  | "bounced"
  | "complained";

export type DeliveryBounceType = "hard" | "soft";
export type SuppressionReason = "hard_bounce" | "complaint" | "manual";

export interface RecipientDeliveryEntry {
  address: string;
  status: DeliveryStatus;
  bounceType?: DeliveryBounceType;
  reason?: string;
  updatedAt: number;
}

export interface SuppressionItem {
  _id: string;
  domainId: string;
  email: string;
  reason: SuppressionReason;
  sourceProviderMessageId?: string;
  diagnostic?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MessageAttachment {
  filename: string;
  contentType: string;
  size: number;
  skippedReason?: string;
  downloadPath?: string;
}

export type MailFolder =
  | "inbox"
  | "unread"
  | "sent"
  | "starred"
  | "archive"
  | "trash"
  | "spam";

export interface MessageSummaryItem {
  _id: string;
  _creationTime?: number;
  domainId: string;
  mailboxId: string;
  messageId: string;
  inReplyTo?: string;
  threadId?: string;
  from: MailAddress;
  to: MailAddress[];
  cc?: MailAddress[];
  replyTo?: MailAddress;
  subject: string;
  snippet: string;
  attachments: MessageAttachment[];
  labels: string[];
  labelIds?: string[];
  isRead: boolean;
  isStarred: boolean;
  isArchived: boolean;
  isDraft: boolean;
  isSent: boolean;
  isSpam: boolean;
  isTrashed: boolean;
  spamScore?: number;
  spamReason?: string;
  spfResult?: string;
  dkimResult?: string;
  deliveryStatus?: DeliveryStatus;
  deliveryUpdatedAt?: number;
  deliveryBounceType?: DeliveryBounceType;
  date: number;
  receivedAt: number;
}

export interface MessageFullItem extends MessageSummaryItem {
  bodyText?: string;
  bodyHtml?: string;
  references?: string[];
  bodyTruncated?: boolean;
  deliveryDetails?: string;
  recipientDeliveries?: RecipientDeliveryEntry[];
}

export interface MessageDetailItem extends MessageFullItem {
  thread: MessageFullItem[];
  mailboxRole: MailboxRole;
  mailboxAddress?: string;
}

export interface UnreadCountsResult {
  inbox: number;
  spam: number;
  capped: boolean;
  inboxCapped?: boolean;
  spamCapped?: boolean;
  draftCount?: number;
  outboundPending?: number;
  outboundFailed?: number;
}

export type DraftComposeMode = "new" | "reply" | "replyAll" | "forward";

export interface DraftAttachmentItem {
  storageId: string;
  filename: string;
  contentType: string;
  size: number;
  missing?: boolean;
}

export interface DraftSummaryItem {
  _id: string;
  domainId: string;
  mailboxId: string;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: string;
  to: string;
  cc: string;
  subject: string;
  snippet: string;
  attachmentCount: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface DraftDetailItem {
  _id: string;
  domainId: string;
  mailboxId: string;
  composeKey: string;
  mode: DraftComposeMode;
  sourceMessageId?: string;
  inReplyTo?: string;
  references?: string[];
  to: string;
  cc: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  snippet: string;
  attachments: DraftAttachmentItem[];
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export type SaveDraftResult =
  | {
      status: "saved";
      draftId: string;
      revision: number;
      updatedAt: number;
      droppedStorageIds: string[];
    }
  | {
      status: "conflict";
      draftId: string;
      revision: number;
      updatedAt: number;
      serverDraft: DraftDetailItem;
    }
  | {
      status: "deleted";
    };

export type OutboundQueueStatus =
  | "pending"
  | "queued"
  | "sending"
  | "retrying"
  | "sent"
  | "failed"
  | "cancelled";

export interface OutboundQueueSummaryItem {
  _id: string;
  domainId: string;
  mailboxId: string;
  to: string[];
  cc: string[];
  bccCount: number;
  subject: string;
  status: OutboundQueueStatus;
  attemptCount: number;
  maxAttempts: number;
  totalAttempts: number;
  manualRetryCount: number;
  nextAttemptAt?: number;
  lastAttemptAt?: number;
  firstAttemptAt?: number;
  deliveryUncertain: boolean;
  isUncertainExpired: boolean;
  error?: string;
  lastErrorCode?: string;
  lastErrorRetryable?: boolean;
  attachmentCount: number;
  createdAt: number;
  updatedAt: number;
  sentAt?: number;
  sentMessageId?: string;
  isSender: boolean;
  canRetry: boolean;
  canCancel: boolean;
}

export interface EnqueueOutboundResult {
  queueId: string;
  status: OutboundQueueStatus;
  idempotencyKey: string;
  deduplicated: boolean;
}

export interface OutboundRetryStateResult {
  allowed: boolean;
  queueId?: string;
  status?: OutboundQueueStatus;
  manualRetryCount?: number;
  isUncertainExpired?: boolean;
  reason?:
    | "unauthorized"
    | "already_sent"
    | "not_retryable"
    | "max_manual_retries"
    | "uncertain_expired"
    | "cooldown"
    | "domain_inactive"
    | "dkim_unverified"
    | "resend_unverified"
    | "invalid_from"
    | "suppressed";
  suppressedRecipients?: string[];
}

export interface RetryFailedOutboundResult {
  success: boolean;
  queueId: string;
  status: "queued";
  manualRetryCount: number;
}

export type SearchFolderFilter = "exclude" | "only" | "all";

export interface DomainAnalyticsDay {
  day: string;
  date: string;
  received: number;
  sent: number;
  spam: number;
}

export interface DomainAnalyticsResult {
  totals: {
    received: number;
    sent: number;
    spam: number;
  };
  daily: DomainAnalyticsDay[];
  topSenders: Array<{
    email: string;
    count: number;
  }>;
}

export interface DomainSecuritySummaryResult {
  domain: SafeDomainRecord;
  analytics: DomainAnalyticsResult;
  recentBlocked: MessageSummaryItem[];
}

export interface RecordSentMessageResult {
  success: boolean;
  messageId: string;
  deduplicated: boolean;
}

export interface DashboardDomainItem extends SafeDomainRecord {
  mailboxCount: number;
  writableMailboxCount?: number;
  messagesThisWeek: number;
}

export interface DomainDnsRecords {
  mx: {
    type: "MX";
    host: string;
    value: string;
    priority: number;
    description: string;
  };
  spf: {
    type: "TXT";
    host: string;
    value: string;
    description: string;
  };
  dkim: {
    type: "TXT";
    host: string;
    value: string;
    splitValue: string;
    chunks: string[];
    dkimStatus: DkimStatus;
    pendingProvisioning: boolean;
    description: string;
  };
  dkimRotation?: {
    type: "TXT";
    host: string;
    value: string;
    splitValue: string;
    chunks: string[];
    selector: string;
    description: string;
  };
  dmarc: {
    type: "TXT";
    host: string;
    value: string;
    description: string;
  };
  webmail: {
    type: "CNAME";
    host: string;
    value: string;
    description: string;
  };
  resend?: {
    domainId: string;
    region?: string;
    status: ResendDomainStatus;
    rawStatus?: string;
    returnPath?: string;
    records: ResendDnsRecord[];
    syncedAt?: number;
    lastVerifiedAt?: number;
    verifyAttempts: number;
    nextCheckAt?: number;
    lastError?: string;
  };
}

export interface MailboxSummary {
  _id: string;
  domainId: string;
  name: string;
  displayName?: string;
  type: MailboxType;
  forwardTo?: string[];
  createdAt: number;
}

export interface MailboxMemberSummary {
  _id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  createdAt: number;
  role: MailboxRole;
  isDomainOwner: boolean;
}

export interface DomainMailboxListItem extends MailboxSummary {
  domain: SafeDomainRecord;
  unreadCount: number;
  messagesThisWeek: number;
  members: MailboxMemberSummary[];
}

export interface DomainUserMailboxAccess {
  mailboxId: string;
  mailboxName: string;
  role: MailboxRole;
}

export interface DomainUserItem {
  _id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  createdAt: number;
  role: MailboxRole;
  isDomainOwner: boolean;
  mailboxes: string[];
  mailboxAccess: DomainUserMailboxAccess[];
}

export interface DomainInvitationItem {
  _id: string;
  domainId: string;
  mailboxId: string;
  mailboxName: string;
  email: string;
  role: "member" | "readonly";
  createdAt: number;
}

export interface MyInvitationItem {
  _id: string;
  domainId: string;
  domainName: string;
  mailboxId: string;
  mailboxName: string;
  email: string;
  role: "member" | "readonly";
  createdAt: number;
}

export interface DomainSetupState {
  domain: SafeDomainRecord;
  dnsRecords: DomainDnsRecords;
  mailboxes: MailboxSummary[];
}

export interface DomainVerificationCheck {
  type: string;
  host: string;
  expectedValue: string;
  actualValue?: string;
  status: "pass" | "fail" | "pending";
}

export interface DomainVerificationResponse {
  domain: string;
  verified: boolean;
  status: DomainStatus;
  dkimStatus: DkimStatus;
  dnsVerificationState: DnsVerificationState;
  attempts: number;
  nextCheckAt?: number;
  checks: DomainVerificationCheck[];
  timestamp: string;
  resendStatus?: ResendDomainStatus;
  resendRawStatus?: string;
  resendRecords?: ResendDnsRecord[];
  resendVerifyAttempts?: number;
  resendNextCheckAt?: number;
  resendLastError?: string;
}

export interface SyncResendDomainResponse {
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

export interface ClaimDomainTestEmailResponse {
  domainId: string;
  domainName: string;
  mailboxId: string;
  mailboxAddress: string;
  resendVerified: boolean;
  dailyUsed: number;
  dailyLimit: number;
}

export type ActivationEventName =
  | "cta_send_test_email"
  | "cta_resend_sync"
  | "cta_resend_verify"
  | "cta_verify_dns"
  | "cta_create_mailbox";

export type ActivationEventSurface =
  | "wizard_step_5"
  | "dashboard_onboarding_checklist"
  | "dashboard_readiness_nudge"
  | "dashboard_domain_card"
  | "settings_resend_verified_banner"
  | "analytics_activation_funnel";

export type ActivationMilestoneStage =
  | "domain_added"
  | "domain_verified"
  | "resend_verified"
  | "test_email_sent";

export interface ActivationFunnelRecentEvent {
  kind: "cta" | "milestone";
  action: string;
  event: string;
  surface: ActivationEventSurface | null;
  createdAt: number;
  mode?: "custom" | "fallback";
  source?: "sync" | "manual_verify" | "scheduled_verify";
  fromFallback?: boolean;
}

export interface DomainActivationFunnelResult {
  domainId: string;
  domainName: string;
  isSuspended: boolean;
  mailboxCount: number;
  writableMailboxCount: number;
  stages: {
    domainAdded: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    domainVerified: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    resendVerified: {
      completed: boolean;
      completedAt: number | null;
      loggedCount: number;
    };
    testEmailSent: {
      completed: boolean;
      customCompleted: boolean;
      fallbackCompleted: boolean;
      mode: "custom" | "fallback" | "none";
      completedAt: number | null;
      loggedCount: number;
    };
  };
  activity: {
    sinceDay: string;
    windowDays: number;
    totalEvents: number;
    totalCtaClicks: number;
    totalMilestones: number;
    truncated: boolean;
    byEvent: Array<{
      event: ActivationEventName;
      count: number;
      lastAt: number | null;
    }>;
    bySurface: Array<{
      surface: ActivationEventSurface;
      count: number;
      lastAt: number | null;
    }>;
    recentEvents: ActivationFunnelRecentEvent[];
  };
}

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

export interface PrepareDkimRotationResponse {
  selector: string;
  host: string;
  txtValue: string;
  splitTxtValue: string;
}

export interface CompleteDkimRotationResponse {
  verified: boolean;
  promoted: boolean;
  selector: string;
  previousSelector?: string;
  host: string;
  actualValue: string;
  failureReason?: string;
}

export const domainsListRef = makeFunctionReference<
  "query",
  { ownerId?: string; sinceDay?: string },
  DashboardDomainItem[]
>("domains:list");

export const domainsListBasicRef = makeFunctionReference<
  "query",
  Record<string, never>,
  SafeDomainRecord[]
>("domains:listBasic");

export const domainsCreateRef = makeFunctionReference<
  "mutation",
  { name: string; ownerId?: string },
  string
>("domains:create");

export const domainsUpdateConfigRef = makeFunctionReference<
  "mutation",
  {
    id: string;
    config: {
      spamThreshold?: number;
      largeFileStrategy?: "store" | "bounce" | "byo";
      maxAttachmentSize?: number;
      catchAllMailbox?: string;
    };
  },
  void
>("domains:updateConfig");

export const domainsGetSetupStateRef = makeFunctionReference<
  "query",
  { id: string },
  DomainSetupState | null
>("domains:getSetupState");

export const domainsGetDnsRecordsRef = makeFunctionReference<
  "query",
  { id: string },
  DomainDnsRecords
>("domains:getDnsRecords");

export const domainsCancelDkimRotationRef = makeFunctionReference<
  "mutation",
  { id: string },
  { cancelled: boolean }
>("domains:cancelDkimRotation");

export const domainsRemoveRef = makeFunctionReference<
  "mutation",
  { id: string },
  void
>("domains:remove");

export const domainsClaimTestEmailRef = makeFunctionReference<
  "mutation",
  {
    domainId: string;
    mailboxId: string;
    recipientEmail: string;
    proGateToken: string;
  },
  ClaimDomainTestEmailResponse
>("domains:claimTestEmail");

export const domainsRecordActivationEventRef = makeFunctionReference<
  "mutation",
  {
    domainId: string;
    event: ActivationEventName;
    surface: ActivationEventSurface;
  },
  RecordActivationEventResult
>("domains:recordActivationEvent");

export const domainActionsVerifyRef = makeFunctionReference<
  "action",
  { id: string },
  DomainVerificationResponse
>("domainActions:verify");

export const domainActionsSyncResendDomainRef = makeFunctionReference<
  "action",
  { id: string; proGateToken: string },
  SyncResendDomainResponse
>("domainActions:syncResendDomain");

export const domainActionsRetryKeyGenerationRef = makeFunctionReference<
  "action",
  { id: string },
  { success: boolean; selector?: string; publicKey?: string }
>("domainActions:retryKeyGeneration");

export const domainActionsPrepareDkimRotationRef = makeFunctionReference<
  "action",
  { id: string },
  PrepareDkimRotationResponse
>("domainActions:prepareDkimRotation");

export const domainActionsCompleteDkimRotationRef = makeFunctionReference<
  "action",
  { id: string },
  CompleteDkimRotationResponse
>("domainActions:completeDkimRotation");

export const mailboxesListByDomainRef = makeFunctionReference<
  "query",
  { domainId: string },
  MailboxSummary[]
>("mailboxes:listByDomain");

export const mailboxesCreateRef = makeFunctionReference<
  "mutation",
  {
    domainId: string;
    name: string;
    displayName?: string;
    type: MailboxType;
    forwardTo?: string[];
  },
  string
>("mailboxes:create");

export const mailboxesUpdateRef = makeFunctionReference<
  "mutation",
  {
    id: string;
    displayName?: string;
    type?: MailboxType;
    forwardTo?: string[];
  },
  void
>("mailboxes:update");

export const mailboxesRemoveRef = makeFunctionReference<
  "mutation",
  { id: string },
  void
>("mailboxes:remove");

export const mailboxesGrantAccessRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    userId: string;
    role: MailboxRole;
  },
  string
>("mailboxes:grantAccess");

export const mailboxesRevokeAccessRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    userId: string;
  },
  void
>("mailboxes:revokeAccess");

export const queriesListMailboxesRef = makeFunctionReference<
  "query",
  { domainId: string; sinceDay?: string },
  DomainMailboxListItem[]
>("queries:listMailboxes");

export const queriesListAccessibleMailboxesRef = makeFunctionReference<
  "query",
  Record<string, never>,
  AccessibleMailboxItem[]
>("queries:listMailboxes");

export const queriesGetWritableMailboxForSendRef = makeFunctionReference<
  "query",
  { mailboxId: string; recipients?: string[] },
  WritableMailboxForSendResult
>("queries:getWritableMailboxForSend");

export const queriesListMessagesRef = makeFunctionReference<
  "query",
  {
    mailboxId: string;
    folder?: MailFolder;
    limit?: number;
    cursor?: number;
  },
  MessageSummaryItem[]
>("queries:listMessages");

export const queriesGetMessageRef = makeFunctionReference<
  "query",
  { messageId: string; includeThread?: boolean },
  MessageDetailItem | null
>("queries:getMessage");

export const queriesGetUnreadCountsRef = makeFunctionReference<
  "query",
  { mailboxId: string },
  UnreadCountsResult
>("queries:getUnreadCounts");

export const queriesSearchMessagesRef = makeFunctionReference<
  "query",
  {
    mailboxId: string;
    query: string;
    limit?: number;
    trashFilter?: SearchFolderFilter;
    spamFilter?: SearchFolderFilter;
  },
  MessageSummaryItem[]
>("queries:searchMessages");

export const queriesGetAnalyticsRef = makeFunctionReference<
  "query",
  { domainId: string; sinceDay?: string },
  DomainAnalyticsResult | null
>("queries:getAnalytics");

export const queriesGetActivationFunnelRef = makeFunctionReference<
  "query",
  { domainId: string; sinceDay?: string },
  DomainActivationFunnelResult | null
>("queries:getActivationFunnel");

export const queriesGetDomainSecuritySummaryRef = makeFunctionReference<
  "query",
  { domainId: string; sinceDay?: string },
  DomainSecuritySummaryResult | null
>("queries:getDomainSecuritySummary");

export const queriesGetMessagesByMailboxRef = makeFunctionReference<
  "query",
  { mailboxId: string; limit?: number },
  MessageSummaryItem[]
>("queries:getMessagesByMailbox");

export const mutationsMarkAsReadRef = makeFunctionReference<
  "mutation",
  { messageId: string; isRead: boolean },
  { success: boolean }
>("mutations:markAsRead");

export const mutationsToggleStarRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean; isStarred: boolean }
>("mutations:toggleStar");

export const mutationsArchiveMessageRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean }
>("mutations:archiveMessage");

export const mutationsUnarchiveMessageRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean }
>("mutations:unarchiveMessage");

export const mutationsTrashMessageRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean }
>("mutations:trashMessage");

export const mutationsRestoreMessageRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean }
>("mutations:restoreMessage");

export const mutationsDeleteMessageRef = makeFunctionReference<
  "mutation",
  { messageId: string },
  { success: boolean }
>("mutations:deleteMessage");

export const mutationsMarkAsSpamRef = makeFunctionReference<
  "mutation",
  { messageId: string; isSpam: boolean },
  { success: boolean }
>("mutations:markAsSpam");

export const mutationsBulkMarkAsReadRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[]; isRead: boolean },
  { success: boolean; updatedCount: number; skippedCount: number }
>("mutations:bulkMarkAsRead");

export const mutationsBulkArchiveMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[] },
  { success: boolean; updatedCount: number; skippedCount: number }
>("mutations:bulkArchiveMessages");

export const mutationsBulkUnarchiveMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[] },
  { success: boolean; updatedCount: number; skippedCount: number }
>("mutations:bulkUnarchiveMessages");

export const mutationsBulkTrashMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[] },
  { success: boolean; updatedCount: number; skippedCount: number }
>("mutations:bulkTrashMessages");

export const mutationsBulkRestoreMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[] },
  { success: boolean; updatedCount: number; skippedCount: number }
>("mutations:bulkRestoreMessages");

export const mutationsBulkDeleteMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[] },
  { success: boolean; deletedCount: number }
>("mutations:bulkDeleteMessages");

export const mutationsRecordSentMessageRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    to: string[];
    cc?: string[];
    subject: string;
    bodyText?: string;
    bodyHtml?: string;
    inReplyTo?: string;
    providerMessageId: string;
    deliveryReceipt: string;
    attachments?: Array<{
      filename: string;
      contentType: string;
      size: number;
      storageId?: string;
    }>;
  },
  RecordSentMessageResult
>("mutations:recordSentMessage");

export const deliveryListSuppressionsRef = makeFunctionReference<
  "query",
  { domainId: string; limit?: number },
  SuppressionItem[]
>("delivery:listSuppressions");

export const deliveryRemoveSuppressionRef = makeFunctionReference<
  "mutation",
  { suppressionId: string },
  { success: boolean }
>("delivery:removeSuppression");

export const attachmentsGenerateUploadUrlRef = makeFunctionReference<
  "mutation",
  { mailboxId: string },
  { uploadUrl: string; maxSingleBytes: number; maxTotalBytes: number }
>("attachments:generateUploadUrl");

export const attachmentsRegisterPendingRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    storageId: string;
    filename: string;
    contentType?: string;
  },
  {
    storageId: string;
    filename: string;
    contentType: string;
    size: number;
  }
>("attachments:registerPendingAttachment");

export const attachmentsDeletePendingRef = makeFunctionReference<
  "mutation",
  { storageId: string },
  { success: boolean; draftRevision?: number }
>("attachments:deletePendingAttachment");

export const draftsSaveRef = makeFunctionReference<
  "mutation",
  {
    draftId?: string;
    mailboxId: string;
    composeKey: string;
    mode: DraftComposeMode;
    sourceMessageId?: string;
    inReplyTo?: string;
    references?: string[];
    to: string;
    cc: string;
    subject: string;
    bodyHtml: string;
    bodyText: string;
    attachmentStorageIds: string[];
    expectedRevision?: number;
    forceOverwrite?: boolean;
  },
  SaveDraftResult
>("drafts:save");

export const draftsListByMailboxRef = makeFunctionReference<
  "query",
  { mailboxId: string; limit?: number },
  DraftSummaryItem[]
>("drafts:listByMailbox");

export const draftsGetRef = makeFunctionReference<
  "query",
  { draftId: string },
  DraftDetailItem | null
>("drafts:get");

export const draftsDiscardRef = makeFunctionReference<
  "mutation",
  { draftId?: string; mailboxId?: string; composeKey?: string },
  { success: boolean; deleted: boolean }
>("drafts:discard");

export const outboundEnqueueRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    idempotencyKey: string;
    fromAddress: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    bodyText?: string;
    bodyHtml?: string;
    inReplyTo?: string;
    references?: string[];
    attachmentStorageIds?: string[];
    draftId?: string;
    composeKey?: string;
    enqueueToken: string;
  },
  EnqueueOutboundResult
>("outbound:enqueue");

export const outboundListByMailboxRef = makeFunctionReference<
  "query",
  { mailboxId: string },
  OutboundQueueSummaryItem[]
>("outbound:listByMailbox");

export const outboundGetRetryStateRef = makeFunctionReference<
  "query",
  { queueId: string },
  OutboundRetryStateResult
>("outbound:getRetryState");

export const outboundRetryFailedRef = makeFunctionReference<
  "mutation",
  { queueId: string; retryToken: string },
  RetryFailedOutboundResult
>("outbound:retryFailed");

export const outboundCancelFailedRef = makeFunctionReference<
  "mutation",
  { queueId: string },
  { success: boolean }
>("outbound:cancelFailed");

export const queriesListUsersRef = makeFunctionReference<
  "query",
  { domainId: string },
  DomainUserItem[]
>("queries:listUsers");

export const queriesListDomainInvitationsRef = makeFunctionReference<
  "query",
  { domainId: string },
  DomainInvitationItem[]
>("queries:listDomainInvitations");

export const queriesListMyInvitationsRef = makeFunctionReference<
  "query",
  Record<string, never>,
  MyInvitationItem[]
>("queries:listMyInvitations");

export const mutationsInviteUserToMailboxRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    email: string;
    role: "member" | "readonly";
  },
  { success: boolean; invitationId: string; pending: boolean }
>("mutations:inviteUserToMailbox");

export const mutationsCancelMailboxInvitationRef = makeFunctionReference<
  "mutation",
  { invitationId: string },
  { success: boolean }
>("mutations:cancelMailboxInvitation");

export const mutationsAcceptMailboxInvitationRef = makeFunctionReference<
  "mutation",
  { invitationId: string },
  { success: boolean; mailboxId: string }
>("mutations:acceptMailboxInvitation");

export const mutationsRevokeDomainUserAccessRef = makeFunctionReference<
  "mutation",
  { domainId: string; userId: string },
  { removedCount: number; cancelledInvites: number }
>("mutations:revokeDomainUserAccess");

export interface LabelItem {
  _id: string;
  _creationTime?: number;
  domainId: string;
  mailboxId: string;
  name: string;
  normalizedName: string;
  color: LabelColor;
  createdAt: number;
  updatedAt: number;
}

export interface InboxRuleConditions {
  fromContains?: string;
  toContains?: string;
  subjectContains?: string;
  hasAttachment?: boolean;
}

export interface InboxRuleActions {
  applyLabelId?: string;
  archive?: boolean;
  markRead?: boolean;
  star?: boolean;
}

export interface InboxRuleItem {
  _id: string;
  _creationTime?: number;
  domainId: string;
  mailboxId: string;
  name: string;
  enabled: boolean;
  priority: number;
  matchMode: RuleMatchMode;
  conditions: InboxRuleConditions;
  actions: InboxRuleActions;
  stopProcessing?: boolean;
  createdAt: number;
  updatedAt: number;
}

export const labelsListByMailboxRef = makeFunctionReference<
  "query",
  { mailboxId: string },
  LabelItem[]
>("labels:listByMailbox");

export const labelsGetRef = makeFunctionReference<
  "query",
  { mailboxId: string; labelId: string },
  LabelItem | null
>("labels:get");

export const labelsListMessagesRef = makeFunctionReference<
  "query",
  { mailboxId: string; labelId: string; limit?: number; cursor?: number },
  MessageSummaryItem[]
>("labels:listMessages");

export const labelsCreateRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    name: string;
    color: LabelColor;
    proGateToken: string;
  },
  LabelItem
>("labels:create");

export const labelsRenameRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    labelId: string;
    name: string;
    color?: LabelColor;
    proGateToken: string;
  },
  LabelItem
>("labels:rename");

export const labelsRemoveRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; labelId: string },
  { success: boolean; updatedRules: number }
>("labels:remove");

export const labelsApplyToMessageRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    messageId: string;
    labelId: string;
    proGateToken: string;
  },
  { success: boolean; alreadyApplied: boolean }
>("labels:applyToMessage");

export const labelsRemoveFromMessageRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageId: string; labelId: string },
  { success: boolean }
>("labels:removeFromMessage");

export const labelsBulkApplyToMessagesRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    messageIds: string[];
    labelId: string;
    proGateToken: string;
  },
  { success: boolean; appliedCount: number; alreadyAppliedCount: number }
>("labels:bulkApplyToMessages");

export const labelsBulkRemoveFromMessagesRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; messageIds: string[]; labelId: string },
  { success: boolean; removedCount: number }
>("labels:bulkRemoveFromMessages");

export const rulesListByMailboxRef = makeFunctionReference<
  "query",
  { mailboxId: string },
  InboxRuleItem[]
>("rules:listByMailbox");

export const rulesCreateRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    name: string;
    enabled: boolean;
    matchMode: RuleMatchMode;
    conditions: InboxRuleConditions;
    actions: InboxRuleActions;
    stopProcessing?: boolean;
    proGateToken: string;
  },
  InboxRuleItem
>("rules:create");

export const rulesUpdateRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    ruleId: string;
    name: string;
    enabled: boolean;
    matchMode: RuleMatchMode;
    conditions: InboxRuleConditions;
    actions: InboxRuleActions;
    stopProcessing?: boolean;
    proGateToken: string;
  },
  InboxRuleItem
>("rules:update");

export const rulesDisableRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; ruleId: string },
  { success: boolean }
>("rules:disable");

export const rulesReorderRef = makeFunctionReference<
  "mutation",
  {
    mailboxId: string;
    orderedRuleIds: string[];
    proGateToken: string;
  },
  { success: boolean }
>("rules:reorder");

export const rulesRemoveRef = makeFunctionReference<
  "mutation",
  { mailboxId: string; ruleId: string },
  { success: boolean }
>("rules:remove");
