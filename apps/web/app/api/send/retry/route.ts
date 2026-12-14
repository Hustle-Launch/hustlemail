/**
 * POST /api/send/retry
 * Pro-gated (`managed_outbound`) manual retry endpoint for failed/retrying outbound emails.
 */

import { NextRequest } from "next/server";
import { handleSendRetryPost } from "@/lib/api/send-retry";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  return await handleSendRetryPost(request);
}
