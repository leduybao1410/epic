import type { Metadata } from "next";
import { TrackOrderForm } from "@/components/TrackOrderForm";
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
  const title = t(dict, "meta.track.title");
  const description = t(dict, "meta.track.description");

  return {
    title,
    description,
    alternates: buildAlternates("/track", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/track", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function TrackOrderPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  return <TrackOrderForm lang={lang} />;
}
