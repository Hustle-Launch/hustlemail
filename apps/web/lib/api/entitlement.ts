/**
 * Injectable handler for GET /api/billing/entitlement.
 * Kept outside app/api/route.ts for Next.js 16 route-export compliance and clean unit testing.
 */

import { NextRequest, NextResponse } from "next/server";
import { BillingEntitlement, EntitlementApiResponse } from "@/lib/billing";
import { getServerBillingEntitlement } from "@/lib/billing-server";

export interface EntitlementHandlerDeps {
  getEntitlement?: (options?: {
    includeSubscription?: boolean;
  }) => Promise<BillingEntitlement>;
}

export async function handleEntitlementGet(
  request: NextRequest,
  deps: EntitlementHandlerDeps = {}
): Promise<NextResponse> {
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  const getEntitlement = deps.getEntitlement ?? getServerBillingEntitlement;
  const entitlement = await getEntitlement({ includeSubscription: fresh });

  const headers = {
    "Cache-Control": "no-store, private",
    Vary: "Cookie, Authorization",
  };

  if (!entitlement.isAuthenticated || !entitlement.userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers }
    );
  }

  const payload: EntitlementApiResponse = {
    userId: entitlement.userId,
    plan: entitlement.plan,
    isPro: entitlement.isPro,
    features: entitlement.features,
    subscription: entitlement.subscription,
    jwtSynced: entitlement.jwtSynced,
    billingEnabled: entitlement.billingEnabled ?? null,
  };

  return NextResponse.json(payload, { status: 200, headers });
}
