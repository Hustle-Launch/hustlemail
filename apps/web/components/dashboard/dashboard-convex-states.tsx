/**
 * Shared accessible Convex state components for private dashboard subpages
 * (`/dashboard/mailboxes`, `/dashboard/users`, `/dashboard/settings`):
 * ErrorBoundary with `resetKey`, unavailable/unauthenticated/empty states,
 * and a lightweight `DomainSelectorBar` synced with `?domainId=`.
 */

"use client";

import React from "react";
import Link from "next/link";
import { AlertCircle, Globe, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatConvexError,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
} from "@/lib/domains";
import type { SafeDomainRecord } from "@/lib/convex-api";

export function formatShortDate(tsMs: number | undefined): string {
  if (typeof tsMs !== "number" || !Number.isFinite(tsMs)) return "—";
  try {
    return new Date(tsMs).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

export class DashboardErrorBoundary extends React.Component<
  {
    children: React.ReactNode;
    resetKey: string;
    title: string;
    fallbackMessage: string;
    testId?: string;
  },
  { error: Error | null }
> {
  constructor(props: {
    children: React.ReactNode;
    resetKey: string;
    title: string;
    fallbackMessage: string;
    testId?: string;
  }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          data-testid={this.props.testId ?? "dashboard-error-state"}
          className="rounded-xl border border-red-900/60 bg-red-950/30 p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-5 w-5 text-red-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                {this.props.title}
              </h2>
              <p className="text-sm text-zinc-300">
                {formatConvexError(
                  this.state.error,
                  this.props.fallbackMessage
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
              onClick={() => this.setState({ error: null })}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Retry
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-zinc-300 hover:text-white"
              onClick={() => window.location.reload()}
            >
              Reload page
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function DashboardUnavailableState({
  title,
  description,
  testId,
}: {
  title: string;
  description?: string;
  testId: string;
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-3"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-white">{title}</h2>
          <p className="text-sm text-zinc-200">
            {description ??
              "The backend connection is not configured for this environment. Verify authentication and Convex deployment settings, then reload."}
          </p>
        </div>
      </div>
    </div>
  );
}

export function DashboardUnauthenticatedState({
  redirectPath,
  resourceLabel,
  testId,
}: {
  redirectPath: string;
  resourceLabel: string;
  testId?: string;
}) {
  return (
    <div
      role="alert"
      data-testid={testId ?? "dashboard-unauthenticated-state"}
      className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-6 space-y-4"
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="h-5 w-5 text-amber-300 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-white">
            Backend session unavailable
          </h2>
          <p className="text-sm text-zinc-200">
            Your sign-in session could not authenticate with the live{" "}
            {resourceLabel} service. Retry to refresh your session token, or
            sign in again.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-zinc-500 text-zinc-100 hover:bg-zinc-800 hover:text-white"
          onClick={() => window.location.reload()}
        >
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Retry
        </Button>
        <Button asChild size="sm" variant="ghost" className="text-zinc-200">
          <Link
            href={`/sign-in?redirect_url=${encodeURIComponent(redirectPath)}`}
          >
            Sign in again
          </Link>
        </Button>
      </div>
    </div>
  );
}

export function DashboardNoDomainsState({
  heading = "Add a domain first",
  description,
  testId,
}: {
  heading?: string;
  description: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId ?? "dashboard-no-domains-state"}
      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-14 text-center"
    >
      <Globe className="h-10 w-10 text-zinc-400" aria-hidden="true" />
      <h2 className="mt-4 text-lg font-medium text-white">{heading}</h2>
      <p className="mt-1 max-w-md text-sm text-zinc-400">{description}</p>
      <Link
        href="/dashboard/domains/new"
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add Domain
      </Link>
    </div>
  );
}

export function DomainSelectorBar({
  domains,
  selectedDomainId,
  onSelectDomain,
  disabled = false,
  id = "domain-selector",
}: {
  domains: readonly SafeDomainRecord[];
  selectedDomainId: string;
  onSelectDomain: (domainId: string) => void;
  disabled?: boolean;
  id?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-zinc-300 shrink-0">
        <Globe className="h-4 w-4 text-indigo-400" aria-hidden="true" />
        <label htmlFor={id} className="font-medium">
          Domain
        </label>
      </div>
      <select
        id={id}
        value={selectedDomainId}
        disabled={disabled || domains.length <= 1}
        onChange={(e) => onSelectDomain(e.target.value)}
        className="min-w-[12rem] flex-1 sm:flex-none rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-70"
      >
        {domains.map((domain) => {
          const statusLabel = getDomainStatusMeta(
            getEffectiveDomainStatus(domain)
          ).label;
          return (
            <option key={domain._id} value={domain._id}>
              {domain.name} ({statusLabel})
            </option>
          );
        })}
      </select>
      <span className="text-xs text-zinc-400">
        {domains.length} domain{domains.length !== 1 ? "s" : ""}
      </span>
    </div>
  );
}
