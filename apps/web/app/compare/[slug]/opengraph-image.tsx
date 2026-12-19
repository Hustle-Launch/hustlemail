import { notFound } from "next/navigation";
import { COMPARE_SLUGS, getComparePage } from "@/lib/acquisition-pages";
import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const dynamicParams = false;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "Compare HustleMail — Flat-Rate, Config-as-Code Email Architecture Guide";

export function generateStaticParams() {
  return COMPARE_SLUGS.map((slug) => ({ slug }));
}

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getComparePage(slug);
  if (!page) {
    notFound();
  }

  return renderBrandOgCard({
    eyebrow: page.eyebrow,
    title: page.title,
    subtitle: page.ogSubtitle,
    badges: page.ogBadges,
    footerPath: `/compare/${page.slug}`,
  });
}
