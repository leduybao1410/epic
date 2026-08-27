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

  let products;
  let level;
  let isVip = false;
  let orders;
  let denied = false;
  let loadError = false;

  // Products 403 = not (currently) whitelisted → the order form is hidden, but
  // history still loads (a removed customer keeps seeing past orders).
  try {
    const result = await listWholesaleProducts(identity);
    products = result.products;
    level = result.level;
    isVip = result.is_vip;
  } catch (err) {
    if (err instanceof WholesaleOrdersApiError && err.status === 403) {
      denied = true;
    } else {
      loadError = true;
    }
  }

  try {
    orders = await listWholesaleOrders(identity);
  } catch {
    // History is secondary — a failure here degrades to the load-error card.
    loadError = true;
  }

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
          {loadError ? (
            <div className="rounded-2xl border border-border p-8 text-center text-[13px] text-body-muted">
              {tt("account.wholesale.loadError")}
            </div>
          ) : (
            <>
              {denied ? (
                <div className="rounded-2xl border border-border p-8 text-center">
                  <p className="font-display text-[22px] text-ink">{tt("account.wholesale.notAvailable")}</p>
                  <p className="mt-2 text-[13px] leading-[1.7] text-body-muted">
                    {tt("account.wholesale.notAvailableBody")}
                  </p>
                </div>
              ) : (
                <WholesaleOrderForm products={products ?? []} initialOrders={orders ?? []} level={level} isVip={isVip} />
              )}
              {denied && orders && orders.length > 0 && (
                <div className="mt-12">
                  <WholesaleOrderForm products={[]} initialOrders={orders} catalogBlocked />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
