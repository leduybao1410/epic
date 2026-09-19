import "server-only";
import type { Locale } from "@/i18n/types";
import {
  SITE_URL,
  SITE_NAME,
  SITE_ADDRESS,
  SITE_PHONE,
  SITE_SAME_AS,
  SITE_FOUNDING_DATE,
  SITE_KNOWS_ABOUT,
} from "@/lib/seo";
import { getTranslations, t } from "@/i18n/locales";
import { SUPPORTED_LOCALES } from "@/i18n/paths";
import { hours, services as serviceIds } from "@/lib/data";

/**
 * Verified, bot-facing storefront facts. Everything here is either a
 * single-source-of-truth constant (src/lib/seo.ts / src/lib/data.ts) or a
 * bilingual string from src/locales — so an answer engine never gets a fact
 * that disagrees with the visible site.
 */

type Bilingual = { en: string; vi: string; [key: string]: string };
const pick = (value: Bilingual, lang: Locale): string => value[lang] ?? value.en;

const FACTS = {
  roasteryAddress: {
    en: "54/8 Ao Đôi, Bình Hưng Hòa, Hồ Chí Minh",
    vi: "54/8 Ao Đôi, Bình Hưng Hòa, Hồ Chí Minh",
  } as Bilingual,
  roasteryPhone: { en: "0528 390 442", vi: "0528 390 442" } as Bilingual,
  farm: {
    en: "Robusta farm at Cầu Đất, Đà Lạt, Lâm Đồng — red basalt soil; sun-dried, honey and fully washed lots.",
    vi: "Vùng trồng robusta tại Cầu Đất, Đà Lạt, Lâm Đồng — đất đỏ bazan; sơ chế sấy nắng, honey và rửa ướt.",
  } as Bilingual,
  publicHolidays: { en: "8:00–22:00 on public holidays", vi: "8:00–22:00 ngày lễ" } as Bilingual,
  shippingScope: {
    en: "Nationwide across Việt Nam via GHN.",
    vi: "Toàn quốc qua GHN.",
  } as Bilingual,
  shippingHcmc: {
    en: "HCMC inner districts within 24h of dispatch.",
    vi: "Nội thành TP.HCM trong 24h sau khi gửi hàng.",
  } as Bilingual,
  shippingProvinces: {
    en: "Other provinces 24–120h.",
    vi: "Các tỉnh khác 24–120h.",
  } as Bilingual,
  wholesaleDelivery: {
    en: "Free delivery on standing monthly wholesale orders (minimum 5kg/month).",
    vi: "Miễn phí vận chuyển cho đơn sỉ đặt cố định hàng tháng (tối thiểu 5kg/tháng).",
  } as Bilingual,
  sampleProgram: {
    en: "Free sample kit shipped anywhere in Việt Nam — choose Robusta Natural, Robusta Honey or Vietnamese Arabica, and a brew style.",
    vi: "Gửi bộ mẫu thử miễn phí toàn quốc — chọn Robusta Natural, Robusta Honey hoặc Arabica Việt Nam, kèm cách pha.",
  } as Bilingual,
};

const PAYMENTS: Bilingual[] = [
  { en: "Cash on delivery (COD)", vi: "Thanh toán khi nhận hàng (COD)" },
  { en: "Bank transfer via SePay (VietQR / NAPAS / card)", vi: "Chuyển khoản qua SePay (VietQR / NAPAS / thẻ)" },
  { en: "In person at the café", vi: "Thanh toán trực tiếp tại quán" },
];

export function buildStoreInfo(lang: Locale) {
  const dict = getTranslations(lang);

  const services = serviceIds.map(({ id }) => ({
    id,
    tag: t(dict, `wholesale.services.${id}.tag`, id),
    title: t(dict, `wholesale.services.${id}.title`, id),
    body: t(dict, `wholesale.services.${id}.body`, ""),
    requestPath: "/api/public/v1/quote-requests",
  }));

  return {
    name: SITE_NAME,
    url: SITE_URL,
    description: t(dict, "meta.home.description", ""),
    founded: SITE_FOUNDING_DATE,
    phone: SITE_PHONE,
    sameAs: SITE_SAME_AS,
    languages: SUPPORTED_LOCALES,
    cafe: {
      address: {
        streetAddress: SITE_ADDRESS.streetAddress,
        addressLocality: SITE_ADDRESS.addressLocality,
        addressRegion: SITE_ADDRESS.addressRegion,
        addressCountry: SITE_ADDRESS.addressCountry,
      },
      hours: {
        weekday: hours.find((h) => h.id === "weekday")?.time ?? "",
        weekend: hours.find((h) => h.id === "weekend")?.time ?? "",
        note: pick(FACTS.publicHolidays, lang),
      },
      mapUrl: `${SITE_URL}/${lang}/visit`,
    },
    roastery: {
      address: pick(FACTS.roasteryAddress, lang),
      phone: pick(FACTS.roasteryPhone, lang),
    },
    farm: pick(FACTS.farm, lang),
    services,
    payments: PAYMENTS.map((p) => pick(p, lang)),
    shipping: {
      carrier: "GHN",
      scope: pick(FACTS.shippingScope, lang),
      windows: [pick(FACTS.shippingHcmc, lang), pick(FACTS.shippingProvinces, lang)],
      wholesale: pick(FACTS.wholesaleDelivery, lang),
    },
    wholesale: {
      minimumKg: 5,
      pricing: "quote_only" as const,
      requestPath: "/api/public/v1/quote-requests",
    },
    sampleProgram: pick(FACTS.sampleProgram, lang),
    knowsAbout: SITE_KNOWS_ABOUT,
  };
}
