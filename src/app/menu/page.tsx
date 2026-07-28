import Image from "next/image";
import { pourovers, espresso } from "@/lib/data";

export const metadata = {
  title: "Café & Menu — Epic Coffee Roaster",
};

export default function MenuPage() {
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
              "linear-gradient(180deg, rgba(20,14,8,0.35), rgba(20,14,8,0.7))",
          }}
        />
        <div className="absolute bottom-14 left-14 text-kraft">
          <div className="mb-4 font-mono text-[13px] tracking-[0.2em] text-orange-light uppercase">
            Café · 49 Ngô Thời Nhiệm, Quận 3
          </div>
          <h1 className="font-display text-[76px] leading-[1.0] font-normal">
            On the board today
          </h1>
        </div>
      </div>

      {/* Menu lists */}
      <div className="grid grid-cols-1 gap-12 px-14 py-20 md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            Specialty pour-over
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            BREWED TO ORDER · PER CUP
          </div>
          {pourovers.map((m) => (
            <div
              key={m.name}
              className="flex justify-between gap-5 border-b border-border py-[15px]"
            >
              <span className="text-[16px]">
                {m.name}{" "}
                <span className="text-[14px] text-muted">· {m.notes}</span>
              </span>
              <span className="font-mono whitespace-nowrap text-orange">
                {m.price}
              </span>
            </div>
          ))}
        </div>
        <div>
          <h2 className="mb-2 font-display text-[34px] font-normal">
            Espresso &amp; signatures
          </h2>
          <div className="mb-5 font-mono text-[12px] tracking-[0.1em] text-orange-dark">
            HOUSE ROBUSTA + ARABICA BLEND
          </div>
          {espresso.map((m) => (
            <div
              key={m.name}
              className="flex justify-between gap-5 border-b border-border py-[15px]"
            >
              <span className="text-[16px]">
                {m.name}{" "}
                <span className="text-[14px] text-muted">· {m.notes}</span>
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
        <div className="relative aspect-square">
          <Image
            src="/assets/pourover.jpg"
            alt="Pour-over station"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-square">
          <Image
            src="/assets/drink.jpg"
            alt="Signature drink"
            fill
            className="object-cover"
          />
        </div>
        <div className="relative aspect-square">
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
