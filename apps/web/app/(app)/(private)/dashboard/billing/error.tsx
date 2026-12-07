/**
 * Route-level error boundary for /dashboard/billing.
 */

"use client";

import { startTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function BillingError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();

  const handleRetry = () => {
    startTransition(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <div
      role="alert"
      className="rounded-xl border border-red-900/60 bg-red-950/30 p-8 space-y-4"
    >
      <div className="flex items-center gap-3 text-red-300">
        <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-white">
          Unable to load billing
        </h1>
      </div>
      <p className="text-sm text-zinc-300">
        We couldn&apos;t load your subscription settings right now. Try again,
        or contact{" "}
        <a
          href="mailto:support@hustlelaunch.com"
          className="text-accent-300 underline hover:text-white"
        >
          support@hustlelaunch.com
        </a>
        .
      </p>
      <Button type="button" onClick={handleRetry} variant="outline" size="sm">
        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
        Retry
      </Button>
    </div>
  );
}
