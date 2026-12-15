/**
 * Injectable handler for `POST /api/domains/test-email`.
 * Sends ONE diagnostic test email strictly to the signed-in user's own verified primary
 * account email address, through the existing unmodified `handleSendPost` queued send path.
 *
 * Strict check order (all preconditions enforced BEFORE claiming rate-limit quota):
 *   1. Clerk auth (401)
 *   2. Feature entitlement `managed_outbound` (403 + `/dashboard/billing` upgradeUrl)
 *   3. JSON parse + strict body key allowlist (`domainId`, `mailboxId` only) + ID regex (400)
 *   4. Billing test-mode live-relay guard (503 unless `ALLOW_TEST_BILLING_SEND === "true"`)
 *   5. Config & secrets check (`RESEND_API_KEY`, `resolveSentReceiptSecret`, `resolveProGateSecret`,
 *      `NEXT_PUBLIC_CONVEX_URL`) (503)
 *   6. Clerk Convex JWT (`getToken({ template: "convex" })`) (401)
 *   7. Server-only Clerk Backend API primary verified email lookup (`await clerkClient()`, 8s timeout;
 *      strictly primary + verified + RFC-valid -> 422 if missing/unverified, 503 on lookup error)
 *   8. Mint 5-min HMAC `proGateToken` (`domains:testEmail`) & atomically claim via Convex
 *      `domains:claimTestEmail` (ownership, mailbox-on-domain, non-alias, send-ready, suppression,
 *      queue cap, 5/UTC-day cap, 60s cooldown -> 403/400/409/422/429 with `Retry-After`)
 *   9. Invoke unmodified `handleSendPost` in-process (`deliveryMode: "queued"`, server-minted
 *      `idempotencyKey`, `to: [selfEmail]`, fixed subject, XSS-escaped minimal shared-mailbox-safe body)
 *      with an observational `resolveAuthorizedMailbox` wrapper capturing the exact `{ address, resendVerified }`
 *      used by `handleSendPost`.
 *  10. Return explicit allowlisted `202` DTO (never exposes tokens or `deliveryReceipt`).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";
import {
  domainsClaimTestEmailRef,
  queriesGetWritableMailboxForSendRef,
  type ClaimDomainTestEmailResponse,
  type WritableMailboxForSendResult,
} from "@/lib/convex-api";
import {
  DEFAULT_FALLBACK_SENDER_DOMAIN,
  validateEmailAddress,
} from "@/lib/domains";
import { escapeHtml } from "@/lib/mail";
import {
  buildDomainTestEmailTargetId,
  resolveProGateSecret,
  signProGateToken,
} from "@/lib/pro-gate";
import { resolveSentReceiptSecret } from "@/lib/sent-receipt";
import {
  handleSendPost,
  type SendAuthContext,
  type SendHandlerDeps,
} from "@/lib/api/send";

const CONVEX_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_BODY_KEYS = new Set(["domainId", "mailboxId"]);
const CONTROL_CHAR_STRIP_RE = /[\u0000-\u001f\u007f]+/g;
const CLERK_USER_LOOKUP_TIMEOUT_MS = 8_000;

export const DOMAINS_TEST_EMAIL_PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie, Authorization",
};

export interface ClerkEmailAddressLike {
  id?: string | null;
  emailAddress?: string | null;
  verification?: { status?: string | null } | null;
}

export interface ClerkUserLike {
  primaryEmailAddressId?: string | null;
  primaryEmailAddress?: ClerkEmailAddressLike | null;
  emailAddresses?: readonly ClerkEmailAddressLike[] | null;
}

export type VerifiedPrimaryEmailLookupResult =
  | { ok: true; email: string }
  | { ok: false; reason: "missing_or_unverified" | "lookup_failed" };

export interface DomainsTestEmailHandlerDeps {
  getAuth?: () => Promise<SendAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
  generateIdempotencyKey?: () => string;
  getVerifiedUserEmail?: (
    userId: string
  ) => Promise<VerifiedPrimaryEmailLookupResult>;
  claimTestEmail?: (args: {
    domainId: string;
    mailboxId: string;
    recipientEmail: string;
    proGateToken: string;
    token: string;
  }) => Promise<ClaimDomainTestEmailResponse>;
  /**
   * Optional override for `handleSendPost` (tests can omit to run real unmodified `handleSendPost`
   * end-to-end with `sendDeps`).
   */
  invokeSend?: (
    request: NextRequest,
    deps: SendHandlerDeps
  ) => Promise<NextResponse>;
  /**
   * Optional overrides forwarded into `handleSendPost` (e.g., `resolveAuthorizedMailbox`,
   * `enqueueOutbound`) for end-to-end tests through the real `handleSendPost`.
   */
  sendDeps?: Pick<
    SendHandlerDeps,
    "resolveAuthorizedMailbox" | "enqueueOutbound"
  >;
}

function isClerkTestMode(env: Record<string, string | undefined>): boolean {
  const pk = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").trim();
  const sk = (env.CLERK_SECRET_KEY ?? "").trim();
  return pk.startsWith("pk_test_") || sk.startsWith("sk_test_");
}

function resolveFallbackSenderAddress(
  env: Record<string, string | undefined>
): string {
  const senderDomain = (
    env.HUSTLEMAIL_DOMAIN?.trim() ||
    env.hustlemail_DOMAIN?.trim() ||
    DEFAULT_FALLBACK_SENDER_DOMAIN
  ).toLowerCase();
  return `HustleMail <noreply@${senderDomain}>`;
}

/**
 * Strictly extracts the signed-in Clerk user's verified primary email address.
 * Never falls back to `emailAddresses[0]`, secondary addresses, or unverified emails.
 */
export function extractVerifiedPrimaryEmailFromClerkUser(
  user: ClerkUserLike | null | undefined
): string | null {
  if (!user || typeof user !== "object") return null;

  const primaryId =
    typeof user.primaryEmailAddressId === "string"
      ? user.primaryEmailAddressId.trim()
      : "";
  if (!primaryId) return null;

  let primary: ClerkEmailAddressLike | null = null;
  if (Array.isArray(user.emailAddresses)) {
    primary =
      user.emailAddresses.find(
        (entry) =>
          entry &&
          typeof entry.id === "string" &&
          entry.id.trim() === primaryId
      ) ?? null;
  }
  if (
    !primary &&
    user.primaryEmailAddress &&
    typeof user.primaryEmailAddress.id === "string" &&
    user.primaryEmailAddress.id.trim() === primaryId
  ) {
    primary = user.primaryEmailAddress;
  }

  if (!primary || primary.verification?.status !== "verified") {
    return null;
  }

  const check = validateEmailAddress(primary.emailAddress ?? "");
  if (!check.valid) return null;
  return check.normalized;
}

async function defaultGetVerifiedUserEmail(
  userId: string
): Promise<VerifiedPrimaryEmailLookupResult> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const lookupPromise = (async () => {
      const client = await clerkClient();
      return (await client.users.getUser(userId)) as ClerkUserLike;
    })();
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Clerk user lookup timed out")),
        CLERK_USER_LOOKUP_TIMEOUT_MS
      );
    });
    const user = await Promise.race([lookupPromise, timeoutPromise]);
    const email = extractVerifiedPrimaryEmailFromClerkUser(user);
    if (!email) {
      return { ok: false, reason: "missing_or_unverified" };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, reason: "lookup_failed" };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function mapClaimTestEmailError(
  err: unknown,
  selfEmail: string
): {
  status: number;
  error: string;
  retryAfterSeconds?: number;
} {
  const raw = err instanceof Error ? err.message : String(err ?? "");

  if (/Pro feature verification unavailable/i.test(raw)) {
    return {
      status: 503,
      error: "Test email sending is currently unavailable in this environment.",
    };
  }
  if (/Must be logged in/i.test(raw)) {
    return {
      status: 401,
      error: "Authentication session could not be verified with the backend.",
    };
  }
  if (/Account email mismatch/i.test(raw)) {
    return {
      status: 409,
      error:
        "Your account email recently changed or could not be verified in this session. Refresh the page and try again.",
    };
  }
  if (/Domain is suspended/i.test(raw)) {
    return {
      status: 403,
      error: "This domain is suspended and cannot send email.",
    };
  }
  if (
    /Domain must be active and DKIM-verified before sending a test email/i.test(
      raw
    )
  ) {
    return {
      status: 403,
      error:
        "Verify your domain DNS records (MX, SPF, and 2048-bit DKIM) before sending a test email.",
    };
  }
  if (/Alias mailboxes cannot send email/i.test(raw)) {
    return {
      status: 400,
      error:
        "Forwarding alias mailboxes cannot send email. Choose a personal or shared mailbox.",
    };
  }
  if (/Cannot send to suppressed recipient/i.test(raw)) {
    return {
      status: 422,
      error: `Your account email (${selfEmail}) is currently on this domain's suppression list. Remove it in Security before sending a test email.`,
    };
  }
  if (/Outbound queue is full/i.test(raw)) {
    return {
      status: 429,
      error:
        "Outbound send queue is full for this mailbox. Wait for pending messages to complete.",
    };
  }
  if (/Daily test email limit reached/i.test(raw)) {
    const retryMatch = raw.match(/retry_after_ms:(\d+)/i);
    const retryMs = retryMatch ? Number.parseInt(retryMatch[1], 10) : NaN;
    const retryAfterSeconds =
      Number.isFinite(retryMs) && retryMs > 0
        ? Math.max(1, Math.min(86_400, Math.ceil(retryMs / 1000)))
        : undefined;
    return {
      status: 429,
      error:
        "Daily test email limit reached (5 per day). Please try again tomorrow.",
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  }
  if (/Please wait before sending another test email/i.test(raw)) {
    const retryMatch = raw.match(/retry_after_ms:(\d+)/i);
    const retryMs = retryMatch ? Number.parseInt(retryMatch[1], 10) : NaN;
    const retryAfterSeconds =
      Number.isFinite(retryMs) && retryMs > 0
        ? Math.max(1, Math.min(60, Math.ceil(retryMs / 1000)))
        : 60;
    return {
      status: 429,
      error: `Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"} before sending another test email.`,
      retryAfterSeconds,
    };
  }
  // Uniform 403 for missing, malformed, or foreign domain/mailbox (no existence oracle)
  if (
    /Unauthorized|Expected ID for table|Value does not match validator|ArgumentValidationError/i.test(
      raw
    )
  ) {
    return {
      status: 403,
      error:
        "Domain or mailbox not found, or you do not have permission to send a test email.",
    };
  }
  return {
    status: 502,
    error: "Could not prepare test email right now. Please try again.",
  };
}

function buildTestEmailPayload(params: {
  domainName: string;
  mailboxAddress: string;
  expectedFromAddress: string;
  usedCustomDomain: boolean;
  recipientEmail: string;
  nowMs: number;
}): { subject: string; text: string; html: string } {
  const cleanDomain = params.domainName
    .replace(CONTROL_CHAR_STRIP_RE, "")
    .trim();
  const timestampIso = new Date(params.nowMs).toISOString();
  const senderModeLabel = params.usedCustomDomain
    ? "Verified custom domain"
    : "Fallback platform sender (custom domain not yet verified in Resend)";

  const subject = `HustleMail test email for ${cleanDomain}`.slice(0, 200);

  const text = [
    `This is an in-app test email triggered from HustleMail Domain Settings for ${cleanDomain}.`,
    "",
    `Domain: ${cleanDomain}`,
    `Mailbox: ${params.mailboxAddress}`,
    `Sender mode: ${senderModeLabel}`,
    `Expected From: ${params.expectedFromAddress}`,
    `Reply-To: ${params.mailboxAddress}`,
    `Recipient (signed-in account only): ${params.recipientEmail}`,
    `Sent at (UTC): ${timestampIso}`,
    "",
    "No action is required if you requested this test.",
  ].join("\n");

  const html = [
    `<p>This is an in-app test email triggered from HustleMail Domain Settings for <strong>${escapeHtml(cleanDomain)}</strong>.</p>`,
    "<ul>",
    `<li><strong>Domain:</strong> ${escapeHtml(cleanDomain)}</li>`,
    `<li><strong>Mailbox:</strong> ${escapeHtml(params.mailboxAddress)}</li>`,
    `<li><strong>Sender mode:</strong> ${escapeHtml(senderModeLabel)}</li>`,
    `<li><strong>Expected From:</strong> ${escapeHtml(params.expectedFromAddress)}</li>`,
    `<li><strong>Reply-To:</strong> ${escapeHtml(params.mailboxAddress)}</li>`,
    `<li><strong>Recipient:</strong> ${escapeHtml(params.recipientEmail)}</li>`,
    `<li><strong>Sent at (UTC):</strong> ${escapeHtml(timestampIso)}</li>`,
    "</ul>",
    "<p>No action is required if you requested this test.</p>",
  ].join("");

  return { subject, text, html };
}

export async function handleDomainsTestEmailPost(
  request: NextRequest,
  deps: DomainsTestEmailHandlerDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId, has: a.has, getToken: a.getToken };
    });
  const env = deps.getEnv ? deps.getEnv() : process.env;
  const nowFn = deps.nowMs ?? (() => Date.now());

  // 1. Require authenticated Clerk session
  const { userId, has, getToken } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 2. Enforce strict feature-level Pro entitlement matching POST /api/send
  if (!has({ feature: "managed_outbound" })) {
    return NextResponse.json(
      {
        error: "HustleMail Pro is required to send outbound test emails.",
        upgradeUrl: "/dashboard/billing",
      },
      { status: 403, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 3. Parse JSON body with strict key allowlist (rejects any client-supplied recipient/sender/content)
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  const keys = Object.keys(body);
  if (keys.some((key) => !ALLOWED_BODY_KEYS.has(key))) {
    return NextResponse.json(
      {
        error:
          "Only domainId and mailboxId are permitted; test emails are sent strictly to your signed-in account email address.",
      },
      { status: 400, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  const rawDomainId =
    typeof body.domainId === "string" ? body.domainId.trim() : "";
  const rawMailboxId =
    typeof body.mailboxId === "string" ? body.mailboxId.trim() : "";
  if (!rawDomainId || !CONVEX_ID_RE.test(rawDomainId)) {
    return NextResponse.json(
      { error: "A valid domainId is required" },
      { status: 400, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }
  if (!rawMailboxId || !CONVEX_ID_RE.test(rawMailboxId)) {
    return NextResponse.json(
      { error: "A valid mailboxId is required" },
      { status: 400, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 4. Prevent live relay sending in Clerk billing test mode BEFORE Clerk API or quota claim
  if (isClerkTestMode(env) && env.ALLOW_TEST_BILLING_SEND !== "true") {
    return NextResponse.json(
      { error: "Live outbound email sending is disabled in billing test mode" },
      { status: 503, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 5. Verify all required runtime secrets/URLs BEFORE Clerk API or quota claim
  const resendApiKey = env.RESEND_API_KEY?.trim();
  const receiptSecret = resolveSentReceiptSecret(env);
  const proGateSecret = resolveProGateSecret(env);
  if (!resendApiKey || !receiptSecret || !proGateSecret) {
    return NextResponse.json(
      { error: "Email sending not configured" },
      { status: 503, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  const convexUrl = normalizeConvexDeploymentUrl(env.NEXT_PUBLIC_CONVEX_URL);
  if (!convexUrl && (!deps.claimTestEmail || !deps.invokeSend)) {
    if (!deps.claimTestEmail || !deps.sendDeps?.resolveAuthorizedMailbox || !deps.sendDeps?.enqueueOutbound) {
      return NextResponse.json(
        { error: "Backend service is not configured in this environment" },
        { status: 503, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
      );
    }
  }

  // 6. Verify Clerk Convex JWT BEFORE Clerk Backend API call
  let convexToken: string | null = null;
  if (getToken) {
    try {
      convexToken = await getToken({ template: "convex" });
    } catch {
      convexToken = null;
    }
  }
  if (!convexToken?.trim()) {
    return NextResponse.json(
      { error: "Authentication session could not be verified with the backend" },
      { status: 401, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 7. Resolve signed-in user's own verified primary email server-side via Clerk Backend API
  const getEmailFn = deps.getVerifiedUserEmail ?? defaultGetVerifiedUserEmail;
  const emailLookup = await getEmailFn(userId);
  if (!emailLookup.ok) {
    if (emailLookup.reason === "missing_or_unverified") {
      return NextResponse.json(
        {
          error:
            "Your account must have a verified primary email address before sending a test email.",
        },
        { status: 422, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
      );
    }
    return NextResponse.json(
      {
        error:
          "Could not verify your account email address right now. Please try again.",
      },
      { status: 503, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  const emailCheck = validateEmailAddress(emailLookup.email);
  if (!emailCheck.valid) {
    return NextResponse.json(
      {
        error:
          "Your account must have a verified primary email address before sending a test email.",
      },
      { status: 422, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }
  const selfEmail = emailCheck.normalized;

  // 8. Mint server-to-server HMAC proGateToken and atomically claim quota + preconditions in Convex
  const nowMs = nowFn();
  const proGateToken = await signProGateToken({
    secret: proGateSecret,
    payload: {
      userId,
      mailboxId: rawMailboxId,
      action: "domains:testEmail",
      targetId: buildDomainTestEmailTargetId(rawDomainId, selfEmail),
    },
    nowMs,
  });

  let claimed: ClaimDomainTestEmailResponse;
  try {
    claimed = deps.claimTestEmail
      ? await deps.claimTestEmail({
          domainId: rawDomainId,
          mailboxId: rawMailboxId,
          recipientEmail: selfEmail,
          proGateToken,
          token: convexToken,
        })
      : await (async () => {
          const client = new ConvexHttpClient(convexUrl!);
          client.setAuth(convexToken!);
          return await client.mutation(domainsClaimTestEmailRef, {
            domainId: rawDomainId,
            mailboxId: rawMailboxId,
            recipientEmail: selfEmail,
            proGateToken,
          });
        })();
  } catch (err: unknown) {
    const mapped = mapClaimTestEmailError(err, selfEmail);
    const headers: Record<string, string> = {
      ...DOMAINS_TEST_EMAIL_PRIVATE_HEADERS,
      ...(mapped.retryAfterSeconds !== undefined
        ? { "Retry-After": String(mapped.retryAfterSeconds) }
        : {}),
    };
    return NextResponse.json(
      {
        error: mapped.error,
        ...(mapped.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: mapped.retryAfterSeconds }
          : {}),
      },
      { status: mapped.status, headers }
    );
  }

  // 9. Send ONE test message to selfEmail ONLY through the unmodified existing handleSendPost path
  const fallbackFrom = resolveFallbackSenderAddress(env);
  const expectedFromAddress = claimed.resendVerified
    ? claimed.mailboxAddress
    : fallbackFrom;
  const emailContent = buildTestEmailPayload({
    domainName: claimed.domainName,
    mailboxAddress: claimed.mailboxAddress,
    expectedFromAddress,
    usedCustomDomain: claimed.resendVerified,
    recipientEmail: selfEmail,
    nowMs,
  });

  const idempotencyKey = deps.generateIdempotencyKey
    ? deps.generateIdempotencyKey()
    : `test:${crypto.randomUUID()}`;

  const internalSendRequest = new NextRequest(
    "https://internal.hustlemail/api/send",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deliveryMode: "queued",
        idempotencyKey,
        mailboxId: claimed.mailboxId,
        to: [selfEmail],
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
      }),
    }
  );

  // Purely observational wrapper around the real live `queries:getWritableMailboxForSend` call
  // so the 202 DTO reports the exact `{ address, resendVerified }` handleSendPost actually used.
  let observedAuthz: { address: string; resendVerified: boolean } | null = null;
  const baseResolveMailbox =
    deps.sendDeps?.resolveAuthorizedMailbox ??
    (async ({
      mailboxId: targetId,
      token: authToken,
      recipients: recipientList,
    }: {
      mailboxId: string;
      userId: string;
      token: string | null;
      recipients: string[];
    }): Promise<WritableMailboxForSendResult | null> => {
      if (!convexUrl || !authToken) return null;
      const client = new ConvexHttpClient(convexUrl);
      client.setAuth(authToken);
      return await client.query(queriesGetWritableMailboxForSendRef, {
        mailboxId: targetId,
        recipients: recipientList,
      });
    });

  const sendDeps: SendHandlerDeps = {
    allowReservedTestKeyPrefix: true,
    getAuth: async () => ({
      userId,
      has: (params: { feature?: string; plan?: string }) =>
        params.feature
          ? has({ feature: params.feature })
          : params.plan
            ? has({ plan: params.plan })
            : false,
      getToken: async () => convexToken,
    }),
    getEnv: () => env,
    nowMs: () => nowMs,
    resolveAuthorizedMailbox: async (args) => {
      const result = await baseResolveMailbox(args);
      if (result?.allowed && result.address) {
        observedAuthz = {
          address: result.address,
          resendVerified: result.resendVerified === true,
        };
      }
      return result;
    },
    ...(deps.sendDeps?.enqueueOutbound
      ? { enqueueOutbound: deps.sendDeps.enqueueOutbound }
      : {}),
  };

  const invokeSendFn = deps.invokeSend ?? handleSendPost;
  let sendRes: NextResponse;
  try {
    sendRes = await invokeSendFn(internalSendRequest, sendDeps);
  } catch {
    return NextResponse.json(
      { error: "Could not queue test email right now. Please try again." },
      { status: 502, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  const sendBody = (await sendRes.json().catch(() => null)) as {
    success?: boolean;
    queued?: boolean;
    queueId?: unknown;
    status?: unknown;
    error?: unknown;
    upgradeUrl?: unknown;
  } | null;

  if (sendRes.status !== 202 || !sendBody?.queued || typeof sendBody.queueId !== "string") {
    const safeError =
      typeof sendBody?.error === "string" && sendBody.error.trim().length > 0
        ? sendBody.error.trim()
        : "Could not send test email right now. Please try again.";
    const safeStatus =
      sendRes.status >= 400 && sendRes.status < 600 ? sendRes.status : 502;
    const upgradeUrl =
      safeStatus === 403 &&
      typeof sendBody?.upgradeUrl === "string" &&
      sendBody.upgradeUrl.startsWith("/") &&
      !sendBody.upgradeUrl.startsWith("//")
        ? sendBody.upgradeUrl
        : undefined;
    return NextResponse.json(
      {
        error: safeError,
        ...(upgradeUrl ? { upgradeUrl } : {}),
      },
      { status: safeStatus, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
    );
  }

  // 10. Explicit allowlisted 202 DTO (never forwards raw sendBody or deliveryReceipt)
  const observed = observedAuthz as {
    address: string;
    resendVerified: boolean;
  } | null;
  const actualUsedCustomDomain =
    observed !== null ? observed.resendVerified : claimed.resendVerified;
  const actualReplyTo =
    observed !== null ? observed.address : claimed.mailboxAddress;
  const actualFrom = actualUsedCustomDomain ? actualReplyTo : fallbackFrom;

  return NextResponse.json(
    {
      success: true,
      queued: true,
      queueId: sendBody.queueId,
      status:
        typeof sendBody.status === "string" && sendBody.status.trim()
          ? sendBody.status.trim()
          : "queued",
      to: selfEmail,
      from: actualFrom,
      replyTo: actualReplyTo,
      usingCustomDomain: actualUsedCustomDomain,
      dailyUsed: claimed.dailyUsed,
      dailyLimit: claimed.dailyLimit,
    },
    { status: 202, headers: DOMAINS_TEST_EMAIL_PRIVATE_HEADERS }
  );
}
