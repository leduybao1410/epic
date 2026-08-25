import Link from "next/link";
import { readSessionCookie } from "@/lib/auth";
import { listWholesaleProducts } from "@/lib/wholesaleOrders";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";

/**
 * Server component that renders the "Wholesale" entry card on the account
 * page — but ONLY for wholesale customers. It pokes the plugin's products
 * endpoint (which answers 403 for non-whitelisted accounts) and renders
 * nothing on any failure, so the account page never breaks and the whitelist
 * itself is never advertised.
 */
export async function WholesaleAccountCard({ lang }: { lang: Locale }) {
  const session = await readSessionCookie();
  if (!session) {
    return null;
  }

  try {
    await listWholesaleProducts({ sub: session.sub, email: session.email });
  } catch {
    return null;
  }

  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <Link
      href={localizePath("/account/wholesale", lang)}
      className="group mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border p-6 transition-colors hover:border-orange"
    >
      <div>
        <p className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
          {tt("account.wholesale.eyebrow")}
        </p>
        <p className="mt-1 font-display text-[20px] text-ink">{tt("account.wholesale.cardTitle")}</p>
        <p className="mt-1 text-[13px] text-body-muted">{tt("account.wholesale.cardBody")}</p>
      </div>
      <span className="font-mono text-[16px] text-orange transition-transform group-hover:translate-x-1">→</span>
    </Link>
  );
}
