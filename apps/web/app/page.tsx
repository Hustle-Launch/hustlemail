/**
 * Homepage route - renders the public marketing landing page.
 * Completely outside Clerk middleware for fast, indexable static SSR.
 * @module app/page
 */

import LandingPage from "@/components/marketing/landing-page";
import { createPageMetadata } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "HustleMail - Email Infrastructure in Your Repo",
  description:
    "Email infrastructure that lives in your GitHub repo. Config as code with mail.config.ts, unlimited mailboxes, Free Forever BYO keys or $8/mo Pro managed.",
  path: "/",
  useRawTitle: true,
});

export default function HomePage() {
  return <LandingPage />;
}
