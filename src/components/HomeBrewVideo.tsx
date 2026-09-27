"use client";

import { useState } from "react";
import Image from "next/image";
import { useI18n } from "@/i18n/use-locale";

/**
 * Homepage YouTube embed — a short (16:9) clip from the roastery's own
 * channel, shown in its own section rather than tucked inside another one
 * so it reads as "watch us brew" rather than "ad next to product X".
 *
 * Click-to-play facade: the real YouTube iframe (and its ~800KB+ of player
 * JS) is only mounted after the visitor clicks the poster. Rendering the
 * iframe eagerly put that whole third-party bundle on the critical path and
 * competed with the hero's LCP under mobile throttling (see
 * PAGESPEED_PLAN.md). The poster is the video's own thumbnail, served
 * through next/image.
 *
 * Video ID is hardcoded — swap `VIDEO_ID` for a different clip at any
 * time, no other change needed.
 */
const VIDEO_ID = "rFaTyadO3AI";

export function HomeBrewVideo() {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const title = t("home.brewVideo.title", "How we brew — Epic Coffee Roaster");

  return (
    <div className="cv-auto grid grid-cols-1 items-center gap-12 border-t border-border px-5 md:px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
      <div className="order-2 flex justify-center md:order-1 md:justify-start">
        <div
          className="relative w-full max-w-[560px] overflow-hidden rounded-2xl bg-alt shadow-lg"
          style={{ aspectRatio: "16 / 9" }}
        >
          {playing ? (
            <iframe
              src={`https://www.youtube.com/embed/${VIDEO_ID}?rel=0&modestbranding=1&autoplay=1`}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="absolute inset-0 h-full w-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              aria-label={title}
              className="group absolute inset-0 h-full w-full cursor-pointer"
            >
              <Image
                src={`https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`}
                alt=""
                fill
                sizes="(min-width: 768px) 560px, 92vw"
                className="object-cover"
              />
              <span className="absolute inset-0 bg-ink/30 transition-colors group-hover:bg-ink/15" />
              <span className="absolute top-1/2 left-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-kraft/95 shadow-lg transition-transform group-hover:scale-105">
                <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden>
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </button>
          )}
        </div>
      </div>
      <div className="order-1 md:order-2">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {t("home.brewVideo.eyebrow", "Watch · From the roastery")}
        </div>
        <h2 className="mt-4 mb-5 font-display text-[44px] leading-[1.1] font-normal">{title}</h2>
        <p className="max-w-[460px] text-[16px] leading-[1.8] text-body">
          {t(
            "home.brewVideo.body",
            "A quick look at the bar — same pour over, phin, and cold brew you can order at the café or shop right here.",
          )}
        </p>
      </div>
    </div>
  );
}
