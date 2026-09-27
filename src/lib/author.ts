import type { Locale } from "@/i18n/types";
import { SITE_NAME } from "@/lib/seo";

/**
 * Single source of truth for the blog's byline — a brand persona rather than
 * a named individual, since posts are written/edited by whoever's on duty at
 * the roastery, not one person. Reusing SITE_NAME keeps the visible byline
 * and the Article JSON-LD `author` in lockstep — search engines should never
 * see a different author identity than readers do (Google's structured-data
 * guidelines flag that kind of mismatch).
 */
export const AUTHOR_NAME = SITE_NAME;
export const AUTHOR_HANDLE = "@epiccoffeeroaster";
/** Real, verifiable profile — matches the `sameAs` already used for the
 *  Organization schema in layout.tsx/visit/page.tsx. Reusing a real, live
 *  profile (rather than inventing a handle) is what makes `sameAs` useful
 *  for E-E-A-T: it lets Google cross-check the entity. */
export const AUTHOR_SOCIAL_URL = "https://www.instagram.com/epiccoffeeroaster/";
export const AUTHOR_AVATAR_PATH = "/assets/author-avatar.png";
/** Unlocalized path (no /en or /vi prefix — callers pass this through
 *  localizePath()) to the page that best "gives background about the
 *  author" per Google's E-E-A-T guidance: /roastery already tells the
 *  since-2014, single-origin-sourcing story that IS this author's bio, so
 *  we point both the visible byline link and the JSON-LD author.url there
 *  instead of the bare homepage (which is identical to `publisher.url` and
 *  doesn't uniquely identify the author). */
export const AUTHOR_PROFILE_PATH = "/roastery";

const AUTHOR_ROLE: Record<Locale, string> = {
  en: "Roastery team · Sài Gòn, since 2014",
  vi: "Đội ngũ xưởng rang · Sài Gòn, từ 2014",
  ru: "Команда обжарочного цеха · Сайгон, с 2014 года",
  hi: "रोस्ट्री टीम · साइगॉन, 2014 से",
  zh: "烘焙团队 · 西贡，始于 2014 年",
  ko: "로스터리 팀 · 사이공, 2014년부터",
  ja: "ロースタリーチーム · サイゴン、2014年から",
};

const AUTHOR_BIO: Record<Locale, string> = {
  en: "We roast in-house at our own drum roastery in Sài Gòn — sourcing single-origin lots from a real, catalogued network and dialling profiles cup by cup for our own bar and for partners across Việt Nam.",
  vi: "Chúng tôi tự rang cà phê tại xưởng rang ở Sài Gòn — tìm nguồn cà phê single origin từ một mạng lưới có thật, có danh mục rõ ràng, và tinh chỉnh công thức rang từng mẻ cho quầy của mình cùng các đối tác khắp Việt Nam.",
  ru: "Мы обжариваем кофе в собственном барабанном роастере в Сайгоне: закупаем лоты single origin из реальной, каталогизированной сети и настраиваем профили обжарки чашка за чашкой — для собственного бара и для партнёров по всему Вьетнаму.",
  hi: "हम साइगॉन की अपनी ड्रम रोस्ट्री में इन-हाउस रोस्टिंग करते हैं — एक वास्तविक, सूचीबद्ध नेटवर्क से सिंगल-ओरिजिन लॉट खरीदते हैं और अपने बार तथा पूरे वियतनाम के साझेदारों के लिए कप-दर-कप रोस्ट प्रोफ़ाइल तैयार करते हैं।",
  zh: "我们在西贡自家的滚筒烘焙厂中烘焙——从真实可溯的单一产地网络采购生豆，为自家吧台以及越南各地的合作伙伴一杯一杯地调整烘焙曲线。",
  ko: "사이공의 자체 드럼 로스터리에서 직접 로스팅합니다. 실제로 카탈로그화된 네트워크에서 싱글 오리진 생두를 매입하고, 자체 바와 베트남 전역의 파트너를 위해 컵 단위로 로스팅 프로파일을 조정합니다.",
  ja: "サイゴンの自社ドラムロースターリーで焙煎しています。実在するカタログ化されたネットワークからシングルオリジンの生豆を仕入れ、自店のバーとベトナム各地のパートナーのために、カップごとに焙煎プロファイルを調整しています。",
};

export function getAuthorRole(locale: Locale): string {
  return AUTHOR_ROLE[locale] ?? AUTHOR_ROLE.en;
}

export function getAuthorBio(locale: Locale): string {
  return AUTHOR_BIO[locale] ?? AUTHOR_BIO.en;
}
