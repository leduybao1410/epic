import { describe, expect, it } from "vitest";
import {
  JOURNAL_LOCALES,
  JOURNAL_MASTER_LOCALE,
  journalLocaleSlug,
  journalStorefrontPath,
  splitJournalWordpressSlug,
} from "../journal-urls";

describe("journal URL contract", () => {
  it("keeps locale-invariant base-slug storefront URLs and WordPress locale suffixes", () => {
    expect(JOURNAL_MASTER_LOCALE).toBe("vi");
    expect(JOURNAL_LOCALES).toEqual(["vi", "en", "ru", "hi", "zh", "ko", "ja"]);
    const base = "bao-quan-hat-ca-phe";
    expect(journalLocaleSlug(base, "vi")).toBe(base);
    expect(journalLocaleSlug(base, "en")).toBe("bao-quan-hat-ca-phe-en");
    expect(journalLocaleSlug(base, "ja")).toBe("bao-quan-hat-ca-phe-ja");
    expect(journalStorefrontPath(base, "en")).toBe("/en/news/bao-quan-hat-ca-phe");
    expect(journalStorefrontPath(base, "vi")).toBe("/vi/news/bao-quan-hat-ca-phe");
    expect(journalStorefrontPath("existing-wordpress-suffix-en", "en")).toBe("/en/news/existing-wordpress-suffix-en");
  });

  it("recovers base slug and locale from WordPress siblings without touching plain slugs", () => {
    expect(splitJournalWordpressSlug("bao-quan-hat-ca-phe")).toEqual({ baseSlug: "bao-quan-hat-ca-phe", locale: "vi", hasLocaleSuffix: false });
    expect(splitJournalWordpressSlug("bao-quan-hat-ca-phe-en")).toEqual({ baseSlug: "bao-quan-hat-ca-phe", locale: "en", hasLocaleSuffix: true });
    expect(splitJournalWordpressSlug("bao-quan-hat-ca-phe-zh")).toEqual({ baseSlug: "bao-quan-hat-ca-phe", locale: "zh", hasLocaleSuffix: true });
    expect(splitJournalWordpressSlug("bao-quan-hat-ca-phe-vi")).toEqual({ baseSlug: "bao-quan-hat-ca-phe", locale: "vi", hasLocaleSuffix: true });
    expect(splitJournalWordpressSlug("en")).toEqual({ baseSlug: "en", locale: "vi", hasLocaleSuffix: false });
  });
});
