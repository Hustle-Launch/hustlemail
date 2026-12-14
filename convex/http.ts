/**
 * HTTP Router for Convex.
 * - `POST /webhooks/resend`: Fail-closed WebCrypto Svix HMAC verification routing
 *   `email.received` into inbound mailbox + File Storage ingestion and outbound delivery
 *   events (`email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`,
 *   `email.complained`) into idempotent status updates + workspace auto-suppression.
 * - `GET /attachments/download`: Auth-scoped (Clerk JWT + mailbox RBAC) attachment streaming
 *   from Convex File Storage with hardened download headers (zero public URLs).
 * - `GET /attachments/pending`: Auth-scoped (Clerk JWT + member RBAC + ownership) pending
 *   outbound attachment read with +30 min claim-expiry extension for `POST /api/send`.
 */

import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { buildHardenedAttachmentDownloadHeaders } from "./lib/attachments";
import {
  isResendDeliveryEventType,
  processResendDeliveryEvent,
} from "./lib/delivery";
import { processResendInboundEvent } from "./lib/inbound";
import { handleResendWebhookRequest } from "./lib/svix";

const STRICT_INDEX_RE = /^\d+$/;
const PRIVATE_JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

const http = httpRouter();

const resendWebhook = httpAction(async (ctx, request) => {
  return await handleResendWebhookRequest(
    request,
    process.env.RESEND_WEBHOOK_SECRET,
    {
      onEvent: async (event) => {
        if (event.eventType === "email.received") {
          return await processResendInboundEvent(event, {
            resendApiKey: process.env.RESEND_API_KEY,
            resolveTargets: (recipients, providerMessageId) =>
              ctx.runQuery(internal.inbound.resolveRecipientTargets, {
                recipients,
                providerMessageId,
              }),
            createMessage: (args) =>
              ctx.runMutation(internal.messages.create, args),
            storeAttachmentBlob: async (chunks, contentType) => {
              const blob = new Blob(chunks as BlobPart[], {
                type: contentType,
              });
              return await ctx.storage.store(blob);
            },
            registerInboundPendingBlob: (args) =>
              ctx.runMutation(
                internal.attachments.registerInboundPendingBlob,
                args
              ),
            releaseUnattachedInboundBlobs: (storageIds) =>
              ctx.runMutation(
                internal.attachments.releaseUnattachedInboundBlobs,
                { storageIds }
              ),
          });
        }

        if (isResendDeliveryEventType(event.eventType)) {
          return await processResendDeliveryEvent(event, {
            recordDeliveryEvent: (args) =>
              ctx.runMutation(internal.delivery.recordDeliveryEvent, args),
          });
        }

        return new Response(
          JSON.stringify({
            received: true,
            eventType: event.eventType,
            svixId: event.svixId,
            ignored: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    }
  );
});

const attachmentDownload = httpAction(async (ctx, request) => {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  const url = new URL(request.url);
  const messageId = url.searchParams.get("messageId")?.trim() ?? "";
  const rawIndex = url.searchParams.get("index")?.trim() ?? "";
  if (!messageId || !STRICT_INDEX_RE.test(rawIndex)) {
    return new Response(
      JSON.stringify({ error: "Invalid attachment parameters" }),
      { status: 400, headers: PRIVATE_JSON_HEADERS }
    );
  }
  const index = Number.parseInt(rawIndex, 10);
  if (!Number.isSafeInteger(index) || index < 0 || index >= 50) {
    return new Response(
      JSON.stringify({ error: "Invalid attachment index" }),
      { status: 400, headers: PRIVATE_JSON_HEADERS }
    );
  }

  const authorized = await ctx.runQuery(
    internal.attachments.authorizeMessageAttachmentDownload,
    {
      clerkId: identity.subject,
      messageId,
      index,
    }
  );
  if (!authorized) {
    return new Response(JSON.stringify({ error: "Attachment not found" }), {
      status: 404,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  const blob = await ctx.storage.get(authorized.storageId);
  if (!blob) {
    return new Response(JSON.stringify({ error: "Attachment not found" }), {
      status: 404,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  return new Response(blob, {
    status: 200,
    headers: buildHardenedAttachmentDownloadHeaders({
      filename: authorized.filename,
      contentType: authorized.contentType,
      contentLength: blob.size,
    }),
  });
});

const pendingAttachmentRead = httpAction(async (ctx, request) => {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return new Response(JSON.stringify({ error: "Authentication required" }), {
      status: 401,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  const url = new URL(request.url);
  const mailboxId = url.searchParams.get("mailboxId")?.trim() ?? "";
  const storageId = url.searchParams.get("storageId")?.trim() ?? "";
  if (!mailboxId || !storageId) {
    return new Response(
      JSON.stringify({ error: "Missing attachment parameters" }),
      { status: 400, headers: PRIVATE_JSON_HEADERS }
    );
  }

  const claimed = await ctx.runMutation(
    internal.attachments.claimPendingAttachmentForSend,
    {
      clerkId: identity.subject,
      mailboxId,
      storageId,
    }
  );
  if (!claimed) {
    return new Response(JSON.stringify({ error: "Attachment not found" }), {
      status: 404,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  const blob = await ctx.storage.get(claimed.storageId);
  if (!blob) {
    return new Response(JSON.stringify({ error: "Attachment not found" }), {
      status: 404,
      headers: PRIVATE_JSON_HEADERS,
    });
  }

  return new Response(blob, {
    status: 200,
    headers: {
      "Content-Type": claimed.contentType,
      "Content-Length": String(blob.size),
      "X-Attachment-Filename": encodeURIComponent(claimed.filename),
      "X-Attachment-Content-Type": claimed.contentType,
      "X-Attachment-Size": String(claimed.size),
      "X-Attachment-Max-Single": String(claimed.maxSingleBytes),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    },
  });
});

http.route({
  path: "/webhooks/resend",
  method: "POST",
  handler: resendWebhook,
});

http.route({
  path: "/attachments/download",
  method: "GET",
  handler: attachmentDownload,
});

http.route({
  path: "/attachments/pending",
  method: "GET",
  handler: pendingAttachmentRead,
});

export default http;
