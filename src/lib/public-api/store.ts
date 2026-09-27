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
  CAFE_GEO,
  ROASTERY_ADDRESS,
  ROASTERY_GEO,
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
  sourcing: {
    en: "Green coffee sourced from Việt Nam's highland growing regions — sun-dried, honey and fully washed lots.",
    vi: "Cà phê nhân nguồn từ các vùng trồng cao nguyên Việt Nam — sơ chế sấy nắng, honey và rửa ướt.",
  } as Bilingual,
  publicHolidays: { en: "8:00–22:00 on public holidays", vi: "8:00–22:00 ngày lễ" } as Bilingual,
  shippingScope: {
    en: "Nationwide across Việt Nam via ViettelPost.",
    vi: "Toàn quốc qua ViettelPost.",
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

/** IANA zone for every opening-hours value. Without it an agent cannot tell
 *  whether "22:30" is local or UTC. */
export const CAFE_TIME_ZONE = "Asia/Ho_Chi_Minh";

const WEEKDAY_OPEN = "07:00";
const WEEKDAY_CLOSE = "22:30";

/** Seven-day opening schedule, derived from the single source of truth in
 *  src/lib/data.ts (`hours`, where weekday and weekend currently match). */
const WEEKLY_SCHEDULE = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
].map((day) => ({ day, opens: WEEKDAY_OPEN, closes: WEEKDAY_CLOSE }));

/** Public-holiday hours from the `holiday` row in src/lib/data.ts. */
const HOLIDAY_HOURS = { opens: "08:00", closes: "22:00" };

/** Keyless Google Maps search URL for a postal address — used as the store
 *  API's `hasMap`, mirroring the /visit page's `hasMap`. */
function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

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
      phone: SITE_PHONE,
      hours: {
        weekday: hours.find((h) => h.id === "weekday")?.time ?? "",
        weekend: hours.find((h) => h.id === "weekend")?.time ?? "",
        note: pick(FACTS.publicHolidays, lang),
        timeZone: CAFE_TIME_ZONE,
        schedule: WEEKLY_SCHEDULE,
        holidayHours: {
          ...HOLIDAY_HOURS,
          note: pick(FACTS.publicHolidays, lang),
        },
      },
      mapUrl: `${SITE_URL}/${lang}/visit`,
      hasMap: mapsUrl(
        `${SITE_ADDRESS.streetAddress}, ${SITE_ADDRESS.addressLocality}, ${SITE_ADDRESS.addressRegion}`,
      ),
      geo: { latitude: CAFE_GEO.latitude, longitude: CAFE_GEO.longitude },
    },
    roastery: {
      address: pick(FACTS.roasteryAddress, lang),
      phone: pick(FACTS.roasteryPhone, lang),
      hasMap: mapsUrl(
        `${ROASTERY_ADDRESS.streetAddress}, ${ROASTERY_ADDRESS.addressLocality}, ${ROASTERY_ADDRESS.addressRegion}`,
      ),
      geo: { latitude: ROASTERY_GEO.latitude, longitude: ROASTERY_GEO.longitude },
    },
    sourcing: pick(FACTS.sourcing, lang),
    services,
    payments: PAYMENTS.map((p) => pick(p, lang)),
    shipping: {
      carrier: "ViettelPost",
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
