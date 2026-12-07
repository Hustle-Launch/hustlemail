/**
 * POST /api/webhooks/clerk
 * Svix-verified Clerk user & billing webhook endpoint.
 */

import { NextRequest } from "next/server";
import { handleClerkWebhookPost } from "@/lib/api/clerk-webhook";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return await handleClerkWebhookPost(request);
}
