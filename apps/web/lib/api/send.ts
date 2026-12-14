/**
 * Injectable handler for POST /api/send.
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Feature entitlement `managed_outbound` (403)
 *   3. JSON parse + recipient/subject/body/attachment validation (400) + locked server `from`
 *   4. Billing test-mode live-relay guard (503 unless ALLOW_TEST_BILLING_SEND=true)
 *   5. RESEND_API_KEY availability (503)
 *   6. Resend send (generic 5xx on upstream error)
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { Resend } from "resend";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";
import {
  queriesGetWritableMailboxForSendRef,
  type WritableMailboxForSendResult,
} from "@/lib/convex-api";

const EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;
const MAX_EMAIL_CHARS = 254;
const MAX_FILENAME_CHARS = 255;
const MAX_TOTAL_RECIPIENTS = 50;
const MAX_SUBJECT_CHARS = 998;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_ATTACHMENTS = 10;
const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_BASE64_ATTACHMENT_CHARS =
  Math.ceil((MAX_TOTAL_ATTACHMENT_BYTES * 4) / 3) + 4;

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  Vary: "Cookie, Authorization",
};

export interface SendAuthContext {
  userId: string | null;
  has: (params: { feature?: string; plan?: string }) => boolean;
  getToken?: (options?: { template?: string }) => Promise<string | null>;
}

export interface SendAttachmentInput {
  filename: string;
  content: string;
  contentType?: string;
}

export interface SendPayload {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text?: string;
  html?: string;
  replyTo?: string;
  attachments?: Array<{
    filename: string;
    content: Buffer;
    contentType?: string;
  }>;
}

export interface SendHandlerDeps {
  getAuth?: () => Promise<SendAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  resolveAuthorizedMailbox?: (args: {
    mailboxId: string;
    userId: string;
    token: string | null;
  }) => Promise<WritableMailboxForSendResult | null>;
  sendEmail?: (
    apiKey: string,
    payload: SendPayload
  ) => Promise<{ data?: { id?: string } | null; error?: { message?: string } | null }>;
}

function normalizeEmailList(input: unknown): string[] | null {
  if (input === undefined || input === null) return [];
  const rawList = Array.isArray(input) ? input : [input];
  if (rawList.length > MAX_TOTAL_RECIPIENTS) return null;
  const result: string[] = [];
  for (const item of rawList) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (
      !trimmed ||
      trimmed.length > MAX_EMAIL_CHARS ||
      CONTROL_CHAR_RE.test(trimmed) ||
      !EMAIL_RE.test(trimmed)
    ) {
      return null;
    }
    result.push(trimmed);
  }
  return result;
}

function isClerkTestMode(env: Record<string, string | undefined>): boolean {
  const pk = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "").trim();
  const sk = (env.CLERK_SECRET_KEY ?? "").trim();
  return pk.startsWith("pk_test_") || sk.startsWith("sk_test_");
}

async function defaultSendEmail(apiKey: string, payload: SendPayload) {
  const resend = new Resend(apiKey);
  return await resend.emails.send(payload as Parameters<Resend["emails"]["send"]>[0]);
}

export async function handleSendPost(
  request: NextRequest,
  deps: SendHandlerDeps = {}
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

  // 3. Parse and validate JSON payload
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

  const to = normalizeEmailList(body.to);
  const cc = normalizeEmailList(body.cc);
  const bcc = normalizeEmailList(body.bcc);

  if (!to || to.length === 0 || !cc || !bcc) {
    return NextResponse.json(
      { error: "Invalid or missing recipient email address" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  if (to.length + cc.length + bcc.length > MAX_TOTAL_RECIPIENTS) {
    return NextResponse.json(
      { error: `Maximum ${MAX_TOTAL_RECIPIENTS} total recipients allowed` },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  let mailboxId: string | undefined;
  if (body.mailboxId !== undefined) {
    if (
      typeof body.mailboxId !== "string" ||
      body.mailboxId.trim().length === 0 ||
      body.mailboxId.trim().length > 128 ||
      CONTROL_CHAR_RE.test(body.mailboxId)
    ) {
      return NextResponse.json(
        { error: "Invalid mailboxId" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    mailboxId = body.mailboxId.trim();
  }

  // Never allow unverified client-supplied replyTo overrides (prevents cross-tenant spoofing).
  // When mailboxId is supplied, replyTo is derived strictly from the authorized Convex mailbox.
  if (body.replyTo !== undefined && body.replyTo !== null && body.replyTo !== "") {
    return NextResponse.json(
      {
        error: mailboxId
          ? "replyTo is derived from the selected mailbox"
          : "Custom replyTo requires an authorized mailboxId",
      },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }
  let replyTo: string | undefined;

  if (
    typeof body.subject !== "string" ||
    body.subject.trim().length === 0 ||
    CONTROL_CHAR_RE.test(body.subject) ||
    body.subject.length > MAX_SUBJECT_CHARS
  ) {
    return NextResponse.json(
      { error: "Missing or invalid subject" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  const text = typeof body.text === "string" ? body.text : undefined;
  const html = typeof body.html === "string" ? body.html : undefined;
  if (!text && !html) {
    return NextResponse.json(
      { error: "Message body (text or html) is required" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  const bodyBytes =
    Buffer.byteLength(text ?? "", "utf8") + Buffer.byteLength(html ?? "", "utf8");
  if (bodyBytes > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Message body exceeds 256 KB limit" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  let parsedAttachments: SendPayload["attachments"];
  if (body.attachments !== undefined) {
    if (!Array.isArray(body.attachments)) {
      return NextResponse.json(
        { error: "Invalid attachments format" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    if (body.attachments.length > MAX_ATTACHMENTS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_ATTACHMENTS} attachments allowed` },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }

    let totalAttachmentBytes = 0;
    parsedAttachments = [];
    for (const rawAtt of body.attachments) {
      const att = rawAtt as Partial<SendAttachmentInput>;
      if (
        !att ||
        typeof att.filename !== "string" ||
        att.filename.trim().length === 0 ||
        att.filename.trim().length > MAX_FILENAME_CHARS ||
        UNSAFE_FILENAME_RE.test(att.filename) ||
        typeof att.content !== "string" ||
        att.content.length > MAX_BASE64_ATTACHMENT_CHARS
      ) {
        return NextResponse.json(
          { error: "Invalid attachment item" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      let safeContentType: string | undefined;
      if (att.contentType !== undefined) {
        if (
          typeof att.contentType !== "string" ||
          !MIME_TYPE_RE.test(att.contentType.trim())
        ) {
          return NextResponse.json(
            { error: "Invalid attachment contentType" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        safeContentType = att.contentType.trim();
      }

      const decoded = Buffer.from(att.content, "base64");
      totalAttachmentBytes += decoded.byteLength;
      if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
        return NextResponse.json(
          { error: "Total attachment size exceeds 10 MB limit" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      parsedAttachments.push({
        filename: att.filename.trim(),
        content: decoded,
        contentType: safeContentType,
      });
    }
  }

  // Reject client attempts to spoof an arbitrary `from` address on the shared Resend key
  if (body.from !== undefined && body.from !== null && body.from !== "") {
    return NextResponse.json(
      { error: "Custom sender addresses require verified domain configuration" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  // 3b. When mailboxId is supplied (webmail compose), enforce server-side Convex mailbox RBAC
  // (`member` or `owner`, non-alias) and lock `replyTo` strictly to the authorized mailbox address.
  if (mailboxId) {
    let token: string | null = null;
    if (getToken) {
      try {
        token = await getToken({ template: "convex" });
      } catch {
        token = null;
      }
    }

    const resolveMailboxFn =
      deps.resolveAuthorizedMailbox ??
      (async ({
        mailboxId: targetId,
        token: convexToken,
      }: {
        mailboxId: string;
        userId: string;
        token: string | null;
      }): Promise<WritableMailboxForSendResult | null> => {
        const convexUrl = normalizeConvexDeploymentUrl(
          env.NEXT_PUBLIC_CONVEX_URL
        );
        if (!convexUrl || !convexToken) return null;
        const client = new ConvexHttpClient(convexUrl);
        client.setAuth(convexToken);
        return await client.query(queriesGetWritableMailboxForSendRef, {
          mailboxId: targetId,
        });
      });

    let authz: WritableMailboxForSendResult | null;
    try {
      authz = await resolveMailboxFn({ mailboxId, userId, token });
    } catch {
      return NextResponse.json(
        { error: "Mailbox authorization service unavailable" },
        { status: 503, headers: PRIVATE_HEADERS }
      );
    }

    if (!authz) {
      return NextResponse.json(
        { error: "Mailbox authorization service unavailable" },
        { status: 503, headers: PRIVATE_HEADERS }
      );
    }

    if (
      !authz.allowed ||
      !authz.address ||
      authz.address.length > MAX_EMAIL_CHARS ||
      CONTROL_CHAR_RE.test(authz.address) ||
      !EMAIL_RE.test(authz.address)
    ) {
      return NextResponse.json(
        { error: "You do not have permission to send from this mailbox" },
        { status: 403, headers: PRIVATE_HEADERS }
      );
    }

    replyTo = authz.address;
  }

  // 4. Prevent live Resend relay abuse when Clerk billing runs on test keys (4242 test card)
  if (isClerkTestMode(env) && env.ALLOW_TEST_BILLING_SEND !== "true") {
    return NextResponse.json(
      { error: "Live outbound email sending is disabled in billing test mode" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  // 5. Ensure Resend API key is configured
  const resendApiKey = env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    return NextResponse.json(
      { error: "Email sending not configured" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  // 6. Lock `from` to server-configured sender domain and send via Resend
  const senderDomain =
    env.HUSTLEMAIL_DOMAIN?.trim() ||
    env.hustlemail_DOMAIN?.trim() ||
    "mail.hustlelaunch.com";
  const fromAddress = `HustleMail <noreply@${senderDomain}>`;

  try {
    const sendEmailFn = deps.sendEmail ?? defaultSendEmail;
    const { data, error } = await sendEmailFn(resendApiKey, {
      from: fromAddress,
      to,
      cc: cc.length > 0 ? cc : undefined,
      bcc: bcc.length > 0 ? bcc : undefined,
      subject: body.subject.trim(),
      text,
      html,
      replyTo,
      attachments: parsedAttachments,
    });

    if (error) {
      return NextResponse.json(
        { error: "Failed to deliver email" },
        { status: 502, headers: PRIVATE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, id: data?.id ?? null },
      { status: 200, headers: PRIVATE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to send email" },
      { status: 500, headers: PRIVATE_HEADERS }
    );
  }
}
