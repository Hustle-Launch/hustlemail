/**
 * Canonical, repo-grounded content, metadata, OG card data, CTAs, and FAQs for the
 * public `/docs/deliverability` playbook route. Re-exports the pure zero-import
 * simulation engine from `./deliverability-engine`.
 *
 * Security & Isolation invariants:
 * - ZERO `@clerk/*`, `convex/*`, `@hustlemail/config`, `../../packages/*`, `../../convex/*`,
 *   `@/lib/domains`, `@/lib/api/*`, `@/lib/billing*`, `@/lib/pro-gate`, `@/lib/sent-receipt`,
 *   `@/lib/resend-transition`, or `next/*` runtime imports.
 * - Pricing & conversion hrefs derive strictly from canonical `lib/pricing-tiers.ts`.
 * @module lib/deliverability-playbook
 */

import type { FaqEntry } from "@/lib/json-ld";
import type { BrandOgCardInput } from "@/lib/og-card";
import {
  FREE_SIGNUP_HREF,
  MANAGED_CONTACT_HREF,
  OUTBOUND_DELIVERY_NOTE_FULL,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
} from "@/lib/pricing-tiers";

export * from "./deliverability-engine";

export const DELIVERABILITY_CANONICAL_PATH = "/docs/deliverability" as const;
export const DELIVERABILITY_SIMULATOR_ANCHOR_ID =
  "outbound-deliverability-simulator" as const;

export {
  OUTBOUND_DELIVERY_NOTE_FULL,
  OUTBOUND_DELIVERY_NOTE_SHORT,
  PRICING_TIERS,
};

/* -------------------------------------------------------------------------- */
/*  Canonical SEO Metadata, OG Card, CTAs & Section Anchors                   */
/* -------------------------------------------------------------------------- */

export const DELIVERABILITY_OG_ALT =
  "HustleMail Outbound Deliverability — Resend Sync, HMAC Retries & Live Simulator" as const;

export const DELIVERABILITY_PAGE_META = Object.freeze({
  title: "Outbound Deliverability & Resend Retry Guide",
  headline:
    "HustleMail Outbound Deliverability, Resend Sync & HMAC Retry Playbook",
  description:
    "Operate custom-domain Resend sync, fallback sender transitions, bounce suppressions, and HMAC-signed idempotent retries with a live simulator.",
  path: DELIVERABILITY_CANONICAL_PATH,
  ogImagePath: "/docs/deliverability/opengraph-image",
  alt: DELIVERABILITY_OG_ALT,
});

export const DELIVERABILITY_OG_CARD: BrandOgCardInput = Object.freeze({
  eyebrow: "Outbound Deliverability",
  title: "Outbound Deliverability & Retry Playbook.",
  subtitle:
    "Verify Resend custom domains, inspect fallback transitions, classify bounces & suppressions, and trace HMAC-signed idempotent retries.",
  badges: Object.freeze([
    "Resend Domain Sync",
    "HMAC 23h Retries",
    "Zero-PII Simulator",
  ]),
  footerPath: DELIVERABILITY_CANONICAL_PATH,
});

export interface DeliverabilityCtaLink {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
}

export const DELIVERABILITY_HERO_CTAS: readonly DeliverabilityCtaLink[] =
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

export const DELIVERABILITY_ANCHOR_LINKS: readonly {
  readonly label: string;
  readonly href: string;
}[] = Object.freeze([
  Object.freeze({
    label: "Simulator",
    href: `#${DELIVERABILITY_SIMULATOR_ANCHOR_ID}`,
  }),
  Object.freeze({ label: "Resend Sync", href: "#resend-sync" }),
  Object.freeze({ label: "Sender Mode", href: "#sender-transition" }),
  Object.freeze({ label: "Queue & Bounces", href: "#queue-and-bounces" }),
  Object.freeze({ label: "HMAC Retries", href: "#hmac-retries" }),
  Object.freeze({ label: "Tiers", href: "#tiers" }),
  Object.freeze({ label: "FAQ", href: "#faq" }),
]);

export const DELIVERABILITY_SIMULATOR_CTAS: readonly DeliverabilityCtaLink[] =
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
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

export const DELIVERABILITY_BOTTOM_PRIMARY_CTAS: readonly DeliverabilityCtaLink[] =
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

export const DELIVERABILITY_BOTTOM_SECONDARY_LINKS: readonly DeliverabilityCtaLink[] =
  Object.freeze([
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
      label: "DNS Playbook & DKIM Formatter",
      href: "/docs/dns#formatter",
      external: false,
    }),
    Object.freeze({
      label: "Spam, Routing & Rules Simulator",
      href: "/docs/spam-and-routing#simulator",
      external: false,
    }),
    Object.freeze({
      label: "Security Architecture & Webhook Inspector",
      href: "/docs/security#security-architecture-inspector",
      external: false,
    }),
    Object.freeze({
      label: "Self-Hosting Guide & Readiness Planner",
      href: "/docs/self-hosting#self-hosting-readiness-planner",
      external: false,
    }),
    Object.freeze({
      label: "API & Webhook Reference & cURL Builder",
      href: "/docs/api#api-webhook-reference-builder",
      external: false,
    }),
    Object.freeze({
      label: "CLI & mail.config.ts Reference & Builder",
      href: "/docs/cli#cli-command-builder",
      external: false,
    }),
    Object.freeze({
      label: "Explore Live Demo",
      href: "/demo",
      external: false,
    }),
    Object.freeze({
      label: "Managed ($80/domain/mo)",
      href: MANAGED_CONTACT_HREF,
      external: false,
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Static Playbook Sections Data                                             */
/* -------------------------------------------------------------------------- */

export interface ResendSyncStageDoc {
  readonly order: string;
  readonly stage: string;
  readonly scope: string;
  readonly behavior: string;
}

export const RESEND_SYNC_STAGES: readonly ResendSyncStageDoc[] = Object.freeze([
  Object.freeze({
    order: "01",
    stage: "Pro Gate & Reserved Domain Block",
    scope: "domains-resend.ts · resend_domains.ts",
    behavior:
      "Verifies Clerk Pro plan or managed_outbound, mints a 5m domains:resendSync HMAC token, and rejects reserved platform hosts (hustlelaunch.com, resend.dev, HUSTLEMAIL_DOMAIN) before any outbound request.",
  }),
  Object.freeze({
    order: "02",
    stage: "CAS Lease & Quota Claim",
    scope: "convex/lib/domains.ts",
    behavior:
      "Acquires an exclusive 5-minute lease avoiding concurrent DNS checks, enforcing a 10s per-domain and per-owner cooldown plus a 20/UTC-day owner cap stored in internal resendSyncRateLimits.",
  }),
  Object.freeze({
    order: "03",
    stage: "Create, Lookup & Ownership Guard",
    scope: "20s deadline · 8s/req · 256 KiB",
    behavior:
      "Refreshes linked IDs via GET /domains/:id, creates via POST /domains, or paginates up to 10×100 domains. Adopting a pre-existing shared-account domain fails closed (409 dns_ownership_required) unless local MX/SPF/2048-bit DKIM already verified.",
  }),
  Object.freeze({
    order: "04",
    stage: "12-Step Verification & Clean Records",
    scope: "8s verify · ~48h stepped backoff",
    behavior:
      "Triggers POST /domains/:id/verify only when unverified, runs up to 12 stepped retries (2m to 12h), clamps Resend Retry-After to 5s..1h, and drops malformed/oversized DNS fields instead of silently truncating with an ellipsis.",
  }),
]);

export interface ResendStatusMappingRow {
  readonly rawStatuses: string;
  readonly canonicalStatus: string;
  readonly senderBehavior: string;
  readonly operatorAction: string;
}

export const RESEND_STATUS_MATRIX: readonly ResendStatusMappingRow[] =
  Object.freeze([
    Object.freeze({
      rawStatuses: '"verified" (exact match only)',
      canonicalStatus: "verified",
      senderBehavior:
        "Unlocks direct custom-domain From (mailbox@example.com) once core DNS/DKIM is also active and non-suspended.",
      operatorAction:
        "Run one self-only custom-mode test email in Settings #send-test-email to confirm end-to-end delivery.",
    }),
    Object.freeze({
      rawStatuses:
        '"not_started", "pending", "partially_verified", "temporary_failure", or unknown',
      canonicalStatus: "pending",
      senderBehavior:
        "Fail-closed: remains on platform fallback (HustleMail <noreply@mail.hustlelaunch.com>) with locked custom Reply-To.",
      operatorAction:
        "Publish Resend's exact SPF/DKIM/return-path DNS records; scheduled checks retry up to 12 times (~48h).",
    }),
    Object.freeze({
      rawStatuses: '"failed", "partially_failed"',
      canonicalStatus: "failed",
      senderBehavior:
        "Remains on platform fallback while core DNS is healthy; never spoofs an unverified custom From address.",
      operatorAction:
        "Fix missing or conflicting DNS records in Settings #dns-dkim, then click Verify now / Re-check now (10s cooldown) to trigger POST /domains/:id/verify (or Re-sync with Resend if disconnected/404).",
    }),
  ]);

export interface SenderTransitionCardDoc {
  readonly badge: string;
  readonly title: string;
  readonly bullets: readonly string[];
}

export const SENDER_TRANSITION_CARDS: readonly SenderTransitionCardDoc[] =
  Object.freeze([
    Object.freeze({
      badge: "Anti-Spoofing Allowlist",
      title: "Strict Server-Locked From & Reply-To",
      bullets: Object.freeze([
        "POST /api/send rejects any client-supplied from or replyTo field with HTTP 400—both headers are derived strictly server-side from verified Convex mailbox state.",
        "checkOutboundFromAddressAllowed() permits ONLY exact HustleMail <noreply@mail.hustlelaunch.com> OR exact bare mailbox@domain (never display-name angle syntax) when isDomainResendVerified() is true.",
        "isDomainSendReady() (active status + verified MX/SPF/2048-bit RSA DKIM, staying healthy during in-flight re-checks) is enforced upstream on EVERY send—even fallback.",
      ]),
    }),
    Object.freeze({
      badge: "Zero-PII Promotion",
      title: "Fallback -> Custom-Domain Transition Prompt",
      bullets: Object.freeze([
        "While core DNS is ready and Resend is unsynced/pending/failed, outbound mail sends safely via noreply@mail.hustlelaunch.com with Reply-To locked to mailbox@domain.",
        "Client transition tracking (apps/web/lib/resend-transition.ts) stores only non-reversible 64-bit FNV-1a hex digests (owner scope + verification epoch, cap 100 entries) in browser storage—zero domain names, emails, or Resend UUIDs—and scrubs on sign-out or account switch.",
        "Once Resend verifies, hasVerifiedTestEmail() requires lastTestEmailMode === \"custom\" so fallback-tested domains prompt one clean custom-domain check.",
      ]),
    }),
    Object.freeze({
      badge: "5/Day · 60s Cooldown",
      title: "Self-Only Diagnostic Test Email",
      bullets: Object.freeze([
        "POST /api/domains/test-email enforces a strict { domainId, mailboxId } body allowlist—rejecting any client-chosen recipient, sender, or content.",
        "Resolves the signed-in owner's verified primary email server-side via Clerk Backend API (8s timeout), authorizes via 5m domains:testEmail HMAC, and checks all preconditions before stamping the 5/UTC-day or 60s cooldown quota.",
        "Routes through unmodified queued handleSendPost using the internal test: idempotency prefix (blocked for public /api/send callers) and stamps custom vs fallback mode only after Resend 2xx completion.",
      ]),
    }),
  ]);

export interface FailureAndBounceRow {
  readonly signal: string;
  readonly classification: string;
  readonly uncertaintyAndSuppression: string;
  readonly runtimeHandling: string;
}

export const FAILURE_AND_BOUNCE_MATRIX: readonly FailureAndBounceRow[] =
  Object.freeze([
    Object.freeze({
      signal: "HTTP 429 (Provider Rate Limit)",
      classification: "Transient · Retryable",
      uncertaintyAndSuppression: "deliveryUncertain: false · No suppression",
      runtimeHandling:
        "Queued worker schedules 15s..300s 50%–100% equal-jitter backoff honoring Retry-After clamped [5s, 5m] (up to 5 auto attempts). Direct mode returns HTTP 502 with no queue.",
    }),
    Object.freeze({
      signal: "Timeout (15s), Network Error, HTTP 408 / 425 / 5xx, 409 concurrent, Expired 120s Lease",
      classification: "Transient · Retryable (<= 23h)",
      uncertaintyAndSuppression: "deliveryUncertain: true · No suppression",
      runtimeHandling:
        "Retries with the exact frozen Idempotency-Key while elapsed time < 23h; past 23h, marks failed (idempotency_window_expired) and blocks blind manual retry with HTTP 409.",
    }),
    Object.freeze({
      signal: "HTTP 400, 401, 403, 404, 422, or 409 invalid_idempotent_request",
      classification: "Permanent · Non-Retryable",
      uncertaintyAndSuppression: "deliveryUncertain: false · No suppression",
      runtimeHandling:
        "Immediately marks queue item failed with a strictly non-PII safe message (never quoting raw provider diagnostics that could expose BCC recipients).",
    }),
    Object.freeze({
      signal:
        "Webhook email.bounced (Temporary, Transient, Undetermined, MailboxFull, Greylisted, or 4xx-only)",
      classification: "Soft Bounce · Severity Rank 3",
      uncertaintyAndSuppression: "shouldSuppress: false · Never auto-suppressed",
      runtimeHandling:
        "Updates per-recipient delivery badge (can still advance to delivered on newer occurredAt); recipient remains sendable without manual unsuppression.",
    }),
    Object.freeze({
      signal:
        "Webhook email.bounced (Permanent / Hard / 5xx) or email.complained (Single Recipient)",
      classification: "Hard Bounce (Rank 4) / Complaint (Rank 5)",
      uncertaintyAndSuppression: "shouldSuppress: true · Domain-scoped suppression",
      runtimeHandling:
        "Upserts workspace suppressions.by_domain_email (complaints strictly terminal; hard_bounce escalates to complaint). Repeat sends and retries fail closed with HTTP 422 pre-Resend.",
    }),
  ]);

export interface QueueRuntimeCardDoc {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export const QUEUE_RUNTIME_LIMITS: readonly QueueRuntimeCardDoc[] =
  Object.freeze([
    Object.freeze({
      label: "Active Queue & Payload Bounds",
      value: "30 queued · 50 rcpt · 256 KB",
      detail:
        "Caps each mailbox at 30 active items (queued/sending/retrying), 50 total To+Cc+Bcc recipients, 256 KB body, and 10 attachments (5 MB single clamped, 10 MB total, concurrency 2 + magic-byte scan).",
    }),
    Object.freeze({
      label: "Worker Isolation & Lease Fencing",
      value: "1 email/action · 120s lease · 15s HTTP",
      detail:
        "Isolated Node action processes 1 email (~50 MiB peak RAM) with a 120s CAS lockToken lease, 15s AbortController fetch timeout, and a V8 cron safety net dispatching up to 10 due items per sweep.",
    }),
    Object.freeze({
      label: "Webhook Dedupe & Shared-Account Isolation",
      value: "by_svix_id · 64 buffered · 300s/512 KiB",
      detail:
        "Verifies Svix signatures (300s timestamp tolerance, 512 KiB body cap), dedupes via by_svix_id, ignores sibling-app events lacking tags.app=hustlemail, and buffers up to 64 early events for active domains.",
    }),
    Object.freeze({
      label: "BCC Privacy & TOCTOU Re-Checks",
      value: "Zero BCC leaks · Per-attempt checks",
      detail:
        "Undisclosed/BCC addresses and raw SMTP diagnostics never enter messages.recipientDeliveries or deliveryDetails; bcc/bodies wipe on sent or cancelled. Every worker claim re-verifies RBAC, DNS, From, and suppressions.",
    }),
  ]);

export interface HmacTokenSpecRow {
  readonly domainLabel: string;
  readonly ttlAndSkew: string;
  readonly boundPayload: string;
  readonly enforcementPurpose: string;
}

export const HMAC_TOKEN_SPECS: readonly HmacTokenSpecRow[] = Object.freeze([
  Object.freeze({
    domainLabel: "hustlemail:outbound-enqueue:v1",
    ttlAndSkew: "5m TTL · +60s future skew max (0s past grace)",
    boundPayload:
      "(userId, mailboxId, idempotencyKey, fromAddress, payloadHash, draftId, composeKey)",
    enforcementPurpose:
      "Authorizes Convex outbound:enqueue server-to-server after Next.js verifies Clerk managed_outbound entitlement and non-test-mode guard.",
  }),
  Object.freeze({
    domainLabel: "hustlemail:outbound-retry:v1",
    ttlAndSkew: "5m TTL · single-use monotonic counter",
    boundPayload: "(userId, queueId, expectedManualRetryCount)",
    enforcementPurpose:
      "Authorizes POST /api/send/retry -> outbound:retryFailed for original sender only; monotonic manualRetryCount prevents token replay within the 5m window.",
  }),
  Object.freeze({
    domainLabel: "hustlemail:sent-receipt:v1",
    ttlAndSkew: "10m TTL · +60s future skew max (0s past grace)",
    boundPayload:
      "(userId, mailboxId, providerMessageId, to, cc, subject, body hashes, inReplyTo, attachments)",
    enforcementPurpose:
      "Proves a direct-mode POST /api/send dispatch succeeded so mutations:recordSentMessage persists Sent records without allowing forged client inserts.",
  }),
  Object.freeze({
    domainLabel: "hustlemail:pro-feature-gate:v1",
    ttlAndSkew: "5m TTL · +60s future skew max (0s past grace)",
    boundPayload:
      "(userId, mailboxId, action, sha256(targetId)) — e.g. domains:resendSync, domains:testEmail",
    enforcementPurpose:
      "Gates Pro-only server-to-server Convex mutations/actions using a domain-separated WebCrypto subkey derived from SENT_RECEIPT_SECRET || RESEND_API_KEY.",
  }),
]);

export interface RetrySafetyGuardDoc {
  readonly title: string;
  readonly badge: string;
  readonly detail: string;
}

export const RETRY_SAFETY_GUARDS: readonly RetrySafetyGuardDoc[] =
  Object.freeze([
    Object.freeze({
      title: "O(1) Idempotency & Cross-Sender Isolation",
      badge: "by_mailbox_idempotency_key",
      detail:
        "Checks idempotency BEFORE active-queue cap or attachment checks. Rejects cross-sender key reuse BEFORE comparing payloadHash so shared-mailbox peers cannot probe another member's BCC or payload digest.",
    }),
    Object.freeze({
      title: "Byte-Identical Resend Idempotency-Key",
      badge: "hustlemail:<mbx>:<key>",
      detail:
        "Freezes fromAddress, replyToAddress, payloadHash, headers, and tags at enqueue so every automatic or manual retry transmits an identical Resend Idempotency-Key (<= 256 chars).",
    }),
    Object.freeze({
      title: "23-Hour Uncertain Delivery Safety Cap",
      badge: "HTTP 409 · 1h Margin",
      detail:
        "Maintains a 1-hour safety margin inside Resend's 24-hour key retention. When deliveryUncertain is true and elapsed time >= 23h, both worker claims and POST /api/send/retry refuse blind retries.",
    }),
    Object.freeze({
      title: "Sender-Only Manual Retry Bounds",
      badge: "Max 10 · 5s Cooldown",
      detail:
        "Original sender with live member+ RBAC gets up to 10 manual retries (5s cooldown while retrying), preserving idempotencyKey, firstAttemptAt, and deliveryUncertain; foreign/missing IDs return uniform 403.",
    }),
  ]);

/* -------------------------------------------------------------------------- */
/*  Visible FAQ (1:1 Parity with FAQPage JSON-LD)                             */
/* -------------------------------------------------------------------------- */

export const DELIVERABILITY_FAQS: readonly FaqEntry[] = Object.freeze([
  Object.freeze({
    question:
      "Why does HustleMail send from noreply@mail.hustlelaunch.com before Resend verifies my custom domain?",
    answer:
      "HustleMail fails closed against sender spoofing. Once your core MX, SPF, and 2048-bit RSA DKIM DNS records are verified, outbound mail can send immediately via the verified platform fallback sender (HustleMail <noreply@mail.hustlelaunch.com>) with Reply-To locked to your custom mailbox address. Direct bare-address sending from your custom domain unlocks automatically once Resend reports exact status verified.",
  }),
  Object.freeze({
    question:
      "How does HustleMail prevent another tenant from hijacking a domain already registered in a shared Resend account?",
    answer:
      "During custom-domain sync, HustleMail blocks reserved platform domains first and uses bounded pagination (up to 10 pages of 100 domains) when Resend reports a duplicate domain. Before adopting any pre-existing Resend domain record, HustleMail fails closed with dns_ownership_required unless you have already proven live DNS ownership locally via HustleMail's unique per-domain 2048-bit RSA DKIM, MX, and SPF checks, and also enforces an O(1) cross-tenant resendDomainId collision check.",
  }),
  Object.freeze({
    question:
      "Do soft bounces like MailboxFull or temporary 4xx errors auto-suppress a recipient?",
    answer:
      "No. HustleMail's Resend webhook classifier distinguishes soft/transient bounces (Temporary, Transient, Undetermined, MailboxFull, MessageTooLarge, Greylisted, or 4xx-only diagnostics) from permanent hard bounces and spam complaints. Soft bounces never auto-suppress recipients; only single-recipient hard bounces and complaints upsert domain-scoped suppressions that block repeat sends with HTTP 422 before calling Resend.",
  }),
  Object.freeze({
    question:
      "Why does HustleMail block retries after 23 hours when delivery status is uncertain?",
    answer:
      "Resend retains Idempotency-Key deduplication for 24 hours. When a network timeout, 15-second request abort, 5xx response, concurrent 409, or expired 120-second worker lease leaves deliveryUncertain set to true, HustleMail enforces a strict 23-hour safety window (a 1-hour margin inside Resend's 24-hour TTL). Past 23 hours, both automatic worker claims and manual retries fail closed with HTTP 409 so you can check Sent before composing a new message.",
  }),
  Object.freeze({
    question:
      "How do HustleMail's HMAC tokens protect outbound enqueues, manual retries, and Sent receipts?",
    answer:
      "HustleMail derives four isolated WebCrypto HMAC-SHA256 subkeys (outbound-enqueue, outbound-retry, sent-receipt, and pro-feature-gate) with constant-time signature verification and zero past-expiry grace. Enqueue and Pro-gate tokens expire in 5 minutes, direct Sent receipts expire in 10 minutes, and manual retry tokens bind the sender's monotonic manualRetryCount so a retry token cannot be replayed.",
  }),
  Object.freeze({
    question:
      "What is the difference between Free Forever ($0) and Pro ($8/month) for outbound deliverability?",
    answer:
      "Free Forever ($0/month) gives you unlimited domains, mailboxes, routes, and rules using your own Resend, OpenRouter, Convex, and Uploadthing API keys. Pro ($8/month) includes 1 managed domain with unlimited mailboxes plus managed Resend outbound (routed through Resend's shared IP pool with no inbox-placement guarantee), Resend custom-domain sync, self-only test email verification, and managed queued retries. Managed ($80/domain/month) adds white-glove migration and DNS assistance (dedicated IP warming is on the roadmap).",
  }),
]);
