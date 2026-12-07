/**
 * GET /api/billing/entitlement
 * Returns authoritative JWT-derived Clerk billing entitlements + optional live subscription metadata.
 */

import { NextRequest } from "next/server";
import { handleEntitlementGet } from "@/lib/api/entitlement";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return await handleEntitlementGet(request);
}
