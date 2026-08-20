import Image from "next/image";
import { hours } from "@/lib/data";
import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";

export const metadata = {
  title: "Visit — Epic Coffee Roaster",
};

export default async function VisitPage({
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
      <div className="relative h-[520px]">
        <Image
          src="/assets/patio.jpg"
          alt="Café patio"
          fill
          priority
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(10,10,10,0.3), rgba(10,10,10,0.7))",
          }}
        />
        <div className="absolute bottom-14 left-14 text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            {tt("visit.hero.eyebrow")}
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            {tt("visit.hero.title")}
          </h1>
        </div>
      </div>

      {/* Address + map */}
      <div className="grid grid-cols-1 gap-12 px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {tt("visit.address.eyebrow")}
          </div>
          <h2 className="mt-3 mb-[26px] font-display text-[40px] leading-[1.15] font-normal">
            49 Ngô Thời Nhiệm,
            <br />
            Phường Võ Thị Sáu, Quận 3.
          </h2>
          <div className="border-t border-border">
            {hours.map((h) => (
              <div
                key={h.id}
                className="flex justify-between border-b border-border py-[14px] text-[16px]"
              >
                <span>{tt(`visit.hours.${h.id}`)}</span>
                <span className="font-mono text-body-muted">{h.time}</span>
              </div>
            ))}
          </div>
          <div className="mt-[30px] flex gap-7 font-mono text-[13px] text-body-muted">
            <span>@epiccoffeeroaster</span>
            <span>epiccoffee.com.vn</span>
          </div>
        </div>
        <div>
          <div className="flex h-[300px] items-center justify-center rounded-2xl border border-border-strong bg-alt font-mono text-[13px] text-muted">
            {tt("visit.map")}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Image
                src="/assets/lounge.jpg"
                alt="Lounge"
                fill
                className="object-cover"
              />
            </div>
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl">
              <Image
                src="/assets/bar-counter.jpg"
                alt="Bar counter"
                fill
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
