/**
 * Convex auth configuration for Clerk integration.
 * Resolves CLERK_FRONTEND_API_URL or standard Convex CLERK_JWT_ISSUER_DOMAIN.
 */

import type { AuthConfig } from "convex/server";
import { resolveClerkIssuerDomain } from "./lib/auth_config";

const authConfig = {
  providers: [
    {
      domain: resolveClerkIssuerDomain(
        () => process.env.CLERK_FRONTEND_API_URL,
        () => process.env.CLERK_JWT_ISSUER_DOMAIN
      ),
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;

export default authConfig;
