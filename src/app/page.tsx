import Image from "next/image";
import Link from "next/link";
import { featuredBeans } from "@/lib/data";

export default function HomePage() {
  return (
    <div>
      {/* Hero */}
      <div className="relative h-[660px]">
        <Image
          src="/assets/hero-latte.jpg"
          alt="Barista pouring latte art"
          fill
          priority
          className="object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(90deg, rgba(20,14,8,0.62) 0%, rgba(20,14,8,0.15) 55%, transparent 100%)",
          }}
        />
        <div className="absolute bottom-16 left-14 max-w-[640px] text-kraft">
          <div className="mb-5 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            From Cầu Đất to your cup · Since 2014
          </div>
          <h1 className="font-display text-[92px] leading-[0.98] tracking-[-0.01em] font-normal">
            Doing better,
            <br />
            <span className="italic">each day.</span>
          </h1>
          <p className="my-[26px] max-w-[460px] text-[17px] leading-[1.6] text-[#ece3d3]">
            A single specialty roastery, a robusta farm in Đà Lạt, and a
            neighbourhood café on Ngô Thời Nhiệm — all three, real.
          </p>
          <div className="flex gap-[14px]">
            <Link
              href="/coffee"
              className="bg-orange px-[30px] py-[15px] text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
            >
              Explore our coffee
            </Link>
            <Link
              href="/visit"
              className="border-[1.5px] border-kraft px-[30px] py-[15px] text-[14px] tracking-[0.06em] text-kraft uppercase transition-colors hover:bg-kraft hover:text-ink"
            >
              Visit the café
            </Link>
          </div>
        </div>
      </div>

      {/* Intro */}
      <div className="grid grid-cols-1 gap-12 px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            Farm · Roastery · Cup
          </div>
          <h2 className="mt-4 font-display text-[52px] leading-[1.08] font-normal">
            One story, told honestly from cherry to cup.
          </h2>
        </div>
        <div className="self-center text-[16px] leading-[1.8] text-body">
          <p className="mb-[18px]">
            Epic grows robusta on red basalt soil at Cầu Đất, roasts it in a
            working Sài Gòn roastery running since 2014, and brews it to
            order at the bar. We source single origins from a real,
            catalogued network — no &ldquo;direct trade&rdquo; theatre.
          </p>
          <p className="font-display text-[24px] text-ink italic">
            &ldquo;Nine single-origin lots, eleven retail labels, five
            pour-overs on the board.&rdquo;
          </p>
        </div>
      </div>

      {/* Featured beans */}
      <div className="px-14 pb-[90px]">
        <div className="mb-9 flex items-baseline justify-between border-t border-border pt-[30px]">
          <h2 className="font-display text-[40px] font-normal">
            Featured beans
          </h2>
          <Link
            href="/coffee"
            className="text-[14px] tracking-[0.06em] text-orange-dark uppercase hover:text-ink"
          >
            View all 11 labels →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 md:grid-cols-3">
          {featuredBeans.map((b) => (
            <Link key={b.slug} href="/coffee" className="group">
              <div
                className="flex aspect-[4/5] items-center justify-center font-mono text-[12px] text-[#a89a7f]"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(38deg, #e6dcc7 0 12px, #efe7d6 12px 24px)",
                }}
              >
                [ bag — {b.name} ]
              </div>
              <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
                {b.origin}
              </div>
              <div className="mt-1 mb-0.5 font-display text-[27px] group-hover:text-orange">
                {b.name}
              </div>
              <div className="text-[14px] text-body-muted">{b.notes}</div>
            </Link>
          ))}
        </div>
      </div>

      {/* Café strip */}
      <div className="grid grid-cols-1 items-stretch md:grid-cols-[1.1fr_0.9fr]">
        <div className="relative min-h-[360px]">
          <Image
            src="/assets/interior-tables.jpg"
            alt="Café interior"
            fill
            className="object-cover"
          />
        </div>
        <div className="flex flex-col justify-center bg-panel px-14 py-20 text-kraft">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-light uppercase">
            The café · Quận 3
          </div>
          <h2 className="my-4 font-display text-[48px] leading-[1.1] font-normal">
            Concrete, wood &amp; sage tile on Ngô Thời Nhiệm.
          </h2>
          <p className="mb-7 text-[16px] leading-[1.75] text-panel-body">
            Pour-over at the bar, a quiet lounge upstairs, a leafy patio.
            Open 7:00–22:30, every day.
          </p>
          <Link
            href="/visit"
            className="self-start border-[1.5px] border-kraft px-7 py-[14px] text-[14px] tracking-[0.06em] uppercase transition-colors hover:bg-kraft hover:text-ink"
          >
            Get directions
          </Link>
        </div>
      </div>
    </div>
  );
}
