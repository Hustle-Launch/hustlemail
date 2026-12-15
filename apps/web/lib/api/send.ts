/**
 * Injectable handler for POST /api/send.
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Feature entitlement `managed_outbound` (403)
 *   3. JSON parse + mandatory `mailboxId` + recipient/subject/body/header/attachment validation (400) + locked server `from`
 *   4. Server-side Convex mailbox RBAC (`owner`/`member`, non-alias, `active` verified domain) +
 *      workspace suppression check (422 before Resend) + locked `replyTo` (403/503)
 *   5. Billing test-mode live-relay guard (503 unless ALLOW_TEST_BILLING_SEND=true)
 *   6. RESEND_API_KEY + receipt signing secret availability (503)
 *   7. Resolve authorized Convex File Storage pending attachments (`{ storageId }`, bounded concurrency,
 *      active-content sniff, clamped single/total caps) + Resend send (with validated `In-Reply-To`/
 *      `References` headers and server-derived `tags`) + short-lived HMAC-SHA256 `deliveryReceipt`
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { Resend } from "resend";
import {
  MAX_OUTBOUND_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  clampEffectiveSingleAttachmentMax,
  hasDisallowedActiveContentSignature,
  readBoundedChunks,
  validateAttachmentPolicy,
} from "@/lib/attachments";
import {
  normalizeConvexDeploymentUrl,
  normalizeConvexSiteUrl,
} from "@/lib/convex-url";
import {
  outboundEnqueueRef,
  queriesGetWritableMailboxForSendRef,
  type EnqueueOutboundResult,
  type WritableMailboxForSendResult,
} from "@/lib/convex-api";
import {
  resolveSentReceiptSecret,
  signOutboundEnqueueToken,
  signSentDeliveryReceipt,
} from "@/lib/sent-receipt";

const EMAIL_RE =
  /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const HEADER_MESSAGE_ID_RE = /^[\x21-\x7e]{1,998}$/;
const PROVIDER_MSG_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const STORAGE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9._:-]{8,128}$/;
const COMPOSE_KEY_RE = /^[a-zA-Z0-9._:-]{1,160}$/;
const RESEND_TAG_VAL_RE = /^[a-zA-Z0-9_-]{1,256}$/;
const BASE64_BODY_RE = /^[A-Za-z0-9+/]*={0,2}$/;

const MAX_EMAIL_CHARS = 254;
const MAX_TOTAL_RECIPIENTS = 50;
const MAX_SUBJECT_CHARS = 998;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_TOTAL_BASE64_CHARS =
  Math.ceil((MAX_TOTAL_ATTACHMENT_BYTES * 4) / 3) + MAX_OUTBOUND_ATTACHMENTS * 4;
const MAX_REFERENCES_COUNT = 20;
const MAX_REFERENCES_HEADER_CHARS = 4096;
const PENDING_ATTACHMENT_FETCH_TIMEOUT_MS = 8000;
const PENDING_ATTACHMENT_CONCURRENCY = 2;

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
  filename?: string;
  content?: string;
  contentType?: string;
  storageId?: string;
}

export interface ResolvedStoredAttachment {
  storageId: string;
  filename: string;
  contentType: string;
  content: Buffer;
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
  tags?: Array<{ name: string; value: string }>;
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
  /**
   * Internal-only flag passed exclusively by `handleDomainsTestEmailPost` so public
   * callers of `POST /api/send` cannot spoof the reserved `test:` idempotencyKey prefix.
   */
  allowReservedTestKeyPrefix?: boolean;
  resolveAuthorizedMailbox?: (args: {
    mailboxId: string;
    userId: string;
    token: string | null;
    recipients: string[];
  }) => Promise<WritableMailboxForSendResult | null>;
  fetchPendingAttachment?: (args: {
    mailboxId: string;
    storageId: string;
    token: string | null;
    maxSingleBytes: number;
  }) => Promise<
    | { ok: true; attachment: ResolvedStoredAttachment }
    | { ok: false; status: 400 | 404 | 502 | 503; error: string }
  >;
  sendEmail?: (
    apiKey: string,
    payload: SendPayload,
    options?: { idempotencyKey?: string }
  ) => Promise<{
    data?: { id?: string } | null;
    error?: { message?: string } | null;
  }>;
  enqueueOutbound?: (args: {
    token: string | null;
    payload: {
      mailboxId: string;
      idempotencyKey: string;
      fromAddress: string;
      to: string[];
      cc?: string[];
      bcc?: string[];
      subject: string;
      bodyText?: string;
      bodyHtml?: string;
      inReplyTo?: string;
      references?: string[];
      attachmentStorageIds?: string[];
      draftId?: string;
      composeKey?: string;
      enqueueToken: string;
    };
  }) => Promise<EnqueueOutboundResult>;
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
    if (
      !local ||
      local.startsWith(".") ||
      local.endsWith(".") ||
      local.includes("..")
    ) {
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
  if (raw.length === 0) return false; // 0-byte empty attachments are disallowed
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

async function defaultSendEmail(
  apiKey: string,
  payload: SendPayload,
  options?: { idempotencyKey?: string }
) {
  const resend = new Resend(apiKey);
  if (options?.idempotencyKey) {
    return await resend.emails.send(
      payload as Parameters<Resend["emails"]["send"]>[0],
      { idempotencyKey: options.idempotencyKey }
    );
  }
  return await resend.emails.send(
    payload as Parameters<Resend["emails"]["send"]>[0]
  );
}

async function defaultFetchPendingAttachment(params: {
  siteUrl: string;
  mailboxId: string;
  storageId: string;
  token: string;
  maxSingleBytes: number;
}): Promise<
  | { ok: true; attachment: ResolvedStoredAttachment }
  | { ok: false; status: 400 | 404 | 502 | 503; error: string }
> {
  const url = `${params.siteUrl}/attachments/pending?mailboxId=${encodeURIComponent(params.mailboxId)}&storageId=${encodeURIComponent(params.storageId)}`;
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    PENDING_ATTACHMENT_FETCH_TIMEOUT_MS
  );

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${params.token}`,
      },
      redirect: "error",
      signal: controller.signal,
    });

    if (res.status === 404 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: 404,
        error: "One or more uploaded attachments are missing or expired",
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: "Failed to load uploaded attachment from storage",
      };
    }

    const rawFilenameHeader = res.headers.get("x-attachment-filename");
    let filename = "attachment";
    if (rawFilenameHeader) {
      try {
        filename = decodeURIComponent(rawFilenameHeader);
      } catch {
        filename = rawFilenameHeader;
      }
    }
    const contentType =
      res.headers.get("x-attachment-content-type") ??
      res.headers.get("content-type") ??
      "application/octet-stream";

    const bounded = await readBoundedChunks(res, params.maxSingleBytes);
    if (!bounded.ok) {
      return {
        ok: false,
        status: 400,
        error: "Attachment exceeds per-file size limit",
      };
    }
    if (bounded.totalBytes <= 0) {
      return {
        ok: false,
        status: 400,
        error: "Empty attachments are not allowed",
      };
    }

    const buffer = Buffer.concat(bounded.chunks.map((c) => Buffer.from(c)));
    const policy = validateAttachmentPolicy({
      filename,
      contentType,
      size: buffer.byteLength,
      maxSingleBytes: params.maxSingleBytes,
      allowZeroBytes: false,
    });
    if (!policy.ok) {
      return { ok: false, status: 400, error: policy.error };
    }
    if (hasDisallowedActiveContentSignature(buffer)) {
      return {
        ok: false,
        status: 400,
        error: "Attachment file content is not allowed for security reasons",
      };
    }

    return {
      ok: true,
      attachment: {
        storageId: params.storageId,
        filename: policy.filename,
        contentType: policy.contentType,
        content: buffer,
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: "Failed to load uploaded attachment from storage",
    };
  } finally {
    clearTimeout(timer);
  }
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

  if (
    body.replyTo !== undefined &&
    body.replyTo !== null &&
    body.replyTo !== ""
  ) {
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
    Buffer.byteLength(text ?? "", "utf8") +
    Buffer.byteLength(html ?? "", "utf8");
  if (bodyBytes > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Message body exceeds 256 KB limit" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  let cleanInReplyTo: string | undefined;
  if (
    body.inReplyTo !== undefined &&
    body.inReplyTo !== null &&
    body.inReplyTo !== ""
  ) {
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
    if (
      !Array.isArray(body.references) ||
      body.references.length > MAX_REFERENCES_COUNT
    ) {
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

  // Pre-validate attachment array shape (supports Convex `{ storageId }` and strict inline base64)
  type PendingStorageRefItem = { kind: "storage"; storageId: string };
  type InlineParsedItem = {
    kind: "inline";
    filename: string;
    contentType: string;
    content: Buffer;
  };
  const attachmentItems: Array<PendingStorageRefItem | InlineParsedItem> = [];
  const seenStorageIds = new Set<string>();

  if (body.attachments !== undefined) {
    if (!Array.isArray(body.attachments)) {
      return NextResponse.json(
        { error: "Invalid attachments format" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    if (body.attachments.length > MAX_OUTBOUND_ATTACHMENTS) {
      return NextResponse.json(
        { error: `Maximum ${MAX_OUTBOUND_ATTACHMENTS} attachments allowed` },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }

    let totalBase64Chars = 0;
    let totalInlineBytes = 0;

    for (const rawAtt of body.attachments) {
      if (!rawAtt || typeof rawAtt !== "object" || Array.isArray(rawAtt)) {
        return NextResponse.json(
          { error: "Invalid attachment item" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      const att = rawAtt as Partial<SendAttachmentInput>;

      if (att.storageId !== undefined) {
        if (
          typeof att.storageId !== "string" ||
          !STORAGE_ID_RE.test(att.storageId.trim())
        ) {
          return NextResponse.json(
            { error: "Invalid attachment storageId" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        const cleanSid = att.storageId.trim();
        if (seenStorageIds.has(cleanSid)) {
          return NextResponse.json(
            { error: "Duplicate attachment storageId" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        seenStorageIds.add(cleanSid);
        attachmentItems.push({ kind: "storage", storageId: cleanSid });
        continue;
      }

      // Legacy inline base64 path: enforce the EXACT same strict MIME/extension/>0-byte/cap policy
      if (
        typeof att.filename !== "string" ||
        typeof att.content !== "string"
      ) {
        return NextResponse.json(
          { error: "Invalid attachment item" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      const rawBase64 = att.content.trim();
      totalBase64Chars += rawBase64.length;
      if (
        totalBase64Chars > MAX_TOTAL_BASE64_CHARS ||
        !isValidStrictBase64(rawBase64)
      ) {
        return NextResponse.json(
          { error: "Invalid or oversized attachment encoding" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      if (
        att.contentType !== undefined &&
        att.contentType !== "" &&
        typeof att.contentType !== "string"
      ) {
        return NextResponse.json(
          { error: "Invalid attachment contentType" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      const decoded = Buffer.from(rawBase64, "base64");
      const policy = validateAttachmentPolicy({
        filename: att.filename,
        contentType: att.contentType,
        size: decoded.byteLength,
        allowZeroBytes: false,
      });
      if (!policy.ok) {
        return NextResponse.json(
          { error: policy.error },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }
      if (hasDisallowedActiveContentSignature(decoded)) {
        return NextResponse.json(
          { error: "Attachment file content is not allowed for security reasons" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      totalInlineBytes += decoded.byteLength;
      if (totalInlineBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
        return NextResponse.json(
          { error: "Total attachment size exceeds 10 MB limit" },
          { status: 400, headers: PRIVATE_HEADERS }
        );
      }

      attachmentItems.push({
        kind: "inline",
        filename: policy.filename,
        contentType: policy.contentType,
        content: decoded,
      });
    }
  }

  if (body.from !== undefined && body.from !== null && body.from !== "") {
    return NextResponse.json(
      { error: "Custom sender addresses require verified domain configuration" },
      { status: 400, headers: PRIVATE_HEADERS }
    );
  }

  let deliveryMode: "direct" | "queued" = "direct";
  if (body.deliveryMode !== undefined && body.deliveryMode !== null) {
    if (body.deliveryMode !== "direct" && body.deliveryMode !== "queued") {
      return NextResponse.json(
        { error: "Invalid deliveryMode" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    deliveryMode = body.deliveryMode;
  }

  let cleanIdempotencyKey: string | undefined;
  if (
    body.idempotencyKey !== undefined &&
    body.idempotencyKey !== null &&
    body.idempotencyKey !== ""
  ) {
    if (
      typeof body.idempotencyKey !== "string" ||
      !IDEMPOTENCY_KEY_RE.test(body.idempotencyKey.trim())
    ) {
      return NextResponse.json(
        { error: "Invalid idempotencyKey" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    const trimmedKey = body.idempotencyKey.trim();
    if (
      !deps.allowReservedTestKeyPrefix &&
      trimmedKey.toLowerCase().startsWith("test:")
    ) {
      return NextResponse.json(
        { error: "Invalid idempotencyKey" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    cleanIdempotencyKey = trimmedKey;
  }

  let cleanDraftId: string | undefined;
  if (
    body.draftId !== undefined &&
    body.draftId !== null &&
    body.draftId !== ""
  ) {
    if (
      typeof body.draftId !== "string" ||
      !STORAGE_ID_RE.test(body.draftId.trim())
    ) {
      return NextResponse.json(
        { error: "Invalid draftId" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    cleanDraftId = body.draftId.trim();
  }

  let cleanComposeKey: string | undefined;
  if (
    body.composeKey !== undefined &&
    body.composeKey !== null &&
    body.composeKey !== ""
  ) {
    if (
      typeof body.composeKey !== "string" ||
      !COMPOSE_KEY_RE.test(body.composeKey.trim())
    ) {
      return NextResponse.json(
        { error: "Invalid composeKey" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    cleanComposeKey = body.composeKey.trim();
  }

  if (deliveryMode === "queued") {
    if (!cleanIdempotencyKey) {
      return NextResponse.json(
        { error: "A valid idempotencyKey is required for queued sending" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
    if (attachmentItems.some((item) => item.kind === "inline")) {
      return NextResponse.json(
        {
          error:
            "Queued email sending requires uploaded storage attachments (inline base64 is not supported)",
        },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
  }

  // 4. Server-side Convex mailbox RBAC + workspace suppression check in a SINGLE Convex query
  let token: string | null = null;
  if (getToken) {
    try {
      token = await getToken({ template: "convex" });
    } catch {
      token = null;
    }
  }

  const allRecipients = Array.from(new Set([...to, ...cc, ...bcc]));

  const resolveMailboxFn =
    deps.resolveAuthorizedMailbox ??
    (async ({
      mailboxId: targetId,
      token: convexToken,
      recipients: recipientList,
    }: {
      mailboxId: string;
      userId: string;
      token: string | null;
      recipients: string[];
    }): Promise<WritableMailboxForSendResult | null> => {
      const convexUrl = normalizeConvexDeploymentUrl(
        env.NEXT_PUBLIC_CONVEX_URL
      );
      if (!convexUrl || !convexToken) return null;
      const client = new ConvexHttpClient(convexUrl);
      client.setAuth(convexToken);
      return await client.query(queriesGetWritableMailboxForSendRef, {
        mailboxId: targetId,
        recipients: recipientList,
      });
    });

  let authz: WritableMailboxForSendResult | null;
  try {
    authz = await resolveMailboxFn({
      mailboxId,
      userId,
      token,
      recipients: allRecipients,
    });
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
          "Verify your domain DNS records (MX, SPF, and DKIM) before sending email from this mailbox",
      },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  if (authz.reason === "dkim_unverified") {
    return NextResponse.json(
      {
        error:
          "Verify your domain DKIM DNS record before sending email from this mailbox",
      },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  if (
    !authz.allowed ||
    authz.dkimVerified !== true ||
    !authz.address ||
    authz.address.length > MAX_EMAIL_CHARS ||
    CONTROL_CHAR_RE.test(authz.address) ||
    !EMAIL_RE.test(authz.address)
  ) {
    return NextResponse.json(
      {
        error:
          authz.allowed && authz.dkimVerified !== true
            ? "Verify your domain DKIM DNS record before sending email from this mailbox"
            : "You do not have permission to send from this mailbox",
      },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  // Fail closed with HTTP 422 if any recipient in To/Cc/Bcc is suppressed for this workspace
  const suppressedRecipients = Array.isArray(authz.suppressedRecipients)
    ? authz.suppressedRecipients.filter(
        (addr): addr is string => typeof addr === "string" && addr.trim().length > 0
      )
    : [];
  if (suppressedRecipients.length > 0) {
    return NextResponse.json(
      {
        error: `Cannot send to suppressed recipient(s): ${suppressedRecipients.join(", ")}`,
        suppressedRecipients,
      },
      { status: 422, headers: PRIVATE_HEADERS }
    );
  }

  const replyTo = authz.address;
  const effectiveMaxSingleBytes = clampEffectiveSingleAttachmentMax(
    authz.maxAttachmentSize
  );

  // Enforce domain-clamped per-file cap on inline attachments too
  for (const item of attachmentItems) {
    if (
      item.kind === "inline" &&
      item.content.byteLength > effectiveMaxSingleBytes
    ) {
      return NextResponse.json(
        { error: "Attachment exceeds per-file size limit" },
        { status: 400, headers: PRIVATE_HEADERS }
      );
    }
  }

  // 5. Prevent live Resend relay abuse when Clerk billing runs on test keys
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

  const senderDomain = (
    env.HUSTLEMAIL_DOMAIN?.trim() ||
    env.hustlemail_DOMAIN?.trim() ||
    "mail.hustlelaunch.com"
  ).toLowerCase();
  // Never send directly from an unverified custom domain: use the custom mailbox address ONLY
  // when BOTH local DNS/DKIM (`authz.allowed && authz.dkimVerified`) AND Resend (`authz.resendVerified`)
  // are verified; otherwise preserve the existing platform fallback sender.
  const fromAddress =
    authz.resendVerified === true
      ? authz.address
      : `HustleMail <noreply@${senderDomain}>`;

  // 6b. Queued delivery mode: mint short-lived (5m) server-to-server HMAC enqueue token
  //     and atomically enqueue into Convex outboundQueue (returns 202; NEVER exposes token).
  if (deliveryMode === "queued" && cleanIdempotencyKey) {
    const storageIds = attachmentItems
      .filter((item): item is PendingStorageRefItem => item.kind === "storage")
      .map((item) => item.storageId);

    const enqueueToken = await signOutboundEnqueueToken({
      secret: receiptSecret,
      nowMs: deps.nowMs ? deps.nowMs() : undefined,
      payload: {
        userId,
        mailboxId,
        idempotencyKey: cleanIdempotencyKey,
        fromAddress,
        to,
        cc,
        bcc,
        subject,
        bodyText: text,
        bodyHtml: html,
        inReplyTo: cleanInReplyTo ?? null,
        references: cleanReferences,
        attachmentStorageIds: storageIds,
        draftId: cleanDraftId ?? null,
        composeKey: cleanComposeKey ?? null,
      },
    });

    const enqueueFn =
      deps.enqueueOutbound ??
      (async ({
        token: convexToken,
        payload,
      }: {
        token: string | null;
        payload: {
          mailboxId: string;
          idempotencyKey: string;
          fromAddress: string;
          to: string[];
          cc?: string[];
          bcc?: string[];
          subject: string;
          bodyText?: string;
          bodyHtml?: string;
          inReplyTo?: string;
          references?: string[];
          attachmentStorageIds?: string[];
          draftId?: string;
          composeKey?: string;
          enqueueToken: string;
        };
      }): Promise<EnqueueOutboundResult> => {
        const convexUrl = normalizeConvexDeploymentUrl(
          env.NEXT_PUBLIC_CONVEX_URL
        );
        if (!convexUrl || !convexToken) {
          throw new Error("Queue service unavailable");
        }
        const client = new ConvexHttpClient(convexUrl);
        client.setAuth(convexToken);
        return await client.mutation(outboundEnqueueRef, payload);
      });

    try {
      const queued = await enqueueFn({
        token,
        payload: {
          mailboxId,
          idempotencyKey: cleanIdempotencyKey,
          fromAddress,
          to,
          cc: cc.length > 0 ? cc : undefined,
          bcc: bcc.length > 0 ? bcc : undefined,
          subject,
          bodyText: text,
          bodyHtml: html,
          inReplyTo: cleanInReplyTo,
          references: cleanReferences,
          attachmentStorageIds: storageIds.length > 0 ? storageIds : undefined,
          draftId: cleanDraftId,
          composeKey: cleanComposeKey,
          enqueueToken,
        },
      });

      return NextResponse.json(
        {
          success: true,
          queued: true,
          queueId: queued.queueId,
          status: queued.status,
          idempotencyKey: queued.idempotencyKey,
          deduplicated: queued.deduplicated,
        },
        { status: 202, headers: PRIVATE_HEADERS }
      );
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : "";
      if (/Conflict: Idempotency key already used/i.test(rawMsg)) {
        return NextResponse.json(
          {
            error:
              "Idempotency key was already used for a different message payload",
          },
          { status: 409, headers: PRIVATE_HEADERS }
        );
      }
      if (/Outbound queue is full/i.test(rawMsg)) {
        return NextResponse.json(
          {
            error:
              "Outbound send queue is full for this mailbox. Wait for pending messages to complete.",
          },
          { status: 429, headers: PRIVATE_HEADERS }
        );
      }
      if (/Cannot send to suppressed recipient/i.test(rawMsg)) {
        return NextResponse.json(
          { error: "Cannot send to one or more suppressed recipients" },
          { status: 422, headers: PRIVATE_HEADERS }
        );
      }
      if (
        /missing or expired|Invalid or already-attached file reference/i.test(
          rawMsg
        )
      ) {
        return NextResponse.json(
          {
            error:
              "One or more uploaded attachments are missing or expired. Please re-attach and try again.",
          },
          { status: 404, headers: PRIVATE_HEADERS }
        );
      }
      if (
        /Domain must be verified in Resend|domain_not_send_ready|Domain DKIM DNS record must be verified|Domain must be active and verified/i.test(
          rawMsg
        )
      ) {
        return NextResponse.json(
          {
            error:
              "Verify your custom domain DNS and Resend records before sending directly from this domain.",
          },
          { status: 403, headers: PRIVATE_HEADERS }
        );
      }
      if (/Queue service unavailable/i.test(rawMsg)) {
        return NextResponse.json(
          { error: "Outbound queue service unavailable" },
          { status: 503, headers: PRIVATE_HEADERS }
        );
      }
      return NextResponse.json(
        { error: "Could not queue outbound email right now. Please try again." },
        { status: 502, headers: PRIVATE_HEADERS }
      );
    }
  }

  // 7. Hydrate Convex File Storage pending attachments with bounded concurrency (2)
  const storageItems = attachmentItems.filter(
    (item): item is PendingStorageRefItem => item.kind === "storage"
  );
  const resolvedByStorageId = new Map<string, ResolvedStoredAttachment>();

  if (storageItems.length > 0) {
    let fetchPendingFn = deps.fetchPendingAttachment;
    if (!fetchPendingFn) {
      const siteUrl = normalizeConvexSiteUrl(
        env.NEXT_PUBLIC_CONVEX_URL,
        env.CONVEX_SITE_URL
      );
      if (!siteUrl || !token) {
        return NextResponse.json(
          { error: "Attachment storage service unavailable" },
          { status: 503, headers: PRIVATE_HEADERS }
        );
      }
      const convexToken = token;
      fetchPendingFn = ({ mailboxId: mbId, storageId: sid, maxSingleBytes }) =>
        defaultFetchPendingAttachment({
          siteUrl,
          mailboxId: mbId,
          storageId: sid,
          token: convexToken,
          maxSingleBytes,
        });
    }

    let cursor = 0;
    let firstFailure: { status: 400 | 404 | 502 | 503; error: string } | null =
      null;

    const worker = async () => {
      while (cursor < storageItems.length && !firstFailure) {
        const current = storageItems[cursor++];
        const res = await fetchPendingFn!({
          mailboxId,
          storageId: current.storageId,
          token,
          maxSingleBytes: effectiveMaxSingleBytes,
        });
        if (!res.ok) {
          if (!firstFailure) {
            firstFailure = { status: res.status, error: res.error };
          }
          return;
        }
        resolvedByStorageId.set(current.storageId, res.attachment);
      }
    };

    const workers = Array.from(
      { length: Math.min(PENDING_ATTACHMENT_CONCURRENCY, storageItems.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (firstFailure) {
      const failure = firstFailure as {
        status: 400 | 404 | 502 | 503;
        error: string;
      };
      return NextResponse.json(
        { error: failure.error },
        { status: failure.status, headers: PRIVATE_HEADERS }
      );
    }
  }

  // Assemble final Resend attachments + receipt metadata preserving original order & checking combined 10 MB cap
  let parsedAttachments: SendPayload["attachments"];
  const receiptAttachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: string;
  }> = [];

  if (attachmentItems.length > 0) {
    parsedAttachments = [];
    let combinedBytes = 0;

    for (const item of attachmentItems) {
      if (item.kind === "storage") {
        const resolved = resolvedByStorageId.get(item.storageId);
        if (!resolved) {
          return NextResponse.json(
            { error: "Failed to load uploaded attachment from storage" },
            { status: 502, headers: PRIVATE_HEADERS }
          );
        }
        combinedBytes += resolved.content.byteLength;
        if (combinedBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
          return NextResponse.json(
            { error: "Total attachment size exceeds 10 MB limit" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        parsedAttachments.push({
          filename: resolved.filename,
          content: resolved.content,
          contentType: resolved.contentType,
        });
        receiptAttachments.push({
          filename: resolved.filename,
          contentType: resolved.contentType,
          size: resolved.content.byteLength,
          storageId: resolved.storageId,
        });
      } else {
        combinedBytes += item.content.byteLength;
        if (combinedBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
          return NextResponse.json(
            { error: "Total attachment size exceeds 10 MB limit" },
            { status: 400, headers: PRIVATE_HEADERS }
          );
        }
        parsedAttachments.push({
          filename: item.filename,
          content: item.content,
          contentType: item.contentType,
        });
        receiptAttachments.push({
          filename: item.filename,
          contentType: item.contentType,
          size: item.content.byteLength,
        });
      }
    }
  }

  // 8. Lock `from` to server-configured sender domain, attach HustleMail Resend tags,
  // forward validated threading headers, send via Resend, and mint HMAC deliveryReceipt.
  const outboundHeaders: Record<string, string> = {};
  if (cleanInReplyTo) {
    outboundHeaders["In-Reply-To"] = cleanInReplyTo;
  }
  if (cleanReferences && cleanReferences.length > 0) {
    outboundHeaders["References"] = cleanReferences.join(" ");
  } else if (cleanInReplyTo) {
    outboundHeaders["References"] = cleanInReplyTo;
  }

  const outboundTags: Array<{ name: string; value: string }> = [
    { name: "app", value: "hustlemail" },
  ];
  if (
    typeof authz.domainId === "string" &&
    RESEND_TAG_VAL_RE.test(authz.domainId.trim())
  ) {
    outboundTags.push({ name: "domain_id", value: authz.domainId.trim() });
  }

  try {
    const sendEmailFn = deps.sendEmail ?? defaultSendEmail;
    const directIdempotencyHeader = cleanIdempotencyKey
      ? `hustlemail:${mailboxId}:${cleanIdempotencyKey}`.slice(0, 256)
      : undefined;
    const { data, error } = await sendEmailFn(
      resendApiKey,
      {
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
        tags: outboundTags,
        attachments: parsedAttachments,
      },
      directIdempotencyHeader
        ? { idempotencyKey: directIdempotencyHeader }
        : undefined
    );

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
