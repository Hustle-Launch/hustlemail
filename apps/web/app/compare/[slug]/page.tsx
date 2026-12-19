/**
 * Static-param SSR `/compare/[slug]` detail route (outside Clerk middleware).
 * Strictly allowlisted via `COMPARE_SLUGS` with `dynamicParams = false` and `notFound()`
 * in both `generateMetadata` and `CompareDetailPage` so unknown slugs return HTTP 404.
 * @module app/compare/[slug]/page
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AcquisitionArticle } from "@/components/marketing/acquisition-article";
import { COMPARE_SLUGS, getComparePage } from "@/lib/acquisition-pages";
import { createDetailOgImages, createPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return COMPARE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getComparePage(slug);
  if (!page) {
    notFound();
  }

  return createPageMetadata({
    title: page.metaTitle,
    description: page.metaDescription,
    path: `/compare/${page.slug}`,
    ...createDetailOgImages(
      "compare",
      page.slug,
      `${page.metaTitle} | HustleMail`
    ),
  });
}

export default async function CompareDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getComparePage(slug);
  if (!page) {
    notFound();
  }

  return <AcquisitionArticle page={page} />;
}
