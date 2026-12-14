/**
 * Dashboard layout with responsive sidebar navigation, Billing link,
 * live Clerk Pro/Free status badge, UserButton, and WCAG AA landmarks.
 * @module app/(app)/(private)/dashboard/layout
 */

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton, useAuth } from "@clerk/nextjs";
import {
  Globe,
  Mail,
  Users,
  Settings,
  BarChart3,
  Shield,
  Plus,
  CreditCard,
  Inbox,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PRO_PLAN_SLUG } from "@/lib/billing";
import { clerkDarkAppearance, useClerkEnabled } from "@/components/clerk-provider";

const navigation = [
  { name: "Domains", href: "/dashboard", icon: Globe },
  { name: "Mailboxes", href: "/dashboard/mailboxes", icon: Mail },
  { name: "Users", href: "/dashboard/users", icon: Users },
  { name: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
  { name: "Security", href: "/dashboard/security", icon: Shield },
  { name: "Billing", href: "/dashboard/billing", icon: CreditCard },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
];

function DashboardClerkControls() {
  const { isLoaded, has } = useAuth();
  const isPro = isLoaded ? Boolean(has?.({ plan: PRO_PLAN_SLUG })) : null;

  return (
    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      {isPro !== null && (
        <Link
          href="/dashboard/billing"
          className={cn(
            "inline-flex items-center whitespace-nowrap shrink-0 rounded-full border px-2 sm:px-2.5 py-1 text-xs font-medium transition-colors",
            isPro
              ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-200 hover:bg-emerald-950"
              : "border-accent-500/40 bg-accent-950/50 text-accent-200 hover:bg-accent-900/60"
          )}
        >
          <span className="sm:hidden">{isPro ? "Pro" : "Upgrade"}</span>
          <span className="hidden sm:inline">{isPro ? "Pro Active" : "Free · Upgrade"}</span>
        </Link>
      )}
      <UserButton appearance={clerkDarkAppearance} />
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const clerkEnabled = useClerkEnabled();

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>

      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <a href="/" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
              <Mail className="h-6 w-6 text-indigo-400" aria-hidden="true" />
              <span className="font-semibold text-white">HustleMail</span>
            </a>
            <span className="text-sm text-zinc-400 hidden sm:inline">
              Dashboard
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/mail/inbox"
              className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <Inbox className="h-4 w-4" aria-hidden="true" />
              Web Mail
            </Link>
            <Link
              href="/dashboard/domains/new"
              aria-label="Add Domain"
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-accent-600 px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium text-white transition-colors hover:bg-accent-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-zinc-950"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="hidden min-[400px]:inline">Add Domain</span>
            </Link>
            {clerkEnabled && <DashboardClerkControls />}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6">
        <div className="flex flex-col md:flex-row gap-6 md:gap-8">
          {/* Sidebar */}
          <nav
            aria-label="Dashboard navigation"
            className="w-full md:w-48 shrink-0"
          >
            <ul className="flex md:flex-col gap-1 overflow-x-auto pb-2 md:pb-0">
              {navigation.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href === "/dashboard" &&
                    pathname.startsWith("/dashboard/domains")) ||
                  (item.href !== "/dashboard" &&
                    pathname.startsWith(item.href));
                return (
                  <li key={item.name} className="shrink-0">
                    <Link
                      href={item.href}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                        isActive
                          ? "bg-zinc-800 text-white font-medium"
                          : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                      )}
                    >
                      <item.icon className="h-4 w-4" aria-hidden="true" />
                      {item.name}
                    </Link>
                  </li>
                );
              })}
              <li className="shrink-0 sm:hidden">
                <Link
                  href="/mail/inbox"
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm text-zinc-300 transition-colors hover:bg-zinc-900 hover:text-white"
                >
                  <Inbox className="h-4 w-4" aria-hidden="true" />
                  Web Mail
                </Link>
              </li>
            </ul>
          </nav>

          {/* Main content */}
          <main
            id="dashboard-main"
            tabIndex={-1}
            className="min-w-0 flex-1 focus:outline-none"
          >
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
