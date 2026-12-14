/**
 * POST /api/mail/labels
 * Pro-gated server-to-server handler for custom webmail label creation, rename, and message apply.
 */

import { NextRequest } from "next/server";
import { handleMailLabelsPost } from "@/lib/api/mail-labels";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return await handleMailLabelsPost(request);
}
