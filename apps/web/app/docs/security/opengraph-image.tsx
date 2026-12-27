import { renderBrandOgCard } from "@/lib/og-card";
import { SECURITY_OG_ALT, SECURITY_OG_CARD } from "@/lib/security-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = SECURITY_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(SECURITY_OG_CARD);
}
