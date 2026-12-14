/**
 * HTTP Router for Convex.
 * Routes Resend webhooks through fail-closed WebCrypto Svix HMAC verification
 * into idempotent auth-scoped inbound mailbox ingestion (`internal.messages.create`).
 */

import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { handleResendWebhookRequest } from "./lib/svix";
import { processResendInboundEvent } from "./lib/inbound";

const http = httpRouter();

const resendWebhook = httpAction(async (ctx, request) => {
  return await handleResendWebhookRequest(
    request,
    process.env.RESEND_WEBHOOK_SECRET,
    {
      onEvent: async (event) => {
        return await processResendInboundEvent(event, {
          resendApiKey: process.env.RESEND_API_KEY,
          resolveTargets: (recipients) =>
            ctx.runQuery(internal.inbound.resolveRecipientTargets, {
              recipients,
            }),
          createMessage: (args) =>
            ctx.runMutation(internal.messages.create, args),
        });
      },
    }
  );
});

http.route({
  path: "/webhooks/resend",
  method: "POST",
  handler: resendWebhook,
});

export default http;
