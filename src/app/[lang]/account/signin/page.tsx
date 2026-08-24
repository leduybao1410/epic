import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSessionCookie } from "@/lib/auth";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";
import { SignInView } from "@/components/SignInView";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.signin.title");
  const description = t(dict, "meta.signin.description");

  return {
    title,
    description,
    alternates: buildAlternates("/account/signin", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/account/signin", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: Locale }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { lang } = await params;

  // Already signed in? Straight to the dashboard — no reason to re-auth.
  const session = await readSessionCookie();
  if (session) {
    redirect(localizePath("/account", lang));
  }

  const sp = await searchParams;
  const errorCode = typeof sp?.error === "string" ? sp.error : null;

  return <SignInView errorCode={errorCode} />;
}
