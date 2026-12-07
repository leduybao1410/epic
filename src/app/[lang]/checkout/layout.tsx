import type { Metadata } from "next";
import type { ReactNode } from "react";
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
  const title = t(dict, "meta.checkout.title", t(dict, "checkout.title"));
  const description = t(dict, "meta.checkout.description");

  return {
    title,
    description,
    alternates: buildAlternates("/checkout", lang),
    robots: { index: false, follow: true },
    openGraph: buildOpenGraph({ title, description, pathname: "/checkout", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return children;
}
