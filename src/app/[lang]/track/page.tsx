import type { Metadata } from "next";
import { TrackOrderForm } from "@/components/TrackOrderForm";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { lookupOrder } from "@/lib/orderLookup";
import type { OrderLookupResult } from "@/lib/orderLookup";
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
    robots: { index: false, follow: true },
    openGraph: buildOpenGraph({ title, description, pathname: "/track", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

/**
 * `/track?code=EPIC-XXXXXX` looks the order up on the server, so the status
 * is in the initial HTML — a crawler or AI assistant that fetches the URL
 * (without running JS) sees the result, not just the empty form. The client
 * form still handles interactive lookups and retries if the server pass
 * failed.
 */
export default async function TrackOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: Locale }>;
  searchParams: Promise<{ code?: string }>;
}) {
  const { lang } = await params;
  const { code: rawCode } = await searchParams;
  // Tolerate a leading "#" (e.g. "#EPIC-XXXXXX").
  const code = (rawCode ?? "").trim().replace(/^#+/, "").toUpperCase();

  let initialResult: OrderLookupResult | null = null;
  let initialNotFound = false;

  if (code.startsWith("EPIC-") && code.length >= 11) {
    try {
      const result = await lookupOrder(code);
      if (result.found) initialResult = result;
      else initialNotFound = true;
    } catch {
      // Upstream hiccup — leave it to the client form to retry.
    }
  }

  return (
    <TrackOrderForm
      lang={lang}
      initialResult={initialResult}
      initialNotFound={initialNotFound}
    />
  );
}
