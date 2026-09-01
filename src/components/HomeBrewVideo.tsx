import { getTranslations, t } from "@/i18n/locales";
import type { Locale } from "@/i18n/types";

/**
 * Homepage YouTube Shorts embed — a short, vertical (9:16) clip from the
 * roastery's own channel, shown in its own section rather than tucked
 * inside another one so it reads as "watch us brew" rather than "ad
 * next to product X". Server component (no client state needed): the
 * embed itself is a plain iframe, YouTube's standard no-API embed.
 *
 * Video ID is hardcoded — swap `VIDEO_ID` for a different Short at any
 * time, no other change needed.
 */
const VIDEO_ID = "LOTjs4dJfbk";

export function HomeBrewVideo({ lang }: { lang: Locale }) {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  return (
    <div className="grid grid-cols-1 items-center gap-12 border-t border-border px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
      <div className="order-2 flex justify-center md:order-1 md:justify-start">
        <div
          className="relative w-full max-w-[320px] overflow-hidden rounded-2xl bg-alt shadow-lg"
          style={{ aspectRatio: "9 / 16" }}
        >
          <iframe
            src={`https://www.youtube.com/embed/${VIDEO_ID}?rel=0&modestbranding=1`}
            title={tt("home.brewVideo.title", "How we brew — Epic Coffee Roaster")}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
      </div>
      <div className="order-1 md:order-2">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {tt("home.brewVideo.eyebrow", "Watch · From the roastery")}
        </div>
        <h2 className="mt-4 mb-5 font-display text-[44px] leading-[1.1] font-normal">
          {tt("home.brewVideo.title", "How we brew — Epic Coffee Roaster")}
        </h2>
        <p className="max-w-[460px] text-[16px] leading-[1.8] text-body">
          {tt(
            "home.brewVideo.body",
            "A quick look at the bar — same pour over, phin, and cold brew you can order at the café or shop right here.",
          )}
        </p>
      </div>
    </div>
  );
}
