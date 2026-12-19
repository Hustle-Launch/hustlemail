import { DOCS_OG_ALT, DOCS_OG_CARD } from "@/lib/docs-content";
import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = DOCS_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(DOCS_OG_CARD);
}
