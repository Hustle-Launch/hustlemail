/**
 * POST /api/domains/resend
 * Pro-gated server-to-server handler to sync a user's custom sending domain with Resend.
 */

import { NextRequest } from "next/server";
import { handleDomainsResendPost } from "@/lib/api/domains-resend";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  return await handleDomainsResendPost(request);
}
