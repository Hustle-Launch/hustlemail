/**
 * Shared SEO metadata builder to prevent Next.js App Router shallow openGraph/twitter merges
 * from stripping og:image, siteName, type, locale, or Twitter card tags on subpages.
 */

import type { Metadata } from "next";
import { COMPARE_SLUGS, USE_CASE_SLUGS } from "@/lib/acquisition-slugs";

export const SITE_URL = "https://mail.hustlelaunch.com";
export const SITE_NAME = "HustleMail";

const COMPARE_SLUG_SET: ReadonlySet<string> = new Set(COMPARE_SLUGS);
const USE_CASE_SLUG_SET: ReadonlySet<string> = new Set(USE_CASE_SLUGS);

export interface OgImageDescriptor {
  url: string;
  width: number;
  height: number;
  alt: string;
  type?: string;
}

export const DEFAULT_OG_IMAGE: OgImageDescriptor = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "HustleMail - Email Infrastructure in Your Repo",
};

export type StaticOgRouteSegment =
  | "pricing"
  | "docs"
  | "docs/dns"
  | "docs/spam-and-routing"
  | "docs/deliverability"
  | "docs/security"
  | "docs/self-hosting"
  | "docs/api"
  | "docs/cli"
  | "compare"
  | "use-cases"
  | "demo"
  | "privacy"
  | "terms";

export type DetailOgHubSegment = "compare" | "use-cases";

const SAFE_OG_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Builds full Open Graph + Twitter PNG image descriptors for routes with colocated
 * `force-static` `opengraph-image.tsx` and `twitter-image.tsx` handlers.
 * Includes explicit `type: "image/png"` because App Router metadata image routes are extensionless.
 */
export function createRouteOgImages(
  segment: StaticOgRouteSegment,
  alt: string
): {
  ogImage: OgImageDescriptor;
  twitterImage: OgImageDescriptor;
} {
  return {
    ogImage: {
      url: `/${segment}/opengraph-image`,
      width: 1200,
      height: 630,
      alt,
      type: "image/png",
    },
    twitterImage: {
      url: `/${segment}/twitter-image`,
      width: 1200,
      height: 630,
      alt,
      type: "image/png",
    },
  };
}

/**
 * Builds per-slug Open Graph + Twitter PNG image descriptors for allowlisted
 * `/compare/[slug]` and `/use-cases/[slug]` detail routes.
 * Validates `slug` strictly so path traversal or malformed segments can never enter metadata.
 */
export function createDetailOgImages(
  hub: DetailOgHubSegment,
  slug: string,
  alt: string
): {
  ogImage: OgImageDescriptor;
  twitterImage: OgImageDescriptor;
} {
  const allowlist = hub === "compare" ? COMPARE_SLUG_SET : USE_CASE_SLUG_SET;
  if (
    typeof slug !== "string" ||
    !SAFE_OG_SLUG_RE.test(slug) ||
    !allowlist.has(slug)
  ) {
    throw new Error(`Invalid OG route slug: ${String(slug)}`);
  }
  return {
    ogImage: {
      url: `/${hub}/${slug}/opengraph-image`,
      width: 1200,
      height: 630,
      alt,
      type: "image/png",
    },
    twitterImage: {
      url: `/${hub}/${slug}/twitter-image`,
      width: 1200,
      height: 630,
      alt,
      type: "image/png",
    },
  };
}

export function normalizeCanonicalPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const withoutTrailing = withLeadingSlash.replace(/\/+$/, "");
  return withoutTrailing || "/";
}

export interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
  useRawTitle?: boolean;
  ogImage?: OgImageDescriptor;
  twitterImage?: string | OgImageDescriptor;
}

export function createPageMetadata({
  title,
  description,
  path,
  useRawTitle = false,
  ogImage,
  twitterImage,
}: PageMetadataInput): Metadata {
  const normalizedPath = normalizeCanonicalPath(path);
  const fullTitle = useRawTitle ? title : `${title} | ${SITE_NAME}`;

  const resolvedOgImage = ogImage ?? DEFAULT_OG_IMAGE;
  // Preserve default `[DEFAULT_OG_IMAGE.url]` when neither override is passed,
  // and fall back to `ogImage` when only `ogImage` is supplied.
  const resolvedTwitterImages =
    twitterImage !== undefined
      ? [twitterImage]
      : ogImage !== undefined
        ? [ogImage]
        : [DEFAULT_OG_IMAGE.url];

  return {
    title: useRawTitle ? { absolute: title } : title,
    description,
    alternates: {
      canonical: normalizedPath,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: SITE_NAME,
      url: normalizedPath,
      title: fullTitle,
      description,
      images: [resolvedOgImage],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: resolvedTwitterImages,
    },
  };
}
