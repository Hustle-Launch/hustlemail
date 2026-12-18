import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Use Cases — Founders, Developer Teams & Multi-Domain Agencies";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Buyer-Intent Use Cases",
    title: "Built for founders, developers & agencies.",
    subtitle:
      "Run unlimited role & team mailboxes on one domain, version-control routing in mail.config.ts, or operate multi-domain client email with DNS safeguards.",
    badges: [
      "Founder Mailboxes",
      "Infra as Code",
      "Agency Multi-Domain Ops",
    ],
    footerPath: "/use-cases",
  });
}
