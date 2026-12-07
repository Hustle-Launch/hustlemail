/**
 * HTTP Router for Convex.
 * Routes Resend webhooks through fail-closed WebCrypto Svix HMAC verification.
 */

import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { handleResendWebhookRequest } from "./lib/svix";

const http = httpRouter();

const resendWebhook = httpAction(async (_ctx, request) => {
  return await handleResendWebhookRequest(
    request,
    process.env.RESEND_WEBHOOK_SECRET
  );
});

http.route({
  path: "/webhooks/resend",
  method: "POST",
  handler: resendWebhook,
});

export default http;
