import { describe, expect, test } from "bun:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { config, isPrivateRoute } from "./proxy";
import sitemap from "./app/sitemap";
import robots from "./app/robots";

const STATIC_OG_IMAGE_ROUTES = [
  "/pricing/opengraph-image",
  "/pricing/twitter-image",
  "/compare/opengraph-image",
  "/compare/twitter-image",
  "/use-cases/opengraph-image",
  "/use-cases/twitter-image",
  "/demo/opengraph-image",
  "/demo/twitter-image",
];

function isDisallowedByRobots(pathname, disallowRules) {
  return disallowRules.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

describe("public indexing and private authentication", () => {
  test("public documents, acquisition routes, and static OG/brand assets never enter the Clerk handshake", () => {
    const publicPaths = [
      "/",
      "/pricing",
      "/compare",
      "/compare/flat-rate-vs-per-seat-email",
      "/compare/config-as-code-vs-admin-console-email",
      "/compare/byo-keys-vs-managed-pro",
      "/use-cases",
      "/use-cases/founder-and-indie-team-mailboxes",
      "/use-cases/developer-email-infrastructure-as-code",
      "/use-cases/agency-multi-domain-email-ops",
      "/demo",
      "/privacy",
      "/terms",
      "/robots.txt",
      "/sitemap.xml",
      "/manifest.webmanifest",
      "/favicon.ico",
      "/icon-192.png",
      "/icon-512.png",
      "/og-image.png",
      ...STATIC_OG_IMAGE_ROUTES,
    ];

    for (const url of publicPaths) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    }

    // Every URL advertised in sitemap.xml MUST remain outside Clerk middleware
    for (const entry of sitemap()) {
      const pathname = new URL(entry.url).pathname;
      expect(unstable_doesMiddlewareMatch({ config, url: pathname })).toBe(false);
    }
  });

  test("mail, dashboard, authentication, and API routes retain Clerk middleware with exact privacy boundaries", () => {
    const clerkMatchedPaths = [
      "/mail/inbox",
      "/dashboard",
      "/dashboard/settings",
      "/dashboard/billing",
      "/sign-in",
      "/sign-up",
      "/api/send",
      "/api/billing/entitlement",
      "/api/webhooks/clerk",
      "/api/dns/example.com",
    ];
    for (const url of clerkMatchedPaths) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
    }

    for (const path of [
      "/mail/inbox",
      "/dashboard",
      "/dashboard/settings",
      "/dashboard/billing",
    ]) {
      expect(
        isPrivateRoute(new NextRequest(`https://mail.hustlelaunch.com${path}`))
      ).toBe(true);
    }

    // Webhooks, JSON APIs, and auth routes MUST NOT be blocked by auth.protect() HTML redirects
    for (const path of [
      "/api/webhooks/clerk",
      "/api/billing/entitlement",
      "/api/send",
      "/api/dns/example.com",
      "/sign-in",
      "/sign-up",
    ]) {
      expect(
        isPrivateRoute(new NextRequest(`https://mail.hustlelaunch.com${path}`))
      ).toBe(false);
    }
  });

  test("the sitemap advertises the exact crawlable public pages", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://mail.hustlelaunch.com",
      "https://mail.hustlelaunch.com/pricing",
      "https://mail.hustlelaunch.com/compare",
      "https://mail.hustlelaunch.com/compare/flat-rate-vs-per-seat-email",
      "https://mail.hustlelaunch.com/compare/config-as-code-vs-admin-console-email",
      "https://mail.hustlelaunch.com/compare/byo-keys-vs-managed-pro",
      "https://mail.hustlelaunch.com/use-cases",
      "https://mail.hustlelaunch.com/use-cases/founder-and-indie-team-mailboxes",
      "https://mail.hustlelaunch.com/use-cases/developer-email-infrastructure-as-code",
      "https://mail.hustlelaunch.com/use-cases/agency-multi-domain-email-ops",
      "https://mail.hustlelaunch.com/demo",
      "https://mail.hustlelaunch.com/privacy",
      "https://mail.hustlelaunch.com/terms",
    ]);
  });

  test("robots.txt disallows API, private app, and Clerk auth routes without blocking sitemap or OG image routes", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    const disallow = Array.isArray(rules.disallow)
      ? rules.disallow
      : [rules.disallow];

    expect(disallow).toEqual([
      "/api/",
      "/mail",
      "/dashboard",
      "/sign-in",
      "/sign-up",
    ]);

    for (const entry of sitemap()) {
      const pathname = new URL(entry.url).pathname;
      expect(isDisallowedByRobots(pathname, disallow)).toBe(false);
    }

    for (const ogPath of STATIC_OG_IMAGE_ROUTES) {
      expect(isDisallowedByRobots(ogPath, disallow)).toBe(false);
    }
  });
});
