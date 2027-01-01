/**
 * Shared public marketing header and footer for static SEO pages
 * (`/pricing`, `/docs`, `/demo`, `/compare`, `/compare/[slug]`, `/use-cases`, `/use-cases/[slug]`).
 *
 * Security & Accessibility invariants:
 * - Zero `@clerk/*` or `convex/*` imports; pure Server Component.
 * - Plain `<a href=...>` links everywhere (never Next.js `<Link>` to Clerk/private routes).
 * - Single `<nav aria-label="Primary">` wrapping both desktop inline links and mobile sub-row.
 * - Every navigation and footer link meets `>=44px` touch target height with `0px` overflow at `375px`.
 * @module components/marketing/public-shell
 */

import { Github, Mail } from "lucide-react";
import {
  GITHUB_REPO_URL,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "@/lib/pricing-tiers";

const PRO_TIER = getPricingTier("pro");

export type PublicNavSection =
  | "home"
  | "pricing"
  | "docs"
  | "compare"
  | "use-cases"
  | "demo"
  | "legal";

interface PublicHeaderProps {
  readonly activeSection: PublicNavSection;
  readonly maxWidthClass?: string;
}

const PRIMARY_NAV_ITEMS: readonly {
  readonly id: Exclude<PublicNavSection, "home" | "legal">;
  readonly label: string;
  readonly href: string;
}[] = [
  { id: "docs", label: "Docs", href: "/docs" },
  { id: "pricing", label: "Pricing", href: "/pricing" },
  { id: "compare", label: "Compare", href: "/compare" },
  { id: "use-cases", label: "Use Cases", href: "/use-cases" },
  { id: "demo", label: "Demo", href: "/demo" },
];

export function PublicHeader({
  activeSection,
  maxWidthClass = "max-w-7xl",
}: PublicHeaderProps) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[60] focus:inline-flex focus:items-center focus:min-h-[44px] focus:rounded-lg focus:bg-accent-600 focus:px-4 focus:py-2 focus:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
      >
        Skip to main content
      </a>

      <header className="border-b border-zinc-500 bg-black/60 backdrop-blur-xl">
        <nav aria-label="Primary" className={`${maxWidthClass} mx-auto px-4 sm:px-6`}>
          {/* Top bar: brand + desktop links + auth CTAs */}
          <div className="flex items-center justify-between gap-2 py-2.5">
            <a
              href="/"
              className="inline-flex items-center gap-2 min-h-[44px] min-w-[44px] shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
            >
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-600 to-purple-600 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4 text-white" aria-hidden="true" />
              </div>
              <span className="text-lg sm:text-xl font-bold text-white whitespace-nowrap">
                HustleMail
              </span>
            </a>

            <div className="hidden md:flex items-center md:gap-1.5 lg:gap-6">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 text-sm rounded-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                      isActive
                        ? "text-white font-semibold"
                        : "text-zinc-300 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <a
                href="/sign-in"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-2.5 text-sm text-zinc-300 hover:text-white rounded-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                Sign In
              </a>
              <a
                href={PRO_SIGNUP_HREF}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-3 sm:px-4 bg-accent-600 hover:bg-accent-700 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <span className="sm:hidden">Get {PRO_TIER.name}</span>
                <span className="hidden sm:inline">
                  Get {PRO_TIER.name} ({PRO_TIER.price}/mo)
                </span>
              </a>
            </div>
          </div>

          {/* Mobile secondary link bar (inside single Primary nav, zero JS, >=44px targets, 1-row at 375px) */}
          <div className="md:hidden border-t border-zinc-500 flex flex-wrap items-center justify-between gap-1 py-1">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1.5 text-xs sm:text-sm rounded-md transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400 ${
                    isActive
                      ? "text-white font-semibold bg-white/5"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>
      </header>
    </>
  );
}

interface PublicFooterProps {
  readonly maxWidthClass?: string;
}

export function PublicFooter({
  maxWidthClass = "max-w-7xl",
}: PublicFooterProps) {
  return (
    <footer className="border-t border-zinc-500 py-8">
      <div
        className={`${maxWidthClass} mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-zinc-400`}
      >
        <span className="shrink-0 whitespace-nowrap">
          © {new Date().getFullYear()} HustleMail
        </span>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <a
            href="/"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Home
          </a>
          <a
            href="/docs"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Docs
          </a>
          <a
            href="/docs/dns"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            DNS Guide
          </a>
          <a
            href="/docs/spam-and-routing"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Spam &amp; Routing
          </a>
          <a
            href="/docs/deliverability"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Deliverability
          </a>
          <a
            href="/docs/security"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Security
          </a>
          <a
            href="/docs/self-hosting"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Self-Hosting
          </a>
          <a
            href="/docs/api"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            API Docs
          </a>
          <a
            href="/docs/cli"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md whitespace-nowrap hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            CLI Docs
          </a>
          <a
            href="/pricing"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Pricing
          </a>
          <a
            href="/compare"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Compare
          </a>
          <a
            href="/use-cases"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Use Cases
          </a>
          <a
            href="/demo"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Demo
          </a>
          <a
            href="/privacy"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Privacy
          </a>
          <a
            href="/terms"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] px-1 rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            Terms
          </a>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="HustleMail source on GitHub (opens in a new tab)"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-md hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <Github className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
