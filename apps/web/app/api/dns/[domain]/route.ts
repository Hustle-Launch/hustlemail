/**
 * GET /api/dns/[domain]
 * Authenticated DNS record inspection and verification route.
 */

import { NextRequest } from "next/server";
import { handleDnsGet } from "@/lib/api/dns";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ domain: string }> }
) {
  const { domain } = await params;
  return await handleDnsGet(request, domain);
}
