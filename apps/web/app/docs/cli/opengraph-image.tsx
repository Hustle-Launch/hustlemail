import { renderBrandOgCard } from "@/lib/og-card";
import { CLI_DOCS_OG_ALT, CLI_DOCS_OG_CARD } from "@/lib/cli-reference-playbook";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = CLI_DOCS_OG_ALT;

export default function OpenGraphImage() {
  return renderBrandOgCard(CLI_DOCS_OG_CARD);
}
