import { renderBrandOgCard } from "@/lib/og-card";
import { API_DOCS_OG_ALT, API_DOCS_OG_CARD } from "@/lib/api-reference-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = API_DOCS_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(API_DOCS_OG_CARD);
}
