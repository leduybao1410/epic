import type { Metadata } from "next";
import { getProducts } from "@/lib/products";
import { CoffeeShop } from "@/components/CoffeeShop";
import { FaqSection } from "@/components/FaqSection";
import type { Bean } from "@/lib/data";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import {
  absoluteUrl,
  buildAlternates,
  buildOpenGraph,
  buildTwitter,
  toJsonLdScript,
} from "@/lib/seo";

/** ItemList of the live catalog, so answer engines can enumerate every label
 *  from one page rather than crawling each product URL. */
function buildItemListJsonLd(beans: Bean[], lang: Locale, listName: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: listName,
    numberOfItems: beans.length,
    itemListElement: beans.map((bean, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: absoluteUrl(localizePath(`/coffee/${bean.slug}`, lang)),
      name: bean.name,
    })),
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
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);

  let beans: Bean[];
  let loadError = false;
  try {
    beans = await getProducts();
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
      <CoffeeShop beans={beans} loadError={loadError} />
      <FaqSection
        eyebrow={t(dict, "faq.eyebrow")}
        title={t(dict, "faq.title")}
        items={dict.faq.coffee.items}
      />
    </>
  );
}
