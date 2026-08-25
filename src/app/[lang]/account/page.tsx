import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { readSessionCookie } from "@/lib/auth";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";
import { OrderList } from "@/components/OrderList";
import { SignOutButton } from "@/components/SignOutButton";
import { WholesaleAccountCard } from "@/components/WholesaleAccountCard";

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
    alternates: buildAlternates("/account", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/account", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function AccountPage({ params }: { params: Promise<{ lang: Locale }> }) {
  const { lang } = await params;
  const session = await readSessionCookie();
  if (!session) {
    redirect(localizePath("/account/signin", lang));
  }

  const dict = getTranslations(lang);

  return (
    <div className="px-5 pt-[76px] pb-24 md:px-14">
      <div className="mx-auto max-w-[860px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {t(dict, "account.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.05] font-normal md:text-[48px]">
            {t(dict, "account.title")}
          </h1>
          <p className="mt-3 max-w-[600px] text-[15px] leading-[1.7] text-body-muted">
            {t(dict, "account.body")}
          </p>
        </header>

        <section className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border p-6">
          <div className="flex items-center gap-4">
            {session.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={session.picture}
                alt=""
                width={48}
                height={48}
                className="h-12 w-12 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-ink font-display text-[20px] text-kraft">
                {(session.name || session.email).trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div>
              <p className="text-[13px] tracking-[0.06em] text-body-muted uppercase">
                {t(dict, "account.profile")}
              </p>
              <p className="font-display text-[20px] text-ink">
                {session.name || session.email}
              </p>
              <p className="text-[13px] text-body-muted">{session.email}</p>
            </div>
          </div>
          <SignOutButton />
        </section>

        {/* Shown only for whitelisted wholesale customers (server-side check). */}
        <WholesaleAccountCard lang={lang} />

        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-[26px] font-normal">{t(dict, "account.ordersTitle")}</h2>
            <Link
              href={localizePath("/account/claim", lang)}
              className="text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
            >
              {t(dict, "account.claim")} →
            </Link>
          </div>
          <div className="mt-5">
            <OrderList />
          </div>
        </section>
      </div>
    </div>
  );
}
