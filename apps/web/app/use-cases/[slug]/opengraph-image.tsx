import { notFound } from "next/navigation";
import { USE_CASE_SLUGS, getUseCasePage } from "@/lib/acquisition-pages";
import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const dynamicParams = false;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Use Case Playbook — Custom-Domain Email Infrastructure";

export function generateStaticParams() {
  return USE_CASE_SLUGS.map((slug) => ({ slug }));
}

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getUseCasePage(slug);
  if (!page) {
    notFound();
  }

  return renderBrandOgCard({
    eyebrow: page.eyebrow,
    title: page.title,
    subtitle: page.ogSubtitle,
    badges: page.ogBadges,
    footerPath: `/use-cases/${page.slug}`,
  });
}
