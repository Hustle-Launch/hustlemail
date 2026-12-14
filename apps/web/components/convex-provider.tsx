/**
 * Convex realtime provider mounted ONLY inside app/(app)/(private)/layout.tsx.
 * Isolated in its own "use client" module so public marketing pages and unauthenticated
 * auth routes never bundle convex/react or open idle WebSockets.
 * Exposes `useConvexEnabled()` so private pages degrade gracefully when env is unset.
 */

"use client";

import { createContext, useContext, useMemo } from "react";
import { ConvexReactClient } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useClerkEnabled } from "@/components/clerk-provider";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";

/** Indicates whether ConvexProviderWithClerk is mounted in the current React tree. */
export const ConvexEnabledContext = createContext<boolean>(false);

export function useConvexEnabled(): boolean {
  return useContext(ConvexEnabledContext);
}

let cachedConvexUrl: string | null = null;
let cachedConvexClient: ConvexReactClient | null = null;

function getConvexClient(url: string | undefined): ConvexReactClient | null {
  const normalized = normalizeConvexDeploymentUrl(url);
  if (!normalized) return null;
  if (cachedConvexClient && cachedConvexUrl === normalized) {
    return cachedConvexClient;
  }
  try {
    const client = new ConvexReactClient(normalized);
    cachedConvexUrl = normalized;
    cachedConvexClient = client;
    return client;
  } catch {
    return null;
  }
}

function ConvexWithClerkBridge({
  client,
  children,
}: {
  client: ConvexReactClient;
  children: React.ReactNode;
}) {
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <ConvexEnabledContext.Provider value={true}>
        {children}
      </ConvexEnabledContext.Provider>
    </ConvexProviderWithClerk>
  );
}

export function ConvexAppProvider({ children }: { children: React.ReactNode }) {
  const clerkEnabled = useClerkEnabled();
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = useMemo(() => getConvexClient(convexUrl), [convexUrl]);

  if (!clerkEnabled || !client) {
    return (
      <ConvexEnabledContext.Provider value={false}>
        {children}
      </ConvexEnabledContext.Provider>
    );
  }

  return (
    <ConvexWithClerkBridge client={client}>{children}</ConvexWithClerkBridge>
  );
}
