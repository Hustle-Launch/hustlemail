import { DNS_DOCS_OG_ALT, DNS_DOCS_OG_CARD } from "@/lib/dns-playbook";
import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = DNS_DOCS_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(DNS_DOCS_OG_CARD);
}
