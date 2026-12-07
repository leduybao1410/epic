import { describe, expect, it } from "vitest";
import type { Bean } from "../data";
import {
  htmlToParagraphs,
  localizeBilingualNotes,
  localizeBilingualTag,
  localizedProductCopy,
} from "../product-copy";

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

  it("cleans bilingual WooCommerce tag labels per locale", () => {
    const raw =
      "Berries, Single Origin (Nguyên Chất), Washed (Sơ chế ướt), Vietnam (Việt Nam), Honey, Honey (Sơ chế mật ong), Cocoa (70%)";

    expect(localizeBilingualTag("Single Origin (Nguyên Chất)", "en")).toBe("Single Origin");
    expect(localizeBilingualTag("Single Origin (Nguyên Chất)", "vi")).toBe("Nguyên Chất");
    expect(localizeBilingualTag("Cocoa (70%)", "en")).toBe("Cocoa (70%)");

    expect(localizeBilingualNotes(raw, "en")).toBe("Berries, Single Origin, Washed, Vietnam, Honey, Cocoa (70%)");
    expect(localizeBilingualNotes(raw, "ru")).toBe("Berries, Single Origin, Washed, Vietnam, Honey, Cocoa (70%)");
    expect(localizeBilingualNotes(raw, "vi")).toBe(
      "Berries, Nguyên Chất, Sơ chế ướt, Việt Nam, Honey, Sơ chế mật ong, Cocoa (70%)",
    );
  });

  it("strips raw and double-escaped HTML tags and decodes entities in product copy", () => {
    expect(
      htmlToParagraphs("<p>Clean, bright and layered &#8211; washed Arabica.</p><p>Second &amp; final.</p>"),
    ).toEqual(["Clean, bright and layered – washed Arabica.", "Second & final."]);

    expect(
      htmlToParagraphs("&lt;p&gt;Clean, bright &amp;#8211; washed Arabica.&lt;/p&gt;"),
    ).toEqual(["Clean, bright – washed Arabica."]);

    expect(htmlToParagraphs("Elevation > 1,000m & < 1,500m")).toEqual(["Elevation > 1,000m & < 1,500m"]);

    const bean = {
      slug: "arabica",
      name: "Arabica",
      notes: "Single Origin (Nguyên Chất), Washed (Sơ chế ướt)",
      excerpt: [],
      description: [],
      productTranslations: {
        en: {
          excerpt: "<p>Clean, bright and layered &#8211; the signature of washed Arabica.</p>",
          description: "&lt;p&gt;Grown in Lâm Đồng.&lt;/p&gt;",
        },
      },
    } as unknown as Bean;

    const copy = localizedProductCopy(bean, {}, undefined, "en");
    expect(copy.notes).toBe("Single Origin, Washed");
    expect(copy.excerpt).toEqual(["Clean, bright and layered – the signature of washed Arabica."]);
    expect(copy.description).toEqual(["Grown in Lâm Đồng."]);
  });
});
