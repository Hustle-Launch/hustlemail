/**
 * Robots.txt configuration for search engine crawling.
 * Disallows API, private app routes, and Clerk auth routes (without trailing-slash gaps).
 * @module app/robots
 */

import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/mail", "/dashboard", "/sign-in", "/sign-up"],
    },
    sitemap: "https://mail.hustlelaunch.com/sitemap.xml",
  };
}
