/**
 * POST /api/domains/test-email
 * Pro-gated (`managed_outbound`), rate-limited in-app test email route sending strictly
 * to the signed-in user's own verified primary email through the existing outbound send path.
 */

import { NextRequest } from "next/server";
import { handleDomainsTestEmailPost } from "@/lib/api/domains-test-email";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  return await handleDomainsTestEmailPost(request);
}
