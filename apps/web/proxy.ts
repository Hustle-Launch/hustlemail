/**
 * Clerk authentication proxy (Next.js 16+ middleware replacement).
 * Protects private mail and dashboard routes while keeping public marketing,
 * pricing, legal, and asset routes completely outside Clerk's handshake.
 * @module proxy
 */

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

/** Route matcher for protected private routes (excludes webhooks and public APIs). */
export const isPrivateRoute = createRouteMatcher([
  "/mail(.*)",
  "/dashboard(.*)",
]);

/**
 * Clerk middleware that protects private routes and forces on-domain auth redirects.
 */
export default clerkMiddleware(
  async (auth, request) => {
    if (isPrivateRoute(request)) {
      await auth.protect();
    }
  },
  {
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
  }
);

export const config = {
  matcher: [
    // Public pages (/ , /pricing, /demo, /privacy, /terms, static assets) must never
    // enter Clerk's development handshake or noindex redirect.
    "/mail/:path*",
    "/dashboard/:path*",
    "/sign-in/:path*",
    "/sign-up/:path*",
    // Preserve existing API session handling (webhooks stay outside isPrivateRoute).
    "/(api|trpc)(.*)",
  ],
};
