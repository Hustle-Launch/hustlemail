import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Live Demo — Read-Only Founder Inbox & DNS Setup Preview";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Interactive Read-Only Preview",
    title: "Explore the HustleMail Live Demo.",
    subtitle:
      "Inspect a seeded founder inbox with realistic support, newsletter, and spam threads alongside transparent MX, SPF, DKIM, and DMARC records—no login required.",
    badges: [
      "No Auth Wall",
      "Seeded Founder Threads",
      "MX · SPF · DKIM · DMARC",
    ],
    footerPath: "/demo",
  });
}
