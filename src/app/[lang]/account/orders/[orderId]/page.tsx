import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSessionCookie } from "@/lib/auth";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";
import { OrderDetailView } from "@/components/OrderDetailView";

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
    alternates: buildAlternates("/account/orders", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/account/orders", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ lang: Locale; orderId: string }>;
}) {
  const { lang, orderId } = await params;
  const session = await readSessionCookie();
  if (!session) {
    redirect(localizePath("/account/signin", lang));
  }

  const numeric = Number(orderId);
  const dict = getTranslations(lang);

  return (
    <div className="px-5 pt-[76px] pb-24 md:px-14">
      <div className="mx-auto max-w-[860px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {t(dict, "account.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.05] font-normal md:text-[48px]">
            {t(dict, "account.orderDetail")}
          </h1>
        </header>

        <div className="mt-10">
          {Number.isFinite(numeric) && numeric >= 1 ? (
            <OrderDetailView orderId={numeric} />
          ) : (
            <div className="rounded-2xl border border-border p-8 text-center">
              <p className="font-display text-[22px] text-ink">{t(dict, "account.noDetail")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
