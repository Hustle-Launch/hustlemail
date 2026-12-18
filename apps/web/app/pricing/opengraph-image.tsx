import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Pricing — Free Forever BYO keys, $8/month Pro, $80/domain/month Managed";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Transparent Flat-Rate Pricing",
    title: "Pay per domain, not per mailbox seat.",
    subtitle:
      "Start Free Forever ($0 BYO keys), launch 1 managed domain on Pro ($8/month) with unlimited mailboxes, or go white-glove with Managed ($80/domain/month).",
    badges: [
      "Free Forever · $0 BYO",
      "Pro · $8/mo (1 Domain)",
      "Managed · $80/domain/mo",
      "Unlimited Mailboxes",
    ],
    footerPath: "/pricing",
  });
}
