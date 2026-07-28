import Image from "next/image";
import Link from "next/link";
import { roastSteps } from "@/lib/data";

export const metadata = {
  title: "The Roastery — Epic Coffee Roaster",
};

export default function RoasteryPage() {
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
              "linear-gradient(180deg, rgba(27,23,16,0.55) 0%, rgba(27,23,16,0.15) 45%, rgba(27,23,16,0.85) 100%)",
          }}
        />
        <div className="absolute bottom-[60px] left-14 max-w-[640px] text-kraft">
          <div className="mb-[18px] font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            The roastery · Since 2014
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            Every bean roasted
            <br />
            to perfection.
          </h1>
        </div>
      </div>

      {/* Intro */}
      <div className="grid grid-cols-1 gap-12 px-14 py-[88px] md:grid-cols-2 md:gap-[72px]">
        <div>
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            A working drum roastery
          </div>
          <h2 className="mt-4 font-display text-[48px] leading-[1.1] font-normal">
            Green beans, drum roasters and a decade of profiles.
          </h2>
        </div>
        <div className="self-center text-[16px] leading-[1.8] text-body">
          <p className="mb-[18px]">
            Since 2014 we&rsquo;ve roasted in-house in Sài Gòn — dialling
            profiles cup by cup for our own bar and for partners across Việt
            Nam. Green beans arrive in sacks, get sorted, roasted on the
            drum, rested and packed to order.
          </p>
          <p>
            Beyond retail we offer B2B roasting, OEM packaging, café set-up
            and barista training.
          </p>
        </div>
      </div>

      {/* Process steps */}
      <div className="grid grid-cols-1 gap-6 px-14 pb-10 sm:grid-cols-2 md:grid-cols-4">
        {roastSteps.map((s) => (
          <div key={s.no} className="border-t-2 border-orange pt-5">
            <div className="font-display text-[56px] leading-[0.9] text-orange">
              {s.no}
            </div>
            <div className="mt-[10px] mb-2 font-display text-[26px]">
              {s.title}
            </div>
            <p className="text-[14px] leading-[1.6] text-body-muted">
              {s.body}
            </p>
          </div>
        ))}
      </div>

      {/* Gallery */}
      <div className="grid grid-cols-1 gap-4 px-14 py-14 sm:grid-cols-3">
        <div className="relative aspect-[3/4]">
          <Image
            src="/assets/roaster-passion.jpg"
            alt="Roasters and sacks"
            fill
            className="object-cover"
            style={{ objectPosition: "center 80%" }}
          />
        </div>
        <div className="relative aspect-[3/4]">
          <Image
            src="/assets/roaster-epic.jpg"
            alt="Roasting"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-[3/4]">
          <Image
            src="/assets/roaster-perfection.jpg"
            alt="Roaster detail"
            fill
            className="object-cover"
          />
        </div>
      </div>

      {/* Wholesale CTA band */}
      <div className="flex flex-wrap items-center justify-between gap-10 bg-panel px-14 py-20 text-kraft">
        <div className="max-w-[620px]">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-light uppercase">
            For partners
          </div>
          <h2 className="mt-[14px] font-display text-[44px] leading-[1.1] font-normal">
            Wholesale, OEM &amp; café set-up.
          </h2>
        </div>
        <Link
          href="/wholesale"
          className="bg-orange px-[34px] py-4 text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
        >
          Work with us →
        </Link>
      </div>
    </div>
  );
}
