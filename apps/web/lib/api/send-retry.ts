/**
 * Injectable handler for `POST /api/send/retry`.
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Feature entitlement `managed_outbound` (403 with `/dashboard/billing` upgradeUrl)
 *   3. JSON parse + `queueId` validation (400)
 *   4. Billing test-mode live-relay guard (503 unless ALLOW_TEST_BILLING_SEND=true)
 *   5. RESEND_API_KEY + receipt signing secret availability (503)
 *   6. Server-side Convex `outbound:getRetryState` check (uniform 403 on missing/foreign/readonly)
 *      -> mint single-use 5m HMAC `retryToken` bound to `(userId, queueId, manualRetryCount)`
 *      -> call Convex `outbound:retryFailed` server-to-server (NEVER returns token to browser).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";
import {
  outboundGetRetryStateRef,
  outboundRetryFailedRef,
  type OutboundRetryStateResult,
  type RetryFailedOutboundResult,
} from "@/lib/convex-api";
import {
  resolveSentReceiptSecret,
  signOutboundRetryToken,
} from "@/lib/sent-receipt";
import type { SendAuthContext } from "@/lib/api/send";

const QUEUE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  Vary: "Cookie, Authorization",
};

function isClerkTestMode(env: Record<string, string | undefined>): boolean {
  const pk = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").trim();
  const sk = (env.CLERK_SECRET_KEY ?? "").trim();
  return pk.startsWith("pk_test_") || sk.startsWith("sk_test_");
}

export interface SendRetryHandlerDeps {
  getAuth?: () => Promise<SendAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
  getRetryState?: (args: {
    queueId: string;
    token: string | null;
  }) => Promise<OutboundRetryStateResult | null>;
  executeRetry?: (args: {
    queueId: string;
    retryToken: string;
    token: string | null;
  }) => Promise<RetryFailedOutboundResult>;
}

export async function handleSendRetryPost(
  request: NextRequest,
  deps: SendRetryHandlerDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return {
        userId: a.userId,
        has: a.has,
        getToken: a.getToken,
      };
    });
  const env = deps.getEnv ? deps.getEnv() : process.env;

  // 1. Require authenticated Clerk session
  const { userId, has, getToken } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: PRIVATE_HEADERS }
    );
  }

  // 2. Enforce feature-level Pro entitlement strictly (managed_outbound)
  if (!has({ feature: "managed_outbound" })) {
    return NextResponse.json(
      {
        error: "Pro plan required for managed outbound email",
        upgradeUrl: "/dashboard/billing",
      },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  // 3. Parse JSON + validate queueId
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  const rawQueueId =
    typeof body.queueId === "string" ? body.queueId.trim() : "";
  if (!rawQueueId || !QUEUE_ID_RE.test(rawQueueId)) {
    return NextResponse.json(
      { error: "A valid queueId is required" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  // 4. Billing test-mode live-relay guard
  if (isClerkTestMode(env) && env.ALLOW_TEST_BILLING_SEND !== "true") {
    return NextResponse.json(
      { error: "Live outbound email sending is disabled in billing test mode" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  // 5. Ensure Resend API key + HMAC secret are configured
  const resendApiKey = env.RESEND_API_KEY?.trim();
  const receiptSecret = resolveSentReceiptSecret(env);
  if (!resendApiKey || !receiptSecret) {
    return NextResponse.json(
      { error: "Email sending not configured" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  let token: string | null = null;
  if (getToken) {
    try {
      token = await getToken({ template: "convex" });
    } catch {
      token = null;
    }
  }

  const getRetryStateFn =
    deps.getRetryState ??
    (async ({
      queueId,
      token: convexToken,
    }: {
      queueId: string;
      token: string | null;
    }): Promise<OutboundRetryStateResult | null> => {
      const convexUrl = normalizeConvexDeploymentUrl(
        env.NEXT_PUBLIC_CONVEX_URL
      );
      if (!convexUrl || !convexToken) return null;
      const client = new ConvexHttpClient(convexUrl);
      client.setAuth(convexToken);
      return await client.query(outboundGetRetryStateRef, { queueId });
    });

  let state: OutboundRetryStateResult | null;
  try {
    state = await getRetryStateFn({ queueId: rawQueueId, token });
  } catch {
    return NextResponse.json(
      { error: "Outbound retry service unavailable" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  if (!state) {
    return NextResponse.json(
      { error: "Outbound retry service unavailable" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  if (!state.allowed) {
    switch (state.reason) {
      case "already_sent":
        return NextResponse.json(
          { error: "This message was already delivered and cannot be retried." },
          { status: 409, headers: PRIVATE_HEADERS }
        );
      case "not_retryable":
        return NextResponse.json(
          { error: "This message is not currently in a retryable state." },
          { status: 409, headers: PRIVATE_HEADERS }
        );
      case "uncertain_expired":
        return NextResponse.json(
          {
            error:
              "Delivery status is uncertain after 24 hours. Verify Sent or confirm with the recipient before composing a new message.",
          },
          { status: 409, headers: PRIVATE_HEADERS }
        );
      case "max_manual_retries":
        return NextResponse.json(
          { error: "Maximum manual retries reached for this message." },
          { status: 429, headers: PRIVATE_HEADERS }
        );
      case "cooldown":
        return NextResponse.json(
          { error: "Please wait a few seconds before retrying again." },
          { status: 429, headers: PRIVATE_HEADERS }
        );
      case "domain_inactive":
        return NextResponse.json(
          {
            error:
              "Verify your domain DNS records (MX, SPF, and DKIM) before retrying this message.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
      case "dkim_unverified":
        return NextResponse.json(
          {
            error:
              "Verify your domain DKIM DNS record before retrying this message.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
      case "resend_unverified":
        return NextResponse.json(
          {
            error:
              "Verify your custom domain in Resend before retrying this message.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
      case "invalid_from":
        return NextResponse.json(
          {
            error: "Invalid sender address for this mailbox.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
      case "suppressed":
        return NextResponse.json(
          {
            error:
              "Cannot retry because one or more recipients are now suppressed.",
            ...(state.suppressedRecipients &&
            state.suppressedRecipients.length > 0
              ? { suppressedRecipients: state.suppressedRecipients }
              : {}),
          },
          { status: 422, headers: PRIVATE_HEADERS }
        );
      case "unauthorized":
      default:
        // Uniform error for missing, foreign, or readonly queue items (no existence oracle)
        return NextResponse.json(
          {
            error:
              "You do not have permission to retry this outbound message.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
    }
  }

  const canonicalQueueId = state.queueId ?? rawQueueId;
  const expectedManualRetryCount = state.manualRetryCount ?? 0;

  const retryToken = await signOutboundRetryToken({
    secret: receiptSecret,
    nowMs: deps.nowMs ? deps.nowMs() : undefined,
    payload: {
      userId,
      queueId: canonicalQueueId,
      expectedManualRetryCount,
    },
  });

  const executeRetryFn =
    deps.executeRetry ??
    (async ({
      queueId,
      retryToken: signedToken,
      token: convexToken,
    }: {
      queueId: string;
      retryToken: string;
      token: string | null;
    }): Promise<RetryFailedOutboundResult> => {
      const convexUrl = normalizeConvexDeploymentUrl(
        env.NEXT_PUBLIC_CONVEX_URL
      );
      if (!convexUrl || !convexToken) {
        throw new Error("Outbound retry service unavailable");
      }
      const client = new ConvexHttpClient(convexUrl);
      client.setAuth(convexToken);
      return await client.mutation(outboundRetryFailedRef, {
        queueId,
        retryToken: signedToken,
      });
    });

  try {
    const result = await executeRetryFn({
      queueId: canonicalQueueId,
      retryToken,
      token,
    });
    return NextResponse.json(
      {
        success: true,
        queueId: result.queueId,
        status: result.status,
        manualRetryCount: result.manualRetryCount,
      },
      { status: 200, headers: PRIVATE_HEADERS }
    );
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : "";
    if (/already delivered|not in a retryable state|uncertain after 24 hours/i.test(rawMsg)) {
      return NextResponse.json(
        { error: "This message state changed and can no longer be retried." },
        { status: 409, headers: PRIVATE_HEADERS }
      );
    }
    if (/suppressed/i.test(rawMsg)) {
      return NextResponse.json(
        {
          error:
            "Cannot retry because one or more recipients are now suppressed.",
        },
        { status: 422, headers: PRIVATE_HEADERS }
      );
    }
    if (/Maximum manual retry|wait a few seconds/i.test(rawMsg)) {
      return NextResponse.json(
        { error: "Retry temporarily rate-limited. Please wait and try again." },
        { status: 429, headers: PRIVATE_HEADERS }
      );
    }
    if (/Unauthorized|Domain must be verified in Resend/i.test(rawMsg)) {
      return NextResponse.json(
        {
          error: /Domain must be verified in Resend/i.test(rawMsg)
            ? "Verify your custom domain in Resend before retrying this message."
            : "You do not have permission to retry this outbound message.",
        },
        { status: 403, headers: PRIVATE_HEADERS }
      );
    }
    return NextResponse.json(
      { error: "Could not schedule retry right now. Please try again." },
      { status: 502, headers: PRIVATE_HEADERS }
    );
  }
}
