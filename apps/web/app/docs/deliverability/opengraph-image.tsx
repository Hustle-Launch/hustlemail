import { renderBrandOgCard } from "@/lib/og-card";
import {
  DELIVERABILITY_OG_ALT,
  DELIVERABILITY_OG_CARD,
} from "@/lib/deliverability-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = DELIVERABILITY_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(DELIVERABILITY_OG_CARD);
}
