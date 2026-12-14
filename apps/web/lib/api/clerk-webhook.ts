/**
 * Injectable handler for POST /api/webhooks/clerk.
 * Lazily reads CLERK_WEBHOOK_SIGNING_SECRET || CLERK_WEBHOOK_SECRET on every request,
 * verifies Svix HMAC signatures, parses Clerk user + billing events, and logs zero PII.
 */

import { NextRequest, NextResponse } from "next/server";
import { Webhook } from "svix";
import { parseClerkBillingWebhookEvent } from "@/lib/billing";

export interface ClerkWebhookHandlerDeps {
  getSecret?: () => string | undefined;
  logger?: (message: string, meta: Record<string, unknown>) => void;
}

export async function handleClerkWebhookPost(
  request: NextRequest,
  deps: ClerkWebhookHandlerDeps = {}
): Promise<NextResponse> {
  const secret = deps.getSecret
    ? deps.getSecret()?.trim()
    : process.env.CLERK_WEBHOOK_SIGNING_SECRET?.trim() ||
      process.env.CLERK_WEBHOOK_SECRET?.trim();

  if (!secret) {
    return NextResponse.json(
      { error: "Webhook signing secret not configured" },
      { status: 500 }
    );
  }

  const svixId = request.headers.get("svix-id");
  const svixTimestamp = request.headers.get("svix-timestamp");
  const svixSignature = request.headers.get("svix-signature");

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json(
      { error: "Missing svix headers" },
      { status: 400 }
    );
  }

  const payload = await request.text();
  const wh = new Webhook(secret);

  let event: { type?: string; data?: Record<string, unknown> };
  try {
    event = wh.verify(payload, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as { type?: string; data?: Record<string, unknown> };
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const parsed = parseClerkBillingWebhookEvent(event);
  const log =
    deps.logger ??
    ((msg: string, meta: Record<string, unknown>) => console.info(msg, meta));

  // Strictly log non-PII event metadata only (no email/name/token logging).
  log("Clerk webhook processed", {
    svixId,
    category: parsed.category,
    eventType: parsed.eventType,
    objectId: parsed.objectId,
    clerkUserId: parsed.clerkUserId,
    planSlug: parsed.planSlug,
    status: parsed.status,
    entitledPro: parsed.entitledPro,
  });

  return NextResponse.json({
    received: true,
    svixId,
    eventType: parsed.eventType,
    category: parsed.category,
    planSlug: parsed.planSlug,
    status: parsed.status,
    entitledPro: parsed.entitledPro,
  });
}
