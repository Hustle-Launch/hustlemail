/**
 * Loading skeleton for /dashboard/billing.
 */

export default function BillingLoading() {
  return (
    <div
      role="status"
      className="space-y-8"
      aria-busy="true"
      aria-label="Loading billing"
    >
      <span className="sr-only">Loading billing</span>
      <div className="space-y-2">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-zinc-800" />
        <div className="h-4 w-72 animate-pulse rounded bg-zinc-800/80" />
      </div>
      <div className="h-44 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50" />
      <div className="h-96 animate-pulse rounded-xl border border-zinc-800 bg-zinc-900/50" />
    </div>
  );
}
