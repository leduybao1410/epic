import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSessionCookie } from "@/lib/auth";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";
import { ClaimOrderForm } from "@/components/ClaimOrderForm";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.account.title");
  const description = t(dict, "meta.account.description");

  return {
    title,
    description,
    alternates: buildAlternates("/account/claim", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/account/claim", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function ClaimPage({ params }: { params: Promise<{ lang: Locale }> }) {
  const { lang } = await params;
  const session = await readSessionCookie();
  if (!session) {
    redirect(localizePath("/account/signin", lang));
  }

  const dict = getTranslations(lang);

  return (
    <div className="px-5 pt-[76px] pb-24 md:px-14">
      <div className="mx-auto max-w-[720px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {t(dict, "account.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.05] font-normal md:text-[48px]">
            {t(dict, "account.claimTitle")}
          </h1>
          <p className="mt-3 max-w-[540px] text-[15px] leading-[1.7] text-body-muted">
            {t(dict, "account.claimBody")}
          </p>
        </header>

        <div className="mt-10 rounded-2xl border border-border p-6 md:p-8">
          <ClaimOrderForm />
        </div>
      </div>
    </div>
  );
}
