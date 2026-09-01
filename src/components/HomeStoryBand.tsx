import Image from "next/image";
import Link from "next/link";

export type StoryBandImage = {
  src: string;
  alt: string;
};

export type StoryBandCta = {
  href: string;
  label: string;
};

/**
 * Homepage "story band" — the shared layout behind the three destination
 * sections on the homepage (roastery, farm, café). Each one is a single
 * lead photograph plus a row of supporting thumbnails on one side, and
 * eyebrow / heading / body / fact points / call-to-action buttons on the
 * other.
 *
 * The point of these bands is to give a first-time visitor a reason AND a
 * door: every band ends in at least one CTA into the page that tells the
 * rest of that story (/roastery, /coffee, /visit, /menu), rather than
 * leaving the homepage as a dead end.
 *
 * Rendered on the server — no client JS — so the photography is part of the
 * initial HTML and Next can size/optimize each <Image> from the `sizes`
 * hints below. `priority` is deliberately never set here: all three bands
 * sit well below the fold, under the hero, and marking them priority would
 * compete with the hero's own LCP fetch (see PAGESPEED_PLAN.md).
 */
export function HomeStoryBand({
  eyebrow,
  title,
  body,
  points,
  lead,
  thumbs = [],
  primaryCta,
  secondaryCta,
  tone = "light",
  mediaSide = "left",
}: {
  eyebrow: string;
  title: string;
  body: string;
  points?: string[];
  lead: StoryBandImage;
  thumbs?: StoryBandImage[];
  primaryCta: StoryBandCta;
  secondaryCta?: StoryBandCta;
  tone?: "light" | "dark";
  mediaSide?: "left" | "right";
}) {
  const dark = tone === "dark";

  return (
    <section className={dark ? "bg-panel text-kraft" : "bg-alt/60"}>
      <div className="grid grid-cols-1 items-center gap-10 px-14 py-[88px] lg:grid-cols-2 lg:gap-[72px]">
        {/* Media column. On mobile it always stacks first (the photos are
            the point of the section); the left/right swap only kicks in at
            lg, which is why the order class is lg-scoped. */}
        <div className={mediaSide === "right" ? "lg:order-2" : undefined}>
          <div className="relative aspect-[16/10] overflow-hidden rounded-2xl">
            <Image
              src={lead.src}
              alt={lead.alt}
              fill
              sizes="(min-width: 1024px) 45vw, 92vw"
              className="object-cover"
            />
          </div>
          {thumbs.length > 0 && (
            <div className="mt-4 grid grid-cols-3 gap-4">
              {thumbs.map((img) => (
                <div
                  key={img.src}
                  className="relative aspect-[3/4] overflow-hidden rounded-xl"
                >
                  <Image
                    src={img.src}
                    alt={img.alt}
                    fill
                    sizes="(min-width: 1024px) 15vw, 30vw"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Text column */}
        <div className={mediaSide === "right" ? "lg:order-1" : undefined}>
          <div
            className={`font-mono text-[13px] tracking-[0.16em] uppercase ${
              dark ? "text-orange-light" : "text-orange-dark"
            }`}
          >
            {eyebrow}
          </div>
          <h2 className="mt-4 font-display text-[42px] leading-[1.1] font-normal md:text-[48px]">
            {title}
          </h2>
          <p
            className={`mt-5 max-w-[520px] text-[16px] leading-[1.8] ${
              dark ? "text-panel-body" : "text-body"
            }`}
          >
            {body}
          </p>

          {points && points.length > 0 && (
            <ul
              className={`mt-7 flex flex-col gap-3 border-t pt-6 ${
                dark ? "border-panel-border" : "border-border"
              }`}
            >
              {points.map((point) => (
                <li
                  key={point}
                  className={`flex items-start gap-3 text-[15px] leading-[1.5] ${
                    dark ? "text-panel-body" : "text-body"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-[7px] h-[6px] w-[6px] shrink-0 rounded-full ${
                      dark ? "bg-orange-light" : "bg-orange"
                    }`}
                  />
                  {point}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-9 flex flex-wrap gap-[14px]">
            <Link
              href={primaryCta.href}
              className="rounded-full bg-orange px-[30px] py-[15px] text-[14px] tracking-[0.06em] text-white uppercase transition-opacity hover:opacity-90"
            >
              {primaryCta.label}
            </Link>
            {secondaryCta && (
              <Link
                href={secondaryCta.href}
                className={`rounded-full border-[1.5px] px-[30px] py-[15px] text-[14px] tracking-[0.06em] uppercase transition-colors ${
                  dark
                    ? "border-kraft text-kraft hover:bg-kraft hover:text-ink"
                    : "border-ink text-ink hover:bg-ink hover:text-kraft"
                }`}
              >
                {secondaryCta.label}
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
