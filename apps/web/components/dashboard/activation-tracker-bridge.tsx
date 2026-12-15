/**
 * Convex-safe activation CTA analytics bridge for Client Components.
 * Strictly guards `useConvexAuth()` and `useMutation()` behind `useConvexEnabled()`
 * (mirroring `ProEntitlementBridge`) so React's Rules of Hooks stay intact and SSR /
 * unmounted-provider renders never crash.
 */

"use client";

import React, { useCallback } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { useConvexEnabled } from "@/components/convex-provider";
import { domainsRecordActivationEventRef } from "@/lib/convex-api";
import {
  trackActivationEventFireAndForget,
  type ActivationEventPayload,
  type ActivationEventRecorder,
} from "@/lib/analytics";

function ConvexActivationTrackerReader({
  children,
}: {
  children: (trackEvent: ActivationEventRecorder) => React.ReactNode;
}) {
  const { isAuthenticated } = useConvexAuth();
  const recordActivationEvent = useMutation(domainsRecordActivationEventRef);

  const trackEvent = useCallback<ActivationEventRecorder>(
    (payload: ActivationEventPayload) => {
      trackActivationEventFireAndForget(
        payload,
        isAuthenticated ? (args) => recordActivationEvent(args) : undefined
      );
    },
    [isAuthenticated, recordActivationEvent]
  );

  return <>{children(trackEvent)}</>;
}

export function ActivationTrackerBridge({
  children,
}: {
  children: (trackEvent: ActivationEventRecorder) => React.ReactNode;
}) {
  const convexEnabled = useConvexEnabled();
  const fallbackTrack = useCallback<ActivationEventRecorder>(
    (payload: ActivationEventPayload) => {
      trackActivationEventFireAndForget(payload);
    },
    []
  );

  if (!convexEnabled) {
    return <>{children(fallbackTrack)}</>;
  }

  return (
    <ConvexActivationTrackerReader>{children}</ConvexActivationTrackerReader>
  );
}
