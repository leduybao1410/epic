import type { Metadata } from "next";
import { getProducts } from "@/lib/products";
import { CoffeeShop } from "@/components/CoffeeShop";
import { FaqSection } from "@/components/FaqSection";
import type { Bean } from "@/lib/data";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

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
      <CoffeeShop beans={beans} loadError={loadError} />
      <FaqSection
        eyebrow={t(dict, "faq.eyebrow")}
        title={t(dict, "faq.title")}
        items={dict.faq.coffee.items}
      />
    </>
  );
}
