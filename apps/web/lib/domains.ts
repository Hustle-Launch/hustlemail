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

export type DomainStatus =
  | "pending"
  | "verifying"
  | "active"
  | "failed"
  | "suspended";
export type DkimStatus = "generating" | "pending" | "verified" | "failed";
export type DnsVerificationState =
  | "pending"
  | "verifying"
  | "verified"
  | "failed";
export type ResendDomainStatus = "pending" | "verified" | "failed";
export interface ResendDnsRecord {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl?: string;
  priority?: number;
  status?: string;
}
export type EffectiveDomainStatus =
  | "suspended"
  | "verifying"
  | "verified"
  | "failed"
  | "dkim_unverified"
  | "pending";

export const MAX_SCHEDULED_DNS_RETRIES = 12;
export const MAX_SCHEDULED_RESEND_RETRIES = 12;
export const DEFAULT_FALLBACK_SENDER_DOMAIN = "mail.hustlelaunch.com";
export const DEFAULT_FALLBACK_SENDER_EMAIL = `noreply@${DEFAULT_FALLBACK_SENDER_DOMAIN}`;

const RESEND_DOMAIN_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Single client-safe predicate mirroring Convex's Resend custom-domain sending gate:
 * custom-domain `from: mailbox@customdomain.com` sending is enabled ONLY when a valid
 * `resendDomainId` is stored AND `resendStatus === "verified"`.
 */
export function isDomainResendVerified(domain: {
  status?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
}): boolean {
  if (domain.status === "suspended") return false;
  return (
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim()) &&
    domain.resendStatus === "verified"
  );
}

/**
 * Single client-safe reader for custom-domain Resend verification across both full
 * `SafeDomainRecord` (Dashboard/Settings) and member-safe `MemberSafeDomainRecord`
 * (Webmail Compose, where Convex strips `resendDomainId` and attaches server-evaluated
 * `resendVerified: isDomainResendVerified(doc)`).
 * Strictly fail-closed: returns `false` on suspended domains and never treats bare
 * `resendStatus === "verified"` without `resendVerified === true` or a valid `resendDomainId`
 * as verified.
 */
export function isEffectiveResendVerified(domain: {
  status?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendVerified?: boolean | null;
}): boolean {
  if (domain.status === "suspended") return false;
  if (typeof domain.resendVerified === "boolean") {
    return domain.resendVerified;
  }
  return isDomainResendVerified(domain);
}

export interface ComposeSenderMailboxInput {
  name: string;
  role: "owner" | "member" | "readonly";
  domain: {
    _id: string;
    name: string;
    status?: string | null;
    dkimStatus?: string | null;
    dnsVerificationState?: string | null;
    dnsVerifyPreviousState?: string | null;
    dkimSelector?: string | null;
    dkimPublicKey?: string | null;
    resendDomainId?: string | null;
    resendStatus?: string | null;
    resendVerified?: boolean | null;
  };
}

export type ComposeSenderIndicatorState =
  | {
      kind: "loading";
      mailboxAddress: string;
    }
  | {
      kind: "pro_required";
      mailboxAddress: string;
      upgradeHref: "/dashboard/billing";
    }
  | {
      kind: "blocked";
      mailboxAddress: string;
      reason: "suspended" | "generating" | "verifying" | "failed" | "pending";
      label: string;
      detail: string;
    }
  | {
      kind: "custom";
      mailboxAddress: string;
      fromAddress: string;
    }
  | {
      kind: "fallback";
      mailboxAddress: string;
      fromAddress: string;
      replyTo: string;
      reason: "pending" | "failed" | "unsynced";
      detail: string;
      actionHref?: string;
      actionLabel?: string;
    };

/**
 * Canonical Webmail Compose sender indicator state derivation.
 * Strictly delegates to `isDomainSendReady`, `getEffectiveDomainStatus`, and
 * `isEffectiveResendVerified` (zero duplicated verification predicates).
 * Precedence: suspended -> loading -> pro_required -> core DNS blocked -> custom -> fallback.
 */
export function getComposeSenderIndicatorState(params: {
  mailbox: ComposeSenderMailboxInput;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  fallbackSenderEmail?: string;
}): ComposeSenderIndicatorState {
  const { mailbox, hasManagedOutbound, isProLoading } = params;
  const mailboxAddress = `${mailbox.name}@${mailbox.domain.name}`;
  const fallbackSenderEmail =
    params.fallbackSenderEmail?.trim() || DEFAULT_FALLBACK_SENDER_EMAIL;

  // Suspended domains take precedence so we never pitch Pro on a suspended domain
  if (mailbox.domain.status === "suspended") {
    return {
      kind: "blocked",
      mailboxAddress,
      reason: "suspended",
      label: "Domain suspended",
      detail: "Sending is disabled while this domain is suspended.",
    };
  }

  if (isProLoading) {
    return {
      kind: "loading",
      mailboxAddress,
    };
  }

  if (!hasManagedOutbound) {
    return {
      kind: "pro_required",
      mailboxAddress,
      upgradeHref: "/dashboard/billing",
    };
  }

  if (!isDomainSendReady(mailbox.domain)) {
    if (mailbox.domain.dkimStatus === "generating") {
      return {
        kind: "blocked",
        mailboxAddress,
        reason: "generating",
        label: "Generating DKIM",
        detail: "Sending unlocks once DKIM & DNS verify.",
      };
    }
    const effective = getEffectiveDomainStatus(mailbox.domain);
    if (effective === "verifying") {
      return {
        kind: "blocked",
        mailboxAddress,
        reason: "verifying",
        label: "Verifying DNS",
        detail: "Sending unlocks once DNS verification passes.",
      };
    }
    if (effective === "failed") {
      return {
        kind: "blocked",
        mailboxAddress,
        reason: "failed",
        label: "DNS failed",
        detail: "Sending paused until DNS & DKIM verify.",
      };
    }
    return {
      kind: "blocked",
      mailboxAddress,
      reason: "pending",
      label: "DNS pending",
      detail: "Sending paused until MX, SPF & DKIM verify.",
    };
  }

  if (isEffectiveResendVerified(mailbox.domain)) {
    return {
      kind: "custom",
      mailboxAddress,
      fromAddress: mailboxAddress,
    };
  }

  // Treat any non-pending/non-failed resendStatus (including mismatched "verified" without
  // a valid resendDomainId / resendVerified flag) as unsynced.
  const reason: "pending" | "failed" | "unsynced" =
    mailbox.domain.resendStatus === "pending"
      ? "pending"
      : mailbox.domain.resendStatus === "failed"
        ? "failed"
        : "unsynced";
  const detail =
    reason === "pending"
      ? "Resend verification is still pending."
      : reason === "failed"
        ? "Resend verification failed."
        : "Custom domain is not synced with Resend yet.";

  const isOwner = mailbox.role === "owner";
  const actionHref = isOwner
    ? `/dashboard/settings?domainId=${encodeURIComponent(mailbox.domain._id)}#dns-dkim`
    : undefined;
  const actionLabel = isOwner
    ? reason === "pending"
      ? "Finish Resend setup"
      : reason === "failed"
        ? "Fix Resend DNS"
        : "Sync custom domain"
    : undefined;

  return {
    kind: "fallback",
    mailboxAddress,
    fromAddress: fallbackSenderEmail,
    replyTo: mailboxAddress,
    reason,
    detail,
    ...(actionHref ? { actionHref, actionLabel } : {}),
  };
}

export interface ActiveTestEmailRef {
  queueId: string;
  mailboxId: string;
  to: string;
  from: string;
  replyTo: string;
  usingCustomDomain: boolean;
}

export type TestEmailDeliveryState =
  | { kind: "queued"; message: string }
  | { kind: "sending"; message: string }
  | { kind: "retrying"; message: string }
  | { kind: "sent"; message: string }
  | { kind: "submitted"; message: string }
  | { kind: "failed"; message: string };

/**
 * Pure deterministic status resolver for an in-app test email sent via `POST /api/domains/test-email`.
 * Pairs live `outbound:listByMailbox` items with O(1) `outbound:getRetryState` (`reason: "already_sent"`)
 * so fast-completing sends never stall in "Sending…" and cancelled/evicted sends never falsely show "Sent".
 */
export function resolveTestEmailDeliveryState(
  activeSend: ActiveTestEmailRef,
  outboundItems:
    | ReadonlyArray<{ _id: string; status: string; error?: string }>
    | undefined,
  retryState: { allowed: boolean; reason?: string } | null | undefined
): TestEmailDeliveryState {
  const matched = outboundItems?.find((item) => item._id === activeSend.queueId);
  if (matched) {
    if (matched.status === "failed") {
      return {
        kind: "failed",
        message:
          matched.error?.trim() ||
          "Test email could not be delivered. Check your domain settings and try again.",
      };
    }
    if (matched.status === "retrying") {
      return {
        kind: "retrying",
        message:
          "Delivery was temporarily delayed by the email relay. Retrying automatically…",
      };
    }
    return {
      kind: "sending",
      message: `Sending test email to ${activeSend.to}…`,
    };
  }

  if (retryState?.reason === "already_sent") {
    return {
      kind: "sent",
      message: `Test email sent to ${activeSend.to}. Check your inbox (and spam folder if testing a newly verified domain).`,
    };
  }

  if (
    outboundItems !== undefined &&
    retryState !== undefined &&
    (retryState?.reason === "not_retryable" ||
      retryState?.reason === "unauthorized")
  ) {
    return {
      kind: "submitted",
      message: `Test email was submitted for ${activeSend.to}. Open Sent to check its latest status.`,
    };
  }

  return {
    kind: "queued",
    message: `Test email queued for ${activeSend.to}…`,
  };
}

export type TestEmailMode = "custom" | "fallback";
export type FallbackSendingReason = "failed" | "unsynced" | "pending";

export function buildSendTestEmailHref(domainId: string): string {
  return `/dashboard/settings?domainId=${encodeURIComponent(domainId)}#send-test-email`;
}

export function buildDnsSettingsHref(domainId: string): string {
  return `/dashboard/settings?domainId=${encodeURIComponent(domainId)}#dns-dkim`;
}

export function buildDomainMailboxesHref(domainId: string): string {
  return `/dashboard/mailboxes?domainId=${encodeURIComponent(domainId)}`;
}

export function buildDomainSetupHref(domainId: string): string {
  return `/dashboard/domains/new?domainId=${encodeURIComponent(domainId)}`;
}

/**
 * Deploy-skew-safe writable mailbox counter: prefers explicit `writableMailboxCount`
 * (so alias-only domains accurately return 0) and falls back to `mailboxCount` when
 * omitted by older backends or fixtures.
 */
export function resolveWritableMailboxCount(domain: {
  mailboxCount?: number | null;
  writableMailboxCount?: number | null;
}): number {
  if (
    typeof domain.writableMailboxCount === "number" &&
    Number.isFinite(domain.writableMailboxCount)
  ) {
    return Math.max(0, Math.floor(domain.writableMailboxCount));
  }
  if (
    typeof domain.mailboxCount === "number" &&
    Number.isFinite(domain.mailboxCount)
  ) {
    return Math.max(0, Math.floor(domain.mailboxCount));
  }
  return 0;
}

/**
 * Single client-safe predicate identifying a domain currently sending via platform fallback
 * (`noreply@mail.hustlelaunch.com`): non-suspended, core MX/SPF/DKIM verified, and Resend
 * custom-domain sending not yet verified.
 */
export function isDomainOnFallbackSending(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendVerified?: boolean | null;
}): boolean {
  if (domain.status === "suspended") return false;
  return isDomainSendReady(domain) && !isEffectiveResendVerified(domain);
}

/**
 * Classifies why a fallback-sending domain is not yet sending directly from `@customdomain`.
 * Precedence mirrors `getComposeSenderIndicatorState`:
 * `failed` > `unsynced` (no valid `resendDomainId` or non-pending status) > `pending` (valid `resendDomainId` & `resendStatus === "pending"`).
 */
export function getFallbackSendingReason(domain: {
  resendDomainId?: string | null;
  resendStatus?: string | null;
}): FallbackSendingReason {
  if (domain.resendStatus === "failed") {
    return "failed";
  }
  const hasValidResendId =
    typeof domain.resendDomainId === "string" &&
    RESEND_DOMAIN_ID_RE.test(domain.resendDomainId.trim());
  if (hasValidResendId && domain.resendStatus === "pending") {
    return "pending";
  }
  return "unsynced";
}

/**
 * Strictly fail-closed predicate for confirmed test-email completion:
 * - Requires finite `lastTestEmailSentAt > 0` AND `isDomainSendReady(domain)` (never shows
 *   test email complete on a suspended or DNS-broken domain).
 * - When Resend custom-domain sending is verified, requires `lastTestEmailMode === "custom"`
 *   so domains only tested during fallback prompt a fresh custom-domain delivery check.
 * - While on fallback, accepts `"custom"` or `"fallback"` (never bare `undefined`).
 */
export function hasVerifiedTestEmail(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendVerified?: boolean | null;
  lastTestEmailSentAt?: number | null;
  lastTestEmailMode?: TestEmailMode | null;
}): boolean {
  if (domain.status === "suspended") return false;
  if (!isDomainSendReady(domain)) return false;
  if (
    typeof domain.lastTestEmailSentAt !== "number" ||
    !Number.isFinite(domain.lastTestEmailSentAt) ||
    domain.lastTestEmailSentAt <= 0
  ) {
    return false;
  }
  if (isEffectiveResendVerified(domain)) {
    return domain.lastTestEmailMode === "custom";
  }
  return (
    domain.lastTestEmailMode === "custom" ||
    domain.lastTestEmailMode === "fallback"
  );
}

export interface ActivationDomainInput {
  _id: string;
  name: string;
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendRawStatus?: string | null;
  resendVerified?: boolean | null;
  lastTestEmailSentAt?: number | null;
  lastTestEmailMode?: TestEmailMode | null;
  mailboxCount: number;
  writableMailboxCount?: number;
}

export type ActivationCtaEvent =
  | "cta_send_test_email"
  | "cta_resend_sync"
  | "cta_resend_verify"
  | "cta_verify_dns"
  | "cta_create_mailbox";

export interface DashboardReadinessNudgeItem {
  kind: "resend_verification" | "test_email";
  domainId: string;
  domainName: string;
  additionalCount: number;
  tone: "amber" | "red" | "indigo";
  title: string;
  description: string;
  ctaLabel: string;
  ctaAriaLabel: string;
  ctaHref: string;
  ctaEvent: ActivationCtaEvent;
}

export interface DashboardFallbackReadinessNudgesModel {
  resendNudge: DashboardReadinessNudgeItem;
  testEmailNudge: DashboardReadinessNudgeItem | null;
  fallbackDomainCount: number;
}

const FALLBACK_URGENCY_RANK: Record<FallbackSendingReason, number> = {
  failed: 0,
  unsynced: 1,
  pending: 2,
};

/**
 * Pure derivation of `/dashboard` fallback-sending readiness nudges for Pro users.
 * - Suppressed while `isProLoading` is true, for Free users (`!isPro`), for suspended domains,
 *   and once every send-ready domain is Resend-verified.
 * - `resendNudge` targets the most urgent fallback domain (`failed` > `unsynced` > `pending`)
 *   with exactly one clear next action linking to `#dns-dkim`.
 * - `testEmailNudge` (strictly gated on `hasManagedOutbound`) targets the highest-priority
 *   fallback domain with `!hasVerifiedTestEmail(d)` and clears once all fallback domains are tested.
 */
export function deriveDashboardFallbackReadinessNudges(params: {
  domains: readonly ActivationDomainInput[];
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
}): DashboardFallbackReadinessNudgesModel | null {
  const { domains, isPro, hasManagedOutbound, isProLoading } = params;
  if (isProLoading || !isPro) return null;

  const fallbackDomains = domains.filter((d) => isDomainOnFallbackSending(d));
  if (fallbackDomains.length === 0) return null;

  // Deterministic urgency sort (failed > unsynced > pending) preserving newest-first tie-breaker
  const ordered = fallbackDomains
    .map((domain, index) => ({
      domain,
      index,
      reason: getFallbackSendingReason(domain),
    }))
    .sort((a, b) => {
      const rankDiff =
        FALLBACK_URGENCY_RANK[a.reason] - FALLBACK_URGENCY_RANK[b.reason];
      return rankDiff !== 0 ? rankDiff : a.index - b.index;
    });

  const primary = ordered[0];
  const resendDomain = primary.domain;
  const additionalCount = Math.max(0, ordered.length - 1);
  const resendHref = buildDnsSettingsHref(resendDomain._id);

  const resendNudge: DashboardReadinessNudgeItem =
    primary.reason === "failed"
      ? {
          kind: "resend_verification",
          domainId: resendDomain._id,
          domainName: resendDomain.name,
          additionalCount,
          tone: "red",
          title: "Fix Resend custom-domain DNS",
          description: `${resendDomain.name} failed Resend verification and is sending via fallback ${DEFAULT_FALLBACK_SENDER_EMAIL} (with your custom Reply-To).`,
          ctaLabel: "Fix Resend DNS",
          ctaAriaLabel: `Fix Resend DNS for ${resendDomain.name}`,
          ctaHref: resendHref,
          ctaEvent: "cta_resend_verify",
        }
      : primary.reason === "unsynced"
        ? {
            kind: "resend_verification",
            domainId: resendDomain._id,
            domainName: resendDomain.name,
            additionalCount,
            tone: "amber",
            title: "Sync custom domain with Resend",
            description: `${resendDomain.name} is not synced with Resend yet and sends via fallback ${DEFAULT_FALLBACK_SENDER_EMAIL} until verified.`,
            ctaLabel: "Sync with Resend",
            ctaAriaLabel: `Sync ${resendDomain.name} with Resend`,
            ctaHref: resendHref,
            ctaEvent: "cta_resend_sync",
          }
        : {
            kind: "resend_verification",
            domainId: resendDomain._id,
            domainName: resendDomain.name,
            additionalCount,
            tone: "amber",
            title: "Complete Resend verification",
            description: `${resendDomain.name} is sending via fallback ${DEFAULT_FALLBACK_SENDER_EMAIL} while Resend custom-domain DNS verification is pending.`,
            ctaLabel: "Complete Resend verification",
            ctaAriaLabel: `Complete Resend verification for ${resendDomain.name}`,
            ctaHref: resendHref,
            ctaEvent: "cta_resend_verify",
          };

  let testEmailNudge: DashboardReadinessNudgeItem | null = null;
  if (hasManagedOutbound) {
    const untestedFallback = ordered.filter(
      (entry) => !hasVerifiedTestEmail(entry.domain)
    );
    if (untestedFallback.length > 0) {
      const target = untestedFallback[0].domain;
      const untestedAdditional = Math.max(0, untestedFallback.length - 1);
      const writableCount = resolveWritableMailboxCount(target);
      const hasOnlyAliases = target.mailboxCount > 0 && writableCount === 0;

      if (writableCount === 0) {
        testEmailNudge = {
          kind: "test_email",
          domainId: target._id,
          domainName: target.name,
          additionalCount: untestedAdditional,
          tone: "indigo",
          title: "Create a mailbox to test sending",
          description: hasOnlyAliases
            ? `${target.name} only has forwarding aliases. Create a personal or shared mailbox before sending a self-only test email.`
            : `Add a personal or shared mailbox on ${target.name} before sending a live self-only test email.`,
          ctaLabel: "Create a mailbox",
          ctaAriaLabel: `Create a mailbox for ${target.name}`,
          ctaHref: buildDomainMailboxesHref(target._id),
          ctaEvent: "cta_create_mailbox",
        };
      } else {
        testEmailNudge = {
          kind: "test_email",
          domainId: target._id,
          domainName: target.name,
          additionalCount: untestedAdditional,
          tone: "indigo",
          title: "Confirm live outbound delivery",
          description: `Send one test email for ${target.name} to your signed-in account email to verify outbound delivery (uses fallback ${DEFAULT_FALLBACK_SENDER_EMAIL} until Resend verifies).`,
          ctaLabel: "Send test email",
          ctaAriaLabel: `Send test email for ${target.name}`,
          ctaHref: buildSendTestEmailHref(target._id),
          ctaEvent: "cta_send_test_email",
        };
      }
    }
  }

  return {
    resendNudge,
    testEmailNudge,
    fallbackDomainCount: ordered.length,
  };
}

export interface DashboardOnboardingStep {
  id: "add_domain" | "create_mailbox" | "verify_dns" | "send_test_email";
  title: string;
  description: string;
  completed: boolean;
  ctaLabel?: string;
  ctaAriaLabel?: string;
  ctaHref?: string;
  ctaEvent?: ActivationCtaEvent;
  ctaStyle?: "primary" | "outline";
}

export interface DashboardOnboardingChecklistModel {
  focusDomainId: string;
  focusDomainName: string;
  totalDomainCount: number;
  completedCount: number;
  totalCount: number;
  steps: DashboardOnboardingStep[];
}

/**
 * Pure derivation of the `/dashboard` onboarding checklist.
 * - Returns `null` while `isProLoading` (zero Free/Pro hydration flash), when no non-suspended
 *   domains exist, or once all non-suspended domains have completed setup.
 * - Strictly aligns with `hasManagedOutbound`: Free users complete cleanly at 3/3 (never stuck
 *   at an uncompletable 3/4), while Pro users with `managed_outbound` get Step 4 ("Send a test
 *   email" -> `/dashboard/settings?domainId=...#send-test-email`) unlocked once DNS verifies.
 * - Prioritizes incomplete non-suspended domains closest to completion and coordinates visual
 *   weight when the fallback test-email nudge is already displayed for the same focus domain.
 */
export function deriveDashboardOnboardingChecklist(params: {
  domains: readonly ActivationDomainInput[];
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
}): DashboardOnboardingChecklistModel | null {
  const { domains, isPro, hasManagedOutbound, isProLoading } = params;
  if (isProLoading) return null;

  const activeDomains = domains.filter((d) => d.status !== "suspended");
  if (activeDomains.length === 0) return null;

  const includeTestEmailStep = hasManagedOutbound;

  const evaluateDomain = (domain: ActivationDomainInput) => {
    const writableCount = resolveWritableMailboxCount(domain);
    const hasMailbox = writableCount > 0;
    const dnsVerified = isDomainSendReady(domain);
    const testEmailDone = includeTestEmailStep
      ? hasVerifiedTestEmail(domain)
      : true;
    const complete = hasMailbox && dnsVerified && testEmailDone;

    // Priority tier (lower is higher priority): closest-to-finish domains surface first
    let tier = 4;
    if (dnsVerified && hasMailbox && !testEmailDone) {
      tier = 0;
    } else if (dnsVerified && !hasMailbox) {
      tier = 1;
    } else if (!dnsVerified && hasMailbox) {
      tier = 2;
    } else if (!dnsVerified && !hasMailbox) {
      tier = 3;
    }

    return {
      domain,
      writableCount,
      hasMailbox,
      dnsVerified,
      testEmailDone,
      complete,
      tier,
    };
  };

  const incomplete = activeDomains
    .map((domain, index) => ({ ...evaluateDomain(domain), index }))
    .filter((entry) => !entry.complete)
    .sort((a, b) =>
      a.tier !== b.tier ? a.tier - b.tier : a.index - b.index
    );

  if (incomplete.length === 0) return null;

  const focus = incomplete[0];
  const domain = focus.domain;
  const effectiveStatus = getEffectiveDomainStatus(domain);
  const hasOnlyAliases = domain.mailboxCount > 0 && focus.writableCount === 0;

  // Coordinate visual weight: demote Checklist CTA to outline when Nudge Card 2 already renders
  // the same primary action for the same focus domain.
  const nudges = deriveDashboardFallbackReadinessNudges({
    domains,
    isPro,
    hasManagedOutbound,
    isProLoading,
  });
  const testNudgeTargetsFocus =
    nudges?.testEmailNudge?.kind === "test_email" &&
    nudges.testEmailNudge.domainId === domain._id &&
    nudges.testEmailNudge.ctaEvent === "cta_send_test_email";
  const createMailboxNudgeTargetsFocus =
    nudges?.testEmailNudge?.kind === "test_email" &&
    nudges.testEmailNudge.domainId === domain._id &&
    nudges.testEmailNudge.ctaEvent === "cta_create_mailbox";

  const dnsNeedsSettingsFix =
    effectiveStatus === "failed" ||
    effectiveStatus === "dkim_unverified" ||
    domain.status === "active";

  const steps: DashboardOnboardingStep[] = [
    {
      id: "add_domain",
      title: "Add custom domain",
      description: `${domain.name} is connected to your workspace.`,
      completed: true,
    },
    {
      id: "create_mailbox",
      title: "Create a mailbox",
      description: focus.hasMailbox
        ? `${focus.writableCount} send-capable mailbox${focus.writableCount === 1 ? "" : "es"} ready.`
        : hasOnlyAliases
          ? "Create a personal or shared mailbox (aliases cannot send)."
          : `Create a personal or shared mailbox on ${domain.name}.`,
      completed: focus.hasMailbox,
      ...(!focus.hasMailbox
        ? {
            ctaLabel: "Create mailbox",
            ctaAriaLabel: `Create a mailbox for ${domain.name}`,
            ctaHref: buildDomainMailboxesHref(domain._id),
            ctaEvent: "cta_create_mailbox" as const,
            ctaStyle: createMailboxNudgeTargetsFocus
              ? ("outline" as const)
              : ("primary" as const),
          }
        : {}),
    },
    {
      id: "verify_dns",
      title: "Verify DNS & DKIM",
      description: focus.dnsVerified
        ? "MX, SPF, and 2048-bit DKIM records verified."
        : effectiveStatus === "verifying"
          ? "Live MX, SPF, and DKIM check in progress."
          : "Publish MX, SPF, and 2048-bit DKIM records to unlock sending.",
      completed: focus.dnsVerified,
      ...(!focus.dnsVerified
        ? {
            ctaLabel: dnsNeedsSettingsFix ? "Fix DNS & DKIM" : "Verify DNS",
            ctaAriaLabel: dnsNeedsSettingsFix
              ? `Fix DNS and DKIM records for ${domain.name}`
              : `Verify DNS records for ${domain.name}`,
            ctaHref: dnsNeedsSettingsFix
              ? buildDnsSettingsHref(domain._id)
              : buildDomainSetupHref(domain._id),
            ctaEvent: "cta_verify_dns" as const,
            ctaStyle: focus.hasMailbox
              ? ("primary" as const)
              : ("outline" as const),
          }
        : {}),
    },
  ];

  if (includeTestEmailStep) {
    const resendVerified = isEffectiveResendVerified(domain);
    const hasPriorFallbackTest =
      typeof domain.lastTestEmailSentAt === "number" &&
      domain.lastTestEmailSentAt > 0 &&
      domain.lastTestEmailMode === "fallback";
    const testUnlocked = focus.dnsVerified && focus.hasMailbox;

    steps.push({
      id: "send_test_email",
      title: "Send a test email",
      description: focus.testEmailDone
        ? resendVerified
          ? `Verified direct @${domain.name} delivery.`
          : "Fallback test delivery verified."
        : !focus.dnsVerified
          ? "Unlocks after MX, SPF, and DKIM verify."
          : !focus.hasMailbox
            ? "Create a personal or shared mailbox first."
            : resendVerified && hasPriorFallbackTest
              ? `Resend is verified — send a test email to confirm direct @${domain.name} delivery.`
              : `Send one test email from ${domain.name} to your signed-in account email.`,
      completed: focus.testEmailDone,
      ...(testUnlocked && !focus.testEmailDone
        ? {
            ctaLabel: "Send test email",
            ctaAriaLabel: `Send test email for ${domain.name}`,
            ctaHref: buildSendTestEmailHref(domain._id),
            ctaEvent: "cta_send_test_email" as const,
            ctaStyle: testNudgeTargetsFocus
              ? ("outline" as const)
              : ("primary" as const),
          }
        : {}),
    });
  }

  const completedCount = steps.filter((s) => s.completed).length;

  return {
    focusDomainId: domain._id,
    focusDomainName: domain.name,
    totalDomainCount: activeDomains.length,
    completedCount,
    totalCount: steps.length,
    steps,
  };
}

/**
 * Gates automatic advancement from Setup Wizard Step 4 ("Verify") to Step 5 ("Complete"):
 * requires core DNS/DKIM (`isDomainSendReady`) AND, when synced with Resend, Resend
 * verification (`isDomainResendVerified`) so pending/failed Resend records are never hidden.
 */
export function shouldAutoAdvanceVerifiedStep(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
}): boolean {
  if (!isDomainSendReady(domain)) return false;
  if (typeof domain.resendDomainId === "string" && domain.resendDomainId.trim()) {
    return isDomainResendVerified(domain);
  }
  return true;
}

export function getResendStatusMeta(
  status: string | undefined,
  rawStatus?: string | undefined
): { label: string; tone: "emerald" | "amber" | "red" | "zinc" } {
  if (status === "verified") {
    return { label: "Resend Verified", tone: "emerald" };
  }
  if (status === "pending") {
    if (rawStatus === "temporary_failure") {
      return { label: "Resend Temporary Failure", tone: "amber" };
    }
    if (rawStatus === "partially_verified") {
      return { label: "Resend Partially Verified", tone: "amber" };
    }
    return { label: "Resend Pending", tone: "amber" };
  }
  if (status === "failed") {
    if (rawStatus === "not_found") {
      return { label: "Resend Disconnected", tone: "red" };
    }
    return { label: "Resend Failed", tone: "red" };
  }
  return { label: "Not Synced", tone: "zinc" };
}

/**
 * Human-readable category label for an exact DNS record returned by Resend
 * (disambiguating Return-Path MX/SPF under `send`, Resend DKIM, Inbound Receiving, etc.).
 */
export function formatResendRecordLabel(
  record: Pick<ResendDnsRecord, "record" | "type" | "name">
): string {
  const cat = (record.record || "").trim().toUpperCase();
  const type = (record.type || "").trim().toUpperCase();
  if (cat === "DKIM") return "Resend DKIM";
  if (cat === "SPF" && type === "MX") return "Return-Path (MX)";
  if (cat === "SPF" && type === "TXT") return "Return-Path (SPF)";
  if (cat === "SPF") return `Return-Path (${type || "SPF"})`;
  if (cat === "RECEIVING") return `Inbound Receiving (${type || "MX"})`;
  if (cat === "TRACKING") return `Tracking (${type || "CNAME"})`;
  if (cat === "DMARC") return "DMARC";
  return cat ? `${record.record} (${type || "DNS"})` : type || "DNS Record";
}

/**
 * Single client-safe predicate mirroring Convex's server-side outbound gate:
 * a domain can send email ONLY when `status === "active"`, `dkimStatus === "verified"`,
 * `dnsVerificationState === "verified"` (or an active healthy re-check where
 * `dnsVerifyPreviousState === "verified"`), and a non-placeholder DKIM selector/public key exist.
 */
export function isDomainSendReady(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
}): boolean {
  const selector =
    typeof domain.dkimSelector === "string" ? domain.dkimSelector.trim() : "";
  const pub =
    typeof domain.dkimPublicKey === "string" ? domain.dkimPublicKey.trim() : "";
  const dnsVerifiedOrHealthyRecheck =
    domain.dnsVerificationState === "verified" ||
    (domain.dnsVerificationState === "verifying" &&
      domain.dnsVerifyPreviousState === "verified");
  return (
    domain.status === "active" &&
    domain.dkimStatus === "verified" &&
    dnsVerifiedOrHealthyRecheck &&
    selector.length > 0 &&
    pub.length >= 300 &&
    pub !== "pending"
  );
}

/**
 * Canonical cross-page domain status derivation shared by Dashboard, Security,
 * Domain Settings, Domain Selector, and Webmail Compose so badges, dropdown labels,
 * and action banners never contradict each other.
 */
export function getEffectiveDomainStatus(domain: {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
}): EffectiveDomainStatus {
  if (domain.status === "suspended") return "suspended";
  if (domain.dnsVerificationState === "verifying") return "verifying";
  if (isDomainSendReady(domain)) return "verified";
  if (
    domain.status === "failed" ||
    domain.dnsVerificationState === "failed" ||
    domain.dkimStatus === "failed"
  ) {
    return "failed";
  }
  if (domain.status === "active") return "dkim_unverified";
  return "pending";
}

/**
 * Splits a DNS TXT record value into <=255-byte chunks (RFC 1035 §3.3.14) for DNS
 * providers like Route 53 or BIND zone files that require explicit quoted strings.
 */
export function splitDnsTxtChunks(
  value: string,
  maxChunkLen: number = 255
): string[] {
  const safeMax = Math.max(1, Math.min(255, Math.floor(maxChunkLen)));
  if (!value) return [];
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += safeMax) {
    chunks.push(value.slice(i, i + safeMax));
  }
  return chunks;
}

export function formatZoneFileTxtValue(
  value: string,
  maxChunkLen: number = 255
): string {
  return splitDnsTxtChunks(value, maxChunkLen)
    .map((chunk) => `"${chunk.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(" ");
}

/**
 * Formats the full canonical lowercase FQDN hint for a DNS record row, safely handling `@`/empty
 * hosts, trailing dots, and already-qualified FQDNs. Keep in 100% parity with
 * `convex/lib/dkim_shared.ts#formatFullDnsHost`.
 *
 * Pass `{ apexRelative: true }` ONLY for Resend `records[].name` values, where Resend returns
 * subdomain labels relative to the parent zone (e.g. `send.mail` under `mail.acme.com`).
 */
export function formatFullDnsHost(
  host: string,
  domainName: string,
  options?: { apexRelative?: boolean }
): string {
  const cleanDomain = domainName.trim().replace(/\.+$/, "").toLowerCase();
  const cleanHost = host.trim().replace(/\.+$/, "").toLowerCase();
  if (!cleanHost || cleanHost === "@") return cleanDomain;
  if (cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`)) {
    return cleanHost;
  }

  if (options?.apexRelative) {
    const domainLabels = cleanDomain.split(".");
    if (domainLabels.length >= 3) {
      for (let prefixLen = domainLabels.length - 2; prefixLen >= 1; prefixLen--) {
        const prefix = domainLabels.slice(0, prefixLen).join(".");
        const parentZone = domainLabels.slice(prefixLen).join(".");
        if (cleanHost.endsWith(`.${prefix}`)) {
          return `${cleanHost}.${parentZone}`;
        }
      }
    }
  }

  return `${cleanHost}.${cleanDomain}`;
}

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

/**
 * Returns a quantized inclusive UTC "YYYY-MM-DD" day string `(windowDays - 1)` days prior
 * to `nowMs` (default 30 UTC days, clamped to [1, 90] to match the 90-day `activityLog` TTL).
 */
export function getActivationSinceDayUtc(
  windowDays: number = 30,
  nowMs: number = Date.now()
): string {
  const safeNow = Number.isFinite(nowMs) ? nowMs : Date.now();
  const clampedDays =
    typeof windowDays === "number" && Number.isFinite(windowDays)
      ? Math.max(1, Math.min(90, Math.floor(windowDays)))
      : 30;
  const startMs = safeNow - (clampedDays - 1) * 86_400_000;
  const d = new Date(startMs);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  )
    .toISOString()
    .slice(0, 10);
}

export interface AccountActivationFunnelDomainInput {
  status?: string | null;
  dkimStatus?: string | null;
  dnsVerificationState?: string | null;
  dnsVerifyPreviousState?: string | null;
  dkimSelector?: string | null;
  dkimPublicKey?: string | null;
  resendDomainId?: string | null;
  resendStatus?: string | null;
  resendVerified?: boolean | null;
  lastTestEmailSentAt?: number | null;
  lastTestEmailMode?: TestEmailMode | null;
}

export interface AccountActivationFunnelSummary {
  totalDomains: number;
  activeDomains: number;
  suspendedDomains: number;
  domainVerified: number;
  resendVerified: number;
  customTestEmailSent: number;
  fallbackTestEmailSent: number;
  anyTestEmailSent: number;
}

/**
 * Pure owner-scoped account activation funnel derivation over already-subscribed `domains:listBasic`.
 * Guarantees `totalDomains === activeDomains + suspendedDomains` and strict monotonicity:
 * `totalDomains >= activeDomains >= domainVerified >= resendVerified >= customTestEmailSent`.
 */
export function computeAccountActivationFunnel(
  domains: readonly AccountActivationFunnelDomainInput[]
): AccountActivationFunnelSummary {
  let activeDomains = 0;
  let suspendedDomains = 0;
  let domainVerified = 0;
  let resendVerified = 0;
  let customTestEmailSent = 0;
  let fallbackTestEmailSent = 0;
  let anyTestEmailSent = 0;

  for (const domain of domains) {
    if (domain.status === "suspended") {
      suspendedDomains += 1;
      continue;
    }
    activeDomains += 1;

    const sendReady = isDomainSendReady(domain);
    if (!sendReady) continue;
    domainVerified += 1;

    const isResendOk = isEffectiveResendVerified(domain);
    if (isResendOk) {
      resendVerified += 1;
    }

    const hasValidStamp =
      typeof domain.lastTestEmailSentAt === "number" &&
      Number.isFinite(domain.lastTestEmailSentAt) &&
      domain.lastTestEmailSentAt > 0;

    if (hasValidStamp && domain.lastTestEmailMode === "custom") {
      anyTestEmailSent += 1;
      if (isResendOk) {
        customTestEmailSent += 1;
      }
    } else if (hasValidStamp && domain.lastTestEmailMode === "fallback") {
      anyTestEmailSent += 1;
      fallbackTestEmailSent += 1;
    }
  }

  return {
    totalDomains: domains.length,
    activeDomains,
    suspendedDomains,
    domainVerified,
    resendVerified,
    customTestEmailSent,
    fallbackTestEmailSent,
    anyTestEmailSent,
  };
}

export function getDomainStatusMeta(status: string): {
  label: string;
  tone: "emerald" | "amber" | "indigo" | "red";
} {
  switch (status) {
    case "active":
      return { label: "Verified", tone: "emerald" };
    case "verified":
      return { label: "Verified", tone: "emerald" };
    case "verifying":
      return { label: "Verifying DNS", tone: "indigo" };
    case "pending":
      return { label: "Pending DNS", tone: "amber" };
    case "dkim_unverified":
      return { label: "DKIM unverified", tone: "amber" };
    case "failed":
      return { label: "Verification Failed", tone: "red" };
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
    return "This domain is suspended and cannot be modified or verified right now.";
  }
  if (/DKIM signing key is still generating/i.test(raw)) {
    return "Your 2048-bit RSA DKIM key is still generating. Wait a few seconds and try again.";
  }
  if (/DKIM signing key is not provisioned yet/i.test(raw)) {
    return "DKIM key provisioning is incomplete. Click Retry Key Generation first.";
  }
  if (/DKIM key is already provisioned/i.test(raw)) {
    return "This domain already has an active DKIM key. Use Rotate DKIM Key to replace it.";
  }
  if (/DKIM key generation is already in progress/i.test(raw)) {
    return "DKIM key generation is already running. Please wait a moment.";
  }
  if (/Please wait a moment before retrying DKIM key generation/i.test(raw)) {
    return "Please wait 30 seconds before retrying DKIM key generation.";
  }
  if (/DKIM key generation could not complete/i.test(raw)) {
    return "DKIM key generation could not complete right now. Please try again shortly.";
  }
  if (/DNS verification is already in progress/i.test(raw)) {
    return "A live DNS check is already in progress for this domain.";
  }
  if (/Please wait a few seconds before re-checking DNS/i.test(raw)) {
    return "Please wait 10 seconds between manual DNS checks.";
  }
  if (/Domain must be active and DKIM-verified before rotating/i.test(raw)) {
    return "Verify your domain and current DKIM record before starting a key rotation.";
  }
  if (/A DKIM key rotation is already in progress/i.test(raw)) {
    return "A DKIM key rotation is already staged. Verify & activate it or cancel it first.";
  }
  if (/Please wait a moment before starting another DKIM key rotation/i.test(raw)) {
    return "Please wait 30 seconds before staging another DKIM key rotation.";
  }
  if (/No staged DKIM key rotation found/i.test(raw)) {
    return "No staged DKIM key rotation was found for this domain.";
  }
  if (/Staged DKIM key rotation changed or was cancelled/i.test(raw)) {
    return "This DKIM key rotation changed or was cancelled. Refresh and try again.";
  }
  if (/Staged DKIM key row not found or no longer staging/i.test(raw)) {
    return "This staged DKIM rotation key is no longer active. Refresh and start a new rotation if needed.";
  }
  if (/Domain DKIM DNS record must be verified before sending/i.test(raw)) {
    return "Verify your domain's DKIM DNS record in Domain Settings before sending email.";
  }
  if (/Domain DKIM DNS record must be verified before uploading attachments/i.test(raw)) {
    return "Verify your domain's DKIM DNS record in Domain Settings before uploading attachments.";
  }
  if (/reserved platform domain cannot be synced/i.test(raw)) {
    return "This reserved platform domain cannot be synced as a custom sending domain.";
  }
  if (/Resend sync or verification is already in progress/i.test(raw)) {
    return "A Resend sync or verification is already in progress for this domain.";
  }
  if (/before syncing (?:this|another) domain with Resend/i.test(raw)) {
    return "Please wait 10 seconds before syncing with Resend again.";
  }
  if (/Daily Resend domain sync limit reached/i.test(raw)) {
    return "Daily Resend domain sync limit reached. Please try again tomorrow.";
  }
  if (/Resend domain is already linked to another HustleMail domain/i.test(raw)) {
    return "This Resend domain is already linked to another HustleMail domain.";
  }
  if (/\[dns_ownership_required\]|Verify your HustleMail MX, SPF, and 2048-bit DKIM/i.test(raw)) {
    return "This domain already exists in Resend. Verify your HustleMail MX, SPF, and 2048-bit DKIM records first to prove ownership before syncing.";
  }
  if (/\[registered_elsewhere\]|already registered in another Resend account/i.test(raw)) {
    return "This domain is already registered in another Resend account. Remove it there or verify ownership before syncing.";
  }
  if (/\[lookup_limit_exceeded\]|within the bounded lookup limit/i.test(raw)) {
    return "Could not locate this domain in Resend within the lookup limit. Contact support to link it.";
  }
  if (/\[restricted_api_key\]|lacks domain management permission/i.test(raw)) {
    return "Resend domain management is unavailable with the current API key configuration.";
  }
  if (/\[missing_api_key\]|Resend API key is not configured/i.test(raw)) {
    return "Resend custom-domain sync is not configured in this environment.";
  }
  if (/\[rate_limited\]|Resend rate limit reached/i.test(raw)) {
    return "Resend rate limit reached temporarily. Please wait a moment and try again.";
  }
  if (/Domain must be verified in Resend before/i.test(raw)) {
    return "Verify your custom domain in Resend before sending directly from it.";
  }
  if (/Daily test email limit reached/i.test(raw)) {
    return "Daily test email limit reached (5 per day). Please try again tomorrow.";
  }
  if (/Please wait before sending another test email/i.test(raw)) {
    return "Please wait a minute before sending another test email.";
  }
  if (/Account email mismatch/i.test(raw)) {
    return "Your account email recently changed. Refresh the page and try again.";
  }
  if (/Domain must be active and DKIM-verified before sending a test email/i.test(raw)) {
    return "Verify your domain DNS records (MX, SPF, and 2048-bit DKIM) before sending a test email.";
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
  if (/At least one message is required/i.test(raw)) {
    return "Select at least one message first.";
  }
  if (/Batch size exceeds maximum of 10 messages for permanent deletion/i.test(raw)) {
    return "Permanent deletion supports at most 10 messages per batch.";
  }
  if (/Batch size exceeds maximum/i.test(raw)) {
    return "Bulk actions support at most 15 messages per batch.";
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
  if (/Alias mailboxes cannot save drafts/i.test(raw)) {
    return "Forwarding alias mailboxes cannot save drafts.";
  }
  if (/Draft body exceeds 256 KB limit/i.test(raw)) {
    return "Draft body exceeds the 256 KB limit.";
  }
  if (/Draft limit reached/i.test(raw)) {
    return "You have reached the maximum of 20 drafts for this mailbox. Discard or send an existing draft first.";
  }
  if (/Too many draft attachments/i.test(raw)) {
    return "Too many draft attachments in this mailbox. Remove unused draft attachments first.";
  }
  if (/Unauthorized: Draft not found or access denied/i.test(raw)) {
    return "This draft could not be found or is no longer available.";
  }
  if (/Unauthorized: Attachment belongs to another draft|Unauthorized: Attachment is already attached or queued|Unauthorized: Invalid attachment reference for draft/i.test(raw)) {
    return "One or more attachments are no longer valid for this draft. Please re-attach them.";
  }
  if (/Outbound queue is full/i.test(raw)) {
    return "Outbound send queue is full for this mailbox. Wait for queued messages to finish sending.";
  }
  if (/Conflict: Idempotency key already used/i.test(raw)) {
    return "This send key was already used for a different message. Please try sending again.";
  }
  if (/Outbound message was already delivered/i.test(raw)) {
    return "This message was already delivered and cannot be retried.";
  }
  if (/Outbound message is not in a retryable state/i.test(raw)) {
    return "This message is no longer in a retryable state.";
  }
  if (/Maximum manual retry limit/i.test(raw)) {
    return "Maximum manual retry attempts reached for this message.";
  }
  if (/Delivery status is uncertain after 24 hours/i.test(raw)) {
    return "Delivery status is uncertain after 24 hours. Check Sent or confirm with the recipient before sending a new message.";
  }
  if (/Please wait a few seconds before retrying again/i.test(raw)) {
    return "Please wait a few seconds before retrying again.";
  }
  if (/Only failed outbound messages can be dismissed/i.test(raw)) {
    return "Only failed outbound messages can be dismissed.";
  }
  if (/Unauthorized: Outbound message not found or access denied/i.test(raw)) {
    return "This outbound message could not be found or you do not have permission to manage it.";
  }
  if (/Cannot retry because one or more recipients are now suppressed/i.test(raw)) {
    return "Cannot retry because one or more recipients are now suppressed for this domain.";
  }
  if (/Label name already exists/i.test(raw)) {
    return "A label with that name already exists in this mailbox.";
  }
  if (/Label limit reached/i.test(raw)) {
    return "You have reached the maximum of 50 custom labels for this mailbox.";
  }
  if (/Message label limit reached/i.test(raw)) {
    return "This message has reached the maximum of 20 labels.";
  }
  if (/Invalid label name/i.test(raw)) {
    return "Enter a valid label name (1-40 characters without control characters).";
  }
  if (/Invalid label color/i.test(raw)) {
    return "Select a valid label color.";
  }
  if (/Alias mailboxes cannot manage labels/i.test(raw)) {
    return "Forwarding aliases cannot manage custom labels.";
  }
  if (/Unauthorized: Label not found or access denied/i.test(raw)) {
    return "Label not found or you do not have access.";
  }
  if (/Rule limit reached/i.test(raw)) {
    return "You have reached the maximum of 25 inbox rules for this mailbox.";
  }
  if (/Rule requires at least one condition/i.test(raw)) {
    return "Add at least one match condition to this inbox rule.";
  }
  if (/Rule requires at least one action/i.test(raw)) {
    return "Choose at least one action for this inbox rule.";
  }
  if (/Invalid rule name|Invalid rule match mode|Rule condition exceeds|Invalid from condition|Invalid to condition|Invalid subject condition|Invalid rule order|Duplicate rule identifier/i.test(raw)) {
    return "Please check your inbox rule name, conditions, and actions.";
  }
  if (/Alias mailboxes cannot manage inbox rules/i.test(raw)) {
    return "Forwarding aliases cannot manage inbox rules.";
  }
  if (/Unauthorized: Rule not found or access denied/i.test(raw)) {
    return "Inbox rule not found or you do not have access.";
  }
  if (/Pro authorization|Pro feature verification|Use the Pro custom labels API/i.test(raw)) {
    return "HustleMail Pro is required for custom labels and inbox rules.";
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
