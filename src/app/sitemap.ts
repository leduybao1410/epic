import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import { getProducts } from "@/lib/products";
import { getAllPostSlugs } from "@/lib/news";
// Shared with src/lib/catalog.ts (the /catalog.json twin) so both enumerate
// the exact same static URL set.
import { STATIC_PATHS } from "@/lib/site-paths";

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
  // above. Route slugs are locale-invariant, but a topic only exists in the
  // locales it has a translation for, so list one URL per *available* locale
  // rather than all seven (an untranslated locale serves the master and is
  // noindexed — see buildAlternatesForLocales).
  const posts = await getAllPostSlugs().catch(() => []);
  for (const post of posts) {
    for (const locale of post.locales) {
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
