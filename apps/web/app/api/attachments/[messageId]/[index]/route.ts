/**
 * GET /api/attachments/[messageId]/[index]
 * Auth-scoped streaming attachment download route (zero public URLs).
 */

import { NextRequest } from "next/server";
import { handleAttachmentDownloadGet } from "@/lib/api/attachments";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ messageId: string; index: string }> }
) {
  const params = await context.params;
  return await handleAttachmentDownloadGet(request, params);
}
