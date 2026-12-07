/**
 * Authenticated private route group layout (/dashboard/* and /mail/*).
 * Mounts ConvexAppProvider only on private routes (never on public or auth pages).
 */

import { ConvexAppProvider } from "@/components/convex-provider";

export const dynamic = "force-dynamic";

export default function PrivateAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ConvexAppProvider>{children}</ConvexAppProvider>;
}
