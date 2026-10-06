import { isProductCopySubtitle, organizeProductDescription } from "@/lib/product-description";

type ProductDescriptionLabels = {
  introduction: string;
  details: string;
  story: string;
  roastery: string;
  unboxing: string;
  jumpLabel: string;
};

export function ProductDescription({
  paragraphs,
  labels,
}: {
  paragraphs: string[];
  labels: ProductDescriptionLabels;
}) {
  const content = organizeProductDescription(paragraphs);
  if (content.intro.length === 0 && content.sections.length === 0) return null;

  const title: Record<(typeof content.sections)[number]["id"], string> = {
    details: labels.details,
    story: labels.story,
    roastery: labels.roastery,
    unboxing: labels.unboxing,
  };
  const renderParagraphs = (paragraphs: string[], keyPrefix: string) => paragraphs.map((paragraph, index) =>
    isProductCopySubtitle(paragraph)
      ? <h3 key={`${keyPrefix}-${index}`} className="font-display text-[20px] font-normal text-ink">{paragraph}</h3>
      : <p key={`${keyPrefix}-${index}`}>{paragraph}</p>,
  );

  return (
    <section id="product-description" aria-labelledby="product-description-title" className="scroll-mt-24">
      <h2 id="product-description-title" className="font-display text-[30px] font-normal text-ink">
        {labels.introduction}
      </h2>
      {content.sections.length > 0 && (
        <nav aria-label={labels.jumpLabel} className="mt-5 flex flex-wrap gap-2">
          {content.sections.map((section) => (
            <a
              key={section.id}
              href={`#product-${section.id}`}
              className="inline-flex min-h-11 items-center rounded-full border border-border-strong px-4 text-[13px] text-body transition-colors hover:border-ink hover:text-ink focus-visible:outline-2 focus-visible:outline-orange"
            >
              {title[section.id]}
            </a>
          ))}
        </nav>
      )}
      {content.intro.length > 0 && (
        <div className="mt-5 max-w-[68ch] space-y-5 text-[16px] leading-[1.8] text-body md:text-[17px]">
          {renderParagraphs(content.intro, "intro")}
        </div>
      )}
      <div className="mt-8 max-w-[68ch] divide-y divide-border">
        {content.sections.map((section) => {
          const heading = title[section.id];
          return section.collapsible ? (
            <details key={section.id} id={`product-${section.id}`} className="group scroll-mt-24 py-5">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-display text-[21px] text-ink marker:hidden [&::-webkit-details-marker]:hidden">
                {heading}
                <span aria-hidden="true" className="font-sans text-[22px] text-orange transition-transform group-open:rotate-45">+</span>
              </summary>
              <div className="space-y-4 pt-4 text-[16px] leading-[1.8] text-body md:text-[17px]">
                {renderParagraphs(section.paragraphs, section.id)}
              </div>
            </details>
          ) : (
            <section key={section.id} id={`product-${section.id}`} className="scroll-mt-24 py-6">
              <h3 className="mb-3 font-display text-[22px] font-normal text-ink">{heading}</h3>
              <div className="space-y-4 text-[16px] leading-[1.8] text-body md:text-[17px]">
                {renderParagraphs(section.paragraphs, section.id)}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}
