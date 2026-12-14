/**
 * Dashboard Billing & Plan page (Server Component).
 * Reads authoritative JWT entitlements via auth().has(...) and display-only subscription
 * status via clerkClient().billing.getUserBillingSubscription(userId).
 * @module app/(app)/(private)/dashboard/billing/page
 */

import { getServerBillingEntitlement } from "@/lib/billing-server";
import { BillingPanel } from "@/components/billing/billing-panel";

export const dynamic = "force-dynamic";

interface BillingPageProps {
  searchParams: Promise<{
    upgraded?: string | string[];
    plan?: string | string[];
  }>;
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  const query = await searchParams;
  const upgraded =
    (Array.isArray(query.upgraded) ? query.upgraded[0] : query.upgraded) === "1";
  const requestedPlan = Array.isArray(query.plan) ? query.plan[0] : query.plan;

  const entitlement = await getServerBillingEntitlement({
    includeSubscription: true,
  });

  const isTestMode = (
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? ""
  )
    .trim()
    .startsWith("pk_test_");

  return (
    <BillingPanel
      initialEntitlement={entitlement}
      upgradedParam={upgraded}
      requestedPro={requestedPlan === "pro"}
      isTestMode={isTestMode}
    />
  );
}
