import type { Metadata } from "next";
import Image from "next/image";
import { pourovers, espresso } from "@/lib/data";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";
import { buildAlternates, buildOpenGraph, buildTwitter } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const title = t(dict, "meta.menu.title");
  const description = t(dict, "meta.menu.description");

  return {
    title,
    description,
    alternates: buildAlternates("/menu", lang),
    openGraph: buildOpenGraph({ title, description, pathname: "/menu", lang, image: "/assets/drink.jpg" }),
    twitter: buildTwitter({ title, description, image: "/assets/drink.jpg" }),
  };
}

export default async function MenuPage({
  params,
}: {
  params: Promise<{ lang: Locale }>;
}) {
  const { lang } = await params;
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <div>
      {/* Hero */}
      <div className="relative h-[500px]">
        <Image
          src="/assets/interior-overhead.jpg"
          alt="Café overhead"
          fill
          priority
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.35), rgba(10,10,10,0.7))",
          }}
        />
        <div className="absolute bottom-14 left-14 text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("menu.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            {tt("menu.hero.title")}
          </h1>
        </div>
      </div>

      {/* Menu lists */}
      <div className="grid grid-cols-1 gap-12 px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            {tt("menu.pourover.title")}
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            {tt("menu.pourover.label")}
          </div>
          {pourovers.map((m) => (
            <div
              key={m.id}
              className="flex justify-between gap-5 border-b border-border py-[15px]"
            >
              <span className="text-[16px]">
                {m.name}{" "}
                <span className="text-[14px] text-muted">
                  · {tt(`pourovers.${m.id}.notes`, m.notes)}
                </span>
              </span>
              <span className="font-mono whitespace-nowrap text-orange">
                {m.price}
              </span>
            </div>
          ))}
        </div>
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            {tt("menu.espresso.title")}
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            {tt("menu.espresso.label")}
          </div>
          {espresso.map((m) => (
            <div
              key={m.id}
              className="flex justify-between gap-5 border-b border-border py-[15px]"
            >
              <span className="text-[16px]">
                {m.name}{" "}
                <span className="text-[14px] text-muted">
                  · {tt(`espressoMenu.${m.id}.notes`, m.notes)}
                </span>
              </span>
              <span className="font-mono whitespace-nowrap text-orange">
                {m.price}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Gallery */}
      <div className="grid grid-cols-1 gap-4 px-14 pb-24 sm:grid-cols-3">
        <div className="relative aspect-square overflow-hidden rounded-2xl">
          <Image
            src="/assets/pourover.jpg"
            alt="Pour-over station"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-square overflow-hidden rounded-2xl">
          <Image
            src="/assets/drink.jpg"
            alt="Signature drink"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-square overflow-hidden rounded-2xl">
          <Image
            src="/assets/espresso-machine.jpg"
            alt="Espresso machine"
            fill
            className="object-cover"
          />
        </div>
      </div>
    </div>
  );
}
