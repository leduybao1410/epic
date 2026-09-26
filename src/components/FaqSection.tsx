import { buildFaqJsonLd, toJsonLdScript, type FaqItem } from "@/lib/seo";

/**
 * Visible, answer-first Q&A block plus the matching FAQPage structured data.
 *
 * Every item from `items` is rendered on the page AND emitted as JSON-LD from
 * the same array — Google's structured-data policy requires the marked-up
 * content to be visible, and generative engines select these self-contained
 * 40–60 word answers as citable passages. No client JS: the answers are in
 * the server-rendered HTML and the DOM for AI crawlers to read directly.
 */
export function FaqSection({
  eyebrow,
  title,
  items,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  items: FaqItem[];
  className?: string;
}) {
  if (items.length === 0) return null;

  return (
    <section className={`border-t border-border px-5 md:px-14 py-16 ${className}`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: toJsonLdScript(buildFaqJsonLd(items)) }}
      />
      <div className="max-w-[860px]">
        {eyebrow && (
          <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {eyebrow}
          </div>
        )}
        <h2 className="mt-3 mb-8 font-display text-[40px] leading-[1.1] font-normal">{title}</h2>
        <div className="border-t border-border">
          {items.map((item, i) => (
            <div key={i} className="border-b border-border py-6">
              <h3 className="font-display text-[22px] leading-[1.3] font-normal">
                {item.question}
              </h3>
              <p className="mt-3 text-[16px] leading-[1.8] text-body">{item.answer}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
