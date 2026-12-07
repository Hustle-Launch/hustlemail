/**
 * Root layout for the HustleMail application.
 * Keeps public pages free of Clerk JS and Convex WebSockets via BaseProviders.
 * @module app/layout
 */

import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { BaseProviders } from "@/components/base-providers";
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "HustleMail - Email Infrastructure in Your Repo",
    template: "%s | HustleMail",
  },
  description:
    "Email infrastructure that lives in your GitHub repo. Config as code, deploy like an app, costs pennies.",
  keywords: [
    "email",
    "smtp",
    "infrastructure",
    "developer",
    "api",
    "typescript",
  ],
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    title: "HustleMail - Email Infrastructure in Your Repo",
    description:
      "Email infrastructure that lives in your GitHub repo. Config as code, deploy like an app, costs pennies.",
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: "HustleMail - Email Infrastructure in Your Repo",
    description:
      "Email infrastructure that lives in your GitHub repo. Config as code, deploy like an app, costs pennies.",
    images: [DEFAULT_OG_IMAGE.url],
  },
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icon-192.png",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} font-sans antialiased noise`}
      >
        <BaseProviders>{children}</BaseProviders>
      </body>
    </html>
  );
}
