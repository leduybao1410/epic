import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import { getProducts } from "@/lib/products";
import { getAllPostSlugs } from "@/lib/news";

const STATIC_PATHS: Array<{ path: string; priority: number; changeFrequency: "daily" | "weekly" }> = [
  { path: "", priority: 1, changeFrequency: "daily" },
  { path: "/coffee", priority: 0.9, changeFrequency: "daily" },
  { path: "/roastery", priority: 0.6, changeFrequency: "weekly" },
  { path: "/shop", priority: 0.6, changeFrequency: "weekly" },
  { path: "/news", priority: 0.6, changeFrequency: "weekly" },
  { path: "/wholesale", priority: 0.5, changeFrequency: "weekly" },
  { path: "/visit", priority: 0.6, changeFrequency: "weekly" },
  { path: "/track", priority: 0.4, changeFrequency: "weekly" },
  { path: "/shipping", priority: 0.3, changeFrequency: "weekly" },
  { path: "/returns", priority: 0.3, changeFrequency: "weekly" },
  { path: "/warranty", priority: 0.3, changeFrequency: "weekly" },
  { path: "/terms", priority: 0.3, changeFrequency: "weekly" },
  { path: "/payment", priority: 0.3, changeFrequency: "weekly" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];

  for (const { path, priority, changeFrequency } of STATIC_PATHS) {
    for (const locale of SUPPORTED_LOCALES) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
        lastModified: now,
        changeFrequency,
        priority,
      });
    }
  }

  // Live product pages — skipped entirely (rather than failing the whole
  // sitemap) if WooCommerce is unreachable when this is generated.
  const beans = await getProducts().catch(() => []);
  for (const bean of beans) {
    for (const locale of SUPPORTED_LOCALES) {
      entries.push({
        url: `${SITE_URL}/${locale}/coffee/${bean.slug}`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  // Live journal posts — fetched from WordPress (see src/lib/news.ts);
  // skipped entirely if it's unreachable, same as the product catalog
  // above. Route slugs are locale-invariant, so each post gets one entry
  // per locale, same as products.
  const posts = await getAllPostSlugs().catch(() => []);
  for (const post of posts) {
    for (const locale of SUPPORTED_LOCALES) {
      entries.push({
        url: `${SITE_URL}/${locale}/news/${post.slug}`,
        lastModified: new Date(`${post.date}T00:00:00`),
        changeFrequency: "monthly",
        priority: 0.5,
      });
    }
  }

  return entries;
}
