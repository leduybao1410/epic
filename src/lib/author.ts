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
};

const AUTHOR_BIO: Record<Locale, string> = {
  en: "We roast in-house at our own drum roastery in Sài Gòn — sourcing single-origin lots from a real, catalogued network and dialling profiles cup by cup for our own bar and for partners across Việt Nam.",
  vi: "Chúng tôi tự rang cà phê tại xưởng rang ở Sài Gòn — tìm nguồn cà phê đơn vùng từ một mạng lưới có thật, có danh mục rõ ràng, và tinh chỉnh công thức rang từng mẻ cho quầy của mình cùng các đối tác khắp Việt Nam.",
};

export function getAuthorRole(locale: Locale): string {
  return AUTHOR_ROLE[locale] ?? AUTHOR_ROLE.en;
}

export function getAuthorBio(locale: Locale): string {
  return AUTHOR_BIO[locale] ?? AUTHOR_BIO.en;
}
