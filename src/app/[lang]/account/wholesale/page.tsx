import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSessionCookie } from "@/lib/auth";
import {
  WholesaleOrdersApiError,
  listWholesaleOrders,
  listWholesaleProducts,
} from "@/lib/wholesaleOrders";
import { WholesaleOrderForm, WholesaleBackLink } from "@/components/WholesaleOrderForm";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "account.wholesale.title");
  const description = t(dict, "account.wholesale.body");

  return {
    title,
    description,
    alternates: buildAlternates("/account/wholesale", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/account/wholesale", lang }),
    twitter: buildTwitter({ title, description }),
  };
}

export default async function WholesaleOrdersPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const session = await readSessionCookie();
  if (!session) {
    redirect(localizePath("/account/signin", lang));
  }

  const identity = { sub: session.sub, email: session.email };

  const [catalogResult, ordersResult] = await Promise.allSettled([
    listWholesaleProducts(identity),
    listWholesaleOrders(identity),
  ]);
  const catalog = catalogResult.status === "fulfilled" ? catalogResult.value : undefined;
  const orders = ordersResult.status === "fulfilled" ? ordersResult.value : undefined;
  const denied = catalogResult.status === "rejected"
    && catalogResult.reason instanceof WholesaleOrdersApiError
    && catalogResult.reason.status === 403;

  return (
    <div className="px-5 pt-[76px] pb-24 md:px-14">
      <div className="mx-auto max-w-[860px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("account.wholesale.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.05] font-normal md:text-[48px]">
            {tt("account.wholesale.title")}
          </h1>
          <p className="mt-3 max-w-[600px] text-[15px] leading-[1.7] text-body-muted">
            {tt("account.wholesale.body")}
          </p>
        </header>

        <div className="mt-6">
          <WholesaleBackLink />
        </div>

        <div className="mt-10">
          {!catalog && (
            <div className="mb-12 rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
              {denied ? (
                <>
                  <p className="font-display text-[22px] text-ink">{tt("account.wholesale.notAvailable")}</p>
                  <p className="mt-2 leading-[1.7]">{tt("account.wholesale.notAvailableBody")}</p>
                </>
              ) : tt("account.wholesale.loadError")}
            </div>
          )}
          {(!denied || !orders || orders.length > 0) && (
            <WholesaleOrderForm
              products={catalog?.products ?? []}
              orders={orders}
              revision={catalog?.revision}
              catalogBlocked={!catalog}
            />
          )}
        </div>
      </div>
    </div>
  );
}
