/**
 * Clerk-safe Pro entitlement bridge for Client Components.
 * Strictly guards `@clerk/nextjs`'s `useAuth()` inside a `useClerkEnabled()` child boundary
 * so SSR tests and environments without Clerk never crash, and exposes `isProLoading` so
 * UIs never flash Free-tier upsell banners to paying Pro users while Clerk hydrates.
 */

"use client";

import React from "react";
import { useAuth } from "@clerk/nextjs";
import { PRO_PLAN_SLUG } from "@/lib/billing";
import { useClerkEnabled } from "@/components/clerk-provider";

export interface ProEntitlementState {
  isPro: boolean;
  hasManagedOutbound: boolean;
  isProLoading: boolean;
  userId: string | null;
}

function ClerkProEntitlementReader({
  children,
}: {
  children: (state: ProEntitlementState) => React.ReactNode;
}) {
  const { isLoaded, has, userId } = useAuth();
  const hasManagedOutbound = Boolean(
    isLoaded && has?.({ feature: "managed_outbound" })
  );
  const isPro = Boolean(
    isLoaded && (has?.({ plan: PRO_PLAN_SLUG }) || hasManagedOutbound)
  );
  return (
    <>
      {children({
        isPro,
        hasManagedOutbound,
        isProLoading: !isLoaded,
        userId: isLoaded ? (userId ?? null) : null,
      })}
    </>
  );
}

export function ProEntitlementBridge({
  children,
}: {
  children: (state: ProEntitlementState) => React.ReactNode;
}) {
  const clerkEnabled = useClerkEnabled();
  if (!clerkEnabled) {
    return (
      <>
        {children({
          isPro: false,
          hasManagedOutbound: false,
          isProLoading: false,
          userId: null,
        })}
      </>
    );
  }
  return <ClerkProEntitlementReader>{children}</ClerkProEntitlementReader>;
}
