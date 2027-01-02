import { describe, expect, test } from "bun:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { config, isPrivateRoute } from "./proxy";
import sitemap from "./app/sitemap";
import robots from "./app/robots";
import { COMPARE_SLUGS, USE_CASE_SLUGS } from "./lib/acquisition-slugs";

const STATIC_OG_IMAGE_ROUTES = [
  "/pricing/opengraph-image",
  "/pricing/twitter-image",
  "/docs/opengraph-image",
  "/docs/twitter-image",
  "/docs/dns/opengraph-image",
  "/docs/dns/twitter-image",
  "/docs/spam-and-routing/opengraph-image",
  "/docs/spam-and-routing/twitter-image",
  "/docs/deliverability/opengraph-image",
  "/docs/deliverability/twitter-image",
  "/docs/security/opengraph-image",
  "/docs/security/twitter-image",
  "/docs/self-hosting/opengraph-image",
  "/docs/self-hosting/twitter-image",
  "/docs/api/opengraph-image",
  "/docs/api/twitter-image",
  "/docs/cli/opengraph-image",
  "/docs/cli/twitter-image",
  "/compare/opengraph-image",
  "/compare/twitter-image",
  "/use-cases/opengraph-image",
  "/use-cases/twitter-image",
  "/demo/opengraph-image",
  "/demo/twitter-image",
  "/privacy/opengraph-image",
  "/privacy/twitter-image",
  "/terms/opengraph-image",
  "/terms/twitter-image",
  ...COMPARE_SLUGS.flatMap((slug) => [
    `/compare/${slug}/opengraph-image`,
    `/compare/${slug}/twitter-image`,
  ]),
  ...USE_CASE_SLUGS.flatMap((slug) => [
    `/use-cases/${slug}/opengraph-image`,
    `/use-cases/${slug}/twitter-image`,
  ]),
];

function isDisallowedByRobots(pathname, disallowRules) {
  return disallowRules.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

describe("public indexing and private authentication", () => {
  test("public documents, docs, acquisition routes, llms.txt, and all 124 static OG/Twitter routes never enter the Clerk handshake", () => {
    expect(STATIC_OG_IMAGE_ROUTES).toHaveLength(124);

    const publicPaths = [
      "/",
      "/pricing",
      "/docs",
      "/docs/dns",
      "/docs/spam-and-routing",
      "/docs/deliverability",
      "/docs/security",
      "/docs/self-hosting",
      "/docs/api",
      "/docs/cli",
      "/compare",
      ...COMPARE_SLUGS.map((slug) => `/compare/${slug}`),
      "/use-cases",
      ...USE_CASE_SLUGS.map((slug) => `/use-cases/${slug}`),
      "/demo",
      "/privacy",
      "/terms",
      "/llms.txt",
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

  test("the sitemap advertises the exact 63 crawlable public HTML pages", () => {
    expect(sitemap().map((entry) => entry.url)).toEqual([
      "https://mail.hustlelaunch.com",
      "https://mail.hustlelaunch.com/pricing",
      "https://mail.hustlelaunch.com/docs",
      "https://mail.hustlelaunch.com/docs/dns",
      "https://mail.hustlelaunch.com/docs/spam-and-routing",
      "https://mail.hustlelaunch.com/docs/deliverability",
      "https://mail.hustlelaunch.com/docs/security",
      "https://mail.hustlelaunch.com/docs/self-hosting",
      "https://mail.hustlelaunch.com/docs/api",
      "https://mail.hustlelaunch.com/docs/cli",
      "https://mail.hustlelaunch.com/compare",
      "https://mail.hustlelaunch.com/compare/flat-rate-vs-per-seat-email",
      "https://mail.hustlelaunch.com/compare/config-as-code-vs-admin-console-email",
      "https://mail.hustlelaunch.com/compare/byo-keys-vs-managed-pro",
      "https://mail.hustlelaunch.com/compare/unlimited-mailboxes-vs-shared-aliases",
      "https://mail.hustlelaunch.com/compare/custom-domain-catch-all-vs-routed-inboxes",
      "https://mail.hustlelaunch.com/compare/self-hosted-oss-vs-managed-pro-email",
      "https://mail.hustlelaunch.com/compare/custom-domain-email-vs-gmail-aliases",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-cloudflare-email-routing",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-improvmx-forwarding",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-forwardemail",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-fastmail-for-teams",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-zoho-mail-for-teams",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-migadu-for-domains",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-mxroute-for-domains",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-purelymail-for-domains",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-mailgun-routes",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-postmark-inbound",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-sendgrid-inbound-parse",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-aws-ses-inbound",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-amazon-workmail",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-rackspace-email",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-namecheap-private-email",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-titan-email",
      "https://mail.hustlelaunch.com/compare/hustlemail-vs-ionos-mail",
      "https://mail.hustlelaunch.com/use-cases",
      "https://mail.hustlelaunch.com/use-cases/founder-and-indie-team-mailboxes",
      "https://mail.hustlelaunch.com/use-cases/developer-email-infrastructure-as-code",
      "https://mail.hustlelaunch.com/use-cases/agency-multi-domain-email-ops",
      "https://mail.hustlelaunch.com/use-cases/multi-brand-portfolio-founders",
      "https://mail.hustlelaunch.com/use-cases/support-and-ops-inbox-routing",
      "https://mail.hustlelaunch.com/use-cases/saas-transactional-and-team-domain-email",
      "https://mail.hustlelaunch.com/use-cases/consultants-and-fractional-executives",
      "https://mail.hustlelaunch.com/use-cases/ecommerce-and-local-business-domain-email",
      "https://mail.hustlelaunch.com/use-cases/open-source-maintainers-and-dev-communities",
      "https://mail.hustlelaunch.com/use-cases/bootstrapped-saas-and-micro-acquisitions",
      "https://mail.hustlelaunch.com/use-cases/ai-agent-and-automation-inboxes",
      "https://mail.hustlelaunch.com/use-cases/dev-agencies-and-client-handovers",
      "https://mail.hustlelaunch.com/use-cases/startup-domain-email-migration",
      "https://mail.hustlelaunch.com/use-cases/security-and-compliance-domain-email",
      "https://mail.hustlelaunch.com/use-cases/incident-response-and-oncall-alert-inboxes",
      "https://mail.hustlelaunch.com/use-cases/customer-onboarding-and-lifecycle-email-ops",
      "https://mail.hustlelaunch.com/use-cases/b2b-sales-and-partner-inbox-ops",
      "https://mail.hustlelaunch.com/use-cases/recruiting-and-hiring-inbox-ops",
      "https://mail.hustlelaunch.com/use-cases/legal-and-finance-ops-inbox-routing",
      "https://mail.hustlelaunch.com/use-cases/property-management-and-real-estate-team-inboxes",
      "https://mail.hustlelaunch.com/use-cases/logistics-and-supply-chain-ops-inboxes",
      "https://mail.hustlelaunch.com/use-cases/nonprofit-and-community-org-domain-inboxes",
      "https://mail.hustlelaunch.com/use-cases/events-and-hospitality-venue-inboxes",
      "https://mail.hustlelaunch.com/use-cases/education-and-training-academy-domain-inboxes",
      "https://mail.hustlelaunch.com/demo",
      "https://mail.hustlelaunch.com/privacy",
      "https://mail.hustlelaunch.com/terms",
    ]);
  });

  test("robots.txt disallows API, private app, and Clerk auth routes without blocking sitemap, llms.txt, or any OG image route", () => {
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

    expect(isDisallowedByRobots("/llms.txt", disallow)).toBe(false);

    for (const ogPath of STATIC_OG_IMAGE_ROUTES) {
      expect(isDisallowedByRobots(ogPath, disallow)).toBe(false);
    }
  });
});
