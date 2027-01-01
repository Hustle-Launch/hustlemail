import type { NextConfig } from "next";
import { COMPARE_SLUGS, USE_CASE_SLUGS } from "./lib/acquisition-slugs";

const LLMS_TXT_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400";

const OG_IMAGE_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

const STATIC_OG_SEGMENTS = [
  "pricing",
  "docs",
  "docs/dns",
  "docs/spam-and-routing",
  "docs/deliverability",
  "docs/security",
  "docs/self-hosting",
  "docs/api",
  "docs/cli",
  "demo",
  "compare",
  "use-cases",
  "privacy",
  "terms",
] as const;

const CONCRETE_OG_IMAGE_PATHS: readonly string[] = [
  ...STATIC_OG_SEGMENTS.flatMap((segment) => [
    `/${segment}/opengraph-image`,
    `/${segment}/twitter-image`,
  ]),
  ...COMPARE_SLUGS.flatMap((slug) => [
    `/compare/${slug}/opengraph-image`,
    `/compare/${slug}/twitter-image`,
  ]),
  ...USE_CASE_SLUGS.flatMap((slug) => [
    `/use-cases/${slug}/opengraph-image`,
    `/use-cases/${slug}/twitter-image`,
  ]),
];

const WILDCARD_OG_NOSNIFF_PATHS: readonly string[] = [
  "/compare/:slug/opengraph-image",
  "/compare/:slug/twitter-image",
  "/use-cases/:slug/opengraph-image",
  "/use-cases/:slug/twitter-image",
];

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "img.clerk.com",
      },
    ],
  },
  async headers() {
    return [
      {
        source: "/llms.txt",
        headers: [
          {
            key: "Content-Type",
            value: "text/plain; charset=utf-8",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Cache-Control",
            value: LLMS_TXT_CACHE_CONTROL,
          },
        ],
      },
      // Strictly apply explicit image/png Content-Type and public Cache-Control ONLY to the
      // 104 concrete allowlisted OG/Twitter PNG paths so unknown-slug 404 responses never
      // inherit image/png or CDN caching.
      ...CONCRETE_OG_IMAGE_PATHS.map((source) => ({
        source,
        headers: [
          {
            key: "Content-Type",
            value: "image/png",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Cache-Control",
            value: OG_IMAGE_CACHE_CONTROL,
          },
        ],
      })),
      // Defense-in-depth nosniff on wildcard dynamic OG patterns (zero Cache-Control on 404s).
      ...WILDCARD_OG_NOSNIFF_PATHS.map((source) => ({
        source,
        headers: [
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
        ],
      })),
    ];
  },
};

export default nextConfig;
