/**
 * POST /api/mail/rules
 * Pro-gated server-to-server handler for inbox rule creation, editing, and priority reordering.
 */

import { NextRequest } from "next/server";
import { handleMailRulesPost } from "@/lib/api/mail-rules";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return await handleMailRulesPost(request);
}
