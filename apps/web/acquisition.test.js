import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "fs";
import { dirname, join, resolve } from "path";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config as proxyConfig } from "./proxy";
import sitemap from "./app/sitemap";
import {
  FREE_SIGNUP_HREF,
  GITHUB_REPO_URL,
  MANAGED_CONTACT_HREF,
  PRICING_TIERS,
  PRO_SIGNUP_HREF,
  getPricingTier,
} from "./lib/pricing-tiers";
import {
  DEFAULT_ESTIMATOR_STATE,
  DEFAULT_PER_MAILBOX_RATE,
  ESTIMATOR_PRESETS,
  MAX_DOMAINS,
  MAX_MAILBOXES,
  MAX_PER_MAILBOX_RATE,
  MIN_DOMAINS,
  MIN_MAILBOXES,
  MIN_PER_MAILBOX_RATE,
  calculateMailboxEstimate,
  clampDomains,
  clampMailboxes,
  clampPerMailboxRateCents,
  formatUsd,
  formatUsdPerMailbox,
  getEstimatorPreset,
} from "./lib/mailbox-estimator";
import {
  COMPARE_HUB_FAQS,
  COMPARE_HUB_META,
  COMPARE_PAGES,
  COMPARE_SLUGS,
  USE_CASES_HUB_FAQS,
  USE_CASES_HUB_META,
  USE_CASE_PAGES,
  USE_CASE_SLUGS,
  getComparePage,
  getUseCasePage,
} from "./lib/acquisition-pages";
import {
  DEFAULT_OG_IMAGE,
  SITE_URL,
  createDetailOgImages,
  createPageMetadata,
  createRouteOgImages,
  normalizeCanonicalPath,
} from "./lib/seo";
import {
  buildCollectionPageJsonLd,
  buildSoftwareApplicationJsonLd,
  buildWebPageJsonLd,
  serializeJsonLd,
} from "./lib/json-ld";
import {
  OG_IMAGE_CACHE_CONTROL,
  OG_IMAGE_CONTENT_TYPE_OPTIONS,
} from "./lib/og-card";
import {
  ILLUSTRATIVE_DOMAIN,
  SETUP_MODES,
  SETUP_MODE_DEFINITIONS,
  buildIllustrativeMailConfig,
  createInitialChecklistSelections,
  getReadinessProgress,
  getSetupModeDefinition,
  normalizeSetupMode,
  resetChecklistMode,
  toggleChecklistStep,
} from "./lib/domain-readiness";
import { parseMailConfig } from "../../packages/config/src/index";
import nextConfig from "./next.config";
import robots from "./app/robots";
import * as pricingPageRoute from "./app/pricing/page";
import * as compareHubRoute from "./app/compare/page";
import * as compareDetailRoute from "./app/compare/[slug]/page";
import * as useCasesHubRoute from "./app/use-cases/page";
import * as useCaseDetailRoute from "./app/use-cases/[slug]/page";
import * as demoPageRoute from "./app/demo/page";
import * as privacyPageRoute from "./app/privacy/page";
import * as termsPageRoute from "./app/terms/page";
import * as pricingOgRoute from "./app/pricing/opengraph-image";
import * as pricingTwitterRoute from "./app/pricing/twitter-image";
import * as compareOgRoute from "./app/compare/opengraph-image";
import * as compareTwitterRoute from "./app/compare/twitter-image";
import * as compareDetailOgRoute from "./app/compare/[slug]/opengraph-image";
import * as compareDetailTwitterRoute from "./app/compare/[slug]/twitter-image";
import * as useCasesOgRoute from "./app/use-cases/opengraph-image";
import * as useCasesTwitterRoute from "./app/use-cases/twitter-image";
import * as useCaseDetailOgRoute from "./app/use-cases/[slug]/opengraph-image";
import * as useCaseDetailTwitterRoute from "./app/use-cases/[slug]/twitter-image";
import * as demoOgRoute from "./app/demo/opengraph-image";
import * as demoTwitterRoute from "./app/demo/twitter-image";
import * as privacyOgRoute from "./app/privacy/opengraph-image";
import * as privacyTwitterRoute from "./app/privacy/twitter-image";
import * as termsOgRoute from "./app/terms/opengraph-image";
import * as termsTwitterRoute from "./app/terms/twitter-image";

const PNG_MAGIC_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function expectNotFoundThrow(fn) {
  let caught;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  expect(String(caught?.digest ?? caught?.message ?? "")).toMatch(
    /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/
  );
}

const WEB_ROOT = import.meta.dir;

const ALLOWED_EXTERNAL_HTTPS_URLS = new Set([
  GITHUB_REPO_URL,
  "https://x.com/michaelh_rley",
  "https://x.com/hustlelaunch",
]);

function isSafeHref(href) {
  if (typeof href !== "string" || href.length === 0) return false;
  if (/[\u0000-\u001f\u007f\\]/.test(href)) return false;
  if (/^(?:javascript|data|vbscript):/i.test(href)) return false;
  if (href.startsWith("#")) return href.length > 1;
  if (href.startsWith("/")) {
    return !href.startsWith("//") && !href.split(/[?#]/, 1)[0].includes("//");
  }
  if (href.startsWith("mailto:")) {
    return (
      href === "mailto:support@hustlelaunch.com" ||
      href.startsWith("mailto:support@hustlelaunch.com?")
    );
  }
  if (href.startsWith("https://")) {
    return (
      ALLOWED_EXTERNAL_HTTPS_URLS.has(href) ||
      href === SITE_URL ||
      href.startsWith(`${SITE_URL}/`)
    );
  }
  return false;
}

describe("canonical pricing tiers module", () => {
  test("preserves exact settled pricing, quotas, CTAs, and deep immutability", () => {
    expect(Object.isFrozen(PRICING_TIERS)).toBe(true);
    expect(PRICING_TIERS.map((t) => t.id)).toEqual([
      "free",
      "pro",
      "managed",
      "self-hosted",
    ]);

    const free = getPricingTier("free");
    expect(free.price).toBe("$0");
    expect(free.monthlyPriceUsd).toBe(0);
    expect(free.href).toBe(FREE_SIGNUP_HREF);
    expect(free.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#free`);
    expect(Object.isFrozen(free)).toBe(true);
    expect(Object.isFrozen(free.features)).toBe(true);

    const pro = getPricingTier("pro");
    expect(pro.price).toBe("$8");
    expect(pro.period).toBe("/month");
    expect(pro.monthlyPriceUsd).toBe(8);
    expect(pro.includedManagedDomains).toBe(1);
    expect(pro.href).toBe(PRO_SIGNUP_HREF);
    expect(pro.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#pro`);
    expect(pro.features).toContain("1 managed domain included");
    expect(pro.features).toContain("Unlimited mailboxes, routes & rules");

    const managed = getPricingTier("managed");
    expect(managed.price).toBe("$80");
    expect(managed.period).toBe("/domain/month");
    expect(managed.monthlyPriceUsd).toBe(80);
    expect(managed.href).toBe(MANAGED_CONTACT_HREF);
    expect(managed.canonicalOfferUrl).toBe(`${SITE_URL}/pricing#managed`);
    expect(managed.features).toContain("1TB file bandwidth/mo");

    const oss = getPricingTier("self-hosted");
    expect(oss.price).toBe("Free");
    expect(oss.period).toBe("OSS");
    expect(oss.monthlyPriceUsd).toBe(0);
    expect(oss.href).toBe(GITHUB_REPO_URL);
    expect(oss.canonicalOfferUrl).toBe(GITHUB_REPO_URL);
    expect(oss.external).toBe(true);
  });
});

describe("unlimited-mailbox cost & plan estimator math", () => {
  test("evaluates all 3 presets accurately with expected tier and CTA routing", () => {
    expect(ESTIMATOR_PRESETS).toHaveLength(3);

    const solo = getEstimatorPreset("solo-founder");
    expect(solo).toBeDefined();
    const soloEst = calculateMailboxEstimate({
      domains: solo.domains,
      mailboxes: solo.mailboxes,
      mode: solo.mode,
    });
    expect(soloEst.recommendedTierId).toBe("pro");
    expect(soloEst.recommendedMonthly).toBe(8);
    expect(soloEst.recommendedAnnual).toBe(96);
    expect(soloEst.userPerSeatMonthly).toBe(36);
    expect(soloEst.monthlySavingsVsUserRate).toBe(28);
    expect(soloEst.annualSavingsVsUserRate).toBe(336);
    expect(soloEst.comparisonState).toBe("saves");
    expect(soloEst.primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(soloEst.matchedPresetId).toBe("solo-founder");

    const team = getEstimatorPreset("growing-team");
    expect(team).toBeDefined();
    const teamEst = calculateMailboxEstimate({
      domains: team.domains,
      mailboxes: team.mailboxes,
      mode: team.mode,
    });
    expect(teamEst.recommendedTierId).toBe("pro");
    expect(teamEst.recommendedMonthly).toBe(8);
    expect(teamEst.effectiveCostPerMailbox).toBe(0.32);
    expect(teamEst.monthlySavingsVsUserRate).toBe(142);
    expect(teamEst.primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(teamEst.matchedPresetId).toBe("growing-team");

    const agency = getEstimatorPreset("agency-multi-domain");
    expect(agency).toBeDefined();
    const agencyEst = calculateMailboxEstimate({
      domains: agency.domains,
      mailboxes: agency.mailboxes,
      mode: agency.mode,
    });
    expect(agencyEst.recommendedTierId).toBe("managed");
    expect(agencyEst.proMonthly).toBeNull();
    expect(agencyEst.recommendedMonthly).toBe(400);
    expect(agencyEst.managedMonthly).toBe(400);
    expect(agencyEst.userPerSeatMonthly).toBe(480);
    expect(agencyEst.monthlySavingsVsUserRate).toBe(80);
    expect(agencyEst.annualSavingsVsUserRate).toBe(960);
    expect(agencyEst.primaryCta.href).toBe(MANAGED_CONTACT_HREF);
    expect(agencyEst.secondaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(agencyEst.matchedPresetId).toBe("agency-multi-domain");

    // Prototype keys strictly rejected
    expect(getEstimatorPreset("__proto__")).toBeUndefined();
    expect(getEstimatorPreset("constructor")).toBeUndefined();
    expect(getEstimatorPreset("toString")).toBeUndefined();
  });

  test("handles BYO mode, negative-delta scenarios, exact-match, and $0 rate without negative savings", () => {
    const byo = calculateMailboxEstimate({
      domains: 5,
      mailboxes: 50,
      mode: "byo",
      perMailboxRate: 6,
    });
    expect(byo.recommendedTierId).toBe("free");
    expect(byo.recommendedMonthly).toBe(0);
    expect(byo.effectiveCostPerMailbox).toBe(0);
    expect(byo.monthlySavingsVsUserRate).toBe(300);
    expect(byo.primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(byo.secondaryCta.href).toBe(MANAGED_CONTACT_HREF);

    const byoSingleDomain = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 6,
      mode: "byo",
      perMailboxRate: 6,
    });
    expect(byoSingleDomain.recommendedTierId).toBe("free");
    expect(byoSingleDomain.primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(byoSingleDomain.secondaryCta.href).toBe(PRO_SIGNUP_HREF);

    // Negative delta: 1 domain / 1 mailbox at $6 ($8 Pro vs $6 user rate)
    const small = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 1,
      mode: "managed",
      perMailboxRate: 6,
    });
    expect(small.comparisonState).toBe("higher_than_rate");
    expect(small.monthlyDeltaVsUserRate).toBe(-2);
    expect(small.monthlySavingsVsUserRate).toBeNull();
    expect(small.annualSavingsVsUserRate).toBeNull();

    // Negative delta: 5 domains / 20 mailboxes at $6 ($400 Managed vs $120 user rate)
    const smallAgency = calculateMailboxEstimate({
      domains: 5,
      mailboxes: 20,
      mode: "managed",
      perMailboxRate: 6,
    });
    expect(smallAgency.comparisonState).toBe("higher_than_rate");
    expect(smallAgency.monthlyDeltaVsUserRate).toBe(-280);
    expect(smallAgency.monthlySavingsVsUserRate).toBeNull();

    // Exact match: 1 domain / 2 mailboxes at $4 ($8 Pro vs $8 user rate)
    const exact = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 2,
      mode: "managed",
      perMailboxRate: 4,
    });
    expect(exact.comparisonState).toBe("matches");
    expect(exact.monthlyDeltaVsUserRate).toBe(0);
    expect(exact.monthlySavingsVsUserRate).toBeNull();

    // $0 rate hides per-seat comparison cleanly
    const hidden = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 10,
      mode: "managed",
      perMailboxRate: 0,
    });
    expect(hidden.comparisonState).toBe("no_rate");
    expect(hidden.userPerSeatMonthly).toBeNull();
    expect(hidden.monthlyDeltaVsUserRate).toBeNull();
    expect(hidden.monthlySavingsVsUserRate).toBeNull();
  });

  test("clamps bounds safely, guards NaN/Infinity, and avoids IEEE-754 cent drift", () => {
    expect(clampDomains(undefined)).toBe(DEFAULT_ESTIMATOR_STATE.domains);
    expect(clampDomains(Number.NaN)).toBe(MIN_DOMAINS);
    expect(clampDomains(Number.POSITIVE_INFINITY)).toBe(MIN_DOMAINS);
    expect(clampDomains(Number.NEGATIVE_INFINITY)).toBe(MIN_DOMAINS);
    expect(clampDomains(-5)).toBe(MIN_DOMAINS);
    expect(clampDomains(999)).toBe(MAX_DOMAINS);
    expect(clampDomains(1.4)).toBe(1);
    expect(clampDomains(1.6)).toBe(2);

    expect(clampMailboxes(undefined)).toBe(DEFAULT_ESTIMATOR_STATE.mailboxes);
    expect(clampMailboxes(Number.NaN)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(Number.POSITIVE_INFINITY)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(0)).toBe(MIN_MAILBOXES);
    expect(clampMailboxes(500)).toBe(MAX_MAILBOXES);

    expect(clampPerMailboxRateCents(undefined)).toBe(
      DEFAULT_PER_MAILBOX_RATE * 100
    );
    expect(clampPerMailboxRateCents(Number.NaN)).toBe(0);
    expect(clampPerMailboxRateCents(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampPerMailboxRateCents(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(clampPerMailboxRateCents(-10)).toBe(MIN_PER_MAILBOX_RATE * 100);
    expect(clampPerMailboxRateCents(99)).toBe(MAX_PER_MAILBOX_RATE * 100);

    // 3 * 6.1 must equal exact 18.3 (no 18.299999999999997 drift)
    const centSafe = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 3,
      perMailboxRate: 6.1,
      mode: "managed",
    });
    expect(centSafe.userPerSeatMonthly).toBe(18.3);
    expect(centSafe.monthlySavingsVsUserRate).toBe(10.3);
    expect(Object.is(centSafe.recommendedMonthly, -0)).toBe(false);

    // Unknown hosting mode normalizes to managed
    const badMode = calculateMailboxEstimate({
      domains: 1,
      mailboxes: 6,
      mode: "unexpected",
    });
    expect(badMode.mode).toBe("managed");

    expect(formatUsd(8)).toBe("$8");
    expect(formatUsd(18.3)).toBe("$18.30");
    expect(formatUsd(-0)).toBe("$0");
    expect(formatUsdPerMailbox(0.32)).toBe("$0.32");
  });
});

describe("allowlisted /compare and /use-cases routes and static params", () => {
  test("exact 5+5 slug allowlists and prototype/traversal rejection", () => {
    expect(COMPARE_SLUGS).toEqual([
      "flat-rate-vs-per-seat-email",
      "config-as-code-vs-admin-console-email",
      "byo-keys-vs-managed-pro",
      "unlimited-mailboxes-vs-shared-aliases",
      "custom-domain-catch-all-vs-routed-inboxes",
    ]);
    expect(USE_CASE_SLUGS).toEqual([
      "founder-and-indie-team-mailboxes",
      "developer-email-infrastructure-as-code",
      "agency-multi-domain-email-ops",
      "multi-brand-portfolio-founders",
      "support-and-ops-inbox-routing",
    ]);

    for (const slug of COMPARE_SLUGS) {
      expect(getComparePage(slug)?.slug).toBe(slug);
    }
    for (const slug of USE_CASE_SLUGS) {
      expect(getUseCasePage(slug)?.slug).toBe(slug);
    }

    const maliciousSlugs = [
      "unknown-slug",
      "__proto__",
      "constructor",
      "toString",
      "hasOwnProperty",
      "../pricing",
      "<script>alert(1)</script>",
      "",
    ];
    for (const bad of maliciousSlugs) {
      expect(getComparePage(bad)).toBeUndefined();
      expect(getUseCasePage(bad)).toBeUndefined();
      expect(() =>
        createDetailOgImages("compare", bad, "Bad")
      ).toThrow();
    }

    expect(compareDetailRoute.dynamic).toBe("force-static");
    expect(compareDetailRoute.dynamicParams).toBe(false);
    expect(compareDetailRoute.generateStaticParams()).toEqual(
      COMPARE_SLUGS.map((slug) => ({ slug }))
    );

    expect(useCaseDetailRoute.dynamic).toBe("force-static");
    expect(useCaseDetailRoute.dynamicParams).toBe(false);
    expect(useCaseDetailRoute.generateStaticParams()).toEqual(
      USE_CASE_SLUGS.map((slug) => ({ slug }))
    );

    expect(privacyPageRoute.dynamic).toBe("force-static");
    expect(termsPageRoute.dynamic).toBe("force-static");
  });
});

describe("SEO metadata, route-specific OG/Twitter cards, and canonical parity", () => {
  test("createPageMetadata preserves defaults, handles route-specific PNG descriptors, and normalizes trailing slashes", () => {
    const defaultMeta = createPageMetadata({
      title: "Pricing",
      description: "Desc",
      path: "/pricing",
    });
    expect(defaultMeta.openGraph?.images).toEqual([DEFAULT_OG_IMAGE]);
    expect(defaultMeta.twitter?.images).toEqual([DEFAULT_OG_IMAGE.url]);

    const routeImages = createRouteOgImages("compare", "Compare HustleMail");
    const routeMeta = createPageMetadata({
      title: "Compare",
      description: "Compare models",
      path: "/compare/",
      ...routeImages,
    });
    expect(routeMeta.alternates?.canonical).toBe("/compare");
    expect(routeMeta.openGraph?.url).toBe("/compare");
    expect(routeMeta.openGraph?.siteName).toBe("HustleMail");
    expect(routeMeta.openGraph?.images).toEqual([
      {
        url: "/compare/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Compare HustleMail",
        type: "image/png",
      },
    ]);
    expect(routeMeta.twitter?.images).toEqual([
      {
        url: "/compare/twitter-image",
        width: 1200,
        height: 630,
        alt: "Compare HustleMail",
        type: "image/png",
      },
    ]);

    // When only ogImage is provided, twitter.images falls back to ogImage (never DEFAULT_OG_IMAGE)
    const ogOnlyMeta = createPageMetadata({
      title: "Demo",
      description: "Live demo",
      path: "/demo/",
      ogImage: routeImages.ogImage,
    });
    expect(ogOnlyMeta.twitter?.images).toEqual([routeImages.ogImage]);

    expect(normalizeCanonicalPath("/")).toBe("/");
    expect(normalizeCanonicalPath("/use-cases///")).toBe("/use-cases");
  });

  test("all 17 sitemap URLs match normalized canonical paths cleanly", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toHaveLength(17);
    for (const url of urls) {
      const parsed = new URL(url);
      expect(parsed.origin).toBe(SITE_URL);
      const canonical = normalizeCanonicalPath(parsed.pathname);
      const expected = canonical === "/" ? SITE_URL : `${SITE_URL}${canonical}`;
      expect(url).toBe(expected);
    }
  });

  test("all 16 non-home pages wire unique canonical route-specific OG/Twitter PNG metadata and fail closed on unknown slugs", async () => {
    const staticPages = [
      ["/pricing", pricingPageRoute.metadata],
      ["/compare", compareHubRoute.metadata],
      ["/use-cases", useCasesHubRoute.metadata],
      ["/demo", demoPageRoute.metadata],
      ["/privacy", privacyPageRoute.metadata],
      ["/terms", termsPageRoute.metadata],
    ];

    const seenOgUrls = new Set();
    const seenTwitterUrls = new Set();

    for (const [path, meta] of staticPages) {
      expect(meta.alternates?.canonical).toBe(path);
      expect(meta.openGraph?.url).toBe(path);
      const ogImg = meta.openGraph?.images?.[0];
      const twImg = meta.twitter?.images?.[0];
      expect(ogImg?.url).toBe(`${path}/opengraph-image`);
      expect(ogImg?.type).toBe("image/png");
      expect(twImg?.url).toBe(`${path}/twitter-image`);
      expect(twImg?.type).toBe("image/png");
      seenOgUrls.add(ogImg.url);
      seenTwitterUrls.add(twImg.url);
    }

    for (const slug of COMPARE_SLUGS) {
      const meta = await compareDetailRoute.generateMetadata({
        params: Promise.resolve({ slug }),
      });
      const expectedPath = `/compare/${slug}`;
      expect(meta.alternates?.canonical).toBe(expectedPath);
      expect(meta.openGraph?.images?.[0]?.url).toBe(
        `${expectedPath}/opengraph-image`
      );
      expect(meta.twitter?.images?.[0]?.url).toBe(
        `${expectedPath}/twitter-image`
      );
      seenOgUrls.add(meta.openGraph.images[0].url);
      seenTwitterUrls.add(meta.twitter.images[0].url);
    }

    for (const slug of USE_CASE_SLUGS) {
      const meta = await useCaseDetailRoute.generateMetadata({
        params: Promise.resolve({ slug }),
      });
      const expectedPath = `/use-cases/${slug}`;
      expect(meta.alternates?.canonical).toBe(expectedPath);
      expect(meta.openGraph?.images?.[0]?.url).toBe(
        `${expectedPath}/opengraph-image`
      );
      expect(meta.twitter?.images?.[0]?.url).toBe(
        `${expectedPath}/twitter-image`
      );
      seenOgUrls.add(meta.openGraph.images[0].url);
      seenTwitterUrls.add(meta.twitter.images[0].url);
    }

    expect(seenOgUrls.size).toBe(16);
    expect(seenTwitterUrls.size).toBe(16);

    for (const badSlug of ["unknown-slug", "__proto__", "constructor"]) {
      await expectNotFoundThrow(() =>
        compareDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: badSlug }),
        })
      );
      await expectNotFoundThrow(() =>
        useCaseDetailRoute.generateMetadata({
          params: Promise.resolve({ slug: badSlug }),
        })
      );
    }
  });

  test("all 16 force-static OG/Twitter PNG route modules (32 concrete renders) emit valid PNG magic bytes, nosniff, bounded cache headers, and fail-closed 404s", async () => {
    const staticOgRoutes = [
      ["app/pricing/opengraph-image.tsx", pricingOgRoute],
      ["app/pricing/twitter-image.tsx", pricingTwitterRoute],
      ["app/compare/opengraph-image.tsx", compareOgRoute],
      ["app/compare/twitter-image.tsx", compareTwitterRoute],
      ["app/use-cases/opengraph-image.tsx", useCasesOgRoute],
      ["app/use-cases/twitter-image.tsx", useCasesTwitterRoute],
      ["app/demo/opengraph-image.tsx", demoOgRoute],
      ["app/demo/twitter-image.tsx", demoTwitterRoute],
      ["app/privacy/opengraph-image.tsx", privacyOgRoute],
      ["app/privacy/twitter-image.tsx", privacyTwitterRoute],
      ["app/terms/opengraph-image.tsx", termsOgRoute],
      ["app/terms/twitter-image.tsx", termsTwitterRoute],
    ];

    const dynamicOgRoutes = [
      ["app/compare/[slug]/opengraph-image.tsx", compareDetailOgRoute, COMPARE_SLUGS],
      ["app/compare/[slug]/twitter-image.tsx", compareDetailTwitterRoute, COMPARE_SLUGS],
      ["app/use-cases/[slug]/opengraph-image.tsx", useCaseDetailOgRoute, USE_CASE_SLUGS],
      ["app/use-cases/[slug]/twitter-image.tsx", useCaseDetailTwitterRoute, USE_CASE_SLUGS],
    ];

    expect(OG_IMAGE_CACHE_CONTROL).not.toMatch(/immutable|31536000/i);
    expect(OG_IMAGE_CONTENT_TYPE_OPTIONS).toBe("nosniff");

    const stripComments = (code) =>
      code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    async function assertValidPngResponse(res) {
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const cc = res.headers.get("cache-control") ?? "";
      expect(cc).toBe(OG_IMAGE_CACHE_CONTROL);
      expect(cc).not.toMatch(/immutable|31536000/i);
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(1000);
      expect(Array.from(bytes.slice(0, 8))).toEqual(PNG_MAGIC_BYTES);
    }

    let concreteRenders = 0;

    for (const [relPath, mod] of staticOgRoutes) {
      expect(mod.dynamic).toBe("force-static");
      expect(mod.size).toEqual({ width: 1200, height: 630 });
      expect(mod.contentType).toBe("image/png");
      expect(typeof mod.alt).toBe("string");
      expect(mod.alt.trim().length).toBeGreaterThan(10);

      const src = stripComments(readFileSync(join(WEB_ROOT, relPath), "utf8"));
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/https?:\/\/fonts\./i);
      expect(src).not.toMatch(/runtime\s*=\s*["']edge["']/);

      await assertValidPngResponse(await mod.default());
      concreteRenders += 1;
    }

    for (const [relPath, mod, slugs] of dynamicOgRoutes) {
      expect(mod.dynamic).toBe("force-static");
      expect(mod.dynamicParams).toBe(false);
      expect(mod.size).toEqual({ width: 1200, height: 630 });
      expect(mod.contentType).toBe("image/png");
      expect(typeof mod.alt).toBe("string");
      expect(mod.alt.trim().length).toBeGreaterThan(10);
      expect(mod.generateStaticParams()).toEqual(
        slugs.map((slug) => ({ slug }))
      );

      const src = stripComments(readFileSync(join(WEB_ROOT, relPath), "utf8"));
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toMatch(/https?:\/\/fonts\./i);
      expect(src).not.toMatch(/runtime\s*=\s*["']edge["']/);

      for (const slug of slugs) {
        const res = await mod.default({ params: Promise.resolve({ slug }) });
        await assertValidPngResponse(res);
        concreteRenders += 1;
      }

      for (const badSlug of ["unknown-slug", "__proto__", "constructor"]) {
        await expectNotFoundThrow(() =>
          mod.default({ params: Promise.resolve({ slug: badSlug }) })
        );
      }
    }

    expect(concreteRenders).toBe(32);

    const cardSrc = stripComments(
      readFileSync(join(WEB_ROOT, "lib/og-card.tsx"), "utf8")
    );
    expect(cardSrc).not.toMatch(/\bfetch\s*\(/);
    expect(cardSrc).not.toMatch(/<img\b/i);
    expect(cardSrc).not.toMatch(/https?:\/\/fonts\./i);
  });

  test("next.config.ts headers() configures /llms.txt and all 32 allowlisted OG/Twitter PNG routes without caching unknown-slug 404s", async () => {
    const headerRules = await nextConfig.headers();
    const bySource = new Map(headerRules.map((rule) => [rule.source, rule.headers]));

    const llmsHeaders = new Map(
      (bySource.get("/llms.txt") ?? []).map((h) => [h.key.toLowerCase(), h.value])
    );
    expect(llmsHeaders.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(llmsHeaders.get("x-content-type-options")).toBe("nosniff");
    expect(llmsHeaders.get("cache-control")).toBe(
      "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400"
    );
    expect(llmsHeaders.get("cache-control")).not.toMatch(/immutable|31536000/i);

    const expectedConcreteOgPaths = [
      "/pricing/opengraph-image",
      "/pricing/twitter-image",
      "/demo/opengraph-image",
      "/demo/twitter-image",
      "/compare/opengraph-image",
      "/compare/twitter-image",
      "/use-cases/opengraph-image",
      "/use-cases/twitter-image",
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
    expect(expectedConcreteOgPaths).toHaveLength(32);

    for (const path of expectedConcreteOgPaths) {
      const hMap = new Map(
        (bySource.get(path) ?? []).map((h) => [h.key.toLowerCase(), h.value])
      );
      expect(hMap.get("x-content-type-options")).toBe("nosniff");
      expect(hMap.get("cache-control")).toBe(OG_IMAGE_CACHE_CONTROL);
      expect(hMap.get("cache-control")).not.toMatch(/immutable|31536000/i);
    }

    // Wildcard :slug patterns MUST ONLY set nosniff and NEVER set public Cache-Control
    for (const wildcard of [
      "/compare/:slug/opengraph-image",
      "/compare/:slug/twitter-image",
      "/use-cases/:slug/opengraph-image",
      "/use-cases/:slug/twitter-image",
    ]) {
      const hMap = new Map(
        (bySource.get(wildcard) ?? []).map((h) => [h.key.toLowerCase(), h.value])
      );
      expect(hMap.get("x-content-type-options")).toBe("nosniff");
      expect(hMap.get("cache-control")).toBeUndefined();
    }
  });
});

describe("XSS-safe JSON-LD serialization and Schema.org parity", () => {
  test("escapes all HTML/script breakout chars and line separators with exact JSON round-trip", () => {
    const adversarial = {
      "@context": "https://schema.org",
      name: "</script><script>alert(1)</script></ScRiPt><!-- -->]]> & \u2028 \u2029",
    };

    const serialized = serializeJsonLd(adversarial);
    expect(serialized).not.toContain("<");
    expect(serialized).not.toContain(">");
    expect(serialized).not.toContain("&");
    expect(serialized).not.toContain("\u2028");
    expect(serialized).not.toContain("\u2029");
    expect(serialized).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(serialized)).toEqual(adversarial);
  });

  test("SoftwareApplication JSON-LD on / and /pricing emits truthful Offers without disallowed or mailto URLs", () => {
    for (const path of ["/", "/pricing"]) {
      const schema = buildSoftwareApplicationJsonLd(path);
      const parsed = JSON.parse(serializeJsonLd(schema));

      expect(parsed["@type"]).toBe("SoftwareApplication");
      expect(parsed.aggregateRating).toBeUndefined();
      expect(parsed.review).toBeUndefined();
      expect(parsed.offers).toHaveLength(4);

      const prices = parsed.offers.map((o) => o.price);
      expect(prices).toEqual([0, 8, 80, 0]);

      for (const offer of parsed.offers) {
        expect(offer.priceCurrency).toBe("USD");
        expect(offer.availability).toBe("https://schema.org/InStock");
        expect(offer.url).toMatch(/^https:\/\//);
        expect(offer.url).not.toContain("/sign-up");
        expect(offer.url).not.toMatch(/^mailto:/i);
      }

      const proOffer = parsed.offers[1];
      expect(proOffer.priceSpecification["@type"]).toBe("UnitPriceSpecification");
      expect(proOffer.priceSpecification.billingDuration).toBe("P1M");
      expect(proOffer.priceSpecification.unitCode).toBe("MON");

      const managedOffer = parsed.offers[2];
      expect(managedOffer.priceSpecification["@type"]).toBe(
        "UnitPriceSpecification"
      );
      expect(managedOffer.priceSpecification.referenceQuantity).toEqual({
        "@type": "QuantitativeValue",
        value: 1,
        unitCode: "C62",
        unitText: "domain",
      });
    }
  });

  test("CollectionPage and WebPage JSON-LD enforce 1:1 visible FAQ parity, 1-indexed positions, and absolute URLs", () => {
    const hubs = [
      {
        path: "/compare",
        meta: COMPARE_HUB_META,
        pages: COMPARE_PAGES,
        faqs: COMPARE_HUB_FAQS,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
        ],
      },
      {
        path: "/use-cases",
        meta: USE_CASES_HUB_META,
        pages: USE_CASE_PAGES,
        faqs: USE_CASES_HUB_FAQS,
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Use Cases", path: "/use-cases" },
        ],
      },
    ];

    for (const hub of hubs) {
      const graph = JSON.parse(
        serializeJsonLd(
          buildCollectionPageJsonLd({
            name: hub.meta.title,
            description: hub.meta.description,
            path: hub.path,
            breadcrumbs: hub.breadcrumbs,
            items: hub.pages.map((p) => ({
              name: p.title,
              description: p.metaDescription,
              path: `${hub.path}/${p.slug}`,
            })),
            faqs: hub.faqs,
          })
        )
      );

      expect(graph["@graph"]).toHaveLength(4);
      const [collection, itemList, breadcrumb, faqNode] = graph["@graph"];
      expect(collection["@type"]).toBe("CollectionPage");
      expect(collection.mainEntity["@id"]).toBe(itemList["@id"]);
      expect(collection.breadcrumb["@id"]).toBe(breadcrumb["@id"]);

      expect(itemList.itemListElement.map((i) => i.position)).toEqual([
        1, 2, 3, 4, 5,
      ]);
      for (const item of itemList.itemListElement) {
        expect(item.url.startsWith(`${SITE_URL}${hub.path}/`)).toBe(true);
      }

      expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([1, 2]);
      for (const crumb of breadcrumb.itemListElement) {
        expect(crumb.item.startsWith(SITE_URL)).toBe(true);
      }

      expect(
        faqNode.mainEntity.map((q) => ({
          question: q.name,
          answer: q.acceptedAnswer.text,
        }))
      ).toEqual([...hub.faqs]);
    }

    for (const page of [...COMPARE_PAGES, ...USE_CASE_PAGES]) {
      const hubPath = page.kind === "compare" ? "/compare" : "/use-cases";
      const pagePath = `${hubPath}/${page.slug}`;
      const graph = JSON.parse(
        serializeJsonLd(
          buildWebPageJsonLd({
            name: page.title,
            description: page.metaDescription,
            path: pagePath,
            breadcrumbs: [
              { name: "Home", path: "/" },
              {
                name: page.kind === "compare" ? "Compare" : "Use Cases",
                path: hubPath,
              },
              { name: page.metaTitle, path: pagePath },
            ],
            faqs: page.faqs,
          })
        )
      );

      const [webPage, breadcrumb, faqNode] = graph["@graph"];
      expect(webPage["@type"]).toBe("WebPage");
      expect(webPage.url).toBe(`${SITE_URL}${pagePath}`);
      expect(breadcrumb.itemListElement.map((b) => b.position)).toEqual([
        1, 2, 3,
      ]);
      expect(
        faqNode.mainEntity.map((q) => ({
          question: q.name,
          answer: q.acceptedAnswer.text,
        }))
      ).toEqual([...page.faqs]);
    }

    // Utility pages without FAQs omit FAQPage node cleanly
    const demoSchema = JSON.parse(
      serializeJsonLd(
        buildWebPageJsonLd({
          name: "HustleMail Live Demo",
          description: "Read-only demo",
          path: "/demo",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Live Demo", path: "/demo" },
          ],
        })
      )
    );
    expect(demoSchema["@graph"]).toHaveLength(2);
    expect(demoSchema["@graph"].map((n) => n["@type"])).toEqual([
      "WebPage",
      "BreadcrumbList",
    ]);
  });
});

describe("pure-client DomainReadinessChecklist state, schema parity & zero-PII invariants", () => {
  test("supports all 3 setup modes with Map-safe lookups, equal 5-step / 27-line zero-CLS parity, and @hustlemail/config validation", () => {
    expect(SETUP_MODES).toEqual(["pro", "byo", "self-hosted"]);
    expect(Object.isFrozen(SETUP_MODE_DEFINITIONS)).toBe(true);
    expect(ILLUSTRATIVE_DOMAIN).toBe("example.com");

    for (const bad of ["__proto__", "constructor", "toString", "unknown"]) {
      expect(getSetupModeDefinition(bad)).toBeUndefined();
      expect(normalizeSetupMode(bad)).toBe("pro");
    }

    const lineCounts = new Set();
    for (const mode of SETUP_MODES) {
      const def = getSetupModeDefinition(mode);
      expect(def).toBeDefined();
      expect(Object.isFrozen(def)).toBe(true);
      expect(def.steps).toHaveLength(5);

      for (const step of def.steps) {
        expect(step.title.length).toBeLessThanOrEqual(36);
        expect(step.detail.length).toBeLessThanOrEqual(78);
      }

      // CTA length & external parity
      for (const cta of [def.primaryCta, def.secondaryCta]) {
        expect(cta.label.length).toBeLessThanOrEqual(24);
        expect(isSafeHref(cta.href)).toBe(true);
        if (cta.href.startsWith("https://")) {
          expect(cta.external).toBe(true);
        } else {
          expect(cta.external).toBe(false);
        }
      }

      // Validate config object against @hustlemail/config Zod schema & strict MailConfig fields
      const parsed = parseMailConfig(def.mailConfigObject);
      expect(parsed.domain).toBe("example.com");
      expect(parsed.spam?.model).toBe("meta-llama/llama-3.2-3b-instruct:free");
      expect(parsed.outbound?.provider).toBe("resend");
      if (mode === "byo") {
        expect(parsed.attachments?.largeFileStrategy).toBe("byo");
        expect(parsed.attachments?.storageProvider).toBe("uploadthing");
      }

      // Formatted snippet parity: equal line count, RFC 2606 example.com only, zero secret tokens
      const snippet = buildIllustrativeMailConfig(mode);
      lineCounts.add(snippet.split("\n").length);
      expect(snippet).toContain('domain: "example.com"');
      expect(snippet).not.toMatch(/\b(?:re_|sk_|pk_|whsec_|apiKey)\b/);
      expect(snippet).not.toMatch(/\bauth\s*:/);
    }

    expect(Array.from(lineCounts)).toEqual([27]);

    // Mode-specific CTA routing
    expect(getSetupModeDefinition("pro").primaryCta.href).toBe(PRO_SIGNUP_HREF);
    expect(getSetupModeDefinition("pro").secondaryCta.href).toBe(
      MANAGED_CONTACT_HREF
    );
    expect(getSetupModeDefinition("byo").primaryCta.href).toBe(FREE_SIGNUP_HREF);
    expect(getSetupModeDefinition("self-hosted").primaryCta.href).toBe(
      GITHUB_REPO_URL
    );

    // Independent per-mode checklist toggling, progress & reset
    let state = createInitialChecklistSelections();
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(0);
    expect(getReadinessProgress("pro", state.pro).percent).toBe(0);

    state = toggleChecklistStep(state, "pro", "dns-access");
    state = toggleChecklistStep(state, "pro", "mx-spf");
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(2);
    expect(getReadinessProgress("pro", state.pro).percent).toBe(40);
    expect(getReadinessProgress("byo", state.byo).completedCount).toBe(0);

    // Unknown step ID is a no-op
    const unchanged = toggleChecklistStep(state, "pro", "__proto__");
    expect(unchanged).toBe(state);

    for (const step of getSetupModeDefinition("pro").steps) {
      if (!state.pro[step.id]) {
        state = toggleChecklistStep(state, "pro", step.id);
      }
    }
    const complete = getReadinessProgress("pro", state.pro);
    expect(complete.completedCount).toBe(5);
    expect(complete.percent).toBe(100);
    expect(complete.isComplete).toBe(true);

    state = resetChecklistMode(state, "pro");
    expect(getReadinessProgress("pro", state.pro).completedCount).toBe(0);
  });

  test("checklist modules perform zero network calls, zero browser storage, zero HTML injection, and zero free-text PII inputs", () => {
    const files = [
      "lib/domain-readiness.ts",
      "components/marketing/domain-readiness-checklist.tsx",
    ];
    for (const rel of files) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const codeOnly = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(codeOnly).not.toMatch(/\bfetch\s*\(/);
      expect(codeOnly).not.toMatch(/\bXMLHttpRequest\b/);
      expect(codeOnly).not.toMatch(/\bWebSocket\b/);
      expect(codeOnly).not.toMatch(/\bsendBeacon\b/);
      expect(codeOnly).not.toMatch(/\blocalStorage\b/);
      expect(codeOnly).not.toMatch(/\bsessionStorage\b/);
      expect(codeOnly).not.toMatch(/\bdocument\.cookie\b/);
      expect(codeOnly).not.toMatch(/\bdangerouslySetInnerHTML\b/);
      expect(codeOnly).not.toMatch(/\bexecCommand\b/);
      expect(codeOnly).not.toMatch(/type\s*=\s*["'](?:text|email|url)["']/);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']@hustlemail\/config["']/m);
      expect(codeOnly).not.toMatch(/^\s*(?:import|export)\s+.*["']\.\.\/\.\.\/packages\//m);
    }
  });
});

describe("AI / AEO public/llms.txt structure, URL parity, and factual accuracy", () => {
  test("llms.txt covers all 17 canonical public URLs, settled tiers, accurate architecture, and zero disallowed or forbidden references", () => {
    const llmsPath = join(WEB_ROOT, "public/llms.txt");
    expect(existsSync(llmsPath)).toBe(true);
    const content = readFileSync(llmsPath, "utf8");

    expect(content.startsWith("# HustleMail")).toBe(true);
    expect(content).not.toMatch(/<script|<\/?[a-z][^>]*>/i);
    expect(content).not.toMatch(/michael/i);

    // Every canonical sitemap URL + sitemap.xml + GitHub repo must appear
    for (const entry of sitemap()) {
      expect(content).toContain(`(${entry.url})`);
    }
    expect(content).toContain(`(${SITE_URL}/sitemap.xml)`);
    expect(content).toContain(`(${GITHUB_REPO_URL})`);

    // Settled pricing & honest roadmap parity
    expect(content).toContain("$0/mo");
    expect(content).toContain("$8/month");
    expect(content).toContain("$80/domain/month");
    expect(content).toContain("MIT");
    expect(content).toMatch(/shared Resend IP pool/i);
    expect(content).toMatch(/IMAP proxy/i);
    expect(content).toMatch(/dedicated IP warming/i);
    // Must accurately note Cloudflare Workers do NOT run SMTP ingress
    expect(content).toMatch(/Cloudflare Workers.*do not support port-25/i);

    // Every extracted https:// URL in llms.txt must pass isSafeHref, stay outside Clerk proxy & robots disallow
    const robotsResult = robots();
    const rules = Array.isArray(robotsResult.rules)
      ? robotsResult.rules[0]
      : robotsResult.rules;
    const disallow = Array.isArray(rules.disallow)
      ? rules.disallow
      : [rules.disallow];

    const urlMatches = content.match(/https:\/\/[^\s)]+/g) ?? [];
    expect(urlMatches.length).toBeGreaterThanOrEqual(19);
    for (const rawUrl of urlMatches) {
      expect(isSafeHref(rawUrl)).toBe(true);
      if (rawUrl.startsWith(SITE_URL)) {
        const pathname = new URL(rawUrl).pathname;
        expect(
          unstable_doesMiddlewareMatch({ config: proxyConfig, url: pathname })
        ).toBe(false);
        expect(
          disallow.some(
            (prefix) => pathname === prefix || pathname.startsWith(prefix)
          )
        ).toBe(false);
      }
    }

    // Zero disallowed private/auth/API routes anywhere in llms.txt
    expect(content).not.toMatch(/\/(?:sign-in|sign-up|dashboard|mail\/|api\/)/);
  });
});

describe("public isolation, link hygiene, and content compliance", () => {
  const PUBLIC_ENTRYPOINTS = [
    "app/layout.tsx",
    "app/page.tsx",
    "app/pricing/page.tsx",
    "app/pricing/opengraph-image.tsx",
    "app/pricing/twitter-image.tsx",
    "app/compare/page.tsx",
    "app/compare/[slug]/page.tsx",
    "app/compare/opengraph-image.tsx",
    "app/compare/twitter-image.tsx",
    "app/compare/[slug]/opengraph-image.tsx",
    "app/compare/[slug]/twitter-image.tsx",
    "app/use-cases/page.tsx",
    "app/use-cases/[slug]/page.tsx",
    "app/use-cases/opengraph-image.tsx",
    "app/use-cases/twitter-image.tsx",
    "app/use-cases/[slug]/opengraph-image.tsx",
    "app/use-cases/[slug]/twitter-image.tsx",
    "app/demo/page.tsx",
    "app/demo/opengraph-image.tsx",
    "app/demo/twitter-image.tsx",
    "app/privacy/page.tsx",
    "app/privacy/opengraph-image.tsx",
    "app/privacy/twitter-image.tsx",
    "app/terms/page.tsx",
    "app/terms/opengraph-image.tsx",
    "app/terms/twitter-image.tsx",
  ];

  function resolveLocalModule(fromFile, specifier) {
    const base = specifier.startsWith("@/")
      ? join(WEB_ROOT, specifier.slice(2))
      : resolve(dirname(fromFile), specifier);
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.js`,
      `${base}.jsx`,
      join(base, "index.ts"),
      join(base, "index.tsx"),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  function extractImportSpecifiers(source) {
    const specs = [];
    const patterns = [
      /\b(?:import|export)\s+(?:type\s+)?[\s\S]*?\bfrom\s*["']([^"']+)["']/g,
      /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
      /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
      /^\s*import\s+["']([^"']+)["']/gm,
    ];
    for (const re of patterns) {
      let match;
      while ((match = re.exec(source)) !== null) {
        specs.push(match[1]);
      }
    }
    return specs;
  }

  test("transitive import graph from every public page & OG route has ZERO Clerk, Convex, or next/headers imports", () => {
    const FORBIDDEN_PATTERNS = [
      /^@clerk\//,
      /^convex(?:\/|$)/,
      /^next\/headers$/,
      /^@\/components\/clerk-provider$/,
      /^@\/components\/convex-provider$/,
      /^@\/lib\/billing-server$/,
      /^@\/lib\/convex-api$/,
    ];

    const visited = new Set();
    const queue = PUBLIC_ENTRYPOINTS.map((rel) => join(WEB_ROOT, rel));

    while (queue.length > 0) {
      const current = queue.shift();
      if (visited.has(current)) continue;
      visited.add(current);

      const src = readFileSync(current, "utf8");
      const specs = extractImportSpecifiers(src);
      for (const spec of specs) {
        for (const forbidden of FORBIDDEN_PATTERNS) {
          expect(forbidden.test(spec)).toBe(false);
        }
        if (spec.startsWith("@/") || spec.startsWith(".")) {
          const resolved = resolveLocalModule(current, spec);
          if (resolved && !visited.has(resolved)) {
            queue.push(resolved);
          }
        }
      }
    }

    expect(visited.size).toBeGreaterThanOrEqual(PUBLIC_ENTRYPOINTS.length + 5);
  });

  test("public pages and components never use Next.js <Link> or router methods targeting proxy.ts-matched routes", () => {
    const publicUiFiles = [
      ...PUBLIC_ENTRYPOINTS,
      "components/marketing/landing-page.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/acquisition-article.tsx",
    ];

    for (const rel of publicUiFiles) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const linkHrefRe = /<Link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/g;
      let match;
      while ((match = linkHrefRe.exec(src)) !== null) {
        const href = match[1];
        expect(
          unstable_doesMiddlewareMatch({ config: proxyConfig, url: href })
        ).toBe(false);
      }
      expect(src).not.toMatch(/router\.(?:push|prefetch|replace)\s*\(/);
    }
  });

  test("every href across pricing tiers, acquisition catalog, and public components satisfies strict link hygiene", () => {
    for (const tier of PRICING_TIERS) {
      expect(isSafeHref(tier.href)).toBe(true);
      expect(isSafeHref(tier.canonicalOfferUrl)).toBe(true);
    }
    for (const page of [...COMPARE_PAGES, ...USE_CASE_PAGES]) {
      for (const cta of [page.primaryCta, page.secondaryCta]) {
        expect(isSafeHref(cta.href)).toBe(true);
        if (cta.href.startsWith("https://")) {
          expect(Boolean(cta.external)).toBe(true);
        } else {
          expect(Boolean(cta.external)).toBe(false);
        }
      }
      expect(page.relatedLinks).toHaveLength(3);
      for (const rel of page.relatedLinks) {
        expect(isSafeHref(rel.href)).toBe(true);
        expect(rel.href.startsWith("/") && !rel.href.startsWith("//")).toBe(true);
      }
    }

    const tsxFiles = [
      "app/pricing/page.tsx",
      "app/demo/page.tsx",
      "app/compare/page.tsx",
      "app/use-cases/page.tsx",
      "app/privacy/page.tsx",
      "app/terms/page.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/acquisition-article.tsx",
      "components/marketing/landing-page.tsx",
    ];

    for (const rel of tsxFiles) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      const anchorRe = /<a\b([\s\S]*?)>/g;
      let match;
      while ((match = anchorRe.exec(src)) !== null) {
        const attrs = match[1];
        const staticHref = attrs.match(/\bhref="([^"]+)"/);
        if (staticHref) {
          const href = staticHref[1];
          expect(isSafeHref(href)).toBe(true);
          if (href.startsWith("https://")) {
            expect(attrs).toContain('target="_blank"');
            expect(attrs).toContain('rel="noopener noreferrer"');
          }
          if (href.startsWith("mailto:")) {
            expect(attrs).not.toContain('target="_blank"');
          }
        }
      }
    }
  });

  test("public data modules, pages, OG cards, and JSON-LD contain zero internal WRR/MRR/ARR leaks, excluded client names, or named competitor pricing", () => {
    const FORBIDDEN_REVENUE_RE = /\b(?:WRR|MRR|ARR)\b|\$700\b/i;
    const FORBIDDEN_CLIENTS_RE =
      /\b(?:jennings|mack['’]?s?\s+shack|king['’]?s?\s+roofing|monarch)\b/i;
    const FORBIDDEN_COMPETITORS_RE =
      /\b(?:google\s+workspace|microsoft\s+365|fastmail|migadu|zoho\s+mail|proton\s*mail)\b/i;

    const filesToScan = [
      "lib/pricing-tiers.ts",
      "lib/mailbox-estimator.ts",
      "lib/acquisition-slugs.ts",
      "lib/acquisition-pages.ts",
      "lib/domain-readiness.ts",
      "lib/json-ld.ts",
      "lib/seo.ts",
      "lib/og-card.tsx",
      "components/marketing/public-shell.tsx",
      "components/marketing/mailbox-estimator.tsx",
      "components/marketing/domain-readiness-checklist.tsx",
      "components/marketing/acquisition-article.tsx",
      "app/pricing/page.tsx",
      "app/pricing/opengraph-image.tsx",
      "app/pricing/twitter-image.tsx",
      "app/compare/page.tsx",
      "app/compare/[slug]/page.tsx",
      "app/compare/opengraph-image.tsx",
      "app/compare/twitter-image.tsx",
      "app/compare/[slug]/opengraph-image.tsx",
      "app/compare/[slug]/twitter-image.tsx",
      "app/use-cases/page.tsx",
      "app/use-cases/[slug]/page.tsx",
      "app/use-cases/opengraph-image.tsx",
      "app/use-cases/twitter-image.tsx",
      "app/use-cases/[slug]/opengraph-image.tsx",
      "app/use-cases/[slug]/twitter-image.tsx",
      "app/demo/page.tsx",
      "app/demo/opengraph-image.tsx",
      "app/demo/twitter-image.tsx",
      "app/privacy/page.tsx",
      "app/privacy/opengraph-image.tsx",
      "app/privacy/twitter-image.tsx",
      "app/terms/page.tsx",
      "app/terms/opengraph-image.tsx",
      "app/terms/twitter-image.tsx",
      "public/llms.txt",
    ];

    for (const rel of filesToScan) {
      const src = readFileSync(join(WEB_ROOT, rel), "utf8");
      expect(FORBIDDEN_REVENUE_RE.test(src)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(src)).toBe(false);
      expect(FORBIDDEN_COMPETITORS_RE.test(src)).toBe(false);
    }

    const serializedSchemas = [
      serializeJsonLd(buildSoftwareApplicationJsonLd("/")),
      serializeJsonLd(buildSoftwareApplicationJsonLd("/pricing")),
      serializeJsonLd(
        buildCollectionPageJsonLd({
          name: COMPARE_HUB_META.title,
          description: COMPARE_HUB_META.description,
          path: "/compare",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
          ],
          items: COMPARE_PAGES.map((p) => ({
            name: p.title,
            description: p.metaDescription,
            path: `/compare/${p.slug}`,
          })),
          faqs: COMPARE_HUB_FAQS,
        })
      ),
      serializeJsonLd(
        buildCollectionPageJsonLd({
          name: USE_CASES_HUB_META.title,
          description: USE_CASES_HUB_META.description,
          path: "/use-cases",
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Use Cases", path: "/use-cases" },
          ],
          items: USE_CASE_PAGES.map((p) => ({
            name: p.title,
            description: p.metaDescription,
            path: `/use-cases/${p.slug}`,
          })),
          faqs: USE_CASES_HUB_FAQS,
        })
      ),
      ...[...COMPARE_PAGES, ...USE_CASE_PAGES].map((page) => {
        const hubPath = page.kind === "compare" ? "/compare" : "/use-cases";
        const pagePath = `${hubPath}/${page.slug}`;
        return serializeJsonLd(
          buildWebPageJsonLd({
            name: page.title,
            description: page.metaDescription,
            path: pagePath,
            breadcrumbs: [
              { name: "Home", path: "/" },
              {
                name: page.kind === "compare" ? "Compare" : "Use Cases",
                path: hubPath,
              },
              { name: page.metaTitle, path: pagePath },
            ],
            faqs: page.faqs,
          })
        );
      }),
    ];

    for (const payload of serializedSchemas) {
      expect(FORBIDDEN_REVENUE_RE.test(payload)).toBe(false);
      expect(FORBIDDEN_CLIENTS_RE.test(payload)).toBe(false);
      expect(FORBIDDEN_COMPETITORS_RE.test(payload)).toBe(false);
    }
  });
});
