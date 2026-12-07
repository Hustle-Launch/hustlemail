import { describe, expect, test } from "bun:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { config, isPrivateRoute } from "./proxy";
import sitemap from "./app/sitemap";
import robots from "./app/robots";

describe("public indexing and private authentication", () => {
  test("public documents and static brand assets never enter the Clerk handshake", () => {
    const publicPaths = [
      "/",
      "/pricing",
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
      "https://mail.hustlelaunch.com/demo",
      "https://mail.hustlelaunch.com/privacy",
      "https://mail.hustlelaunch.com/terms",
    ]);
  });

  test("robots.txt disallows API, private app, and Clerk auth routes", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules.disallow).toEqual([
      "/api/",
      "/mail",
      "/dashboard",
      "/sign-in",
      "/sign-up",
    ]);
  });
});
