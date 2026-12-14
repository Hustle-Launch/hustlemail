/**
 * Shared client shell for /sign-in and /sign-up.
 * Handles subpath-scoped sessionStorage persistence for ?plan=pro across multi-step
 * Clerk verification routes, signed-in redirect fallback, WCAG AA landmarks, and
 * safe degradation when ClerkProvider is disabled during CI builds.
 */

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SignIn, SignUp, useAuth } from "@clerk/nextjs";
import { ArrowLeft, Mail, Sparkles } from "lucide-react";
import { AUTH_REDIRECT_STORAGE_KEY, sanitizeRedirectPath } from "@/lib/billing";
import { clerkDarkAppearance, useClerkEnabled } from "@/components/clerk-provider";

export interface AuthCardShellProps {
  mode: "sign-in" | "sign-up";
  afterAuthUrl: string;
  isProIntent: boolean;
  hasExplicitRedirect: boolean;
  switchHref: string;
  isSubStep: boolean;
}

function ClerkAuthWidget({
  mode,
  resolvedUrl,
  isProIntent,
  switchHref,
  isSubStep,
}: {
  mode: "sign-in" | "sign-up";
  resolvedUrl: string;
  isProIntent: boolean;
  switchHref: string;
  isSubStep: boolean;
}) {
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    if (!isSubStep && isLoaded && isSignedIn) {
      try {
        window.sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
      router.replace(resolvedUrl);
    }
  }, [isSubStep, isLoaded, isSignedIn, resolvedUrl, router]);

  if (!isSubStep && isLoaded && isSignedIn) {
    return (
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center space-y-4">
        <div role="status" aria-live="polite" className="space-y-2">
          <p className="text-base font-medium text-white">
            You&apos;re already signed in. Redirecting…
          </p>
          <p className="text-sm text-zinc-400">
            If you aren&apos;t redirected automatically, continue below.
          </p>
        </div>
        <Link
          href={resolvedUrl}
          className="inline-flex items-center justify-center rounded-xl bg-accent-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-700 transition-colors"
        >
          Continue to HustleMail
        </Link>
      </div>
    );
  }

  if (mode === "sign-up") {
    return (
      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl={switchHref}
        forceRedirectUrl={isProIntent ? resolvedUrl : undefined}
        fallbackRedirectUrl={resolvedUrl}
        signInFallbackRedirectUrl={resolvedUrl}
        appearance={clerkDarkAppearance}
      />
    );
  }

  return (
    <SignIn
      path="/sign-in"
      routing="path"
      signUpUrl={switchHref}
      forceRedirectUrl={isProIntent ? resolvedUrl : undefined}
      fallbackRedirectUrl={resolvedUrl}
      signUpFallbackRedirectUrl={resolvedUrl}
      appearance={clerkDarkAppearance}
    />
  );
}

export function AuthCardShell({
  mode,
  afterAuthUrl,
  isProIntent,
  hasExplicitRedirect,
  switchHref,
  isSubStep,
}: AuthCardShellProps) {
  const clerkEnabled = useClerkEnabled();
  const [resolvedUrl, setResolvedUrl] = useState(afterAuthUrl);
  const [resolvedProIntent, setResolvedProIntent] = useState(isProIntent);

  // Strict subpath-scoped sessionStorage handling:
  // - Base route (isSubStep === false): write ONLY when explicit plan=pro or redirect_url
  //   was supplied; otherwise removeItem so abandoned Pro attempts never hijack future Free signups.
  // - Sub-step routes (e.g. /verify-email-address, /sso-callback): read persisted target so
  //   Clerk path transitions never drop ?plan=pro.
  useEffect(() => {
    try {
      if (!isSubStep) {
        if (isProIntent || hasExplicitRedirect) {
          window.sessionStorage.setItem(AUTH_REDIRECT_STORAGE_KEY, afterAuthUrl);
        } else {
          window.sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
        }
        setResolvedUrl(afterAuthUrl);
        setResolvedProIntent(isProIntent);
      } else {
        const stored = window.sessionStorage.getItem(AUTH_REDIRECT_STORAGE_KEY);
        const safe = sanitizeRedirectPath(stored);
        if (safe) {
          setResolvedUrl(safe);
          if (safe.includes("plan=pro")) {
            setResolvedProIntent(true);
          }
        }
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [afterAuthUrl, hasExplicitRedirect, isProIntent, isSubStep]);

  const heading =
    mode === "sign-up"
      ? resolvedProIntent
        ? "Create your account to upgrade to Pro"
        : "Create your HustleMail account"
      : resolvedProIntent
        ? "Sign in to upgrade to Pro"
        : "Sign in to HustleMail";

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <header className="border-b border-zinc-800/80 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-sm text-zinc-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to HustleMail
          </a>
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-accent-400" aria-hidden="true" />
            <span className="font-semibold text-white">HustleMail</span>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="flex-1 flex flex-col items-center justify-center px-4 py-10 gap-6"
      >
        <div className="text-center max-w-md space-y-2">
          <h1 className="text-2xl font-bold text-white">{heading}</h1>
          {resolvedProIntent && (
            <div className="inline-flex items-center gap-2 rounded-full border border-accent-500/40 bg-accent-950/50 px-3.5 py-1.5 text-xs font-medium text-accent-200">
              <Sparkles className="h-3.5 w-3.5 text-accent-400" aria-hidden="true" />
              Pro ($8/mo) selected — you&apos;ll land on Billing right after{" "}
              {mode === "sign-up" ? "signup" : "sign-in"}
            </div>
          )}
        </div>

        {clerkEnabled ? (
          <ClerkAuthWidget
            mode={mode}
            resolvedUrl={resolvedUrl}
            isProIntent={resolvedProIntent}
            switchHref={switchHref}
            isSubStep={isSubStep}
          />
        ) : (
          <div
            role="alert"
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center text-sm text-zinc-300"
          >
            Authentication is not configured in this environment.
          </div>
        )}
      </main>
    </div>
  );
}
