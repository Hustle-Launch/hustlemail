import { renderBrandOgCard } from "@/lib/og-card";
import {
  SELF_HOSTING_OG_ALT,
  SELF_HOSTING_OG_CARD,
} from "@/lib/self-hosting-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = SELF_HOSTING_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(SELF_HOSTING_OG_CARD);
}
