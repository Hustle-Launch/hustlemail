/**
 * Shared SEO metadata builder to prevent Next.js App Router shallow openGraph/twitter merges
 * from stripping og:image, siteName, type, locale, or Twitter card tags on subpages.
 */

import type { Metadata } from "next";

export const SITE_URL = "https://mail.hustlelaunch.com";
export const SITE_NAME = "HustleMail";
export const DEFAULT_OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "HustleMail - Email Infrastructure in Your Repo",
};

export interface PageMetadataInput {
  title: string;
  description: string;
  path: string;
  useRawTitle?: boolean;
}

export function createPageMetadata({
  title,
  description,
  path,
  useRawTitle = false,
}: PageMetadataInput): Metadata {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullTitle = useRawTitle ? title : `${title} | ${SITE_NAME}`;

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
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}
