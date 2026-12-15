/**
 * Convex database schema for hustlemail.
 * Defines all tables, composite zero-filter indexes, denormalized counters/rollups,
 * and search indexes for bounded-egress email operations.
 */

import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  /** Domain configuration for email routing and authentication. */
  domains: defineTable({
    name: v.string(), // e.g., "mycompany.com"
    ownerId: v.string(), // Clerk user ID
    status: v.union(
      v.literal("pending"),
      v.literal("verifying"),
      v.literal("active"),
      v.literal("failed"),
      v.literal("suspended")
    ),
    dkimSelector: v.string(),
    dkimPublicKey: v.string(),
    /** @deprecated Legacy field — private keys live exclusively in `domainDkimKeys`. Never written on new domains and always stripped by `toSafeDomain`. */
    dkimPrivateKey: v.optional(v.string()),
    dkimStatus: v.optional(
      v.union(
        v.literal("generating"),
        v.literal("pending"),
        v.literal("verified"),
        v.literal("failed")
      )
    ),
    dkimKeyCreatedAt: v.optional(v.number()),
    dkimVerifiedAt: v.optional(v.number()),
    dkimGenerationStartedAt: v.optional(v.number()),
    dkimGenerationNonce: v.optional(v.string()),
    dkimRotationLastPreparedAt: v.optional(v.number()),
    pendingDkimSelector: v.optional(v.string()),
    pendingDkimPublicKey: v.optional(v.string()),
    pendingDkimCreatedAt: v.optional(v.number()),
    dnsVerificationState: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("verifying"),
        v.literal("verified"),
        v.literal("failed")
      )
    ),
    dnsVerificationAttempts: v.optional(v.number()),
    dnsLastCheckedAt: v.optional(v.number()),
    dnsNextCheckAt: v.optional(v.number()),
    dnsVerifyLockId: v.optional(v.string()),
    dnsVerifyPreviousState: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("verified"),
        v.literal("failed")
      )
    ),
    lastManualVerifyAt: v.optional(v.number()),
    dnsLastError: v.optional(v.string()),
    dnsLastChecks: v.optional(
      v.array(
        v.object({
          type: v.string(),
          host: v.string(),
          expectedValue: v.string(),
          actualValue: v.optional(v.string()),
          status: v.union(
            v.literal("pass"),
            v.literal("fail"),
            v.literal("pending")
          ),
        })
      )
    ),
    spfRecord: v.string(),
    dmarcRecord: v.string(),
    // Resend custom sending domain sync (Pro users)
    resendDomainId: v.optional(v.string()),
    resendRegion: v.optional(v.string()),
    resendStatus: v.optional(
      v.union(
        v.literal("pending"),
        v.literal("verified"),
        v.literal("failed")
      )
    ),
    resendRawStatus: v.optional(v.string()),
    resendReturnPath: v.optional(v.string()),
    resendRecords: v.optional(
      v.array(
        v.object({
          record: v.string(),
          name: v.string(),
          type: v.string(),
          value: v.string(),
          ttl: v.optional(v.string()),
          priority: v.optional(v.number()),
          status: v.optional(v.string()),
        })
      )
    ),
    resendSyncedAt: v.optional(v.number()),
    resendLastVerifiedAt: v.optional(v.number()),
    resendVerifyAttempts: v.optional(v.number()),
    resendNextCheckAt: v.optional(v.number()),
    resendVerifyLockId: v.optional(v.string()),
    resendVerifyLeaseUntil: v.optional(v.number()),
    resendLastSyncAttemptAt: v.optional(v.number()),
    resendLastError: v.optional(v.string()),
    // Confirmed in-app test-email delivery tracking (stamped strictly after provider 2xx)
    lastTestEmailSentAt: v.optional(v.number()),
    lastTestEmailMode: v.optional(
      v.union(v.literal("custom"), v.literal("fallback"))
    ),
    config: v.object({
      spamThreshold: v.number(),
      largeFileStrategy: v.union(
        v.literal("store"),
        v.literal("bounce"),
        v.literal("byo")
      ),
      maxAttachmentSize: v.number(), // bytes
      catchAllMailbox: v.optional(v.string()),
    }),
    createdAt: v.number(),
    verifiedAt: v.optional(v.number()),
  })
    .index("by_name", ["name"])
    .index("by_owner", ["ownerId"])
    .index("by_dns_state_next_check", ["dnsVerificationState", "dnsNextCheckAt"])
    .index("by_resend_domain_id", ["resendDomainId"])
    .index("by_resend_status_next_check", ["resendStatus", "resendNextCheckAt"]),

  /**
   * Internal-only encrypted per-domain DKIM private keys.
   * NEVER queried by any public Convex query; accessed solely via internal queries/mutations
   * and Node.js DKIM actions. Encrypted at rest with HKDF-SHA256 + AES-256-GCM + AAD.
   */
  domainDkimKeys: defineTable({
    domainId: v.id("domains"),
    selector: v.string(),
    publicKey: v.string(), // Base64 SPKI DER (2048-bit RSA)
    encryptedPrivateKey: v.string(), // v1:<b64salt>:<b64iv>:<b64tag>:<b64ct>
    algorithm: v.literal("rsa-2048"),
    status: v.union(
      v.literal("active"),
      v.literal("staging"),
      v.literal("retired")
    ),
    createdAt: v.number(),
    activatedAt: v.optional(v.number()),
    retiredAt: v.optional(v.number()),
  })
    .index("by_domain", ["domainId"])
    .index("by_domain_status", ["domainId", "status"])
    .index("by_domain_selector", ["domainId", "selector"]),

  /** Mailboxes within a domain (email addresses). */
  mailboxes: defineTable({
    domainId: v.id("domains"),
    name: v.string(), // e.g., "support", "hello"
    displayName: v.optional(v.string()),
    type: v.union(
      v.literal("personal"),
      v.literal("shared"),
      v.literal("alias")
    ),
    forwardTo: v.optional(v.array(v.string())), // For aliases/routing
    createdAt: v.number(),
  })
    .index("by_domain", ["domainId"])
    .index("by_domain_name", ["domainId", "name"]),

  /** Users who can access mailboxes. */
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    avatarUrl: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"]),

  /**
   * Internal-only per-owner Resend domain sync rate-limit & daily cap state.
   * Stored outside `users` so self-service `users.remove` cannot reset sync cooldowns or daily caps.
   */
  resendSyncRateLimits: defineTable({
    ownerClerkId: v.string(),
    lastSyncAt: v.number(),
    dayKey: v.string(),
    dailyCount: v.number(),
  }).index("by_owner_clerk_id", ["ownerClerkId"]),

  /**
   * Internal-only per-owner domain test-email rate-limit & daily cap state.
   * Stored outside `users` and `domains` so self-service deletion cannot reset cooldowns or daily caps.
   */
  testEmailRateLimits: defineTable({
    ownerClerkId: v.string(),
    lastSentAt: v.number(),
    dayKey: v.string(),
    dailyCount: v.number(),
  }).index("by_owner_clerk_id", ["ownerClerkId"]),

  /**
   * Internal-only per-owner activation CTA event rate-limit & hourly/daily cap state.
   * Stored outside `users` and `domains` so domain fanout or delete/recreate cannot reset caps.
   */
  activationEventRateLimits: defineTable({
    ownerClerkId: v.string(),
    hourKey: v.string(),
    hourlyCount: v.number(),
    dayKey: v.string(),
    dailyCount: v.number(),
    lastEventAt: v.number(),
  }).index("by_owner_clerk_id", ["ownerClerkId"]),

  /** User access permissions to mailboxes. */
  mailboxAccess: defineTable({
    userId: v.id("users"),
    mailboxId: v.id("mailboxes"),
    role: v.union(v.literal("owner"), v.literal("member"), v.literal("readonly")),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_mailbox", ["mailboxId"])
    .index("by_user_mailbox", ["userId", "mailboxId"]),

  /** Pending consent-based mailbox invitations (prevents cross-tenant enumeration & unconsented injection). */
  mailboxInvitations: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    email: v.string(),
    role: v.union(v.literal("member"), v.literal("readonly")),
    invitedByClerkId: v.string(),
    status: v.union(v.literal("pending"), v.literal("accepted")),
    createdAt: v.number(),
  })
    .index("by_domain", ["domainId"])
    .index("by_domain_status", ["domainId", "status"])
    .index("by_mailbox", ["mailboxId"])
    .index("by_email", ["email"])
    .index("by_email_status", ["email", "status"])
    .index("by_mailbox_email", ["mailboxId", "email"]),

  /** Email messages stored in the system. */
  messages: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    // Email headers
    messageId: v.string(), // RFC 5322 Message-ID
    providerMessageId: v.optional(v.string()), // Provider-scoped idempotency key (e.g. "resend:<id>", "sent:<id>")
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    threadId: v.optional(v.string()), // For threading
    // Envelope
    from: v.object({
      name: v.optional(v.string()),
      address: v.string(),
    }),
    to: v.array(
      v.object({
        name: v.optional(v.string()),
        address: v.string(),
      })
    ),
    cc: v.optional(
      v.array(
        v.object({
          name: v.optional(v.string()),
          address: v.string(),
        })
      )
    ),
    replyTo: v.optional(
      v.object({
        name: v.optional(v.string()),
        address: v.string(),
      })
    ),
    subject: v.string(),
    // Body
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    snippet: v.string(), // First ~100 chars for preview
    // Attachments
    attachments: v.array(
      v.object({
        filename: v.string(),
        contentType: v.string(),
        size: v.number(),
        storageId: v.optional(v.id("_storage")),
        externalUrl: v.optional(v.string()),
        skippedReason: v.optional(v.string()),
      })
    ),
    // State
    labels: v.array(v.string()),
    labelIds: v.optional(v.array(v.id("labels"))),
    isRead: v.boolean(),
    isStarred: v.boolean(),
    isArchived: v.boolean(),
    isDraft: v.boolean(),
    isSent: v.boolean(),
    isSpam: v.boolean(),
    isTrashed: v.boolean(),
    // Spam evaluation
    spamScore: v.optional(v.number()),
    spamReason: v.optional(v.string()),
    // Sender authentication results (SPF/DKIM)
    spfResult: v.optional(v.string()),
    dkimResult: v.optional(v.string()),
    authHeaders: v.optional(v.string()),
    // Outbound delivery tracking (populated via signed Resend webhooks)
    deliveryStatus: v.optional(
      v.union(
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("delayed"),
        v.literal("bounced"),
        v.literal("complained")
      )
    ),
    deliveryUpdatedAt: v.optional(v.number()),
    deliveryBounceType: v.optional(
      v.union(v.literal("hard"), v.literal("soft"))
    ),
    deliveryDetails: v.optional(v.string()),
    recipientDeliveries: v.optional(
      v.array(
        v.object({
          address: v.string(),
          status: v.union(
            v.literal("sent"),
            v.literal("delivered"),
            v.literal("delayed"),
            v.literal("bounced"),
            v.literal("complained")
          ),
          bounceType: v.optional(
            v.union(v.literal("hard"), v.literal("soft"))
          ),
          reason: v.optional(v.string()),
          updatedAt: v.number(),
        })
      )
    ),
    // Non-PII aggregate state for undisclosed/BCC recipients (never stores addresses or raw diagnostics)
    hiddenDeliveryStatus: v.optional(
      v.union(
        v.literal("sent"),
        v.literal("delivered"),
        v.literal("delayed"),
        v.literal("bounced"),
        v.literal("complained")
      )
    ),
    hiddenDeliveryBounceType: v.optional(
      v.union(v.literal("hard"), v.literal("soft"))
    ),
    hiddenDeliveryUpdatedAt: v.optional(v.number()),
    // Timestamps
    date: v.number(), // Email Date header
    receivedAt: v.number(), // When we received it
    // Denormalized rollup idempotency marker (set atomically by messages.create and backfillStatsBatch)
    statsRecorded: v.optional(v.boolean()),
  })
    .index("by_mailbox", ["mailboxId", "receivedAt"])
    .index("by_mailbox_unread", ["mailboxId", "isRead", "receivedAt"])
    .index("by_thread", ["threadId", "receivedAt"])
    .index("by_domain", ["domainId", "receivedAt"])
    // Zero-filter mailbox-scoped composite indexes (18 total, well under 32 limit)
    .index("by_mailbox_inbox", [
      "mailboxId",
      "isArchived",
      "isTrashed",
      "isSpam",
      "isSent",
      "receivedAt",
    ])
    .index("by_mailbox_active", [
      "mailboxId",
      "isArchived",
      "isTrashed",
      "isSpam",
      "receivedAt",
    ])
    .index("by_mailbox_unread_inbox", [
      "mailboxId",
      "isRead",
      "isArchived",
      "isTrashed",
      "isSpam",
      "isSent",
      "receivedAt",
    ])
    .index("by_mailbox_unread_spam", [
      "mailboxId",
      "isRead",
      "isSpam",
      "isTrashed",
      "receivedAt",
    ])
    .index("by_mailbox_sent", ["mailboxId", "isSent", "isTrashed", "receivedAt"])
    .index("by_mailbox_starred", [
      "mailboxId",
      "isStarred",
      "isTrashed",
      "receivedAt",
    ])
    .index("by_mailbox_archived", [
      "mailboxId",
      "isArchived",
      "isTrashed",
      "receivedAt",
    ])
    .index("by_mailbox_spam", ["mailboxId", "isSpam", "isTrashed", "receivedAt"])
    .index("by_mailbox_trashed", ["mailboxId", "isTrashed", "receivedAt"])
    .index("by_mailbox_thread", ["mailboxId", "threadId", "receivedAt"])
    .index("by_mailbox_message_id", ["mailboxId", "messageId"])
    .index("by_mailbox_provider_message_id", ["mailboxId", "providerMessageId"])
    .index("by_provider_message_id", ["providerMessageId"])
    .index("by_domain_spam", ["domainId", "isSpam", "isTrashed", "receivedAt"])
    .searchIndex("search_messages", {
      searchField: "subject",
      filterFields: ["mailboxId", "isArchived", "isSpam", "isTrashed"],
    }),

  /** Lightweight O(1) unread & outbound queue counters per mailbox. */
  mailboxCounters: defineTable({
    mailboxId: v.id("mailboxes"),
    domainId: v.id("domains"),
    unreadInbox: v.number(),
    unreadSpam: v.number(),
    outboundPending: v.optional(v.number()),
    outboundFailed: v.optional(v.number()),
    updatedAt: v.number(),
    backfillPending: v.optional(v.boolean()),
  })
    .index("by_mailbox", ["mailboxId"])
    .index("by_domain", ["domainId"]),

  /** Lightweight O(1) per-user draft count per mailbox (patched ONLY on draft create/delete). */
  userDraftCounters: defineTable({
    ownerClerkId: v.string(),
    mailboxId: v.id("mailboxes"),
    domainId: v.id("domains"),
    count: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner_mailbox", ["ownerClerkId", "mailboxId"])
    .index("by_owner", ["ownerClerkId"])
    .index("by_domain", ["domainId"])
    .index("by_mailbox", ["mailboxId"]),

  /** Private per-user auto-saved compose drafts (BCC is never persisted). */
  drafts: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    ownerClerkId: v.string(),
    composeKey: v.string(),
    mode: v.union(
      v.literal("new"),
      v.literal("reply"),
      v.literal("replyAll"),
      v.literal("forward")
    ),
    sourceMessageId: v.optional(v.id("messages")),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    to: v.string(),
    cc: v.string(),
    subject: v.string(),
    bodyHtml: v.string(),
    bodyText: v.string(),
    snippet: v.string(),
    attachments: v.array(
      v.object({
        storageId: v.id("_storage"),
        filename: v.string(),
        contentType: v.string(),
        size: v.number(),
      })
    ),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner_mailbox_updated", ["ownerClerkId", "mailboxId", "updatedAt"])
    .index("by_owner_updated", ["ownerClerkId", "updatedAt"])
    .index("by_owner_mailbox_key", ["ownerClerkId", "mailboxId", "composeKey"])
    .index("by_domain", ["domainId", "updatedAt"])
    .index("by_mailbox", ["mailboxId", "updatedAt"])
    .index("by_updated_at", ["updatedAt"]),

  /** Lightweight UTC daily rollups at domain grain (<= 7 docs per weekly query). */
  domainDailyStats: defineTable({
    domainId: v.id("domains"),
    day: v.string(), // UTC "YYYY-MM-DD"
    received: v.number(),
    sent: v.number(),
    spam: v.number(),
    topSenderDomains: v.array(
      v.object({
        domain: v.string(),
        count: v.number(),
      })
    ), // Capped at MAX_TRACKED_SENDER_DOMAINS (50)
    updatedAt: v.number(),
  }).index("by_domain_day", ["domainId", "day"]),

  /** Lightweight UTC daily rollups at mailbox grain (<= 7 docs per weekly query). */
  mailboxDailyStats: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    day: v.string(), // UTC "YYYY-MM-DD"
    received: v.number(),
    sent: v.number(),
    spam: v.number(),
    updatedAt: v.number(),
  })
    .index("by_mailbox_day", ["mailboxId", "day"])
    .index("by_domain", ["domainId"]),

  /** Spam evaluations for debugging and tuning. */
  spamEvaluations: defineTable({
    messageId: v.id("messages"),
    isSpam: v.boolean(),
    score: v.number(),
    category: v.string(), // "ham", "spam", "phishing", "scam"
    reason: v.string(),
    model: v.string(), // Which AI model evaluated
    evaluatedAt: v.number(),
  }).index("by_message", ["messageId"]),

  /** Outbound email queue with bounded exponential-backoff retry & idempotency. */
  outboundQueue: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    userId: v.id("users"),
    createdByClerkId: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
    composeKey: v.optional(v.string()),
    payloadHash: v.optional(v.string()),
    fromAddress: v.optional(v.string()),
    replyToAddress: v.optional(v.string()),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.array(v.string())),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
    subject: v.string(),
    bodyText: v.optional(v.string()),
    bodyHtml: v.optional(v.string()),
    attachments: v.array(
      v.object({
        filename: v.string(),
        contentType: v.string(),
        storageId: v.id("_storage"),
        size: v.optional(v.number()),
      })
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("queued"),
      v.literal("sending"),
      v.literal("retrying"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("cancelled")
    ),
    attemptCount: v.optional(v.number()),
    maxAttempts: v.optional(v.number()),
    totalAttempts: v.optional(v.number()),
    manualRetryCount: v.optional(v.number()),
    firstAttemptAt: v.optional(v.number()),
    deliveryUncertain: v.optional(v.boolean()),
    nextAttemptAt: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    lastErrorCode: v.optional(v.string()),
    lastErrorRetryable: v.optional(v.boolean()),
    lockToken: v.optional(v.string()),
    lockExpiresAt: v.optional(v.number()),
    resendId: v.optional(v.string()),
    sentMessageId: v.optional(v.id("messages")),
    error: v.optional(v.string()),
    scheduledFor: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
    sentAt: v.optional(v.number()),
  })
    .index("by_status", ["status", "createdAt"])
    .index("by_domain", ["domainId", "createdAt"])
    .index("by_mailbox", ["mailboxId", "createdAt"])
    .index("by_mailbox_idempotency_key", ["mailboxId", "idempotencyKey"])
    .index("by_mailbox_compose_key", ["mailboxId", "composeKey"])
    .index("by_mailbox_status", ["mailboxId", "status", "updatedAt"])
    .index("by_status_next_attempt", ["status", "nextAttemptAt"])
    .index("by_status_lock_expires", ["status", "lockExpiresAt"])
    .index("by_status_updated", ["status", "updatedAt"]),

  /** Activity log for audit trails & bounded activation CTA events. */
  activityLog: defineTable({
    domainId: v.id("domains"),
    userId: v.optional(v.id("users")),
    action: v.string(),
    details: v.string(),
    ipAddress: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_domain", ["domainId", "createdAt"])
    .index("by_domain_action", ["domainId", "action", "createdAt"])
    .index("by_user", ["userId", "createdAt"])
    .index("by_created_at", ["createdAt"]),

  /** Idempotent log & early-arrival buffer for Resend outbound delivery webhooks. */
  deliveryEvents: defineTable({
    domainId: v.id("domains"),
    providerMessageId: v.string(), // "sent:<resendEmailId>"
    svixId: v.string(),
    eventType: v.union(
      v.literal("sent"),
      v.literal("delivered"),
      v.literal("delayed"),
      v.literal("bounced"),
      v.literal("complained")
    ),
    recipient: v.optional(v.string()),
    bounceType: v.optional(v.union(v.literal("hard"), v.literal("soft"))),
    reason: v.optional(v.string()),
    occurredAt: v.number(),
    applied: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_svix_id", ["svixId"])
    .index("by_provider_message_id", ["providerMessageId", "occurredAt"])
    .index("by_domain", ["domainId", "createdAt"])
    .index("by_applied_created_at", ["applied", "createdAt"]),

  /** Workspace/domain-scoped recipient suppression list (auto-populated on hard bounce & complaint). */
  suppressions: defineTable({
    domainId: v.id("domains"),
    email: v.string(), // normalized lowercase email
    reason: v.union(
      v.literal("hard_bounce"),
      v.literal("complaint"),
      v.literal("manual")
    ),
    sourceProviderMessageId: v.optional(v.string()),
    diagnostic: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_domain_email", ["domainId", "email"])
    .index("by_domain_created", ["domainId", "createdAt"]),

  /** Tracks Convex File Storage attachments for ownership binding, TTL expiry, and refcounted deletion. */
  storedAttachments: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    messageId: v.optional(v.id("messages")),
    draftId: v.optional(v.id("drafts")),
    outboundId: v.optional(v.id("outboundQueue")),
    storageId: v.id("_storage"),
    uploadedByClerkId: v.optional(v.string()),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    filename: v.string(),
    contentType: v.string(),
    size: v.number(),
    status: v.union(
      v.literal("pending"),
      v.literal("draft"),
      v.literal("queued"),
      v.literal("attached")
    ),
    createdAt: v.number(),
    expiresAt: v.optional(v.number()),
  })
    .index("by_storage_id", ["storageId"])
    .index("by_message", ["messageId"])
    .index("by_draft", ["draftId"])
    .index("by_outbound", ["outboundId"])
    .index("by_domain", ["domainId", "createdAt"])
    .index("by_mailbox_status", ["mailboxId", "status", "createdAt"])
    .index("by_status_expires", ["status", "expiresAt"]),

  /** Mailbox-scoped custom webmail labels (Pro-gated creation/rename; bounded <= 50/mailbox). */
  labels: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    name: v.string(),
    normalizedName: v.string(),
    color: v.union(
      v.literal("indigo"),
      v.literal("blue"),
      v.literal("emerald"),
      v.literal("amber"),
      v.literal("rose"),
      v.literal("purple"),
      v.literal("cyan"),
      v.literal("zinc")
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_mailbox", ["mailboxId", "createdAt"])
    .index("by_mailbox_normalized_name", ["mailboxId", "normalizedName"])
    .index("by_domain", ["domainId"]),

  /**
   * Zero-filter join table mapping custom labels to messages for O(limit) label folder queries.
   * Prefix queries on `mailboxId` and `messageId` reuse the composite indexes below.
   */
  messageLabels: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    labelId: v.id("labels"),
    messageId: v.id("messages"),
    isTrashed: v.boolean(),
    receivedAt: v.number(),
  })
    .index("by_mailbox_label_received", [
      "mailboxId",
      "labelId",
      "isTrashed",
      "receivedAt",
    ])
    .index("by_message_label", ["messageId", "labelId"])
    .index("by_label", ["labelId"])
    .index("by_domain", ["domainId"]),

  /** Mailbox-scoped inbound automation rules evaluated server-side with bounded work per message. */
  inboxRules: defineTable({
    domainId: v.id("domains"),
    mailboxId: v.id("mailboxes"),
    name: v.string(),
    enabled: v.boolean(),
    priority: v.number(),
    matchMode: v.union(v.literal("all"), v.literal("any")),
    conditions: v.object({
      fromContains: v.optional(v.string()),
      toContains: v.optional(v.string()),
      subjectContains: v.optional(v.string()),
      hasAttachment: v.optional(v.boolean()),
    }),
    actions: v.object({
      applyLabelId: v.optional(v.id("labels")),
      archive: v.optional(v.boolean()),
      markRead: v.optional(v.boolean()),
      star: v.optional(v.boolean()),
    }),
    stopProcessing: v.optional(v.boolean()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_mailbox", ["mailboxId", "priority", "createdAt"])
    .index("by_mailbox_enabled", ["mailboxId", "enabled", "priority", "createdAt"])
    .index("by_domain", ["domainId"]),
});
