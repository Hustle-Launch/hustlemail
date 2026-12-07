/**
 * Convex realtime provider mounted ONLY inside app/(app)/(private)/layout.tsx.
 * Isolated in its own "use client" module so public marketing pages and unauthenticated
 * auth routes never bundle convex/react or open idle WebSockets.
 */

"use client";

import { useMemo } from "react";
import { ConvexReactClient } from "convex/react";
import { useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useClerkEnabled } from "@/components/clerk-provider";

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

let cachedConvexUrl: string | null = null;
let cachedConvexClient: ConvexReactClient | null = null;

function getConvexClient(url: string | undefined): ConvexReactClient | null {
  if (!isValidHttpUrl(url)) return null;
  if (cachedConvexClient && cachedConvexUrl === url) {
    return cachedConvexClient;
  }
  cachedConvexUrl = url;
  cachedConvexClient = new ConvexReactClient(url);
  return cachedConvexClient;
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
      {children}
    </ConvexProviderWithClerk>
  );
}

export function ConvexAppProvider({ children }: { children: React.ReactNode }) {
  const clerkEnabled = useClerkEnabled();
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const client = useMemo(() => getConvexClient(convexUrl), [convexUrl]);

  if (!clerkEnabled || !client) {
    return <>{children}</>;
  }

  return (
    <ConvexWithClerkBridge client={client}>{children}</ConvexWithClerkBridge>
  );
}
