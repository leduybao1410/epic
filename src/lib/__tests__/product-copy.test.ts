import { describe, expect, it } from "vitest";
import type { Bean } from "../data";
import { localizedProductCopy } from "../product-copy";

describe("localizedProductCopy", () => {
  it("prefers WooCommerce translations over locale-file copy", () => {
    const bean = {
      slug: "cozy-blend",
      name: "Cozy Blend",
      notes: "Woo notes",
      excerpt: ["Woo excerpt"],
      description: ["Woo description"],
      productTranslations: {
        en: {
          name: "Cozy Blend from WordPress",
          notes: "WordPress notes",
          excerpt: "WordPress excerpt\n\nSecond paragraph",
          description: "WordPress description",
        },
      },
    } as Bean;

    const result = localizedProductCopy(
      bean,
      { products: { "cozy-blend": { name: "Locale file name", notes: "Locale notes" } } },
      undefined,
      "en",
    );

    expect(result).toEqual({
      name: "Cozy Blend from WordPress",
      notes: "WordPress notes",
      excerpt: ["WordPress excerpt", "Second paragraph"],
      description: ["WordPress description"],
    });
  });

  it("falls back to the requested locale dictionary when WordPress copy is missing", () => {
    const bean = {
      slug: "cozy-blend",
      name: "Cozy Blend",
      notes: "Woo notes",
      excerpt: ["Woo excerpt"],
      description: ["Woo description"],
      productTranslations: { vi: { name: "Bản Việt" } },
    } as Bean;

    const result = localizedProductCopy(
      bean,
      { products: { "cozy-blend": { name: "English locale copy", notes: "English notes" } } },
      undefined,
      "en",
    );

    expect(result.name).toBe("English locale copy");
    expect(result.notes).toBe("English notes");
    expect(result.excerpt).toEqual(["Woo excerpt"]);
    expect(result.description).toEqual(["Woo description"]);
  });

  it("selects the matching WordPress translation for each supported storefront locale", () => {
    const locales = ["vi", "en", "ru", "hi", "zh", "ko", "ja"] as const;
    const bean = {
      slug: "cozy-blend",
      name: "Cozy Blend",
      notes: "Woo notes",
      excerpt: ["Woo excerpt"],
      description: ["Woo description"],
      productTranslations: Object.fromEntries(locales.map((locale) => [locale, { name: `Name ${locale}` }])),
    } as Bean;

    for (const locale of locales) {
      expect(localizedProductCopy(bean, {}, undefined, locale).name).toBe(`Name ${locale}`);
    }
  });
});
