/**
 * POST /api/send
 * Pro-gated (`managed_outbound`) outbound email API route.
 */

import { NextRequest } from "next/server";
import { handleSendPost } from "@/lib/api/send";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return await handleSendPost(request);
}
