import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "Compare HustleMail — Flat-Rate vs Per-Seat, Config-as-Code, and BYO Keys vs Managed Pro";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Architecture & Pricing Comparisons",
    title: "Compare flat-rate, config-as-code email.",
    subtitle:
      "Break down flat-rate domain pricing vs per-seat billing, typed mail.config.ts vs admin consoles, and Free Forever BYO keys vs $8/month Pro.",
    badges: [
      "Flat-Rate vs Per-Seat",
      "mail.config.ts + Zod",
      "BYO Keys vs Pro ($8/mo)",
    ],
    footerPath: "/compare",
  });
}
