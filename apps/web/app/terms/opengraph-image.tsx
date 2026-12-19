import { renderBrandOgCard } from "@/lib/og-card";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt =
  "HustleMail Terms of Service — Free Forever, Pro & Acceptable Use";

export default function OpenGraphImage() {
  return renderBrandOgCard({
    eyebrow: "Service Terms & Acceptable Use",
    title: "HustleMail Terms of Service.",
    subtitle:
      "Plain-language terms governing Free Forever (BYO keys), Pro ($8/month) subscriptions, MIT open-source self-hosting, and anti-abuse rules.",
    badges: ["Free BYO & $8/mo Pro", "MIT Open Source", "Anti-Spam Policy"],
    footerPath: "/terms",
  });
}
