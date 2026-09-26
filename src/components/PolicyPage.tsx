import Link from "next/link";
import { getTranslations } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";

type PolicySection = {
  title?: string;
  body?: string[];
  bullets?: string[];
};

type PolicyContent = {
  eyebrow?: string;
  title?: string;
  intro?: string;
  updated?: string;
  sections?: PolicySection[];
};

type PolicyHelp = {
  eyebrow?: string;
  title?: string;
  body?: string;
  cta?: string;
  ctaHref?: string;
};

/** Shared layout for the legal/policy pages (shipping, returns, warranty,
 *  terms, payment). Content lives in the locale files under `legal.<key>`
 *  so every section is translatable; this component only handles layout. */
export function PolicyPage({ lang, section }: { lang: Locale; section: string }) {
  const dict = getTranslations(lang);
  const legal = (dict as unknown as Record<string, unknown>)["legal"] as
    | Record<string, PolicyContent | PolicyHelp | undefined>
    | undefined;
  const content = legal?.[section] as PolicyContent | undefined;
  const help = legal?.["help"] as PolicyHelp | undefined;
  const path = (href: string) => localizePath(href, lang);

  if (!content) return null;

  return (
    <div>
      {/* Header */}
      <div className="border-b border-border px-5 md:px-14 pt-[76px] pb-14">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {content.eyebrow}
        </div>
        <h1 className="my-[14px] max-w-[820px] font-display text-[56px] leading-[1.05] font-normal">
          {content.title}
        </h1>
        {content.intro && (
          <p className="max-w-[620px] text-[17px] leading-[1.7] text-body">{content.intro}</p>
        )}
        {content.updated && (
          <p className="mt-6 font-mono text-[12px] tracking-[0.08em] text-body-muted uppercase">
            {content.updated}
          </p>
        )}
      </div>

      {/* Sections */}
      <div className="px-5 md:px-14 py-16">
        <div className="max-w-[720px]">
          {content.sections?.map((s, i) => (
            <section
              key={i}
              className="border-t border-border py-[26px] first:border-t-0 first:pt-0"
            >
              <h2 className="font-display text-[26px] leading-[1.25] font-normal">{s.title}</h2>
              {s.body?.map((p, j) => (
                <p key={j} className="mt-4 text-[16px] leading-[1.8] text-body">
                  {p}
                </p>
              ))}
              {s.bullets && s.bullets.length > 0 && (
                <ul className="mt-4 space-y-2">
                  {s.bullets.map((b, j) => (
                    <li key={j} className="flex gap-3 text-[16px] leading-[1.7] text-body">
                      <span className="mt-[10px] h-[5px] w-[5px] shrink-0 rounded-full bg-orange" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          {/* Help box */}
          {help && (
            <div className="mt-12 rounded-2xl border border-border bg-alt p-10">
              <div className="font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
                {help.eyebrow}
              </div>
              <h2 className="mt-2 font-display text-[26px] font-normal">{help.title}</h2>
              {help.body && <p className="mt-2 text-[15px] leading-[1.7] text-body">{help.body}</p>}
              {help.cta && help.ctaHref && (
                <Link
                  href={path(help.ctaHref)}
                  className="mt-5 inline-block font-mono text-[13px] tracking-[0.06em] text-orange uppercase hover:text-ink"
                >
                  {help.cta}
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
