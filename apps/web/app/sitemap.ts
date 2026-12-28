/**
 * Dynamic sitemap generation for crawlable public SEO pages.
 * Every route advertised here is strictly outside Clerk middleware and derived
 * from canonical slug allowlists (`COMPARE_SLUGS`, `USE_CASE_SLUGS`).
 * @module app/sitemap
 */

import type { MetadataRoute } from "next";
import { COMPARE_SLUGS, USE_CASE_SLUGS } from "@/lib/acquisition-pages";
import { SITE_URL } from "@/lib/seo";

const PUBLIC_SITEMAP_ROUTES = [
  { path: "/", changeFrequency: "weekly" as const, priority: 1 },
  { path: "/pricing", changeFrequency: "weekly" as const, priority: 0.9 },
  { path: "/docs", changeFrequency: "weekly" as const, priority: 0.9 },
  { path: "/docs/dns", changeFrequency: "weekly" as const, priority: 0.85 },
  {
    path: "/docs/spam-and-routing",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  {
    path: "/docs/deliverability",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  {
    path: "/docs/security",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  {
    path: "/docs/self-hosting",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  {
    path: "/docs/api",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  {
    path: "/docs/cli",
    changeFrequency: "weekly" as const,
    priority: 0.85,
  },
  { path: "/compare", changeFrequency: "weekly" as const, priority: 0.85 },
  ...COMPARE_SLUGS.map((slug) => ({
    path: `/compare/${slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.8,
  })),
  { path: "/use-cases", changeFrequency: "weekly" as const, priority: 0.85 },
  ...USE_CASE_SLUGS.map((slug) => ({
    path: `/use-cases/${slug}`,
    changeFrequency: "monthly" as const,
    priority: 0.8,
  })),
  { path: "/demo", changeFrequency: "monthly" as const, priority: 0.8 },
  { path: "/privacy", changeFrequency: "yearly" as const, priority: 0.3 },
  { path: "/terms", changeFrequency: "yearly" as const, priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PUBLIC_SITEMAP_ROUTES.map((route) => ({
    url: route.path === "/" ? SITE_URL : `${SITE_URL}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
