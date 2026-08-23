import type { Metadata } from "next";
import { PolicyPage } from "@/components/PolicyPage";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.returns.title");
  const description = t(dict, "meta.returns.description");

  return {
    title,
    description,
    alternates: buildAlternates("/returns", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/returns", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function ReturnsPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  return <PolicyPage lang={lang} section="returns" />;
}
