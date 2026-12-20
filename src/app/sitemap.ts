import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import { getProducts } from "@/lib/products";
import { getAllPostSlugs } from "@/lib/news";
import { getEventLists } from "@/lib/events";
import { journalStorefrontPath } from "@/lib/journal-urls";
// Shared with src/lib/catalog.ts (the /catalog.json twin) so both enumerate
// the exact same static URL set.
import { STATIC_PATHS } from "@/lib/site-paths";

// Journal slugs come from WordPress. Keep this request-time so production
// builds do not need the runtime WC_URL credential just to prerender metadata.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [];

  for (const { path, priority, changeFrequency } of STATIC_PATHS) {
    for (const locale of SUPPORTED_LOCALES) {
      entries.push({
        url: `${SITE_URL}/${locale}${path}`,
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
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
  }

  // Live journal posts — fetched from WordPress (see src/lib/news.ts). If a
  // page fails, fail the sitemap instead of silently omitting article URLs.
  // Route slugs are locale-invariant, but a topic only exists in the
  // locales it has a translation for, so list one URL per *available* locale
  // rather than all seven (an untranslated locale serves the master and is
  // noindexed — see buildAlternatesForLocales).
  const posts = await getAllPostSlugs();
  for (const post of posts) {
    for (const { locale, modified } of post.locales) {
      entries.push({
        url: `${SITE_URL}${journalStorefrontPath(post.slug, locale)}`,
        lastModified: new Date(modified),
        changeFrequency: "monthly",
        priority: 0.5,
      });
    }
  }

  // Events exist in Vietnamese and English only; other locales serve the
  // Vietnamese master with noindex, so they are not listed here.
  const eventLocales = ["vi", "en"] as const;
  for (const locale of eventLocales) {
    entries.push({ url: `${SITE_URL}/${locale}/events`, changeFrequency: "weekly", priority: 0.7 });
  }
  const { upcoming, past } = await getEventLists("vi").catch(() => ({ upcoming: [], past: [] }));
  for (const event of [...upcoming, ...past]) {
    for (const locale of eventLocales) {
      entries.push({
        url: `${SITE_URL}/${locale}/events/${event.slug}`,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }
  }

  return entries;
}
