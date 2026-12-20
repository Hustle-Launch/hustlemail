import { renderBrandOgCard } from "@/lib/og-card";
import {
  SPAM_ROUTING_OG_ALT,
  SPAM_ROUTING_OG_CARD,
} from "@/lib/spam-routing-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = SPAM_ROUTING_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(SPAM_ROUTING_OG_CARD);
}
