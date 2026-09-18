import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/i18n/types";
import { t, getTranslations } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import {
  AUTHOR_AVATAR_PATH,
  AUTHOR_HANDLE,
  AUTHOR_NAME,
  AUTHOR_PROFILE_PATH,
  AUTHOR_SOCIAL_URL,
  getAuthorBio,
  getAuthorRole,
} from "@/lib/author";

/** Compact byline for the top of an article — avatar + name + role, right
 *  under the title. Small, glanceable version of the full AuthorBioCard
 *  below; same identity (name/avatar) in both so the page never shows two
 *  different "authors" depending on where you look. */
export function AuthorByline({ lang }: { lang: Locale }) {
  const dict = getTranslations(lang);
  return (
    <div className="mt-5 flex items-center gap-3">
      <Image
        src={AUTHOR_AVATAR_PATH}
        alt={AUTHOR_NAME}
        width={36}
        height={36}
        className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
      />
      <div className="leading-tight">
        <div className="text-[13px] font-semibold text-ink">
          <span className="font-normal text-body-muted">{t(dict, "news.byline.writtenBy")} </span>
          <Link href={localizePath(AUTHOR_PROFILE_PATH, lang)} className="hover:text-orange-dark hover:underline">
            {AUTHOR_NAME}
          </Link>
        </div>
        <div className="font-mono text-[11px] tracking-[0.04em] text-body-muted">
          {getAuthorRole(lang)}
        </div>
      </div>
    </div>
  );
}

/** Full "about the author" card at the end of an article — bigger avatar,
 *  bio paragraph, and a link out to the real (verifiable) Instagram profile
 *  used as `sameAs` in the article's JSON-LD, so the visible page and the
 *  structured data point at the same entity. */
export function AuthorBioCard({ lang }: { lang: Locale }) {
  const dict = getTranslations(lang);
  return (
    <div className="mt-12 rounded-2xl border border-border bg-alt px-7 py-8">
      <div className="font-mono text-[11px] tracking-[0.1em] text-orange-dark uppercase">
        {t(dict, "news.author.heading")}
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Image
          src={AUTHOR_AVATAR_PATH}
          alt={AUTHOR_NAME}
          width={56}
          height={56}
          className="h-14 w-14 shrink-0 rounded-full border border-border object-cover"
        />
        <div>
          <Link
            href={localizePath(AUTHOR_PROFILE_PATH, lang)}
            className="font-display text-[20px] leading-tight text-ink hover:text-orange-dark hover:underline"
          >
            {AUTHOR_NAME}
          </Link>
          <div className="font-mono text-[12px] tracking-[0.04em] text-body-muted">
            {getAuthorRole(lang)}
          </div>
        </div>
      </div>
      <hr className="my-5 border-border" />
      <p className="text-[14px] leading-[1.7] text-body">{getAuthorBio(lang)}</p>
      <a
        href={AUTHOR_SOCIAL_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-5 inline-flex items-center gap-2 font-mono text-[12px] tracking-[0.04em] text-orange-dark hover:underline"
      >
        {AUTHOR_HANDLE} · {t(dict, "news.author.follow")}
      </a>
    </div>
  );
}
