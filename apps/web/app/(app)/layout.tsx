/**
 * Shared URL-transparent route group layout for all Clerk-backed routes:
 * /sign-in, /sign-up, /dashboard/*, and /mail/*.
 * Mounts ONE persistent ClerkProvider (no remount across auth->billing transitions),
 * enforces dynamic rendering, and prevents crawler indexing.
 */

import type { Metadata } from "next";
import { ClerkAppProvider } from "@/components/clerk-provider";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AppAuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ClerkAppProvider>{children}</ClerkAppProvider>;
}
