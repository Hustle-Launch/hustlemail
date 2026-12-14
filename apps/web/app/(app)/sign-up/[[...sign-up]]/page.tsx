/**
 * Sign-up page (Server Component wrapper reading params/searchParams cleanly).
 * Immediately redirects already-signed-in users on the base route with zero form flash.
 * @module app/(app)/sign-up/[[...sign-up]]/page
 */

import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import {
  buildAfterAuthUrl,
  buildSwitchAuthHref,
  getAllowedOrigins,
} from "@/lib/billing";
import { AuthCardShell } from "@/components/auth/auth-card-shell";

interface SignUpPageProps {
  params: Promise<{ "sign-up"?: string[] }>;
  searchParams: Promise<{ plan?: string | string[]; redirect_url?: string | string[] }>;
}

export default async function SignUpPage({
  params,
  searchParams,
}: SignUpPageProps) {
  const [{ "sign-up": segments = [] }, query] = await Promise.all([
    params,
    searchParams,
  ]);

  const { afterAuthUrl, isProIntent, sanitizedRedirect } = buildAfterAuthUrl({
    plan: query.plan,
    redirectUrl: query.redirect_url,
    allowedOrigins: getAllowedOrigins(process.env),
  });

  const isSubStep = segments.length > 0;

  if (
    !isSubStep &&
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() &&
    process.env.CLERK_SECRET_KEY?.trim()
  ) {
    const { userId } = await auth();
    if (userId) {
      redirect(afterAuthUrl);
    }
  }

  const switchHref = buildSwitchAuthHref("/sign-in", {
    isProIntent,
    sanitizedRedirect,
  });

  return (
    <AuthCardShell
      mode="sign-up"
      afterAuthUrl={afterAuthUrl}
      isProIntent={isProIntent}
      hasExplicitRedirect={Boolean(sanitizedRedirect)}
      switchHref={switchHref}
      isSubStep={isSubStep}
    />
  );
}
