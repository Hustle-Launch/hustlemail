/**
 * Injectable handler for POST /api/send.
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Feature entitlement `managed_outbound` (403)
 *   3. JSON parse + mandatory `mailboxId` + recipient/subject/body/header/attachment validation (400) + locked server `from`
 *   4. Server-side Convex mailbox RBAC (`owner`/`member`, non-alias, `active` verified domain) + locked `replyTo` (403/503)
 *   5. Billing test-mode live-relay guard (503 unless ALLOW_TEST_BILLING_SEND=true)
 *   6. RESEND_API_KEY + receipt signing secret availability (503)
 *   7. Resend send (with validated `In-Reply-To`/`References` headers) + short-lived HMAC-SHA256 `deliveryReceipt`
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
import {
  resolveSentReceiptSecret,
  signSentDeliveryReceipt,
} from "@/lib/sent-receipt";

const EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const UNSAFE_FILENAME_RE = /[\u0000-\u001f\u007f"\\/;]/;
const MIME_TYPE_RE =
  /^[a-z0-9!#$&^_.+-]{1,64}\/[a-z0-9!#$&^_.+-]{1,64}$/i;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;
const PROVIDER_MSG_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const BASE64_BODY_RE = /^[A-Za-z0-9+/]*={0,2}$/;

const MAX_EMAIL_CHARS = 254;
const MAX_FILENAME_CHARS = 255;
const MAX_TOTAL_RECIPIENTS = 50;
const MAX_SUBJECT_CHARS = 998;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_ATTACHMENTS = 10;
const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BASE64_CHARS =
  Math.ceil((MAX_TOTAL_ATTACHMENT_BYTES * 4) / 3) + MAX_ATTACHMENTS * 4;
const MAX_REFERENCES_COUNT = 20;
const MAX_REFERENCES_HEADER_CHARS = 4096;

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
  headers?: Record<string, string>;
  attachments?: Array<{
    filename: string;
    content: Buffer;
    contentType?: string;
  }>;
}

export interface SendHandlerDeps {
  getAuth?: () => Promise<SendAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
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
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    if (typeof item !== "string") return null;
    const normalized = item.trim().toLowerCase();
    if (
      !normalized ||
      normalized.length > MAX_EMAIL_CHARS ||
      CONTROL_CHAR_RE.test(normalized) ||
      !EMAIL_RE.test(normalized)
    ) {
      return null;
    }
    const atIdx = normalized.indexOf("@");
    const local = atIdx > 0 ? normalized.slice(0, atIdx) : "";
    if (!local || local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
      return null;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

function isValidStrictBase64(raw: string): boolean {
  if (raw.length === 0) return true;
  if (raw.length % 4 !== 0) return false;
  if (!BASE64_BODY_RE.test(raw)) return false;
  const firstPad = raw.indexOf("=");
  if (firstPad !== -1 && firstPad < raw.length - 2) return false;
  return true;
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

  // Require an explicit mailboxId so every send passes server-side Convex mailbox RBAC
  if (
    typeof body.mailboxId !== "string" ||
    body.mailboxId.trim().length === 0 ||
    body.mailboxId.trim().length > 128 ||
    CONTROL_CHAR_RE.test(body.mailboxId)
  ) {
    return NextResponse.json(
      { error: "A valid mailboxId is required" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }
  const mailboxId = body.mailboxId.trim();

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

  // Never allow unverified client-supplied replyTo overrides (prevents cross-tenant spoofing).
  if (body.replyTo !== undefined && body.replyTo !== null && body.replyTo !== "") {
    return NextResponse.json(
      { error: "replyTo is derived from the selected mailbox" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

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
  const subject = body.subject.trim();

  const text = typeof body.text === "string" ? body.text : undefined;
  const html = typeof body.html === "string" ? body.html : undefined;
  if (!text?.trim() && !html?.trim()) {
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

  // Optional RFC 5322 threading headers (`In-Reply-To`, `References`)
  let cleanInReplyTo: string | undefined;
  if (body.inReplyTo !== undefined && body.inReplyTo !== null && body.inReplyTo !== "") {
    if (typeof body.inReplyTo !== "string") {
      return NextResponse.json(
        { error: "Invalid inReplyTo header" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    const trimmed = body.inReplyTo.trim();
    if (!HEADER_MESSAGE_ID_RE.test(trimmed)) {
      return NextResponse.json(
        { error: "Invalid inReplyTo header" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    cleanInReplyTo = trimmed;
  }

  let cleanReferences: string[] | undefined;
  if (body.references !== undefined && body.references !== null) {
    if (!Array.isArray(body.references) || body.references.length > MAX_REFERENCES_COUNT) {
      return NextResponse.json(
        { error: "Invalid references header" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    const refs: string[] = [];
    const seenRefs = new Set<string>();
    for (const item of body.references) {
      if (typeof item !== "string") {
        return NextResponse.json(
          { error: "Invalid references header" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      const trimmed = item.trim();
      if (!HEADER_MESSAGE_ID_RE.test(trimmed)) {
        return NextResponse.json(
          { error: "Invalid references header" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      if (!seenRefs.has(trimmed)) {
        seenRefs.add(trimmed);
        refs.push(trimmed);
      }
    }
    if (refs.length > 0) {
      const joined = refs.join(" ");
      if (joined.length > MAX_REFERENCES_HEADER_CHARS) {
        return NextResponse.json(
          { error: "References header exceeds maximum length" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      cleanReferences = refs;
    }
  }

  let parsedAttachments: SendPayload["attachments"];
  const receiptAttachments: Array<{
    filename: string;
    contentType: string;
    size: number;
  }> = [];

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

    let totalBase64Chars = 0;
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
        typeof att.content !== "string"
      ) {
        return NextResponse.json(
          { error: "Invalid attachment item" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      const rawBase64 = att.content.trim();
      totalBase64Chars += rawBase64.length;
      if (totalBase64Chars > MAX_TOTAL_BASE64_CHARS || !isValidStrictBase64(rawBase64)) {
        return NextResponse.json(
          { error: "Invalid or oversized attachment encoding" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      let canonicalContentType = "application/octet-stream";
      if (att.contentType !== undefined && att.contentType !== "") {
        if (typeof att.contentType !== "string") {
          return NextResponse.json(
            { error: "Invalid attachment contentType" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        const cleanedMime = att.contentType.split(";")[0].trim().toLowerCase();
        if (!MIME_TYPE_RE.test(cleanedMime)) {
          return NextResponse.json(
            { error: "Invalid attachment contentType" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        canonicalContentType = cleanedMime;
      }

      const decoded = Buffer.from(rawBase64, "base64");
      totalAttachmentBytes += decoded.byteLength;
      if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
        return NextResponse.json(
          { error: "Total attachment size exceeds 10 MB limit" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      const cleanFilename = att.filename.trim();
      parsedAttachments.push({
        filename: cleanFilename,
        content: decoded,
        contentType: canonicalContentType,
      });
      receiptAttachments.push({
        filename: cleanFilename,
        contentType: canonicalContentType,
        size: decoded.byteLength,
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

  // 4. Enforce server-side Convex mailbox RBAC (`owner`/`member`, non-alias, `active` domain)
  // and lock `replyTo` strictly to the authorized mailbox address.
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

  if (authz.reason === "domain_inactive") {
    return NextResponse.json(
      {
        error:
          "Verify your domain DNS records before sending email from this mailbox",
      },
      { status: 403, headers: PRIVATE_HEADERS }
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

  const replyTo = authz.address;

  // 5. Prevent live Resend relay abuse when Clerk billing runs on test keys (4242 test card)
  if (isClerkTestMode(env) && env.ALLOW_TEST_BILLING_SEND !== "true") {
    return NextResponse.json(
      { error: "Live outbound email sending is disabled in billing test mode" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  // 6. Ensure Resend API key and receipt signing secret are configured
  const resendApiKey = env.RESEND_API_KEY?.trim();
  const receiptSecret = resolveSentReceiptSecret(env);
  if (!resendApiKey || !receiptSecret) {
    return NextResponse.json(
      { error: "Email sending not configured" },
      { status: 503, headers: PRIVATE_HEADERS }
    );
  }

  // 7. Lock `from` to server-configured sender domain, forward validated threading headers,
  // send via Resend, and mint a short-lived HMAC-SHA256 delivery receipt for Sent persistence.
  const senderDomain =
    env.HUSTLEMAIL_DOMAIN?.trim() ||
    env.hustlemail_DOMAIN?.trim() ||
    "mail.hustlelaunch.com";
  const fromAddress = `HustleMail <noreply@${senderDomain}>`;

  const outboundHeaders: Record<string, string> = {};
  if (cleanInReplyTo) {
    outboundHeaders["In-Reply-To"] = cleanInReplyTo;
  }
  if (cleanReferences && cleanReferences.length > 0) {
    outboundHeaders["References"] = cleanReferences.join(" ");
  } else if (cleanInReplyTo) {
    outboundHeaders["References"] = cleanInReplyTo;
  }

  try {
    const sendEmailFn = deps.sendEmail ?? defaultSendEmail;
    const { data, error } = await sendEmailFn(resendApiKey, {
      from: fromAddress,
      to,
      cc: cc.length > 0 ? cc : undefined,
      bcc: bcc.length > 0 ? bcc : undefined,
      subject,
      text,
      html,
      replyTo,
      headers:
        Object.keys(outboundHeaders).length > 0 ? outboundHeaders : undefined,
      attachments: parsedAttachments,
    });

    if (error) {
      return NextResponse.json(
        { error: "Failed to deliver email" },
        { status: 502, headers: PRIVATE_HEADERS }
      );
    }

    const upstreamId = typeof data?.id === "string" ? data.id.trim() : "";
    const providerMessageId = PROVIDER_MSG_ID_RE.test(upstreamId)
      ? upstreamId
      : `srv-${crypto.randomUUID()}`;

    const deliveryReceipt = await signSentDeliveryReceipt({
      secret: receiptSecret,
      nowMs: deps.nowMs ? deps.nowMs() : undefined,
      payload: {
        userId,
        mailboxId,
        providerMessageId,
        to,
        cc,
        subject,
        bodyText: text,
        bodyHtml: html,
        inReplyTo: cleanInReplyTo ?? null,
        attachments: receiptAttachments,
      },
    });

    return NextResponse.json(
      {
        success: true,
        id: providerMessageId,
        deliveryReceipt,
        attachments: receiptAttachments,
      },
      { status: 200, headers: PRIVATE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to send email" },
      { status: 500, headers: PRIVATE_HEADERS }
    );
  }
}
