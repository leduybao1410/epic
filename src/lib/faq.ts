import type { Bean } from "@/lib/data";
import type { Locale } from "@/i18n/types";
import { getTranslations, t } from "@/i18n/locales";
import { localizedProductCopy } from "@/lib/product-copy";
import type { FaqItem } from "@/lib/seo";

/** Replaces `{token}` placeholders in a localized template with values. */
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => vars[key] ?? "");
}

/**
 * Builds the per-product FAQ straight from the live WooCommerce-sourced
 * `bean`, using localized question/answer templates from the locale files.
 * Because the answers are composed from the same fields shown on the page
 * (tasting notes, origin, process, stock), the FAQPage JSON-LD can never
 * describe a different product than the visible page — the mismatch Google's
 * structured-data guidelines flag.
 *
 * The locale copy carries the sentence structure; this function only decides
 * which facts exist. A bean with no process attribute (most blends) gets the
 * "what kind of coffee" question instead of the process one, so no answer is
 * ever rendered with an empty placeholder.
 */
export function buildProductFaq(bean: Bean, lang: Locale): FaqItem[] {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);

  const copy = localizedProductCopy(bean, dict, tt, lang);
  const vars = {
    name: copy.name,
    notes: copy.notes || tt("productDetail.faq.noNotes", "a balanced, in-house roasted cup"),
    origin: bean.origin,
    tag: tt(`coffee.filters.${bean.tag}`, bean.tag),
  };

  const items: FaqItem[] = [
    {
      question: fill(tt("productDetail.faq.tasteQ", "What does {name} taste like?"), vars),
      answer: fill(
        tt("productDetail.faq.tasteA", "{name} has tasting notes of {notes}."),
        vars,
      ),
    },
    {
      question: fill(tt("productDetail.faq.originQ", "Where is {name} grown?"), vars),
      answer: fill(tt("productDetail.faq.originA", "{name} comes from {origin}."), vars),
    },
  ];

  const process = bean.process.join(", ");
  if (process) {
    items.push({
      question: fill(tt("productDetail.faq.processQ", "How is {name} processed?"), vars),
      answer: fill(
        tt("productDetail.faq.processA", "{name} is processed using the {process} method."),
        { ...vars, process },
      ),
    });
  } else {
    items.push({
      question: fill(tt("productDetail.faq.typeQ", "What kind of coffee is {name}?"), vars),
      answer: fill(
        tt("productDetail.faq.typeA", "{name} is one of our {tag} coffees, roasted in-house in Sài Gòn."),
        vars,
      ),
    });
  }

  items.push({
    question: fill(tt("productDetail.faq.stockQ", "Is {name} in stock?"), vars),
    answer: bean.inStock
      ? fill(
          tt(
            "productDetail.faq.stockA",
            "Yes — {name} is in stock and roasted to order, then shipped across Việt Nam.",
          ),
          vars,
        )
      : fill(
          tt(
            "productDetail.faq.outOfStockA",
            "{name} is currently out of stock. Contact us and we'll let you know when it returns.",
          ),
          vars,
        ),
  });

  return items;
}
