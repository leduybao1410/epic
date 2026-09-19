import "server-only";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import type { Bean } from "@/lib/data";
import { getProducts } from "@/lib/products";
import { getAllPosts, type NewsPost } from "@/lib/news";
import { toPublicCoffee } from "@/lib/public-api/coffee";
import { buildCafeMenu, type CafeMenu } from "@/lib/public-api/menu";
import { PUBLIC_API_BASE } from "@/lib/public-api/core";
import { SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/seo";
import { STATIC_PATHS } from "@/lib/site-paths";

/**
 * Machine-readable twin of `sitemap.xml` (see src/app/sitemap.ts), served at
 * `/catalog.json`. Born out of the same sources as the sitemap — the same
 * STATIC_PATHS list, the same live WooCommerce catalog and the same journal
 * slugs — so the URL set an agent discovers from the sitemap is exactly the
 * one it can index here, and the two can't drift.
 *
 * Where `sitemap.xml` only lists URLs, this carries the useful facts an
 * answer engine wants without a second request: per-locale URLs, price and
 * stock for every label, and the API/MCP endpoints. Volatile fields (price,
 * stock) are a point-in-time snapshot; the live public API remains the
 * authoritative source and is linked in `endpoints`.
 */

export type LocalizedUrls = Record<Locale, string>;

export type CatalogProduct = {
  slug: string;
  name: string;
  tag: string;
  origin: string;
  notes: string;
  variety: string[];
  country: string[];
  region: string[];
  process: string[];
  elevation: string[];
  brewMethods: string[];
  inStock: boolean;
  image: string | null;
  images: string[];
  /** Cheapest sellable pack, or null when nothing is priced. */
  price: string | null;
  priceVnd: number | null;
  packs: { weightLabel: string; price: string; priceVnd: number; inStock: boolean; sku: string }[];
  /** Canonical (default-locale) URL — use `urls` for a specific locale. */
  url: string;
  urls: LocalizedUrls;
};

export type CatalogIndex = {
  generatedAt: string;
  site: { name: string; url: string; defaultLocale: Locale; locales: Locale[] };
  endpoints: {
    catalog: string;
    coffee: string;
    search: string;
    store: string;
    menu: string;
    faqs: string;
    news: string;
    openapi: string;
    mcp: string;
    sitemap: string;
  };
  counts: { products: number; articles: number; pages: number };
  products: CatalogProduct[];
  articles: {
    slug: string;
    /** Default-locale (en) title/summary — the catalog is a discovery index;
     *  localized copy comes from the page or the API. */
    title: string;
    excerpt: string;
    category: string;
    date: string;
    /** Only the locales this topic is actually translated into — a locale
     *  absent here serves the Vietnamese master and is noindexed, so it is
     *  deliberately left out of `urls` to match the sitemap. */
    locales: Locale[];
    urls: Partial<LocalizedUrls>;
  }[];
  pages: { path: string; urls: LocalizedUrls }[];
  menu: CafeMenu;
};

function localizedUrls(pathname: string): LocalizedUrls {
  return Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, absoluteUrl(localizePath(pathname, locale))]),
  ) as LocalizedUrls;
}

function toCatalogProduct(bean: Bean): CatalogProduct {
  // Reuse the public projection so this can never accidentally leak
  // `wholesaleTiers` — the private per-kg B2B rates.
  const pub = toPublicCoffee(bean, DEFAULT_LOCALE);
  const priced = pub.pricing.packs.filter((p) => p.priceVnd > 0);
  const cheapest = priced.length > 0 ? priced.reduce((a, b) => (b.priceVnd < a.priceVnd ? b : a)) : null;

  return {
    slug: bean.slug,
    name: pub.name,
    tag: pub.tag,
    origin: pub.origin,
    notes: pub.notes,
    variety: pub.variety,
    country: pub.country,
    region: pub.region,
    process: pub.process,
    elevation: pub.elevation,
    brewMethods: pub.brewMethods,
    inStock: pub.inStock,
    image: pub.image,
    images: pub.images,
    price: cheapest?.price ?? null,
    priceVnd: cheapest?.priceVnd ?? null,
    packs: pub.pricing.packs.map((p) => ({
      weightLabel: p.weightLabel,
      price: p.price,
      priceVnd: p.priceVnd,
      inStock: p.inStock,
      sku: p.sku,
    })),
    url: pub.url,
    urls: localizedUrls(`/coffee/${bean.slug}`),
  };
}

export async function buildCatalogIndex(): Promise<CatalogIndex> {
  // Same best-effort loading as the sitemap: an upstream outage degrades the
  // affected section rather than failing the whole document.
  const [beans, posts] = await Promise.all([
    getProducts().catch(() => [] as Bean[]),
    getAllPosts(DEFAULT_LOCALE).catch(() => [] as NewsPost[]),
  ]);

  const products = beans.map(toCatalogProduct);
  const articles = posts.map((post) => ({
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    category: post.category,
    date: post.date,
    locales: post.availableLocales,
    urls: Object.fromEntries(
      post.availableLocales.map((locale) => [
        locale,
        absoluteUrl(localizePath(`/news/${post.slug}`, locale)),
      ]),
    ) as Partial<LocalizedUrls>,
  }));
  const pages = STATIC_PATHS.map(({ path }) => ({
    path: path || "/",
    urls: localizedUrls(path),
  }));

  return {
    generatedAt: new Date().toISOString(),
    site: {
      name: SITE_NAME,
      url: SITE_URL,
      defaultLocale: DEFAULT_LOCALE,
      locales: SUPPORTED_LOCALES,
    },
    endpoints: {
      // Plain string builds — `new URL()` would percent-encode the {slug}
      // and {query} placeholders these templates are meant to advertise.
      catalog: `${SITE_URL}${PUBLIC_API_BASE}/coffee`,
      coffee: `${SITE_URL}${PUBLIC_API_BASE}/coffee/{slug}`,
      search: `${SITE_URL}${PUBLIC_API_BASE}/search?q={query}`,
      store: `${SITE_URL}${PUBLIC_API_BASE}/store`,
      menu: `${SITE_URL}${PUBLIC_API_BASE}/menu`,
      faqs: `${SITE_URL}${PUBLIC_API_BASE}/faqs`,
      news: `${SITE_URL}${PUBLIC_API_BASE}/news`,
      openapi: `${SITE_URL}${PUBLIC_API_BASE}/openapi.json`,
      mcp: `${SITE_URL}/api/mcp`,
      sitemap: `${SITE_URL}/sitemap.xml`,
    },
    counts: { products: products.length, articles: articles.length, pages: pages.length },
    products,
    articles,
    pages,
    menu: buildCafeMenu(DEFAULT_LOCALE),
  };
}
