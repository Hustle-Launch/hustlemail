/**
 * Injectable handler for `POST /api/domains/resend` (Pro-gated custom-domain sync with Resend).
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Clerk Pro entitlement `has({ plan: PRO_PLAN_SLUG }) || has({ feature: "managed_outbound" })`
 *      (403 + upgradeUrl `/dashboard/billing`)
 *   3. JSON parse + strict `action === "sync"` + `domainId` regex validation (400)
 *   4. Billing test-mode guard (503 unless `ALLOW_TEST_BILLING_SEND === "true"`)
 *   5. Pro-gate HMAC secret + Convex URL + Clerk Convex JWT (503 / 401)
 *   6. Mint 5-min domain-separated HMAC `proGateToken` bound to
 *      `(userId, "domain:" + domainId, "domains:resendSync", domainId)` and invoke Convex
 *      `domainActions:syncResendDomain` server-to-server (token & API key NEVER sent to browser).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { PRO_PLAN_SLUG } from "@/lib/billing";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";
import {
  domainActionsSyncResendDomainRef,
  type SyncResendDomainResponse,
} from "@/lib/convex-api";
import { resolveProGateSecret, signProGateToken } from "@/lib/pro-gate";

const CONVEX_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export const DOMAINS_RESEND_PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie, Authorization",
};

export interface DomainsResendAuthContext {
  userId: string | null;
  has: (params: { feature?: string; plan?: string }) => boolean;
  getToken: (options?: { template?: string }) => Promise<string | null>;
}

export interface DomainsResendHandlerDeps {
  getAuth?: () => Promise<DomainsResendAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
  callSync?: (args: {
    domainId: string;
    proGateToken: string;
    token: string;
  }) => Promise<SyncResendDomainResponse>;
}

function isClerkTestMode(env: Record<string, string | undefined>): boolean {
  const pk = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").trim();
  const sk = (env.CLERK_SECRET_KEY ?? "").trim();
  return pk.startsWith("pk_test_") || sk.startsWith("sk_test_");
}

function mapResendSyncError(err: unknown): {
  status: number;
  error: string;
  retryAfterSeconds?: number;
} {
  const raw = err instanceof Error ? err.message : String(err ?? "");

  // Convex-side Pro-gate secret misconfiguration should surface 503 (never masked as 403)
  if (/Pro feature verification unavailable/i.test(raw)) {
    return {
      status: 503,
      error:
        "Resend custom-domain sync is currently unavailable in this environment.",
    };
  }
  if (/Must be logged in/i.test(raw)) {
    return {
      status: 401,
      error: "Authentication session could not be verified with the backend.",
    };
  }
  // Uniform 403 for missing, malformed table ID, or foreign domain (no existence oracle)
  if (
    /Unauthorized|Expected ID for table|Value does not match validator|ArgumentValidationError/i.test(
      raw
    )
  ) {
    return {
      status: 403,
      error: "Domain not found or you do not have permission to sync it.",
    };
  }
  if (/Domain is suspended/i.test(raw)) {
    return {
      status: 403,
      error: "This domain is suspended and cannot be synced with Resend.",
    };
  }
  if (/reserved platform domain/i.test(raw)) {
    return {
      status: 403,
      error:
        "This reserved platform domain cannot be synced as a custom sending domain.",
    };
  }
  if (
    /\[dns_ownership_required\]|Verify your HustleMail MX, SPF, and 2048-bit DKIM/i.test(
      raw
    )
  ) {
    return {
      status: 409,
      error:
        "This domain already exists in Resend. Verify your HustleMail MX, SPF, and 2048-bit DKIM records first to prove ownership before syncing.",
    };
  }
  if (
    /already linked to another HustleMail domain|\[registered_elsewhere\]|already registered in another Resend account/i.test(
      raw
    )
  ) {
    return {
      status: 409,
      error:
        "This domain is already registered in another Resend account or linked elsewhere.",
    };
  }
  if (/\[lookup_limit_exceeded\]|within the bounded lookup limit/i.test(raw)) {
    return {
      status: 409,
      error:
        "Could not locate this domain in Resend within the lookup limit. Contact support to link it.",
    };
  }
  if (
    /already in progress/i.test(raw)
  ) {
    return {
      status: 409,
      error: "A sync or DNS verification is already in progress for this domain.",
    };
  }
  if (
    /before syncing (?:this|another) domain with Resend|Daily Resend domain sync limit reached|\[rate_limited\]|rate limit reached/i.test(
      raw
    )
  ) {
    const retryMatch = raw.match(/retry_after_ms:(\d+)/i);
    const retryMs = retryMatch ? Number.parseInt(retryMatch[1], 10) : NaN;
    const retryAfterSeconds =
      Number.isFinite(retryMs) && retryMs > 0
        ? Math.max(1, Math.min(3600, Math.ceil(retryMs / 1000)))
        : /Daily Resend domain sync limit/i.test(raw)
          ? undefined
          : 10;
    return {
      status: 429,
      error: /Daily Resend domain sync limit/i.test(raw)
        ? "Daily Resend domain sync limit reached. Please try again tomorrow."
        : "Please wait a moment before syncing with Resend again.",
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  }
  if (
    /\[restricted_api_key\]|\[missing_api_key\]|\[invalid_api_key\]|\[auth_error\]|not configured/i.test(
      raw
    )
  ) {
    return {
      status: 503,
      error:
        "Resend custom-domain sync is currently unavailable in this environment.",
    };
  }
  return {
    status: 502,
    error: "Could not sync this domain with Resend right now. Please try again.",
  };
}

export async function handleDomainsResendPost(
  request: NextRequest,
  deps: DomainsResendHandlerDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId, has: a.has, getToken: a.getToken };
    });
  const env = deps.getEnv ? deps.getEnv() : process.env;

  // 1. Require authenticated Clerk session
  const { userId, has, getToken } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  // 2. Enforce Pro entitlement strictly (Pro plan OR managed_outbound feature)
  if (!has({ plan: PRO_PLAN_SLUG }) && !has({ feature: "managed_outbound" })) {
    return NextResponse.json(
      {
        error:
          "HustleMail Pro is required to sync custom sending domains with Resend.",
        upgradeUrl: "/dashboard/billing",
      },
      { status: 403, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  // 3. Parse JSON body and validate action + domainId
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (action !== "sync") {
    return NextResponse.json(
      { error: "Unsupported Resend domain action" },
      { status: 400, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  const rawDomainId =
    typeof body.domainId === "string" ? body.domainId.trim() : "";
  if (!rawDomainId || !CONVEX_ID_RE.test(rawDomainId)) {
    return NextResponse.json(
      { error: "A valid domainId is required" },
      { status: 400, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  // 4. Prevent live Resend domain provisioning in Clerk billing test mode
  if (isClerkTestMode(env) && env.ALLOW_TEST_BILLING_SEND !== "true") {
    return NextResponse.json(
      { error: "Live Resend domain sync is disabled in billing test mode" },
      { status: 503, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  // 5. Verify HMAC secret, Convex URL, and Clerk Convex JWT
  const secret = resolveProGateSecret(env);
  if (!secret) {
    return NextResponse.json(
      { error: "Resend domain sync is not configured in this environment" },
      { status: 503, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  const convexUrl = normalizeConvexDeploymentUrl(env.NEXT_PUBLIC_CONVEX_URL);
  if (!convexUrl && !deps.callSync) {
    return NextResponse.json(
      { error: "Backend service is not configured in this environment" },
      { status: 503, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  let convexToken: string | null = null;
  try {
    convexToken = await getToken({ template: "convex" });
  } catch {
    convexToken = null;
  }
  if (!convexToken?.trim()) {
    return NextResponse.json(
      { error: "Authentication session could not be verified with the backend" },
      { status: 401, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  }

  const proGateToken = await signProGateToken({
    secret,
    payload: {
      userId,
      mailboxId: `domain:${rawDomainId}`,
      action: "domains:resendSync",
      targetId: rawDomainId,
    },
    nowMs: deps.nowMs ? deps.nowMs() : undefined,
  });

  try {
    const synced = deps.callSync
      ? await deps.callSync({
          domainId: rawDomainId,
          proGateToken,
          token: convexToken,
        })
      : await (async () => {
          const client = new ConvexHttpClient(convexUrl!);
          client.setAuth(convexToken!);
          return await client.action(domainActionsSyncResendDomainRef, {
            id: rawDomainId,
            proGateToken,
          });
        })();

    // Return explicit sanitized DTO only (never raw DB docs or auth tokens)
    return NextResponse.json(
      {
        success: true,
        domain: {
          resendDomainId: synced.resendDomainId,
          resendStatus: synced.resendStatus,
          resendRawStatus: synced.resendRawStatus,
          ...(synced.resendRegion ? { resendRegion: synced.resendRegion } : {}),
          ...(synced.resendReturnPath
            ? { resendReturnPath: synced.resendReturnPath }
            : {}),
          resendRecords: synced.resendRecords,
          resendSyncedAt: synced.resendSyncedAt,
          ...(synced.resendNextCheckAt !== undefined
            ? { resendNextCheckAt: synced.resendNextCheckAt }
            : {}),
          source: synced.source,
        },
      },
      { status: 200, headers: DOMAINS_RESEND_PRIVATE_HEADERS }
    );
  } catch (err: unknown) {
    const mapped = mapResendSyncError(err);
    const headers: Record<string, string> = {
      ...DOMAINS_RESEND_PRIVATE_HEADERS,
      ...(mapped.retryAfterSeconds !== undefined
        ? { "Retry-After": String(mapped.retryAfterSeconds) }
        : {}),
    };
    return NextResponse.json(
      { error: mapped.error },
      { status: mapped.status, headers }
    );
  }
}
