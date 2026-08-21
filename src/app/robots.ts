import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// Checkout is a transactional flow with no unique content to rank, and
// gating it out of crawl also keeps in-progress orders out of search
// results. /api is server-only plumbing, never meant to be indexed.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/*/checkout"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
