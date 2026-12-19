import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Privacy Policy — Account, Domain & Email Data Handling";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Privacy & Data Handling",
    title: "HustleMail Privacy Policy.",
    subtitle:
      "Clear documentation of how HustleMail processes account, billing, domain configuration, and mailbox data—zero ad tracking or data resale.",
    badges: ["No Ad Tracking", "Transparent Subprocessors", "BYO & MIT OSS"],
    footerPath: "/privacy",
  });
}
