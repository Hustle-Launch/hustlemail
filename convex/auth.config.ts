/**
 * Convex auth configuration for Clerk integration.
 * Resolves CLERK_FRONTEND_API_URL or standard Convex CLERK_JWT_ISSUER_DOMAIN.
 */

import type { AuthConfig } from "convex/server";

const authConfig = {
  providers: [
    {
      domain:
        process.env.CLERK_FRONTEND_API_URL ||
        process.env.CLERK_JWT_ISSUER_DOMAIN ||
        "",
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;

export default authConfig;
