import { withWordPressFlow } from "@/lib/wordpress-traffic";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getProducts } from "@/lib/products";
import {
  parseBrewPreset,
  parseOriginCountry,
  parseTasteProfile,
} from "@/lib/coffee-recommendations";
import { CoffeeShop } from "@/components/CoffeeShop";
import { CoffeeMonthBanner } from "@/components/CoffeeMonthBanner";
import { FaqSection } from "@/components/FaqSection";
import { loadFaqCatalog } from "@/lib/support-faq-source";
import { faqGroupItems } from "@/lib/support-faq-context";
import type { Bean } from "@/lib/data";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import { parseVndPrice } from "@/lib/currency";
import { localizedProductCopy } from "@/lib/product-copy";
import {
  absoluteUrl,
  buildAlternates,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
} from "@/lib/seo";

/** ItemList of the live catalog, so answer engines can enumerate every label —
 *  with image and live price/availability — from one page rather than crawling
 *  each product URL. Each entry is a full `Product` node, mirroring the detail
 *  page's Product+Offer so the two never disagree. */
function buildItemListJsonLd(beans: Bean[], lang: Locale, listName: string) {
  const dict = getTranslations(lang);
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: beans.length,
    itemListElement: beans.map((bean, i) => {
      const url = absoluteUrl(localizePath(`/coffee/${bean.slug}`, lang));
      const copy = localizedProductCopy(bean, dict, undefined, lang);
      return {
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Product",
          name: copy.name,
          url,
          ...(bean.image ? { image: absoluteUrl(bean.image) } : {}),
          offers: {
            "@type": "Offer",
            url,
            priceCurrency: "VND",
            price: parseVndPrice(bean.price),
            availability: bean.inStock
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
          },
        },
      };
    }),
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.coffee.title");
  const description = t(dict, "meta.coffee.description");

  return {
    title,
    description,
    alternates: buildAlternates("/coffee", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/coffee", lang, image: "/assets/pourover.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/pourover.jpg" }),
  };
}

export default async function CoffeePage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: Locale }>;
  searchParams: Promise<{
    q?: string | string[];
    taste?: string | string[];
    country?: string | string[];
    brew?: string | string[];
  }>;
}) {
  const [{ lang }, search] = await Promise.all([params, searchParams]);
  const dict = getTranslations(lang);
  const faq = loadFaqCatalog(lang);

  // Apply shared search / taste / origin / brew links in the initial server render.
  const rawQuery = Array.isArray(search.q) ? search.q[0] : search.q;
  const initialQuery = typeof rawQuery === "string" ? rawQuery : "";
  const initialTaste = parseTasteProfile(search.taste);
  const initialCountry = parseOriginCountry(search.country);
  const initialBrew = parseBrewPreset(search.brew);

  let beans: Bean[];
  let loadError = false;
  try {
    beans = await withWordPressFlow("catalog", () => getProducts({ revalidateSeconds: 60 }));
  } catch {
    beans = [];
    loadError = true;
  }

  return (
    <>
      {beans.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: toJsonLdScript(
              buildItemListJsonLd(beans, lang, t(dict, "meta.coffee.title")),
            ),
          }}
        />
      )}
      {lang === "vi" && <CoffeeMonthBanner slot="catalog_banner" />}
      <CoffeeShop
        beans={beans}
        loadError={loadError}
        initialQuery={initialQuery}
        initialTaste={initialTaste}
        initialCountry={initialCountry}
        initialBrew={initialBrew}
      />
      <Suspense fallback={null}>
        <CoffeeFaq lang={lang} catalog={faq} />
      </Suspense>
    </>
  );
}

async function CoffeeFaq({ lang, catalog }: { lang: Locale; catalog: ReturnType<typeof loadFaqCatalog> }) {
  const dict = getTranslations(lang);
  return (
    <FaqSection
      eyebrow={t(dict, "faq.eyebrow")}
      title={t(dict, "faq.title")}
      items={faqGroupItems(await catalog, "coffee")}
    />
  );
}
