import Image from "next/image";
import { services } from "@/lib/data";
import { WholesaleForm } from "@/components/WholesaleForm";

export const metadata = {
  title: "Wholesale — Epic Coffee Roaster",
};

export default function WholesalePage() {
  return (
    <div>
      {/* Hero */}
      <div className="grid grid-cols-1 items-stretch md:grid-cols-2">
        <div className="flex flex-col justify-center px-14 py-24">
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            Wholesale · B2B · OEM
          </div>
          <h1 className="mt-[14px] mb-5 font-display text-[64px] leading-[1.02] font-normal">
            Coffee for cafés, offices &amp; brands.
          </h1>
          <p className="max-w-[480px] text-[17px] leading-[1.7] text-body">
            We roast, blend and pack for partners across Việt Nam — from
            single-café accounts to full private-label OEM programmes, with
            equipment and training to match.
          </p>
        </div>
        <div className="relative min-h-[480px]">
          <Image
            src="/assets/roaster-passion.jpg"
            alt="Roastery"
            fill
            className="object-cover"
            style={{ objectPosition: "center 80%" }}
          />
        </div>
      </div>

      {/* Services */}
      <div className="grid grid-cols-1 gap-7 px-14 py-20 sm:grid-cols-2 md:grid-cols-3">
        {services.map((s) => (
          <div key={s.no} className="bg-alt px-8 py-9">
            <div className="font-mono text-[12px] tracking-[0.12em] text-orange">
              {s.no}
            </div>
            <h3 className="mt-3 mb-[10px] font-display text-[30px] font-normal">
              {s.title}
            </h3>
            <p className="text-[15px] leading-[1.7] text-body-muted">
              {s.body}
            </p>
          </div>
        ))}
      </div>

      {/* Contact band */}
      <div className="grid grid-cols-1 items-center gap-12 bg-panel px-14 py-20 text-kraft md:grid-cols-2 md:gap-[72px]">
        <div>
          <h2 className="mb-4 font-display text-[46px] leading-[1.1] font-normal">
            Let&rsquo;s talk volume.
          </h2>
          <p className="text-[16px] leading-[1.8] text-panel-body">
            Tell us about your café or brand and we&rsquo;ll send a sample
            kit and pricing. Minimums start at 5kg / month.
          </p>
        </div>
        <WholesaleForm />
      </div>
    </div>
  );
}
