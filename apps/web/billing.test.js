import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { Webhook } from "svix";
import {
  buildAfterAuthUrl,
  buildSwitchAuthHref,
  DEFAULT_ALLOWED_ORIGINS,
  getAllowedOrigins,
  isBillingSyncComplete,
  mergeEntitlementUpdate,
  parseClerkBillingWebhookEvent,
  resolveNextBillingEnabled,
  resolveUpgradedEffectAction,
  sanitizeRedirectPath,
  shouldInitBillingSync,
} from "./lib/billing";
import {
  extractSubscriptionDisplayMeta,
  getServerBillingEntitlement,
  isBillingNotEnabledError,
} from "./lib/billing-server";
import {
  normalizeConvexDeploymentUrl,
  normalizeConvexSiteUrl,
} from "./lib/convex-url";
import { createPageMetadata } from "./lib/seo";
import { handleAttachmentDownloadGet } from "./lib/api/attachments";
import { handleEntitlementGet } from "./lib/api/entitlement";
import { handleSendPost } from "./lib/api/send";
import { handleSendRetryPost } from "./lib/api/send-retry";
import { handleDomainsResendPost } from "./lib/api/domains-resend";
import {
  extractVerifiedPrimaryEmailFromClerkUser,
  handleDomainsTestEmailPost,
} from "./lib/api/domains-test-email";
import { buildDomainTestEmailTargetId, verifyProGateToken } from "./lib/pro-gate";
import {
  computeOutboundPayloadHash,
  verifyOutboundEnqueueToken,
  verifyOutboundRetryToken,
  verifySentDeliveryReceipt,
} from "./lib/sent-receipt";
import { handleClerkWebhookPost } from "./lib/api/clerk-webhook";
import { handleDnsGet, isValidPublicDomain } from "./lib/api/dns";

describe("sanitizeRedirectPath and auth URL helpers", () => {
  test("accepts valid relative and same-origin URLs", () => {
    expect(sanitizeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/dashboard/billing?plan=pro")).toBe(
      "/dashboard/billing?plan=pro"
    );
    expect(
      sanitizeRedirectPath(
        "https://mail.hustlelaunch.com/dashboard/billing?plan=pro"
      )
    ).toBe("/dashboard/billing?plan=pro");
    expect(sanitizeRedirectPath("http://localhost:3000/mail/inbox")).toBe(
      "/mail/inbox"
    );
  });

  test("rejects open-redirect bypasses, control chars, userinfo, and auth loops", () => {
    const rejected = [
      "",
      null,
      undefined,
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "/\t/evil.com",
      " //evil.com",
      "/dashboard\r\n",
      "https://evil.com/dashboard",
      "https://mail.hustlelaunch.com//evil.com",
      "https://mail.hustlelaunch.com/sign-in",
      "https://mail.hustlelaunch.com@evil.com/dashboard",
      "javascript:alert(1)",
      "data:text/html,hello",
      "/sign-in",
      "/sign-in/sso-callback",
      "/sign-up",
      "/sign-up?plan=pro",
      "/api/send",
    ];
    for (const candidate of rejected) {
      expect(sanitizeRedirectPath(candidate)).toBeNull();
    }
  });

  test("builds post-auth and switch-auth URLs preserving plan=pro and redirect_url", () => {
    expect(buildAfterAuthUrl({ plan: "pro" })).toEqual({
      afterAuthUrl: "/dashboard/billing?plan=pro",
      isProIntent: true,
      sanitizedRedirect: null,
    });
    expect(
      buildAfterAuthUrl({
        redirectUrl: "https://mail.hustlelaunch.com/mail/inbox",
      })
    ).toEqual({
      afterAuthUrl: "/mail/inbox",
      isProIntent: false,
      sanitizedRedirect: "/mail/inbox",
    });
    expect(
      buildSwitchAuthHref("/sign-in", {
        isProIntent: true,
        sanitizedRedirect: "/dashboard/domains/new",
      })
    ).toBe("/sign-in?plan=pro&redirect_url=%2Fdashboard%2Fdomains%2Fnew");
  });
});

describe("createPageMetadata SEO helper", () => {
  test("preserves og:image, twitter:image, siteName, and route canonicals", () => {
    const meta = createPageMetadata({
      title: "Pricing",
      description: "Simple HustleMail pricing",
      path: "/pricing",
    });
    expect(meta.alternates?.canonical).toBe("/pricing");
    expect(meta.openGraph?.url).toBe("/pricing");
    expect(meta.openGraph?.siteName).toBe("HustleMail");
    expect(meta.openGraph?.images).toEqual([
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "HustleMail - Email Infrastructure in Your Repo",
      },
    ]);
    expect(meta.twitter?.card).toBe("summary_large_image");
    expect(meta.twitter?.images).toEqual(["/og-image.png"]);
  });
});

describe("lib/billing-server entitlement & subscription integrity", () => {
  const now = 1_700_000_000_000;

  test("extractSubscriptionDisplayMeta handles active, canceled-future, canceled-past, ended, past_due, top-level past_due, and multi-item", () => {
    expect(extractSubscriptionDisplayMeta(null, now)).toBeNull();

    // Multi-item [free_user, active pro]
    const active = extractSubscriptionDisplayMeta(
      {
        status: "active",
        subscriptionItems: [
          { status: "active", plan: { slug: "free_user" } },
          { status: "active", plan: { slug: "pro" }, periodEnd: now + 86_400_000 },
        ],
      },
      now
    );
    expect(active?.isLivePro).toBe(true);
    expect(active?.planSlug).toBe("pro");
    expect(active?.status).toBe("active");

    // Canceled with future periodEnd stays live Pro until period end
    const canceledFuture = extractSubscriptionDisplayMeta(
      {
        status: "active",
        subscriptionItems: [
          {
            status: "canceled",
            plan: { slug: "pro" },
            periodEnd: now + 10_000,
            canceledAt: now - 1000,
          },
        ],
      },
      now
    );
    expect(canceledFuture?.isLivePro).toBe(true);
    expect(canceledFuture?.status).toBe("canceled");

    // Canceled with past periodEnd is no longer live Pro
    const canceledPast = extractSubscriptionDisplayMeta(
      {
        status: "canceled",
        subscriptionItems: [
          {
            status: "canceled",
            plan: { slug: "pro" },
            periodEnd: now - 1000,
            canceledAt: now - 5000,
          },
        ],
      },
      now
    );
    expect(canceledPast?.isLivePro).toBe(false);

    // Ended item is not live Pro
    const ended = extractSubscriptionDisplayMeta(
      {
        status: "ended",
        subscriptionItems: [{ status: "ended", plan: { slug: "pro" } }],
      },
      now
    );
    expect(ended?.isLivePro).toBe(false);

    // Top-level past_due overrides an active Pro item
    const topPastDue = extractSubscriptionDisplayMeta(
      {
        status: "past_due",
        subscriptionItems: [
          { status: "active", plan: { slug: "pro" }, periodEnd: now + 86_400_000 },
        ],
      },
      now
    );
    expect(topPastDue?.isLivePro).toBe(false);
    expect(topPastDue?.status).toBe("past_due");
  });

  test("getServerBillingEntitlement never elevates JWT from Backend API and accurately tracks jwtSynced across 404/500/drift", async () => {
    // Live Pro subscription in Backend API MUST NOT unlock a Free JWT; jwtSynced must be false
    const drifted = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        nowMs: now,
        getAuth: async () => ({
          userId: "user_1",
          has: () => false,
        }),
        getSubscription: async () => ({
          status: "active",
          subscriptionItems: [
            { status: "active", plan: { slug: "pro" }, periodEnd: now + 86_400_000 },
          ],
        }),
      }
    );
    expect(drifted.isPro).toBe(false);
    expect(drifted.plan).toBe("free");
    expect(drifted.features.managed_outbound).toBe(false);
    expect(drifted.subscription?.isLivePro).toBe(true);
    expect(drifted.jwtSynced).toBe(false);

    // Pro JWT without managed_outbound feature -> jwtSynced=false
    const partialClaims = await getServerBillingEntitlement(
      { includeSubscription: false },
      {
        getAuth: async () => ({
          userId: "user_2",
          has: ({ plan, feature }) =>
            plan === "pro" || feature === "managed_infrastructure",
        }),
      }
    );
    expect(partialClaims.isPro).toBe(true);
    expect(partialClaims.features.managed_outbound).toBe(false);
    expect(partialClaims.jwtSynced).toBe(false);

    // Clerk 404 (no subscription): Free JWT -> jwtSynced=true; stale Pro JWT -> jwtSynced=false
    const notFoundErr = Object.assign(new Error("Not Found"), { status: 404 });
    const free404 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "user_free", has: () => false }),
        getSubscription: async () => {
          throw notFoundErr;
        },
      }
    );
    expect(free404.jwtSynced).toBe(true);

    const stalePro404 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "user_stale", has: () => true }),
        getSubscription: async () => {
          throw notFoundErr;
        },
      }
    );
    expect(stalePro404.isPro).toBe(true);
    expect(stalePro404.jwtSynced).toBe(false);

    // Transient Clerk 500 -> jwtSynced=false (never falsely claim synced!)
    const transient500 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "user_err", has: () => false }),
        getSubscription: async () => {
          throw Object.assign(new Error("Internal Server Error"), { status: 500 });
        },
      }
    );
    expect(transient500.jwtSynced).toBe(false);
  });
});

describe("GET /api/billing/entitlement handler", () => {
  test("returns 401 with Cache-Control: no-store and Vary when unauthenticated", async () => {
    let receivedOpt;
    const req = new NextRequest("https://mail.hustlelaunch.com/api/billing/entitlement");
    const res = await handleEntitlementGet(req, {
      getEntitlement: async (opts) => {
        receivedOpt = opts;
        return {
          isAuthenticated: false,
          userId: null,
          plan: "free",
          isPro: false,
          features: {
            managed_infrastructure: false,
            managed_outbound: false,
            managed_spam_ai: false,
            email_support: false,
          },
          subscription: null,
          jwtSynced: true,
        };
      },
    });
    expect(receivedOpt).toEqual({ includeSubscription: false });
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store, private");
    expect(res.headers.get("vary")).toBe("Cookie, Authorization");
  });

  test("forwards ?fresh=1 -> includeSubscription=true and preserves Free/Pro & jwtSynced=false", async () => {
    let receivedOpt;
    const req = new NextRequest(
      "https://mail.hustlelaunch.com/api/billing/entitlement?fresh=1"
    );
    const res = await handleEntitlementGet(req, {
      getEntitlement: async (opts) => {
        receivedOpt = opts;
        return {
          isAuthenticated: true,
          userId: "user_123",
          plan: "free",
          isPro: false,
          features: {
            managed_infrastructure: false,
            managed_outbound: false,
            managed_spam_ai: false,
            email_support: false,
          },
          subscription: {
            status: "active",
            planSlug: "pro",
            periodEnd: Date.now() + 86_400_000,
            canceledAt: null,
            isLivePro: true,
          },
          jwtSynced: false,
        };
      },
    });
    expect(receivedOpt).toEqual({ includeSubscription: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store, private");
    expect(res.headers.get("vary")).toBe("Cookie, Authorization");
    const body = await res.json();
    expect(body.isPro).toBe(false);
    expect(body.plan).toBe("free");
    expect(body.jwtSynced).toBe(false);
    expect(body.subscription.isLivePro).toBe(true);
  });
});

describe("POST /api/send strict guard ordering, security validation, and locked delivery", () => {
  const makeReq = (body) =>
    new NextRequest("https://mail.hustlelaunch.com/api/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  const proAuth = async () => ({
    userId: "user_pro",
    has: ({ feature }) => feature === "managed_outbound",
  });

  test("returns 401 when unauthenticated even if RESEND_API_KEY is unset", async () => {
    const res = await handleSendPost(makeReq({}), {
      getAuth: async () => ({ userId: null, has: () => false }),
      getEnv: () => ({}),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store, private");
  });

  test("returns 403 for authenticated free user (feature-only gate) even if RESEND_API_KEY is unset", async () => {
    const res = await handleSendPost(makeReq({}), {
      getAuth: async () => ({
        userId: "user_free",
        has: ({ plan }) => plan === "pro",
      }),
      getEnv: () => ({}),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.upgradeUrl).toBe("/dashboard/billing");
  });

  test("returns 400 for malformed JSON, invalid/ReDoS/excess recipients, CRLF/MIME injection, spoofed from, and attachment/body caps", async () => {
    const badPayloads = [
      "{not-json",
      { to: "bad-email", subject: "Hi", text: "Body" },
      // Quadratic ReDoS attempt (must reject instantly via length cap & linear regex)
      { to: `a@${".".repeat(50_000)}<`, subject: "Hi", text: "Body" },
      // >50 recipients
      {
        to: Array.from({ length: 51 }, (_, i) => `u${i}@example.com`),
        subject: "Hi",
        text: "Body",
      },
      // CRLF / control char injection in subject and replyTo
      { to: "ok@example.com", subject: "Hi\r\nBcc: evil@example.com", text: "Body" },
      { to: "ok@example.com", subject: "Hi\u0000null", text: "Body" },
      {
        to: "ok@example.com",
        replyTo: "reply@example.com\r\nBcc: evil@example.com",
        subject: "Hi",
        text: "Body",
      },
      // Spoofed from
      { from: "ceo@victim.com", to: "ok@example.com", subject: "Hi", text: "Body" },
      // Oversized body
      { to: "ok@example.com", subject: "Hi", text: "x".repeat(300 * 1024) },
      // MIME header injection in attachment contentType
      {
        to: "ok@example.com",
        subject: "Hi",
        text: "Body",
        attachments: [
          {
            filename: "doc.pdf",
            content: Buffer.from("ok").toString("base64"),
            contentType: "application/pdf;\r\nX-Injected: yes",
          },
        ],
      },
      // Path/quote injection in attachment filename
      {
        to: "ok@example.com",
        subject: "Hi",
        text: "Body",
        attachments: [
          {
            filename: "../evil;name\".pdf",
            content: Buffer.from("ok").toString("base64"),
          },
        ],
      },
      // >10 attachments
      {
        to: "ok@example.com",
        subject: "Hi",
        text: "Body",
        attachments: Array.from({ length: 11 }, (_, i) => ({
          filename: `f${i}.txt`,
          content: "aGk=",
        })),
      },
      // >10 MB attachment base64 cap
      {
        to: "ok@example.com",
        subject: "Hi",
        text: "Body",
        attachments: [
          {
            filename: "huge.bin",
            content: "A".repeat(14 * 1024 * 1024),
          },
        ],
      },
    ];

    for (const payload of badPayloads) {
      const res = await handleSendPost(makeReq(payload), {
        getAuth: proAuth,
        getEnv: () => ({}),
      });
      expect(res.status).toBe(400);
    }
  });

  test("blocks live relay on pk_test_ and sk_test_ unless ALLOW_TEST_BILLING_SEND=true, and masks upstream errors on locked-from send", async () => {
    const valid = {
      mailboxId: "mb_live_1",
      to: "ok@example.com",
      subject: "Hello",
      text: "Body",
      attachments: [
        {
          filename: "report.pdf",
          content: Buffer.from("hello").toString("base64"),
          contentType: "application/pdf",
        },
      ],
    };
    const okMailbox = async () => ({
      allowed: true,
      dkimVerified: true,
      role: "owner",
      address: "support@workspace.test",
      type: "shared",
    });

    // pk_test_ blocked -> 503
    expect(
      (
        await handleSendPost(makeReq(valid), {
          getAuth: proAuth,
          resolveAuthorizedMailbox: okMailbox,
          getEnv: () => ({
            NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_abc",
            RESEND_API_KEY: "re_test_123",
          }),
        })
      ).status
    ).toBe(503);

    // sk_test_ blocked -> 503
    expect(
      (
        await handleSendPost(makeReq(valid), {
          getAuth: proAuth,
          resolveAuthorizedMailbox: okMailbox,
          getEnv: () => ({
            CLERK_SECRET_KEY: "sk_test_abc",
            RESEND_API_KEY: "re_test_123",
          }),
        })
      ).status
    ).toBe(503);

    // Missing RESEND_API_KEY -> 503
    expect(
      (
        await handleSendPost(makeReq(valid), {
          getAuth: proAuth,
          resolveAuthorizedMailbox: okMailbox,
          getEnv: () => ({
            NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
          }),
        })
      ).status
    ).toBe(503);

    // Step 6: live mode sends with locked server `from` and returns verifiable HMAC deliveryReceipt
    let capturedPayload;
    const liveOk = await handleSendPost(makeReq(valid), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
        RESEND_API_KEY: "re_live_123",
        HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
      }),
      sendEmail: async (_key, payload) => {
        capturedPayload = payload;
        return { data: { id: "email_123" }, error: null };
      },
    });
    expect(liveOk.status).toBe(200);
    expect(liveOk.headers.get("cache-control")).toBe("no-store, private");
    expect(capturedPayload.from).toBe("HustleMail <noreply@mail.hustlelaunch.com>");
    expect(capturedPayload.attachments[0].contentType).toBe("application/pdf");
    const liveBody = await liveOk.json();
    expect(liveBody.id).toBe("email_123");
    expect(typeof liveBody.deliveryReceipt).toBe("string");
    const verifiedReceipt = await verifySentDeliveryReceipt({
      secret: "re_live_123",
      receipt: liveBody.deliveryReceipt,
      payload: {
        userId: "user_pro",
        mailboxId: "mb_live_1",
        providerMessageId: "email_123",
        to: ["ok@example.com"],
        subject: "Hello",
        bodyText: "Body",
        attachments: [
          { filename: "report.pdf", contentType: "application/pdf", size: 5 },
        ],
      },
    });
    expect(verifiedReceipt.ok).toBe(true);

    // Step 6: ALLOW_TEST_BILLING_SEND="true" allows test-mode send
    const allowTestOk = await handleSendPost(makeReq(valid), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_abc",
        ALLOW_TEST_BILLING_SEND: "true",
        RESEND_API_KEY: "re_test_123",
      }),
      sendEmail: async () => ({ data: { id: "email_test" }, error: null }),
    });
    expect(allowTestOk.status).toBe(200);

    // Step 6: upstream Resend error -> generic 502 (no raw upstream text leaked)
    const upstreamErr = await handleSendPost(makeReq(valid), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
        RESEND_API_KEY: "re_live_123",
      }),
      sendEmail: async () => ({
        data: null,
        error: { message: "INTERNAL_SECRET_UPSTREAM_DETAIL" },
      }),
    });
    expect(upstreamErr.status).toBe(502);
    const err502Body = await upstreamErr.json();
    expect(err502Body.error).toBe("Failed to deliver email");
    expect(JSON.stringify(err502Body)).not.toContain("INTERNAL_SECRET_UPSTREAM_DETAIL");

    // Step 6: thrown exception -> generic 500 (no error message leaked)
    const thrownErr = await handleSendPost(makeReq(valid), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
        RESEND_API_KEY: "re_live_123",
      }),
      sendEmail: async () => {
        throw new Error("SECRET_STACK_DETAIL");
      },
    });
    expect(thrownErr.status).toBe(500);
    expect(JSON.stringify(await thrownErr.json())).not.toContain("SECRET_STACK_DETAIL");
  });
});

describe("POST /api/webhooks/clerk Svix verification and billing event parsing", () => {
  const testSecret = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
  const wrongSecret = `whsec_${Buffer.alloc(32, 0x41).toString("base64")}`;

  function makeSignedRequest(payloadObj, secret = testSecret, mutateBody, dateOverride) {
    const payload = JSON.stringify(payloadObj);
    const wh = new Webhook(secret);
    const msgId = "msg_test_123";
    const stampDate = dateOverride ?? new Date();
    const signature = wh.sign(msgId, stampDate, payload);
    const timestamp = Math.floor(stampDate.getTime() / 1000).toString();
    return new NextRequest("https://mail.hustlelaunch.com/api/webhooks/clerk", {
      method: "POST",
      headers: {
        "svix-id": msgId,
        "svix-timestamp": timestamp,
        "svix-signature": signature,
      },
      body: mutateBody ? mutateBody(payload) : payload,
    });
  }

  test("returns 500 when secret missing and 400 on missing headers, tampered body, wrong secret, or stale timestamp", async () => {
    const reqMissingSecret = makeSignedRequest({ type: "subscription.created", data: {} });
    expect(
      (await handleClerkWebhookPost(reqMissingSecret, { getSecret: () => undefined })).status
    ).toBe(500);

    const reqNoHeaders = new NextRequest(
      "https://mail.hustlelaunch.com/api/webhooks/clerk",
      { method: "POST", body: "{}" }
    );
    expect(
      (await handleClerkWebhookPost(reqNoHeaders, { getSecret: () => testSecret })).status
    ).toBe(400);

    const reqTampered = makeSignedRequest(
      { type: "subscription.active", data: { id: "sub_1" } },
      testSecret,
      (p) => p.replace("sub_1", "sub_2")
    );
    expect(
      (await handleClerkWebhookPost(reqTampered, { getSecret: () => testSecret })).status
    ).toBe(400);

    const reqWrongSecret = makeSignedRequest(
      { type: "subscription.active", data: { id: "sub_1" } },
      wrongSecret
    );
    expect(
      (await handleClerkWebhookPost(reqWrongSecret, { getSecret: () => testSecret })).status
    ).toBe(400);

    // Replay protection: validly signed request with >5-minute-old svix-timestamp -> 400
    const staleDate = new Date(Date.now() - 10 * 60 * 1000);
    const reqStale = makeSignedRequest(
      { type: "subscription.active", data: { id: "sub_1" } },
      testSecret,
      undefined,
      staleDate
    );
    expect(
      (await handleClerkWebhookPost(reqStale, { getSecret: () => testSecret })).status
    ).toBe(400);
  });

  test("accepts valid Svix-signed events and honors canceled/expired/ended/pastDue semantics", async () => {
    const now = Date.now();
    const future = now + 86_400_000;
    const past = now - 86_400_000;
    const logs = [];

    const activeReq = makeSignedRequest({
      type: "subscription.active",
      data: {
        id: "sub_1",
        status: "active",
        payer: { user_id: "user_1", email: "hidden@example.com" },
        items: [
          { id: "si_free", status: "active", plan: { slug: "free_user" } },
          { id: "si_pro", status: "active", plan: { slug: "pro" }, period_end: future },
        ],
      },
    });
    const activeRes = await handleClerkWebhookPost(activeReq, {
      getSecret: () => testSecret,
      logger: (_msg, meta) => logs.push(meta),
    });
    expect(activeRes.status).toBe(200);
    const activeJson = await activeRes.json();
    expect(activeJson.planSlug).toBe("pro");
    expect(activeJson.entitledPro).toBe(true);
    expect(JSON.stringify(logs)).not.toContain("hidden@example.com");

    // Top-level subscription.pastDue overrides active Pro item
    const subPastDue = parseClerkBillingWebhookEvent(
      {
        type: "subscription.pastDue",
        data: {
          id: "sub_1",
          status: "past_due",
          items: [{ id: "si_pro", status: "active", plan: { slug: "pro" }, period_end: future }],
          payer: { user_id: "user_1" },
        },
      },
      now
    );
    expect(subPastDue.status).toBe("past_due");
    expect(subPastDue.entitledPro).toBe(false);

    // Canceled retains access until period_end, revokes once past
    const canceledFuture = parseClerkBillingWebhookEvent(
      {
        type: "subscriptionItem.canceled",
        data: {
          id: "si_pro",
          status: "canceled",
          plan: { slug: "pro" },
          period_end: future,
          canceled_at: now,
          payer: { user_id: "user_1" },
        },
      },
      now
    );
    expect(canceledFuture.entitledPro).toBe(true);

    const canceledPast = parseClerkBillingWebhookEvent(
      {
        type: "subscriptionItem.canceled",
        data: {
          id: "si_pro",
          status: "canceled",
          plan: { slug: "pro" },
          period_end: past,
          canceled_at: past - 1000,
          payer: { user_id: "user_1" },
        },
      },
      now
    );
    expect(canceledPast.entitledPro).toBe(false);

    // Ended, expired, and pastDue revoke Pro access
    for (const [type, status] of [
      ["subscriptionItem.ended", "ended"],
      ["subscriptionItem.expired", "expired"],
      ["subscriptionItem.pastDue", "past_due"],
    ]) {
      const parsed = parseClerkBillingWebhookEvent(
        {
          type,
          data: {
            id: "si_pro",
            status,
            plan: { slug: "pro" },
            payer: { user_id: "user_1" },
          },
        },
        now
      );
      expect(parsed.entitledPro).toBe(false);
    }
  });
});

describe("GET /api/dns/[domain] hardening & anchored verification", () => {
  test("requires authentication, never calls resolver on 401/400, rejects SSRF/reserved/overlength domains, and sets private cache headers", async () => {
    const throwingResolver = {
      resolveMx: async () => {
        throw new Error("Resolver should never be called");
      },
      resolveTxt: async () => {
        throw new Error("Resolver should never be called");
      },
      resolveCname: async () => {
        throw new Error("Resolver should never be called");
      },
    };

    const req = new NextRequest("https://mail.hustlelaunch.com/api/dns/hustlelaunch.com");
    const unauth = await handleDnsGet(req, "hustlelaunch.com", {
      getAuth: async () => ({ userId: null }),
      resolver: throwingResolver,
    });
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toBe("no-store, private");
    expect(unauth.headers.get("vary")).toBe("Cookie, Authorization");

    const invalidDomains = [
      "localhost",
      "sub.localhost",
      "foo.local",
      "foo.localdomain",
      "foo.internal",
      "foo.corp",
      "foo.intranet",
      "foo.private",
      "1.0.0.127.in-addr.arpa",
      "127.0.0.1",
      "::1",
      "bad..com",
      `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(60)}.com`, // > 231 chars
    ];
    for (const bad of invalidDomains) {
      expect(isValidPublicDomain(bad)).toBe(false);
      const badRes = await handleDnsGet(req, bad, {
        getAuth: async () => ({ userId: "user_1" }),
        resolver: throwingResolver,
      });
      expect(badRes.status).toBe(400);
      expect(badRes.headers.get("cache-control")).toBe("no-store, private");
    }
    expect(isValidPublicDomain("hustlelaunch.com")).toBe(true);
  });

  test("rejects spoofed substring DNS records, passes exact anchored records, and handles DMARC pending & SERVFAIL", async () => {
    const req = new NextRequest("https://mail.hustlelaunch.com/api/dns/acme.com");

    // Spoofed substring records must FAIL
    const spoofedRes = await handleDnsGet(req, "acme.com", {
      getAuth: async () => ({ userId: "user_1" }),
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com.evil.com" }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com.evil.com ~all"]];
          if (host === "hustlemail._domainkey.acme.com") return [["not-dkim"]];
          const err = new Error("ENODATA");
          err.code = "ENODATA";
          throw err;
        },
        resolveCname: async () => ["mail.hustlelaunch.com.evil.com"],
      },
    });
    expect(spoofedRes.status).toBe(200);
    expect(spoofedRes.headers.get("cache-control")).toBe("no-store, private");
    const spoofed = await spoofedRes.json();
    expect(spoofed.verified).toBe(false);
    expect(spoofed.checks.find((c) => c.type === "MX").status).toBe("fail");
    expect(spoofed.checks.find((c) => c.type === "TXT (SPF)").status).toBe("fail");
    expect(spoofed.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("fail");
    expect(spoofed.checks.find((c) => c.type === "TXT (DMARC)").status).toBe("pending");
    expect(spoofed.checks.find((c) => c.type === "CNAME").status).toBe("fail");

    // Exact anchored records PASS (with real 2048-bit RSA DKIM key, even while optional DMARC is pending)
    const rsa2048Pub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");
    const validRes = await handleDnsGet(req, "acme.com", {
      getAuth: async () => ({ userId: "user_1" }),
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com." }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 ", "include:_spf.resend.com ~all"]];
          if (host === "hustlemail._domainkey.acme.com") {
            return [[`v=DKIM1; k=rsa; p=${rsa2048Pub}`]];
          }
          const err = new Error("ENODATA");
          err.code = "ENODATA";
          throw err;
        },
        resolveCname: async () => ["mail.hustlelaunch.com."],
      },
    });
    expect(validRes.status).toBe(200);
    const valid = await validRes.json();
    expect(valid.verified).toBe(true);
    expect(valid.checks.find((c) => c.type === "MX").status).toBe("pass");
    expect(valid.checks.find((c) => c.type === "TXT (SPF)").status).toBe("pass");
    expect(valid.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("pass");
    expect(valid.checks.find((c) => c.type === "TXT (DMARC)").status).toBe("pending");
    expect(valid.checks.find((c) => c.type === "CNAME").status).toBe("pass");

    // SERVFAIL / TIMEOUT marks affected checks failed cleanly
    const errRes = await handleDnsGet(req, "acme.com", {
      getAuth: async () => ({ userId: "user_1" }),
      resolver: {
        resolveMx: async () => {
          const e = new Error("SERVFAIL");
          e.code = "SERVFAIL";
          throw e;
        },
        resolveTxt: async () => {
          const e = new Error("TIMEOUT");
          e.code = "TIMEOUT";
          throw e;
        },
        resolveCname: async () => {
          const e = new Error("TIMEOUT");
          e.code = "TIMEOUT";
          throw e;
        },
      },
    });
    expect(errRes.status).toBe(200);
    const errData = await errRes.json();
    expect(errData.verified).toBe(false);
    expect(errData.checks.find((c) => c.type === "MX").actualValue).toContain("DNS server failed");
    expect(errData.checks.find((c) => c.type === "TXT (DMARC)").status).toBe("fail");
  });
});

describe("billing_not_enabled, Preview origins, Convex URL & sync state helpers", () => {
  test("isBillingNotEnabledError matches Clerk 403 billing_not_enabled safely and ignores other/malformed errors", () => {
    // Real ClerkAPIResponseError shape
    expect(
      isBillingNotEnabledError({
        status: 403,
        code: "api_response_error",
        errors: [{ code: "billing_not_enabled", message: "access denied" }],
      })
    ).toBe(true);

    // Direct code shapes (with 403 or undefined status)
    expect(isBillingNotEnabledError({ code: "billing_not_enabled" })).toBe(true);
    expect(
      isBillingNotEnabledError({ status: 403, code: "billing_not_enabled" })
    ).toBe(true);

    // Non-403 statuses or generic 403s must NOT match
    expect(
      isBillingNotEnabledError({ status: 403, errors: [{ code: "forbidden" }] })
    ).toBe(false);
    expect(
      isBillingNotEnabledError({ status: 404, code: "billing_not_enabled" })
    ).toBe(false);
    expect(
      isBillingNotEnabledError({
        status: 500,
        errors: [{ code: "billing_not_enabled" }],
      })
    ).toBe(false);

    // Malformed thrown shapes must return false without throwing
    for (const bad of [
      null,
      undefined,
      "billing_not_enabled",
      403,
      { status: 403, errors: "not-an-array" },
      { status: 403, errors: [null, undefined, 123, {}] },
    ]) {
      expect(isBillingNotEnabledError(bad)).toBe(false);
    }
  });

  test("getServerBillingEntitlement accurately models 4-state billingEnabled and fails closed on stale claims", async () => {
    const disabledErr = Object.assign(new Error("Forbidden"), {
      status: 403,
      code: "api_response_error",
      errors: [{ code: "billing_not_enabled" }],
    });

    // 1. Unprobed (includeSubscription: false) -> billingEnabled undefined
    const unprobed = await getServerBillingEntitlement(
      { includeSubscription: false },
      { getAuth: async () => ({ userId: "u1", has: () => false }) }
    );
    expect(unprobed.billingEnabled).toBeUndefined();

    // 1b. Whitespace-only Clerk keys fail closed to unauthenticated
    const whitespaceKeys = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getEnv: () => ({
          NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "   ",
          CLERK_SECRET_KEY: "\n\t",
        }),
      }
    );
    expect(whitespaceKeys.isAuthenticated).toBe(false);
    expect(whitespaceKeys.billingEnabled).toBeUndefined();

    // 2a. Probed 200 success & null subscription -> billingEnabled true
    const probed200 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "u2a", has: () => false }),
        getSubscription: async () => ({
          status: "active",
          subscriptionItems: [{ status: "active", plan: { slug: "free_user" } }],
        }),
      }
    );
    expect(probed200.billingEnabled).toBe(true);
    expect(probed200.jwtSynced).toBe(true);

    const probedNull = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "u2b", has: () => false }),
        getSubscription: async () => null,
      }
    );
    expect(probedNull.billingEnabled).toBe(true);
    expect(probedNull.jwtSynced).toBe(true);

    // 2b. Probed 404 -> billingEnabled true
    const probed404 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "u2", has: () => false }),
        getSubscription: async () => {
          throw Object.assign(new Error("Not Found"), { status: 404 });
        },
      }
    );
    expect(probed404.billingEnabled).toBe(true);
    expect(probed404.jwtSynced).toBe(true);

    // 2c. Probed 200 Free subscription with stale non-outbound Pro feature -> jwtSynced false
    const enabledStaleFeature = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({
          userId: "u2c",
          has: ({ feature }) => feature === "managed_spam_ai",
        }),
        getSubscription: async () => ({
          status: "active",
          subscriptionItems: [{ status: "active", plan: { slug: "free_user" } }],
        }),
      }
    );
    expect(enabledStaleFeature.billingEnabled).toBe(true);
    expect(enabledStaleFeature.isPro).toBe(false);
    expect(enabledStaleFeature.jwtSynced).toBe(false);

    // 3. Probed 403 billing_not_enabled on Free user -> billingEnabled false, jwtSynced true
    const disabledFree = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "u3", has: () => false }),
        getSubscription: async () => {
          throw disabledErr;
        },
      }
    );
    expect(disabledFree.billingEnabled).toBe(false);
    expect(disabledFree.isPro).toBe(false);
    expect(disabledFree.subscription).toBeNull();
    expect(disabledFree.jwtSynced).toBe(true);

    // 4. Probed 403 billing_not_enabled on stale Pro plan JWT -> jwtSynced false
    const disabledStalePro = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({
          userId: "u4",
          has: ({ plan }) => plan === "pro",
        }),
        getSubscription: async () => {
          throw disabledErr;
        },
      }
    );
    expect(disabledStalePro.billingEnabled).toBe(false);
    expect(disabledStalePro.jwtSynced).toBe(false);

    // 5. Probed 403 billing_not_enabled on stale feature-only JWT (managed_outbound OR managed_spam_ai) -> jwtSynced false
    for (const staleFeat of ["managed_outbound", "managed_spam_ai"]) {
      const disabledStaleFeature = await getServerBillingEntitlement(
        { includeSubscription: true },
        {
          getAuth: async () => ({
            userId: `u5_${staleFeat}`,
            has: ({ feature }) => feature === staleFeat,
          }),
          getSubscription: async () => {
            throw disabledErr;
          },
        }
      );
      expect(disabledStaleFeature.billingEnabled).toBe(false);
      expect(disabledStaleFeature.jwtSynced).toBe(false);
    }

    // 6. Generic 403 / 500 -> billingEnabled undefined (never falsely disabled), jwtSynced false
    const generic403 = await getServerBillingEntitlement(
      { includeSubscription: true },
      {
        getAuth: async () => ({ userId: "u6", has: () => false }),
        getSubscription: async () => {
          throw Object.assign(new Error("Forbidden"), {
            status: 403,
            errors: [{ code: "authorization_invalid" }],
          });
        },
      }
    );
    expect(generic403.billingEnabled).toBeUndefined();
    expect(generic403.jwtSynced).toBe(false);
  });

  test("GET /api/billing/entitlement serializes billingEnabled as true, false, or null when unprobed", async () => {
    const base = {
      isAuthenticated: true,
      userId: "user_1",
      plan: "free",
      isPro: false,
      features: {
        managed_infrastructure: false,
        managed_outbound: false,
        managed_spam_ai: false,
        email_support: false,
      },
      subscription: null,
      jwtSynced: true,
    };

    const req = new NextRequest(
      "https://mail.hustlelaunch.com/api/billing/entitlement?fresh=1"
    );

    const disabledBody = await (
      await handleEntitlementGet(req, {
        getEntitlement: async () => ({ ...base, billingEnabled: false }),
      })
    ).json();
    expect(disabledBody.billingEnabled).toBe(false);

    const enabledBody = await (
      await handleEntitlementGet(req, {
        getEntitlement: async () => ({ ...base, billingEnabled: true }),
      })
    ).json();
    expect(enabledBody.billingEnabled).toBe(true);

    const unprobedBody = await (
      await handleEntitlementGet(
        new NextRequest("https://mail.hustlelaunch.com/api/billing/entitlement"),
        { getEntitlement: async () => ({ ...base }) }
      )
    ).json();
    expect(unprobedBody.billingEnabled).toBeNull();
  });

  test("BillingPanel state helpers prevent ?upgraded=1 lockup and preserve billingEnabled across outages", () => {
    expect(
      shouldInitBillingSync({
        upgradedParam: true,
        clerkEnabled: true,
        billingEnabled: false,
      })
    ).toBe(false);
    expect(
      shouldInitBillingSync({
        upgradedParam: true,
        clerkEnabled: true,
        billingEnabled: true,
      })
    ).toBe(true);
    expect(
      shouldInitBillingSync({
        upgradedParam: true,
        clerkEnabled: true,
        billingEnabled: undefined,
      })
    ).toBe(true);
    expect(
      shouldInitBillingSync({
        upgradedParam: false,
        clerkEnabled: true,
        billingEnabled: true,
      })
    ).toBe(false);
    expect(
      shouldInitBillingSync({
        upgradedParam: true,
        clerkEnabled: false,
        billingEnabled: true,
      })
    ).toBe(false);

    expect(resolveNextBillingEnabled(null, false)).toBe(false);
    expect(resolveNextBillingEnabled(undefined, false)).toBe(false);
    expect(resolveNextBillingEnabled(null, true)).toBe(true);
    expect(resolveNextBillingEnabled(undefined, true)).toBe(true);
    expect(resolveNextBillingEnabled(null, undefined)).toBeUndefined();
    expect(resolveNextBillingEnabled(undefined, undefined)).toBeUndefined();
    expect(resolveNextBillingEnabled(true, false)).toBe(true);
    expect(resolveNextBillingEnabled(false, true)).toBe(false);

    // mergeEntitlementUpdate preserves prior billingEnabled across transient undefined/null refresh
    const prevEntitlement = {
      isAuthenticated: true,
      userId: "u1",
      plan: "free",
      isPro: false,
      features: {
        managed_infrastructure: false,
        managed_outbound: false,
        managed_spam_ai: false,
        email_support: false,
      },
      subscription: null,
      jwtSynced: true,
      billingEnabled: false,
    };
    const mergedTransient = mergeEntitlementUpdate(prevEntitlement, {
      ...prevEntitlement,
      jwtSynced: false,
      billingEnabled: undefined,
    });
    expect(mergedTransient.billingEnabled).toBe(false);
    expect(mergedTransient.jwtSynced).toBe(false);

    // Also preserves billingEnabled across null (API response shape without isAuthenticated) & updates false -> true
    const mergedNullApi = mergeEntitlementUpdate(prevEntitlement, {
      userId: "u1",
      plan: "free",
      isPro: false,
      features: prevEntitlement.features,
      subscription: null,
      jwtSynced: true,
      billingEnabled: null,
    });
    expect(mergedNullApi.isAuthenticated).toBe(true);
    expect(mergedNullApi.billingEnabled).toBe(false);

    const mergedActivated = mergeEntitlementUpdate(prevEntitlement, {
      userId: "u1",
      plan: "pro",
      isPro: true,
      features: {
        managed_infrastructure: true,
        managed_outbound: true,
        managed_spam_ai: true,
        email_support: true,
      },
      subscription: null,
      jwtSynced: true,
      billingEnabled: true,
    });
    expect(mergedActivated.billingEnabled).toBe(true);
    expect(mergedActivated.isPro).toBe(true);

    // resolveUpgradedEffectAction prevents repeat-upgrade lockup & billingDisabled mid-sync clobber
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: false,
        billingDisabled: false,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: false,
        upgradedHandled: true,
      })
    ).toBe("reset_handled");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: true,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: false,
        upgradedHandled: false,
      })
    ).toBe("clear_disabled_noop");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: true,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: true,
        upgradedHandled: true,
      })
    ).toBe("noop");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: true,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: false,
        upgradedHandled: true,
      })
    ).toBe("noop");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: false,
        isLoaded: false,
        isSignedIn: false,
        syncInFlight: false,
        upgradedHandled: false,
      })
    ).toBe("noop");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: false,
        isLoaded: true,
        isSignedIn: false,
        syncInFlight: false,
        upgradedHandled: false,
      })
    ).toBe("clear_signed_out");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: false,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: false,
        upgradedHandled: false,
      })
    ).toBe("start_sync");
    expect(
      resolveUpgradedEffectAction({
        upgradedParam: true,
        billingDisabled: false,
        isLoaded: true,
        isSignedIn: true,
        syncInFlight: false,
        upgradedHandled: true,
      })
    ).toBe("noop");

    // Free user when billingEnabled=false finishes sync immediately even if expectProActivation was true
    expect(
      isBillingSyncComplete({
        expectProActivation: true,
        isPro: false,
        managedOutbound: false,
        jwtSynced: true,
        billingEnabled: false,
      })
    ).toBe(true);
    // Stale Pro JWT when billingEnabled=false stays incomplete until jwtSynced flips true
    expect(
      isBillingSyncComplete({
        expectProActivation: false,
        isPro: true,
        managedOutbound: true,
        jwtSynced: false,
        billingEnabled: false,
      })
    ).toBe(false);
    // Active billing (billingEnabled !== false): expectProActivation requires isPro + managedOutbound + jwtSynced
    expect(
      isBillingSyncComplete({
        expectProActivation: true,
        isPro: true,
        managedOutbound: true,
        jwtSynced: true,
        billingEnabled: true,
      })
    ).toBe(true);
    expect(
      isBillingSyncComplete({
        expectProActivation: true,
        isPro: true,
        managedOutbound: false,
        jwtSynced: true,
        billingEnabled: true,
      })
    ).toBe(false);
    expect(
      isBillingSyncComplete({
        expectProActivation: true,
        isPro: false,
        managedOutbound: false,
        jwtSynced: true,
        billingEnabled: null,
      })
    ).toBe(false);
    expect(
      isBillingSyncComplete({
        expectProActivation: false,
        isPro: false,
        managedOutbound: false,
        jwtSynced: true,
        billingEnabled: true,
      })
    ).toBe(true);
    expect(
      isBillingSyncComplete({
        expectProActivation: false,
        isPro: false,
        managedOutbound: false,
        jwtSynced: false,
        billingEnabled: undefined,
      })
    ).toBe(false);
  });

  test("getAllowedOrigins normalizes bare Vercel preview hostnames and rejects unsafe entries", () => {
    expect(getAllowedOrigins()).toEqual(DEFAULT_ALLOWED_ORIGINS);
    expect(
      getAllowedOrigins({ VERCEL_URL: "   ", VERCEL_BRANCH_URL: "" })
    ).toEqual(DEFAULT_ALLOWED_ORIGINS);

    const origins = getAllowedOrigins({
      VERCEL_URL: "codemail-web-abc123-hustle-launch.vercel.app",
      VERCEL_BRANCH_URL: "http://codemail-web-git-feat.vercel.app/ignored",
    });
    expect(origins).toContain("https://codemail-web-abc123-hustle-launch.vercel.app");
    expect(origins).toContain("http://codemail-web-git-feat.vercel.app");

    const previewResult = buildAfterAuthUrl({
      redirectUrl:
        "https://codemail-web-abc123-hustle-launch.vercel.app/dashboard/billing?plan=pro",
      allowedOrigins: origins,
    });
    expect(previewResult.afterAuthUrl).toBe("/dashboard/billing?plan=pro");

    // Bare host:port & origin deduplication
    const withPortAndDup = getAllowedOrigins({
      VERCEL_URL: "localhost:3001",
      VERCEL_BRANCH_URL: "https://mail.hustlelaunch.com",
    });
    expect(withPortAndDup).toContain("https://localhost:3001");
    expect(
      withPortAndDup.filter((o) => o === "https://mail.hustlelaunch.com").length
    ).toBe(1);

    // Malicious schemes, protocol-relative, userinfo, backslashes, whitespace, and invalid URLs are all ignored
    for (const bad of [
      "//evil.com",
      "/relative/path",
      "mail.hustlelaunch.com@evil.com",
      "bad host\n",
      "ftp://evil.com",
      "http:/bad",
      "javascript:alert(1)",
      "evil.com\\path",
      "http://[invalid",
    ]) {
      expect(getAllowedOrigins({ VERCEL_URL: bad })).toEqual(
        DEFAULT_ALLOWED_ORIGINS
      );
    }
  });

  test("normalizeConvexDeploymentUrl canonicalizes valid URLs and rejects .convex.site and crash-prone inputs", () => {
    expect(
      normalizeConvexDeploymentUrl("  HTTPS://rare-swan-648.convex.cloud///\n")
    ).toBe("https://rare-swan-648.convex.cloud");
    expect(
      normalizeConvexDeploymentUrl("https://frugal-oriole-112.convex.cloud")
    ).toBe("https://frugal-oriole-112.convex.cloud");
    expect(normalizeConvexDeploymentUrl("http://127.0.0.1:3210/")).toBe(
      "http://127.0.0.1:3210"
    );

    for (const invalid of [
      undefined,
      "",
      "   \n",
      "rare-swan-648.convex.cloud",
      "https://[invalid-url",
      "https:rare-swan-648.convex.cloud",
      "https:/rare-swan-648.convex.cloud",
      "https://rare-swan-648.convex.site",
      "https://RARE-SWAN-648.CONVEX.SITE/",
      "https://rare-swan-648.convex.site.",
      "https://rare-swan-648.convex.cloud/foo.convex.site",
      "wss://rare-swan-648.convex.cloud",
      "javascript:alert(1)",
      "https://user:pass@rare-swan-648.convex.cloud",
      "https://rare-swan-648.convex.cloud?foo=1",
      "https://rare-swan-648.convex.cloud?",
      "https://rare-swan-648.convex.cloud#frag",
      "https://rare-swan-648.convex.cloud#",
      "https://rare-swan-648.convex.cloud/\n/",
    ]) {
      expect(normalizeConvexDeploymentUrl(invalid)).toBeNull();
    }
  });

  test("POST /api/send test-mode relay guard trims whitespace-padded Clerk test keys", async () => {
    const makeSendReq = () =>
      new NextRequest("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mailboxId: "mb_1",
          to: "sink@example.invalid",
          subject: "Test",
          text: "Hello",
        }),
      });
    const proAuth = async () => ({
      userId: "user_pro",
      has: ({ feature }) => feature === "managed_outbound",
    });
    const okMailbox = async () => ({
      allowed: true,
      dkimVerified: true,
      role: "owner",
      address: "support@workspace.test",
      type: "shared",
    });

    for (const env of [
      {
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "  pk_test_padded",
        RESEND_API_KEY: "re_test_key",
      },
      {
        CLERK_SECRET_KEY: "  sk_test_padded",
        RESEND_API_KEY: "re_test_key",
      },
    ]) {
      const res = await handleSendPost(makeSendReq(), {
        getAuth: proAuth,
        resolveAuthorizedMailbox: okMailbox,
        getEnv: () => env,
      });
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.error).toBe(
        "Live outbound email sending is disabled in billing test mode"
      );
    }

    // Whitespace-only RESEND_API_KEY fails closed with 503; newline-padded RESEND_API_KEY & HUSTLEMAIL_DOMAIN are trimmed
    const blankKeyRes = await handleSendPost(makeSendReq(), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_123",
        RESEND_API_KEY: "   \n ",
      }),
    });
    expect(blankKeyRes.status).toBe(503);

    let capturedKey = "";
    let capturedFrom = "";
    const trimmedSendRes = await handleSendPost(makeSendReq(), {
      getAuth: proAuth,
      resolveAuthorizedMailbox: okMailbox,
      getEnv: () => ({
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_123",
        RESEND_API_KEY: " re_live_key \n",
        HUSTLEMAIL_DOMAIN: "   ",
        hustlemail_DOMAIN: " custom.hustlelaunch.com\n",
      }),
      sendEmail: async (apiKey, payload) => {
        capturedKey = apiKey;
        capturedFrom = payload.from;
        return { data: { id: "email_1" }, error: null };
      },
    });
    expect(trimmedSendRes.status).toBe(200);
    expect(capturedKey).toBe("re_live_key");
    expect(capturedFrom).toBe("HustleMail <noreply@custom.hustlelaunch.com>");

    // Webhook handler trims whitespace-only secret (500) and newline-padded secret (validates Svix cleanly)
    const blankWebhookRes = await handleClerkWebhookPost(
      new NextRequest("https://mail.hustlelaunch.com/api/webhooks/clerk", {
        method: "POST",
        body: "{}",
      }),
      { getSecret: () => "   \n" }
    );
    expect(blankWebhookRes.status).toBe(500);

    const rawSecret = "whsec_" + Buffer.from("0123456789abcdef").toString("base64");
    const wh = new Webhook(rawSecret);
    const bodyText = JSON.stringify({ type: "user.created", data: { id: "user_1" } });
    const msgId = "msg_trim_test";
    const ts = new Date();
    const sig = wh.sign(msgId, ts, bodyText);
    const paddedWebhookRes = await handleClerkWebhookPost(
      new NextRequest("https://mail.hustlelaunch.com/api/webhooks/clerk", {
        method: "POST",
        headers: {
          "svix-id": msgId,
          "svix-timestamp": String(Math.floor(ts.getTime() / 1000)),
          "svix-signature": sig,
        },
        body: bodyText,
      }),
      { getSecret: () => `  ${rawSecret}\n`, logger: () => {} }
    );
    expect(paddedWebhookRes.status).toBe(200);
  });

  test("POST /api/send enforces server-side mailboxId RBAC, locks replyTo, and fails closed on service unavailability", async () => {
    const makeReq = (body) =>
      new NextRequest("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    const proAuth = async () => ({
      userId: "user_pro",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "jwt_convex_token",
    });

    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      RESEND_API_KEY: "re_live_123",
      HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
    });

    // Rejects missing/invalid/blank/non-string mailboxId, whitespace body, bad headers, invalid base64, and arbitrary replyTo overrides with 400
    for (const badBody of [
      { to: "a@test.invalid", subject: "Hi", text: "Hello" }, // missing mailboxId must 400!
      { mailboxId: "", to: "a@test.invalid", subject: "Hi", text: "Hello" },
      { mailboxId: "   ", to: "a@test.invalid", subject: "Hi", text: "Hello" },
      { mailboxId: null, to: "a@test.invalid", subject: "Hi", text: "Hello" },
      { mailboxId: 123, to: "a@test.invalid", subject: "Hi", text: "Hello" },
      { mailboxId: "mb_1", to: "a@test.invalid", subject: "Hi", text: "   \n  " },
      { mailboxId: "mb_1", to: "a@test.invalid", subject: "Hi", text: "Body", inReplyTo: "<bad header>" },
      { mailboxId: "mb_1", to: "a@test.invalid", subject: "Hi", text: "Body", references: ["<ok@a.com>", "bad\r\nid"] },
      {
        mailboxId: "mb_1",
        to: "a@test.invalid",
        subject: "Hi",
        text: "Body",
        attachments: [{ filename: "bad.txt", content: "not-valid-base64!!!" }],
      },
      {
        mailboxId: "mb_1",
        replyTo: "spoof@victim.com",
        to: "a@test.invalid",
        subject: "Hi",
        text: "Hello",
      },
      {
        replyTo: "spoof@victim.com",
        to: "a@test.invalid",
        subject: "Hi",
        text: "Hello",
      },
    ]) {
      const res = await handleSendPost(makeReq(badBody), {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => {
          throw new Error("Should not resolve mailbox on 400");
        },
        sendEmail: async () => {
          throw new Error("Should not invoke Resend on 400");
        },
      });
      expect(res.status).toBe(400);
    }

    // Domain pending/suspended rejected with clear DNS 403 error BEFORE Resend
    const inactiveDomRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_pending",
        to: "sink@test.invalid",
        subject: "Hi",
        text: "Hello",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: false,
          role: "owner",
          address: null,
          type: "personal",
          reason: "domain_inactive",
        }),
        sendEmail: async () => {
          throw new Error("Should not invoke Resend on inactive domain");
        },
      }
    );
    expect(inactiveDomRes.status).toBe(403);
    expect((await inactiveDomRes.json()).error).toContain("DNS");

    // DKIM unverified (explicit reason OR omitted dkimVerified flag) fails closed with HTTP 403 before Resend
    const dkimUnverifiedRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_unverified_dkim",
        to: "sink@test.invalid",
        subject: "Hi",
        text: "Hello",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: false,
          role: "owner",
          address: null,
          type: "personal",
          dkimVerified: false,
          reason: "dkim_unverified",
        }),
        sendEmail: async () => {
          throw new Error("Should not invoke Resend when DKIM is unverified");
        },
      }
    );
    expect(dkimUnverifiedRes.status).toBe(403);
    expect((await dkimUnverifiedRes.json()).error).toContain("DKIM");

    const omittedDkimFlagRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_missing_flag",
        to: "sink@test.invalid",
        subject: "Hi",
        text: "Hello",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@workspace.test",
          type: "shared",
        }),
        sendEmail: async () => {
          throw new Error("Should fail closed when dkimVerified is omitted");
        },
      }
    );
    expect(omittedDkimFlagRes.status).toBe(403);
    expect((await omittedDkimFlagRes.json()).error).toContain("DKIM");

    // Default resolver fails closed (503) when NEXT_PUBLIC_CONVEX_URL missing or getToken returns null/throws
    const missingUrlRes = await handleSendPost(
      makeReq({ mailboxId: "mb_1", to: "sink@test.invalid", subject: "Hi", text: "Hello" }),
      { getAuth: proAuth, getEnv: liveEnv }
    );
    expect(missingUrlRes.status).toBe(503);

    const nullTokenRes = await handleSendPost(
      makeReq({ mailboxId: "mb_1", to: "sink@test.invalid", subject: "Hi", text: "Hello" }),
      {
        getAuth: async () => ({
          userId: "user_pro",
          has: ({ feature }) => feature === "managed_outbound",
          getToken: async () => {
            throw new Error("token error");
          },
        }),
        getEnv: () => ({
          ...liveEnv(),
          NEXT_PUBLIC_CONVEX_URL: "https://rare-swan-648.convex.cloud",
        }),
      }
    );
    expect(nullTokenRes.status).toBe(503);

    // Resolver throwing -> 503; resolver returning malformed address -> 403
    const throwResolverRes = await handleSendPost(
      makeReq({ mailboxId: "mb_1", to: "sink@test.invalid", subject: "Hi", text: "Hello" }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => {
          throw new Error("convex unreachable");
        },
      }
    );
    expect(throwResolverRes.status).toBe(503);

    const badAddrRes = await handleSendPost(
      makeReq({ mailboxId: "mb_1", to: "sink@test.invalid", subject: "Hi", text: "Hello" }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "bad\r\naddress",
          type: "personal",
        }),
      }
    );
    expect(badAddrRes.status).toBe(403);

    // Authorized non-alias member/owner derives replyTo, forwards In-Reply-To/References, and mints verifiable receipt
    let capturedPayload = null;
    const okRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_1",
        to: ["Sink@Test.Invalid", "sink@test.invalid"],
        subject: "Workspace test",
        text: "Hello internal sink",
        inReplyTo: "<orig-1@workspace.test>",
        references: ["<root@workspace.test>", "<orig-1@workspace.test>"],
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async ({ mailboxId, token }) => {
          expect(mailboxId).toBe("mb_1");
          expect(token).toBe("jwt_convex_token");
          return {
            allowed: true,
            dkimVerified: true,
            role: "owner",
            address: "support@workspace.test",
            type: "shared",
          };
        },
        sendEmail: async (_apiKey, payload) => {
          capturedPayload = payload;
          return { data: { id: "resend_msg_42" }, error: null };
        },
      }
    );
    expect(okRes.status).toBe(200);
    expect(capturedPayload?.from).toBe(
      "HustleMail <noreply@mail.hustlelaunch.com>"
    );
    expect(capturedPayload?.to).toEqual(["sink@test.invalid"]);
    expect(capturedPayload?.replyTo).toBe("support@workspace.test");
    expect(capturedPayload?.headers).toEqual({
      "In-Reply-To": "<orig-1@workspace.test>",
      References: "<root@workspace.test> <orig-1@workspace.test>",
    });
    const okJson = await okRes.json();
    expect(okJson.id).toBe("resend_msg_42");
    expect(typeof okJson.deliveryReceipt).toBe("string");
  });

  test("normalizeConvexSiteUrl derives .convex.site safely and rejects unsafe URLs", () => {
    expect(
      normalizeConvexSiteUrl("https://rare-swan-648.convex.cloud")
    ).toBe("https://rare-swan-648.convex.site");
    expect(
      normalizeConvexSiteUrl(
        "https://rare-swan-648.convex.cloud",
        "https://custom-123.convex.site/"
      )
    ).toBe("https://custom-123.convex.site");
    expect(normalizeConvexSiteUrl("https://evil.example.com")).toBeNull();
    expect(
      normalizeConvexSiteUrl(
        "https://rare-swan-648.convex.cloud",
        "https://user:pass@rare-swan-648.convex.site"
      )
    ).toBeNull();
    expect(
      normalizeConvexSiteUrl(
        "https://rare-swan-648.convex.cloud",
        "http://rare-swan-648.convex.site"
      )
    ).toBeNull();
  });

  test("POST /api/send blocks suppressed recipients (422 across to/cc/bcc), enforces storageId & inline attachment policy, and attaches HustleMail Resend tags", async () => {
    const proAuth = async () => ({
      userId: "user_pro",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "jwt_convex_token",
    });
    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      NEXT_PUBLIC_CONVEX_URL: "https://rare-swan-648.convex.cloud",
      RESEND_API_KEY: "re_live_secret_key",
      HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
    });
    const makeReq = (body) =>
      new NextRequest("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    // 1. Suppressed recipient in BCC blocks send with HTTP 422 before calling Resend
    let sendCalled = false;
    let passedRecipients = [];
    const suppressedRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_1",
        to: ["ok@workspace.test"],
        cc: ["cc@workspace.test"],
        bcc: ["suppressed@workspace.test"],
        subject: "Test",
        text: "Hello",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async ({ recipients }) => {
          passedRecipients = recipients;
          return {
            allowed: true,
            dkimVerified: true,
            role: "owner",
            address: "support@workspace.test",
            type: "shared",
            domainId: "dom_ws_1",
            maxAttachmentSize: 5 * 1024 * 1024,
            suppressedRecipients: ["suppressed@workspace.test"],
          };
        },
        sendEmail: async () => {
          sendCalled = true;
          return { data: { id: "should_not_send" }, error: null };
        },
      }
    );
    expect(passedRecipients).toEqual([
      "ok@workspace.test",
      "cc@workspace.test",
      "suppressed@workspace.test",
    ]);
    expect(suppressedRes.status).toBe(422);
    expect(suppressedRes.headers.get("cache-control")).toBe("no-store, private");
    expect(sendCalled).toBe(false);
    expect(await suppressedRes.json()).toMatchObject({
      suppressedRecipients: ["suppressed@workspace.test"],
    });

    // 2. Rejects duplicate storageId, disallowed inline .exe / .svg / 0-byte / active HTML payload
    for (const badAttPayload of [
      {
        mailboxId: "mb_1",
        to: "ok@workspace.test",
        subject: "Dup",
        text: "Hi",
        attachments: [{ storageId: "st_1" }, { storageId: "st_1" }],
      },
      {
        mailboxId: "mb_1",
        to: "ok@workspace.test",
        subject: "Exe",
        text: "Hi",
        attachments: [
          { filename: "run.exe", content: Buffer.from("abc").toString("base64"), contentType: "application/octet-stream" },
        ],
      },
      {
        mailboxId: "mb_1",
        to: "ok@workspace.test",
        subject: "Zero",
        text: "Hi",
        attachments: [
          { filename: "empty.pdf", content: "", contentType: "application/pdf" },
        ],
      },
      {
        mailboxId: "mb_1",
        to: "ok@workspace.test",
        subject: "Disguised HTML",
        text: "Hi",
        attachments: [
          {
            filename: "notes.txt",
            content: Buffer.from("<!DOCTYPE html><script>alert(1)</script>").toString("base64"),
            contentType: "text/plain",
          },
        ],
      },
      {
        mailboxId: "mb_1",
        to: "ok@workspace.test",
        subject: "CRLF MIME",
        text: "Hi",
        attachments: [
          {
            filename: "doc.pdf",
            content: Buffer.from("%PDF-1.7").toString("base64"),
            contentType: "application/pdf;\r\nX-Injected: 1",
          },
        ],
      },
    ]) {
      const badRes = await handleSendPost(makeReq(badAttPayload), {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          dkimVerified: true,
          role: "owner",
          address: "support@workspace.test",
          type: "shared",
          domainId: "dom_ws_1",
          maxAttachmentSize: 5 * 1024 * 1024,
          suppressedRecipients: [],
        }),
      });
      expect(badRes.status).toBe(400);
    }

    // 3. Stored attachment ({ storageId }) flow: fetches authoritative bytes, binds storageId in HMAC deliveryReceipt, sends HustleMail tags
    let capturedPayload = null;
    const storedOkRes = await handleSendPost(
      makeReq({
        mailboxId: "mb_1",
        to: ["ok@workspace.test"],
        subject: "Stored file",
        text: "See attached",
        attachments: [{ storageId: "st_pending_42" }],
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          dkimVerified: true,
          role: "owner",
          address: "support@workspace.test",
          type: "shared",
          domainId: "dom_ws_1",
          maxAttachmentSize: 5 * 1024 * 1024,
          suppressedRecipients: [],
        }),
        fetchPendingAttachment: async ({ mailboxId, storageId }) => {
          expect(mailboxId).toBe("mb_1");
          expect(storageId).toBe("st_pending_42");
          return {
            ok: true,
            attachment: {
              storageId: "st_pending_42",
              filename: "contract.pdf",
              contentType: "application/pdf",
              content: Buffer.from("%PDF-1.7 test"),
            },
          };
        },
        sendEmail: async (_apiKey, payload) => {
          capturedPayload = payload;
          return { data: { id: "resend_stored_1" }, error: null };
        },
      }
    );
    expect(storedOkRes.status).toBe(200);
    expect(capturedPayload.tags).toEqual([
      { name: "app", value: "hustlemail" },
      { name: "domain_id", value: "dom_ws_1" },
    ]);
    expect(capturedPayload.attachments[0].filename).toBe("contract.pdf");
    const storedJson = await storedOkRes.json();
    expect(storedJson.attachments).toEqual([
      {
        filename: "contract.pdf",
        contentType: "application/pdf",
        size: 13,
        storageId: "st_pending_42",
      },
    ]);
    const verified = await verifySentDeliveryReceipt({
      secret: "re_live_secret_key",
      receipt: storedJson.deliveryReceipt,
      payload: {
        userId: "user_pro",
        mailboxId: "mb_1",
        providerMessageId: "resend_stored_1",
        to: ["ok@workspace.test"],
        subject: "Stored file",
        bodyText: "See attached",
        attachments: [
          {
            filename: "contract.pdf",
            contentType: "application/pdf",
            size: 13,
            storageId: "st_pending_42",
          },
        ],
      },
    });
    expect(verified.ok).toBe(true);
  });

  test("GET /api/attachments/[messageId]/[index] enforces Clerk auth, param validation, .convex.site Bearer forwarding, streaming, and hardened download headers", async () => {
    const makeGetReq = (path) =>
      new NextRequest(`https://mail.hustlelaunch.com${path}`, { method: "GET" });
    const env = () => ({
      NEXT_PUBLIC_CONVEX_URL: "https://rare-swan-648.convex.cloud",
    });

    // 1. Unauthenticated -> 401 with private no-store
    const unauthRes = await handleAttachmentDownloadGet(
      makeGetReq("/api/attachments/msg_1/0"),
      { messageId: "msg_1", index: "0" },
      {
        getAuth: async () => ({ userId: null }),
        getEnv: env,
      }
    );
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("cache-control")).toBe("private, no-store");
    expect(unauthRes.headers.get("vary")).toBe("Cookie, Authorization");

    // 2. Invalid index or messageId -> 400 (never calls upstream)
    const authed = async () => ({
      userId: "user_1",
      getToken: async () => "convex_jwt_abc",
    });
    for (const bad of [
      { messageId: "../etc", index: "0" },
      { messageId: "msg_1", index: "-1" },
      { messageId: "msg_1", index: "abc" },
      { messageId: "msg_1", index: "50" },
    ]) {
      const badRes = await handleAttachmentDownloadGet(
        makeGetReq("/api/attachments/bad/0"),
        bad,
        {
          getAuth: authed,
          getEnv: env,
          fetchImpl: async () => {
            throw new Error("Should not fetch upstream on invalid params");
          },
        }
      );
      expect(badRes.status).toBe(400);
    }

    // 3. Upstream 404 (unauthorized/missing) -> 404
    const notFoundRes = await handleAttachmentDownloadGet(
      makeGetReq("/api/attachments/msg_other/0"),
      { messageId: "msg_other", index: "0" },
      {
        getAuth: authed,
        getEnv: env,
        fetchImpl: async () => new Response(null, { status: 404 }),
      }
    );
    expect(notFoundRes.status).toBe(404);

    // 4. Authorized 200 streams body directly with hardened headers & forces octet-stream on unsafe MIME
    let capturedUrl = "";
    let capturedInit = null;
    const okRes = await handleAttachmentDownloadGet(
      makeGetReq("/api/attachments/msg_1/0"),
      { messageId: "msg_1", index: "0" },
      {
        getAuth: authed,
        getEnv: env,
        fetchImpl: async (url, init) => {
          capturedUrl = String(url);
          capturedInit = init;
          return new Response("PDF_BYTES", {
            status: 200,
            headers: {
              "content-type": "text/html",
              "content-disposition":
                "attachment; filename=\"evil_.pdf\"; filename*=UTF-8''evil%E2%80%AE.pdf",
              "content-length": "9",
            },
          });
        },
      }
    );
    expect(okRes.status).toBe(200);
    expect(capturedUrl).toBe(
      "https://rare-swan-648.convex.site/attachments/download?messageId=msg_1&index=0"
    );
    expect(capturedInit.headers.Authorization).toBe("Bearer convex_jwt_abc");
    expect(capturedInit.redirect).toBe("error");
    expect(okRes.headers.get("content-type")).toBe("application/octet-stream");
    expect(okRes.headers.get("content-disposition")).toContain("attachment;");
    expect(okRes.headers.get("content-disposition")).not.toContain("\u202e");
    expect(okRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(okRes.headers.get("content-security-policy")).toBe(
      "default-src 'none'; sandbox"
    );
    expect(okRes.headers.get("cache-control")).toBe("private, no-store");
    expect(okRes.headers.get("x-frame-options")).toBe("DENY");
    expect(okRes.headers.get("vary")).toBe("Cookie, Authorization");
    expect(await okRes.text()).toBe("PDF_BYTES");
  });

  test("POST /api/send (deliveryMode: 'queued') enforces Pro gate, idempotencyKey, no inline base64, server-only 5m enqueueToken, 202/409/422/429, and never leaks token", async () => {
    const makeReq = (body) =>
      new NextRequest("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const proAuth = async () => ({
      userId: "user_pro_q",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "convex_jwt_q",
    });
    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      RESEND_API_KEY: "re_live_queue_secret_key",
      HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
    });
    const okMailbox = async () => ({
      allowed: true,
      dkimVerified: true,
      role: "owner",
      address: "support@workspace.test",
      type: "shared",
      domainId: "dom_q_1",
      maxAttachmentSize: 5 * 1024 * 1024,
      suppressedRecipients: [],
    });

    // 1. Missing/invalid idempotencyKey -> 400
    expect(
      (
        await handleSendPost(
          makeReq({
            deliveryMode: "queued",
            mailboxId: "mb_q_1",
            to: "alice@partner.test",
            subject: "Queued",
            text: "Hello",
          }),
          { getAuth: proAuth, getEnv: liveEnv, resolveAuthorizedMailbox: okMailbox }
        )
      ).status
    ).toBe(400);

    // 2. Inline base64 attachment rejected in queued mode -> 400
    expect(
      (
        await handleSendPost(
          makeReq({
            deliveryMode: "queued",
            mailboxId: "mb_q_1",
            idempotencyKey: "idem_inline_reject_1",
            to: "alice@partner.test",
            subject: "Queued",
            text: "Hello",
            attachments: [
              {
                filename: "inline.txt",
                content: Buffer.from("hi").toString("base64"),
                contentType: "text/plain",
              },
            ],
          }),
          { getAuth: proAuth, getEnv: liveEnv, resolveAuthorizedMailbox: okMailbox }
        )
      ).status
    ).toBe(400);

    // 3. Billing test mode blocked -> 503
    expect(
      (
        await handleSendPost(
          makeReq({
            deliveryMode: "queued",
            mailboxId: "mb_q_1",
            idempotencyKey: "idem_test_block_1",
            to: "alice@partner.test",
            subject: "Queued",
            text: "Hello",
          }),
          {
            getAuth: proAuth,
            getEnv: () => ({
              NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_abc",
              RESEND_API_KEY: "re_test_123",
            }),
            resolveAuthorizedMailbox: okMailbox,
          }
        )
      ).status
    ).toBe(503);

    // 4. Valid queued send -> 202 with verifiable server-only enqueueToken (NEVER exposed in HTTP JSON!)
    let capturedEnqueue = null;
    const queuedRes = await handleSendPost(
      makeReq({
        deliveryMode: "queued",
        mailboxId: "mb_q_1",
        idempotencyKey: "idem_queued_ok_01",
        draftId: "draft_1",
        composeKey: "ck_1",
        to: ["alice@partner.test"],
        cc: ["cc@partner.test"],
        bcc: ["secret@partner.test"],
        subject: "Resilient send",
        text: "Hello world",
        html: "<p>Hello world</p>",
        attachments: [{ storageId: "st_queued_1" }],
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: okMailbox,
        enqueueOutbound: async ({ payload }) => {
          capturedEnqueue = payload;
          return {
            queueId: "oq_202_1",
            status: "queued",
            idempotencyKey: payload.idempotencyKey,
            deduplicated: false,
          };
        },
      }
    );
    expect(queuedRes.status).toBe(202);
    expect(queuedRes.headers.get("cache-control")).toBe("no-store, private");
    const queuedJson = await queuedRes.json();
    expect(queuedJson).toEqual({
      success: true,
      queued: true,
      queueId: "oq_202_1",
      status: "queued",
      idempotencyKey: "idem_queued_ok_01",
      deduplicated: false,
    });
    expect("enqueueToken" in queuedJson).toBe(false);
    expect(typeof capturedEnqueue.enqueueToken).toBe("string");
    expect(JSON.stringify(queuedJson)).not.toContain(capturedEnqueue.enqueueToken);

    const verifiedTok = await verifyOutboundEnqueueToken({
      secret: "re_live_queue_secret_key",
      token: capturedEnqueue.enqueueToken,
      payload: {
        userId: "user_pro_q",
        mailboxId: "mb_q_1",
        idempotencyKey: "idem_queued_ok_01",
        fromAddress: "HustleMail <noreply@mail.hustlelaunch.com>",
        to: ["alice@partner.test"],
        cc: ["cc@partner.test"],
        bcc: ["secret@partner.test"],
        subject: "Resilient send",
        bodyText: "Hello world",
        bodyHtml: "<p>Hello world</p>",
        attachmentStorageIds: ["st_queued_1"],
        draftId: "draft_1",
        composeKey: "ck_1",
      },
    });
    expect(verifiedTok.ok).toBe(true);

    // 5. Idempotency conflict -> 409, Queue full -> 429
    const conflictRes = await handleSendPost(
      makeReq({
        deliveryMode: "queued",
        mailboxId: "mb_q_1",
        idempotencyKey: "idem_conflict_1",
        to: "alice@partner.test",
        subject: "Conflict",
        text: "Body",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: okMailbox,
        enqueueOutbound: async () => {
          throw new Error("Conflict: Idempotency key already used with different message content");
        },
      }
    );
    expect(conflictRes.status).toBe(409);

    const fullRes = await handleSendPost(
      makeReq({
        deliveryMode: "queued",
        mailboxId: "mb_q_1",
        idempotencyKey: "idem_full_1",
        to: "alice@partner.test",
        subject: "Full",
        text: "Body",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: okMailbox,
        enqueueOutbound: async () => {
          throw new Error("Outbound queue is full (maximum 30 queued messages per mailbox).");
        },
      }
    );
    expect(fullRes.status).toBe(429);
  });

  test("POST /api/send/retry enforces 401/403 Pro/400/503/uniform-403/409/429 and mints single-use expectedManualRetryCount HMAC token", async () => {
    const makeRetryReq = (body) =>
      new NextRequest("https://mail.hustlelaunch.com/api/send/retry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const proAuth = async () => ({
      userId: "user_pro_r",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "convex_jwt_r",
    });
    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      RESEND_API_KEY: "re_live_retry_secret_key",
    });

    // 401 unauth
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_1" }), {
          getAuth: async () => ({ userId: null, has: () => false }),
          getEnv: liveEnv,
        })
      ).status
    ).toBe(401);

    // 403 Free user
    const freeRes = await handleSendRetryPost(makeRetryReq({ queueId: "oq_1" }), {
      getAuth: async () => ({ userId: "user_free", has: () => false }),
      getEnv: liveEnv,
    });
    expect(freeRes.status).toBe(403);
    expect((await freeRes.json()).upgradeUrl).toBe("/dashboard/billing");

    // 400 invalid queueId
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "../bad" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
        })
      ).status
    ).toBe(400);

    // 503 test mode
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_1" }), {
          getAuth: proAuth,
          getEnv: () => ({
            NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_123",
            RESEND_API_KEY: "re_test_123",
          }),
        })
      ).status
    ).toBe(503);

    // Fail-closed 503 when Convex unavailable
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_other" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
          getRetryState: async () => null,
        })
      ).status
    ).toBe(503);

    // Uniform 403 when missing or not sender
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_other" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
          getRetryState: async () => ({ allowed: false, reason: "unauthorized" }),
        })
      ).status
    ).toBe(403);

    // 409 when already sent
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_sent" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
          getRetryState: async () => ({
            allowed: false,
            reason: "already_sent",
          }),
        })
      ).status
    ).toBe(409);

    // 429 on cooldown / max retries & 422 on suppressed recipient
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_cool" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
          getRetryState: async () => ({ allowed: false, reason: "cooldown" }),
        })
      ).status
    ).toBe(429);
    expect(
      (
        await handleSendRetryPost(makeRetryReq({ queueId: "oq_sup" }), {
          getAuth: proAuth,
          getEnv: liveEnv,
          getRetryState: async () => ({
            allowed: false,
            reason: "suppressed",
            suppressedRecipients: ["bounced@partner.test"],
          }),
        })
      ).status
    ).toBe(422);

    // 200 success: mints verifiable retryToken bound to expectedManualRetryCount=2 and NEVER exposes token
    let capturedRetryArgs = null;
    const okRes = await handleSendRetryPost(makeRetryReq({ queueId: "oq_fail_1" }), {
      getAuth: proAuth,
      getEnv: liveEnv,
      getRetryState: async () => ({
        allowed: true,
        queueId: "oq_fail_1",
        mailboxId: "mb_1",
        status: "failed",
        manualRetryCount: 2,
      }),
      executeRetry: async (args) => {
        capturedRetryArgs = args;
        return {
          queueId: args.queueId,
          status: "queued",
          manualRetryCount: 3,
        };
      },
    });
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson).toEqual({
      success: true,
      queueId: "oq_fail_1",
      status: "queued",
      manualRetryCount: 3,
    });
    expect("retryToken" in okJson).toBe(false);
    expect(JSON.stringify(okJson)).not.toContain(capturedRetryArgs.retryToken);

    const verifiedRetryTok = await verifyOutboundRetryToken({
      secret: "re_live_retry_secret_key",
      token: capturedRetryArgs.retryToken,
      payload: {
        userId: "user_pro_r",
        queueId: "oq_fail_1",
        expectedManualRetryCount: 2,
      },
    });
    expect(verifiedRetryTok.ok).toBe(true);
  });

  test("POST /api/domains/resend enforces Clerk auth, Pro entitlement, JSON/ID validation, test-mode guard, HMAC token minting, uniform 403, 409, and 429 Retry-After", async () => {
    const makeResendReq = (body, rawBody) =>
      new NextRequest("https://mail.hustlelaunch.com/api/domains/resend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: rawBody !== undefined ? rawBody : JSON.stringify(body),
      });

    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      CLERK_SECRET_KEY: "sk_live_abc",
      NEXT_PUBLIC_CONVEX_URL: "https://rare-swan-648.convex.cloud",
      RESEND_API_KEY: "re_live_domain_sync_secret",
    });

    const proPlanAuth = async () => ({
      userId: "user_pro_plan",
      has: ({ plan }) => plan === "pro",
      getToken: async () => "convex_jwt_1",
    });
    const managedOutboundAuth = async () => ({
      userId: "user_pro_feat",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "convex_jwt_2",
    });

    // 401 unauthenticated
    const r401 = await handleDomainsResendPost(
      makeResendReq({ action: "sync", domainId: "dom_1" }),
      {
        getAuth: async () => ({ userId: null, has: () => false, getToken: async () => null }),
        getEnv: liveEnv,
      }
    );
    expect(r401.status).toBe(401);
    expect(r401.headers.get("cache-control")).toBe("no-store, private");
    expect(r401.headers.get("x-content-type-options")).toBe("nosniff");

    // 403 non-Pro with /dashboard/billing upgradeUrl
    const r403Free = await handleDomainsResendPost(
      makeResendReq({ action: "sync", domainId: "dom_1" }),
      {
        getAuth: async () => ({ userId: "user_free", has: () => false, getToken: async () => "jwt" }),
        getEnv: liveEnv,
      }
    );
    expect(r403Free.status).toBe(403);
    expect((await r403Free.json()).upgradeUrl).toBe("/dashboard/billing");

    // 400 malformed JSON, invalid action, invalid domainId
    expect(
      (await handleDomainsResendPost(makeResendReq(null, "{bad"), { getAuth: proPlanAuth, getEnv: liveEnv })).status
    ).toBe(400);
    expect(
      (await handleDomainsResendPost(makeResendReq({ action: "delete", domainId: "dom_1" }), { getAuth: proPlanAuth, getEnv: liveEnv })).status
    ).toBe(400);
    expect(
      (await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "bad/id" }), { getAuth: proPlanAuth, getEnv: liveEnv })).status
    ).toBe(400);

    // 503 Clerk test-mode guard (unless ALLOW_TEST_BILLING_SEND === "true")
    const rTestMode = await handleDomainsResendPost(
      makeResendReq({ action: "sync", domainId: "dom_1" }),
      {
        getAuth: proPlanAuth,
        getEnv: () => ({ ...liveEnv(), NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_xyz" }),
      }
    );
    expect(rTestMode.status).toBe(503);

    // 401 when Clerk Convex JWT unavailable
    const rNoJwt = await handleDomainsResendPost(
      makeResendReq({ action: "sync", domainId: "dom_1" }),
      {
        getAuth: async () => ({ userId: "user_pro", has: ({ plan }) => plan === "pro", getToken: async () => null }),
        getEnv: liveEnv,
      }
    );
    expect(rNoJwt.status).toBe(401);

    // 200 success for BOTH plan:"pro" and feature:"managed_outbound"; mints verifiable HMAC token and never leaks it
    let capturedSyncArgs = null;
    const nowMs = Date.UTC(2026, 11, 14, 16, 0, 0);
    for (const authFn of [proPlanAuth, managedOutboundAuth]) {
      const okRes = await handleDomainsResendPost(
        makeResendReq({ action: "sync", domainId: "dom_sync_1" }),
        {
          getAuth: authFn,
          getEnv: liveEnv,
          nowMs: () => nowMs,
          callSync: async (args) => {
            capturedSyncArgs = args;
            return {
              resendDomainId: "re_dom_123",
              resendStatus: "pending",
              resendRawStatus: "not_started",
              resendRegion: "us-east-1",
              resendReturnPath: "send.acme.com",
              resendRecords: [
                { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=KEY", ttl: "Auto", status: "not_started" },
              ],
              resendSyncedAt: nowMs,
              resendNextCheckAt: nowMs + 120_000,
              source: "created",
            };
          },
        }
      );
      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.success).toBe(true);
      expect(okJson.domain.resendDomainId).toBe("re_dom_123");
      expect(JSON.stringify(okJson)).not.toContain(capturedSyncArgs.proGateToken);
      expect(JSON.stringify(okJson)).not.toContain("re_live_domain_sync_secret");
    }

    const verifiedTok = await verifyProGateToken({
      secret: "re_live_domain_sync_secret",
      token: capturedSyncArgs.proGateToken,
      payload: {
        userId: "user_pro_feat",
        mailboxId: "domain:dom_sync_1",
        action: "domains:resendSync",
        targetId: "dom_sync_1",
      },
      nowMs: nowMs + 1000,
    });
    expect(verifiedTok).toEqual({ ok: true });

    // Error mapping: uniform 403 on foreign/malformed Convex ID, 409 on ownership/conflict, 429 cooldown vs daily cap, 503 on restricted/secret misconfig, 502 masked
    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_foreign" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("Unauthorized: Domain not found or access denied");
          },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_wrong_table" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("ArgumentValidationError: Expected ID for table domains");
          },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("Resend sync error [dns_ownership_required]: Verify your HustleMail MX, SPF, and 2048-bit DKIM");
          },
        })
      ).status
    ).toBe(409);

    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("Resend sync or verification is already in progress for this domain");
          },
        })
      ).status
    ).toBe(409);

    const r429 = await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
      getAuth: proPlanAuth,
      getEnv: liveEnv,
      callSync: async () => {
        throw new Error("Resend sync error [rate_limited]: rate limit reached (retry_after_ms:45000)");
      },
    });
    expect(r429.status).toBe(429);
    expect(r429.headers.get("retry-after")).toBe("45");

    const r429Daily = await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
      getAuth: proPlanAuth,
      getEnv: liveEnv,
      callSync: async () => {
        throw new Error("Daily Resend domain sync limit reached (max 20 per day)");
      },
    });
    expect(r429Daily.status).toBe(429);
    expect(r429Daily.headers.get("retry-after")).toBeNull();

    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("Resend sync error [restricted_api_key]: restricted");
          },
        })
      ).status
    ).toBe(503);

    expect(
      (
        await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
          getAuth: proPlanAuth,
          getEnv: liveEnv,
          callSync: async () => {
            throw new Error("Unauthorized: Pro feature verification unavailable");
          },
        })
      ).status
    ).toBe(503);

    const r502 = await handleDomainsResendPost(makeResendReq({ action: "sync", domainId: "dom_1" }), {
      getAuth: proPlanAuth,
      getEnv: liveEnv,
      callSync: async () => {
        throw new Error("Secret internal stack trace re_leak_value");
      },
    });
    expect(r502.status).toBe(502);
    expect(JSON.stringify(await r502.json())).not.toContain("re_leak_value");
  });

  test("POST /api/send & POST /api/send/retry enforce Resend custom-domain gate while preserving fallback sender", async () => {
    const proAuth = async () => ({
      userId: "user_pro_send",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "convex_jwt",
    });
    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      CLERK_SECRET_KEY: "sk_live_abc",
      RESEND_API_KEY: "re_live_send_secret",
      HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
    });
    const makeSendReq = (body) =>
      new NextRequest("https://mail.hustlelaunch.com/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    // 1. resendVerified === false -> keeps fallback `HustleMail <noreply@mail.hustlelaunch.com>`
    let sentFallbackFrom = null;
    const resFallback = await handleSendPost(
      makeSendReq({ mailboxId: "mb_1", to: "dest@partner.test", subject: "Hi", text: "Hello" }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@acme.com",
          type: "shared",
          domainId: "dom_1",
          dkimVerified: true,
          resendVerified: false,
          suppressedRecipients: [],
        }),
        sendEmail: async (_apiKey, payload) => {
          sentFallbackFrom = payload.from;
          return { data: { id: "em_fallback_1" }, error: null };
        },
      }
    );
    expect(resFallback.status).toBe(200);
    expect(sentFallbackFrom).toBe("HustleMail <noreply@mail.hustlelaunch.com>");

    // 2. resendVerified === true -> sends directly from verified custom domain mailbox `support@acme.com`
    let sentCustomFrom = null;
    const resCustom = await handleSendPost(
      makeSendReq({ mailboxId: "mb_1", to: "dest@partner.test", subject: "Hi", text: "Hello" }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@acme.com",
          type: "shared",
          domainId: "dom_1",
          dkimVerified: true,
          resendVerified: true,
          suppressedRecipients: [],
        }),
        sendEmail: async (_apiKey, payload) => {
          sentCustomFrom = payload.from;
          return { data: { id: "em_custom_1" }, error: null };
        },
      }
    );
    expect(resCustom.status).toBe(200);
    expect(sentCustomFrom).toBe("support@acme.com");

    // 3a. Queued happy-path: selects custom fromAddress when resendVerified === true,
    //     and lowercased platform fallback when resendVerified === false (even with mixed-case HUSTLEMAIL_DOMAIN)
    let queuedCustomArgs = null;
    const resQueueCustom = await handleSendPost(
      makeSendReq({
        mailboxId: "mb_1",
        to: "dest@partner.test",
        subject: "Queued custom",
        text: "Hello",
        deliveryMode: "queued",
        idempotencyKey: "idem-custom-ok-1",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@acme.com",
          type: "shared",
          domainId: "dom_1",
          dkimVerified: true,
          resendVerified: true,
          suppressedRecipients: [],
        }),
        enqueueOutbound: async ({ payload }) => {
          queuedCustomArgs = payload;
          return { queueId: "oq_custom_ok", status: "queued", idempotencyKey: payload.idempotencyKey, deduplicated: false };
        },
      }
    );
    expect(resQueueCustom.status).toBe(202);
    expect(queuedCustomArgs.fromAddress).toBe("support@acme.com");
    const customEnqTokCheck = await verifyOutboundEnqueueToken({
      secret: "re_live_send_secret",
      token: queuedCustomArgs.enqueueToken,
      payload: {
        userId: "user_pro_send",
        mailboxId: "mb_1",
        idempotencyKey: "idem-custom-ok-1",
        fromAddress: "support@acme.com",
        to: ["dest@partner.test"],
        cc: [],
        bcc: [],
        subject: "Queued custom",
        bodyText: "Hello",
        attachmentStorageIds: [],
      },
    });
    expect(customEnqTokCheck.ok).toBe(true);

    let queuedFallbackArgs = null;
    const resQueueFallback = await handleSendPost(
      makeSendReq({
        mailboxId: "mb_1",
        to: "dest@partner.test",
        subject: "Queued fallback",
        text: "Hello",
        deliveryMode: "queued",
        idempotencyKey: "idem-fallback-ok-1",
      }),
      {
        getAuth: proAuth,
        getEnv: () => ({ ...liveEnv(), HUSTLEMAIL_DOMAIN: "Mail.HustleLaunch.COM" }),
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@acme.com",
          type: "shared",
          domainId: "dom_1",
          dkimVerified: true,
          resendVerified: false,
          suppressedRecipients: [],
        }),
        enqueueOutbound: async ({ payload }) => {
          queuedFallbackArgs = payload;
          return { queueId: "oq_fallback_ok", status: "queued", idempotencyKey: payload.idempotencyKey, deduplicated: false };
        },
      }
    );
    expect(resQueueFallback.status).toBe(202);
    expect(queuedFallbackArgs.fromAddress).toBe("HustleMail <noreply@mail.hustlelaunch.com>");

    // 3b. Queued send TOCTOU Resend revocation maps to HTTP 403 (not 502)
    const resQueueRevoked = await handleSendPost(
      makeSendReq({
        mailboxId: "mb_1",
        to: "dest@partner.test",
        subject: "Hi",
        text: "Hello",
        deliveryMode: "queued",
        idempotencyKey: "idem_revoked_01",
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        resolveAuthorizedMailbox: async () => ({
          allowed: true,
          role: "owner",
          address: "support@acme.com",
          type: "shared",
          domainId: "dom_1",
          dkimVerified: true,
          resendVerified: true,
          suppressedRecipients: [],
        }),
        enqueueOutbound: async () => {
          throw new Error("Domain must be verified in Resend before sending from this custom domain");
        },
      }
    );
    expect(resQueueRevoked.status).toBe(403);

    // 4a. POST /api/send/retry maps `reason: "resend_unverified"` and `"invalid_from"` to HTTP 403
    const retryRes = await handleSendRetryPost(
      new NextRequest("https://mail.hustlelaunch.com/api/send/retry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ queueId: "oq_custom_1" }),
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        getRetryState: async () => ({ allowed: false, reason: "resend_unverified" }),
      }
    );
    expect(retryRes.status).toBe(403);
    expect((await retryRes.json()).error).toContain("Resend");

    // 4b. POST /api/send/retry maps TOCTOU executeRetry Resend error to HTTP 403 (not 502)
    const retryToctouRes = await handleSendRetryPost(
      new NextRequest("https://mail.hustlelaunch.com/api/send/retry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ queueId: "oq_custom_2" }),
      }),
      {
        getAuth: proAuth,
        getEnv: liveEnv,
        getRetryState: async () => ({
          allowed: true,
          queueId: "oq_custom_2",
          status: "failed",
          manualRetryCount: 0,
          isUncertainExpired: false,
        }),
        executeRetry: async () => {
          throw new Error("Domain must be verified in Resend before retrying this message");
        },
      }
    );
    expect(retryToctouRes.status).toBe(403);
    expect((await retryToctouRes.json()).error).toContain("Resend");
  });

  test("POST /api/domains/test-email enforces auth, managed_outbound gate, strict body allowlist, verified primary self-email, rate limits, and end-to-end delivery via unmodified handleSendPost", async () => {
    const nowMs = Date.UTC(2026, 11, 14, 18, 0, 0);
    const liveEnv = () => ({
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_abc",
      CLERK_SECRET_KEY: "sk_live_abc",
      NEXT_PUBLIC_CONVEX_URL: "https://rare-swan-648.convex.cloud",
      RESEND_API_KEY: "hm_test_send_secret_value",
      HUSTLEMAIL_DOMAIN: "mail.hustlelaunch.com",
    });
    const managedOutboundAuth = async () => ({
      userId: "user_pro_owner",
      has: ({ feature }) => feature === "managed_outbound",
      getToken: async () => "convex_jwt_tok",
    });
    const makeTestEmailReq = (body, rawBody) =>
      new NextRequest("https://mail.hustlelaunch.com/api/domains/test-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: rawBody !== undefined ? rawBody : JSON.stringify(body),
      });

    // 0. Unit tests for extractVerifiedPrimaryEmailFromClerkUser (guards missing/unverified/secondary-only)
    expect(extractVerifiedPrimaryEmailFromClerkUser(null)).toBeNull();
    expect(
      extractVerifiedPrimaryEmailFromClerkUser({
        primaryEmailAddressId: null,
        emailAddresses: [{ id: "em_1", emailAddress: "a@example.com", verification: { status: "verified" } }],
      })
    ).toBeNull();
    expect(
      extractVerifiedPrimaryEmailFromClerkUser({
        primaryEmailAddressId: "em_1",
        emailAddresses: [
          { id: "em_1", emailAddress: "unverified@example.com", verification: { status: "unverified" } },
          { id: "em_2", emailAddress: "secondary@example.com", verification: { status: "verified" } },
        ],
      })
    ).toBeNull();
    expect(
      extractVerifiedPrimaryEmailFromClerkUser({
        primaryEmailAddressId: "em_1",
        emailAddresses: [
          { id: "em_1", emailAddress: "  Owner+Test@Example.ORG ", verification: { status: "verified" } },
        ],
      })
    ).toBe("owner+test@example.org");

    let claimCalled = 0;
    const neverClaim = async () => {
      claimCalled += 1;
      throw new Error("claimTestEmail must not be called");
    };
    let clerkLookupCalled = 0;
    const neverLookupClerk = async () => {
      clerkLookupCalled += 1;
      throw new Error("getVerifiedUserEmail must not be called");
    };

    // 1. 401 unauthenticated with hardened private headers
    const r401 = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: async () => ({ userId: null, has: () => false, getToken: async () => null }),
        getEnv: liveEnv,
        getVerifiedUserEmail: neverLookupClerk,
        claimTestEmail: neverClaim,
      }
    );
    expect(r401.status).toBe(401);
    expect(r401.headers.get("cache-control")).toBe("no-store, private");
    expect(r401.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r401.headers.get("vary")).toBe("Cookie, Authorization");

    // 2. 403 Free user AND 403 `plan: "pro"` WITHOUT `managed_outbound` feature (matches /api/send 1:1)
    for (const authFn of [
      async () => ({ userId: "user_free", has: () => false, getToken: async () => "jwt" }),
      async () => ({ userId: "user_plan_only", has: ({ plan }) => plan === "pro", getToken: async () => "jwt" }),
    ]) {
      const r403 = await handleDomainsTestEmailPost(
        makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
        {
          getAuth: authFn,
          getEnv: liveEnv,
          getVerifiedUserEmail: neverLookupClerk,
          claimTestEmail: neverClaim,
        }
      );
      expect(r403.status).toBe(403);
      expect((await r403.json()).upgradeUrl).toBe("/dashboard/billing");
    }

    // 3. 400 malformed JSON, invalid IDs, AND strict body key allowlist rejecting ANY recipient/sender/content field
    for (const req of [
      makeTestEmailReq(null, "{bad"),
      makeTestEmailReq([]),
      makeTestEmailReq({ domainId: "bad/id", mailboxId: "mb_1" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", to: "victim@evil.test" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", cc: ["victim@evil.test"] }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", bcc: ["victim@evil.test"] }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", recipient: "victim@evil.test" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", email: "victim@evil.test" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", from: "ceo@bank.test" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", replyTo: "evil@evil.test" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", subject: "Phish" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", text: "Click here" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", html: "<a href=x>Click</a>" }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", attachments: [] }),
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1", idempotencyKey: "fixed" }),
    ]) {
      const r400 = await handleDomainsTestEmailPost(req, {
        getAuth: managedOutboundAuth,
        getEnv: liveEnv,
        getVerifiedUserEmail: neverLookupClerk,
        claimTestEmail: neverClaim,
      });
      expect(r400.status).toBe(400);
    }

    // 4. 503 billing test-mode guard (incl. whitespace-padded pk_test_) and missing RESEND_API_KEY BEFORE claim/Clerk lookup
    const rTestMode = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: () => ({ ...liveEnv(), NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "  pk_test_padded  " }),
        getVerifiedUserEmail: neverLookupClerk,
        claimTestEmail: neverClaim,
      }
    );
    expect(rTestMode.status).toBe(503);

    const rNoKey = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: () => ({ ...liveEnv(), RESEND_API_KEY: "" }),
        getVerifiedUserEmail: neverLookupClerk,
        claimTestEmail: neverClaim,
      }
    );
    expect(rNoKey.status).toBe(503);

    // 5. 401 when Clerk Convex JWT unavailable (before Clerk Users lookup)
    const rNoJwt = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: async () => ({
          userId: "user_pro_owner",
          has: ({ feature }) => feature === "managed_outbound",
          getToken: async () => null,
        }),
        getEnv: liveEnv,
        getVerifiedUserEmail: neverLookupClerk,
        claimTestEmail: neverClaim,
      }
    );
    expect(rNoJwt.status).toBe(401);
    expect(clerkLookupCalled).toBe(0);

    // 6. 422 when primary email is missing/unverified, 503 when Clerk Users API fails (before claim)
    const rUnverifiedEmail = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: liveEnv,
        getVerifiedUserEmail: async () => ({ ok: false, reason: "missing_or_unverified" }),
        claimTestEmail: neverClaim,
      }
    );
    expect(rUnverifiedEmail.status).toBe(422);
    expect((await rUnverifiedEmail.json()).error).toContain("verified primary email");

    const rClerkDown = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: liveEnv,
        getVerifiedUserEmail: async () => ({ ok: false, reason: "lookup_failed" }),
        claimTestEmail: neverClaim,
      }
    );
    expect(rClerkDown.status).toBe(503);
    expect(claimCalled).toBe(0);

    // 7. Claim error mappings: uniform 403 on Unauthorized/ArgumentValidationError, 409 stale email, 422 suppression, 429 cooldown & daily cap
    for (const [msg, expectedStatus, expectedRetryAfter] of [
      ["Unauthorized: Domain not found or access denied", 403, null],
      ["ArgumentValidationError: Expected ID for table domains", 403, null],
      ["Account email mismatch: refresh your session and try again", 409, null],
      ["Domain must be active and DKIM-verified before sending a test email", 403, null],
      ["Domain is suspended and cannot send email", 403, null],
      ["Alias mailboxes cannot send email", 400, null],
      ["Cannot send to suppressed recipient(s): owner@example.org", 422, null],
      ["Please wait before sending another test email (retry_after_ms:42000)", 429, "42"],
      ["Daily test email limit reached (max 5 per day) (retry_after_ms:7200000)", 429, "7200"],
      ["Outbound queue is full (maximum 30 queued messages per mailbox).", 429, null],
      ["Unauthorized: Pro feature verification unavailable", 503, null],
    ]) {
      const res = await handleDomainsTestEmailPost(
        makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
        {
          getAuth: managedOutboundAuth,
          getEnv: liveEnv,
          nowMs: () => nowMs,
          getVerifiedUserEmail: async () => ({ ok: true, email: "owner@example.org" }),
          claimTestEmail: async () => {
            throw new Error(msg);
          },
        }
      );
      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get("retry-after")).toBe(expectedRetryAfter);
      if (expectedRetryAfter) {
        expect((await res.json()).retryAfterSeconds).toBe(Number(expectedRetryAfter));
      }
    }

    // 8. End-to-end execution through REAL unmodified `handleSendPost`!
    //    (a) Verified custom domain + special-char self-email proves HTML escaping, self-only `to`,
    //        verifiable `proGateToken`, exact `from`/`usingCustomDomain`, and zero token/receipt leaks.
    let capturedClaim = null;
    let capturedEnqueued = null;
    const okCustomRes = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: liveEnv,
        nowMs: () => nowMs,
        getVerifiedUserEmail: async () => ({ ok: true, email: "o'brien+test@example.org" }),
        claimTestEmail: async (args) => {
          capturedClaim = args;
          return {
            domainId: "dom_1",
            domainName: "acme.com",
            mailboxId: "mb_1",
            mailboxAddress: "support@acme.com",
            resendVerified: true,
            dailyUsed: 1,
            dailyLimit: 5,
          };
        },
        sendDeps: {
          resolveAuthorizedMailbox: async ({ recipients }) => {
            expect(recipients).toEqual(["o'brien+test@example.org"]);
            return {
              allowed: true,
              role: "owner",
              address: "support@acme.com",
              type: "shared",
              domainId: "dom_1",
              dkimVerified: true,
              resendVerified: true,
              suppressedRecipients: [],
            };
          },
          enqueueOutbound: async ({ payload }) => {
            capturedEnqueued = payload;
            return {
              queueId: "oq_test_custom_1",
              status: "queued",
              idempotencyKey: payload.idempotencyKey,
              deduplicated: false,
            };
          },
        },
      }
    );
    expect(okCustomRes.status).toBe(202);
    expect(okCustomRes.headers.get("cache-control")).toBe("no-store, private");
    expect(okCustomRes.headers.get("x-content-type-options")).toBe("nosniff");
    const okCustomJson = await okCustomRes.json();
    expect(okCustomJson).toEqual({
      success: true,
      queued: true,
      queueId: "oq_test_custom_1",
      status: "queued",
      to: "o'brien+test@example.org",
      from: "support@acme.com",
      replyTo: "support@acme.com",
      usingCustomDomain: true,
      dailyUsed: 1,
      dailyLimit: 5,
    });
    expect("deliveryReceipt" in okCustomJson).toBe(false);
    expect(JSON.stringify(okCustomJson)).not.toContain(capturedClaim.proGateToken);
    expect(JSON.stringify(okCustomJson)).not.toContain("hm_test_send_secret_value");

    // Verify minted proGateToken binds exact userId, mailboxId, domainId, and self email
    expect(
      await verifyProGateToken({
        secret: "hm_test_send_secret_value",
        token: capturedClaim.proGateToken,
        payload: {
          userId: "user_pro_owner",
          mailboxId: "mb_1",
          action: "domains:testEmail",
          targetId: buildDomainTestEmailTargetId("dom_1", "o'brien+test@example.org"),
        },
        nowMs: nowMs + 1000,
      })
    ).toEqual({ ok: true });

    // Verify real handleSendPost queued strictly to self with escaped HTML & fresh test: idempotency key
    expect(capturedEnqueued.to).toEqual(["o'brien+test@example.org"]);
    expect(capturedEnqueued.cc).toBeUndefined();
    expect(capturedEnqueued.bcc).toBeUndefined();
    expect(capturedEnqueued.fromAddress).toBe("support@acme.com");
    expect(capturedEnqueued.idempotencyKey).toMatch(/^test:[0-9a-f-]+$/);
    expect(capturedEnqueued.subject).toBe("HustleMail test email for acme.com");
    expect(capturedEnqueued.bodyHtml).toContain("o&#39;brien+test@example.org");
    expect(capturedEnqueued.bodyHtml).not.toContain("o'brien+test@example.org");

    //    (b) TOCTOU flip between claim (resendVerified: true) and live send (resendVerified: false):
    //        202 DTO MUST reflect handleSendPost's actual live fallback sender, NOT stale claim value!
    let capturedFallbackEnq = null;
    const toctouRes = await handleDomainsTestEmailPost(
      makeTestEmailReq({ domainId: "dom_1", mailboxId: "mb_1" }),
      {
        getAuth: managedOutboundAuth,
        getEnv: liveEnv,
        nowMs: () => nowMs + 70_000,
        getVerifiedUserEmail: async () => ({ ok: true, email: "owner@example.org" }),
        claimTestEmail: async () => ({
          domainId: "dom_1",
          domainName: "acme.com",
          mailboxId: "mb_1",
          mailboxAddress: "support@acme.com",
          resendVerified: true,
          dailyUsed: 2,
          dailyLimit: 5,
        }),
        sendDeps: {
          resolveAuthorizedMailbox: async () => ({
            allowed: true,
            role: "owner",
            address: "support@acme.com",
            type: "shared",
            domainId: "dom_1",
            dkimVerified: true,
            resendVerified: false,
            suppressedRecipients: [],
          }),
          enqueueOutbound: async ({ payload }) => {
            capturedFallbackEnq = payload;
            return {
              queueId: "oq_test_fallback_2",
              status: "queued",
              idempotencyKey: payload.idempotencyKey,
              deduplicated: false,
            };
          },
        },
      }
    );
    expect(toctouRes.status).toBe(202);
    const toctouJson = await toctouRes.json();
    expect(toctouJson.usingCustomDomain).toBe(false);
    expect(toctouJson.from).toBe("HustleMail <noreply@mail.hustlelaunch.com>");
    expect(capturedFallbackEnq.fromAddress).toBe("HustleMail <noreply@mail.hustlelaunch.com>");
  });
});
