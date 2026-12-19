/**
 * Static-param SSR `/use-cases/[slug]` detail route (outside Clerk middleware).
 * Strictly allowlisted via `USE_CASE_SLUGS` with `dynamicParams = false` and `notFound()`
 * in both `generateMetadata` and `UseCaseDetailPage` so unknown slugs return HTTP 404.
 * @module app/use-cases/[slug]/page
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AcquisitionArticle } from "@/components/marketing/acquisition-article";
import { USE_CASE_SLUGS, getUseCasePage } from "@/lib/acquisition-pages";
import { createDetailOgImages, createPageMetadata } from "@/lib/seo";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return USE_CASE_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getUseCasePage(slug);
  if (!page) {
    notFound();
  }

  return createPageMetadata({
    title: page.metaTitle,
    description: page.metaDescription,
    path: `/use-cases/${page.slug}`,
    ...createDetailOgImages(
      "use-cases",
      page.slug,
      `${page.metaTitle} | HustleMail`
    ),
  });
}

export default async function UseCaseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getUseCasePage(slug);
  if (!page) {
    notFound();
  }

  return <AcquisitionArticle page={page} />;
}
