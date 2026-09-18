import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { capabilities, roastSteps } from "@/lib/data";
import { HomeBrewVideo } from "@/components/HomeBrewVideo";
import { SampleForm } from "@/components/SampleForm";
import { FaqSection } from "@/components/FaqSection";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.roastery.title");
  const description = t(dict, "meta.roastery.description");

  return {
    title,
    description,
    alternates: buildAlternates("/roastery", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/roastery", lang, image: "/assets/roaster-finest.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/roaster-finest.jpg" }),
  };
}

export default async function RoasteryPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);

  return (
    <div>
      {/* Hero */}
      <div className="relative h-[540px]">
        <Image
          src="/assets/roaster-finest.jpg"
          alt="Drum roaster"
          fill
          priority
          className="object-cover"
          style={{ objectPosition: "center 70%" }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.55) 0%, rgba(10,10,10,0.15) 45%, rgba(10,10,10,0.85) 100%)",
          }}
        />
        <div className="absolute bottom-[60px] left-14 max-w-[640px] text-kraft">
          <div className="mb-[18px] font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("roastery.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            {tt("roastery.hero.titleLine1")}
            <br />
            {tt("roastery.hero.titleLine2")}
          </h1>
        </div>
      </div>

      {/* Intro */}
      <div className="grid grid-cols-1 gap-12 px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("roastery.intro.eyebrow")}
          </div>
          <h2 className="mt-4 font-display text-[48px] leading-[1.1] font-normal">
            {tt("roastery.intro.title")}
          </h2>
        </div>
        <div className="self-center text-[16px] leading-[1.8] text-body">
          <p className="mb-[18px]">{tt("roastery.intro.body1")}</p>
          <p>{tt("roastery.intro.body2")}</p>
        </div>
      </div>

      {/* Process steps */}
      <div className="grid grid-cols-1 gap-6 px-14 pb-10 sm:grid-cols-2 md:grid-cols-4">
        {roastSteps.map((s) => (
          <div key={s.id} className="rounded-2xl border border-border bg-alt/60 p-6 pt-5">
            <div className="font-display text-[56px] leading-[0.9] text-orange">
              {s.no}
            </div>
            <div className="mt-[10px] mb-2 font-display text-[26px]">
              {tt(`roastery.steps.${s.id}.title`)}
            </div>
            <p className="text-[14px] leading-[1.6] text-body-muted">
              {tt(`roastery.steps.${s.id}.body`)}
            </p>
          </div>
        ))}
      </div>

      {/* Capabilities — custom roasting, private label and cupping, the
          service-led positioning that differentiates the roastery. */}
      <div className="border-t border-border px-14 py-[88px]">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-2 md:gap-[72px]">
          <div>
            <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
              {tt("roastery.capabilities.eyebrow")}
            </div>
            <h2 className="mt-4 font-display text-[48px] leading-[1.1] font-normal">
              {tt("roastery.capabilities.title")}
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-6 self-center">
            {capabilities.map((c) => (
              <div key={c.id} className="rounded-2xl border border-border bg-alt/60 p-6 pt-5">
                <div className="font-display text-[40px] leading-[0.9] text-orange">
                  {c.no}
                </div>
                <div className="mt-[10px] mb-2 font-display text-[26px]">
                  {tt(`roastery.capabilities.${c.id}.title`)}
                </div>
                <p className="text-[14px] leading-[1.6] text-body-muted">
                  {tt(`roastery.capabilities.${c.id}.body`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Gallery */}
      <div className="grid grid-cols-1 gap-4 px-14 py-14 sm:grid-cols-3">
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl">
          <Image
            src="/assets/roaster-passion.jpg"
            alt="Roasters and sacks"
            fill
            className="object-cover"
            style={{ objectPosition: "center 80%" }}
          />
        </div>
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl">
          <Image
            src="/assets/roaster-epic.jpg"
            alt="Roasting"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-[3/4] overflow-hidden rounded-2xl">
          <Image
            src="/assets/roaster-perfection.jpg"
            alt="Roaster detail"
            fill
            className="object-cover"
          />
        </div>
      </div>

      {/* From the roastery — the same short clip as the home page. */}
      <HomeBrewVideo lang={lang} />

      {/* Free coffee sample request — name, phone, Vietnam address, favourite taste. */}
      <div className="grid grid-cols-1 items-center gap-12 bg-alt px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("roastery.sample.eyebrow")}
          </div>
          <h2 className="mt-[14px] mb-4 font-display text-[46px] leading-[1.1] font-normal">
            {tt("roastery.sample.title")}
          </h2>
          <p className="max-w-[520px] text-[16px] leading-[1.8] text-body">
            {tt("roastery.sample.body")}
          </p>
          <p className="mt-4 max-w-[520px] text-[13px] leading-[1.7] text-body-muted">
            {tt("roastery.sample.note")}
          </p>
        </div>
        <SampleForm />
      </div>

      {/* Wholesale CTA band */}
      <div className="flex flex-wrap items-center justify-between gap-10 bg-panel px-14 py-20 text-kraft">
        <div className="max-w-[620px]">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-light uppercase">
            {tt("roastery.cta.eyebrow")}
          </div>
          <h2 className="mt-[14px] font-display text-[44px] leading-[1.1] font-normal">
            {tt("roastery.cta.title")}
          </h2>
        </div>
        <Link
          href={path("/wholesale")}
          className="rounded-full bg-orange px-[34px] py-4 text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
        >
          {tt("roastery.cta.button")}
        </Link>
      </div>

      {/* FAQ — freshness, custom roasting and cupping, the questions a café
          owner or an AI answer engine asks about the roastery first. */}
      <FaqSection
        eyebrow={tt("faq.eyebrow")}
        title={tt("faq.title")}
        items={dict.faq.roastery.items}
      />
    </div>
  );
}
