import { describe, expect, it } from "vitest";
import {
  capChatFaqs,
  catalogFromBundle,
  chatItemsFromBundle,
  faqGroupItems,
  faqGroupUrl,
  mergeChatFaqs,
  orderChatFaqs,
  parseFaqBundle,
  rankChatFaqs,
  type FaqBundle,
} from "../support-faq-context";

const bundle: FaqBundle = {
  version: "abc123",
  lang: "vi",
  generated_at: "2026-11-02T00:00:00Z",
  groups: [{ id: "home", count: 1 }],
  items: [
    { id: 1, group: "home", question: "Quán mở cửa lúc mấy giờ?", answer: "8:00–17:00.", site: true, bot: true },
    { id: 2, group: "home", question: "Có bán sỉ không?", answer: "Có, từ 5kg.", site: true, bot: false },
    { id: 3, group: "wholesale", question: "Giá sỉ thế nào?", answer: "Báo giá theo đơn.", site: true, bot: true },
  ],
  item_count: 3,
  bytes: 400,
  truncated: false,
};

const staticCatalog = {
  count: 4,
  groups: [
    { id: "home", items: [{ question: "Static home?", answer: "Static home answer." }] },
    { id: "coffee", items: [{ question: "Static coffee?", answer: "Static coffee answer." }] },
    { id: "visit", items: [] },
    { id: "contact", items: [{ question: "Static contact?", answer: "Static contact answer." }] },
    { id: "roastery", items: [] },
    { id: "wholesale", items: [] },
  ],
};

describe("FAQ bundle projection", () => {
  it("accepts a well-formed bundle and rejects malformed payloads", () => {
    expect(parseFaqBundle(bundle)?.version).toBe("abc123");
    expect(parseFaqBundle({ ...bundle, items: [{ id: 1, group: "home", question: "", answer: "x" }] })).toBeNull();
    expect(parseFaqBundle({ version: "", items: [] })).toBeNull();
    expect(parseFaqBundle(null)).toBeNull();
  });

  it("falls back per group so an un-migrated page keeps its static FAQ", () => {
    const catalog = catalogFromBundle(bundle, staticCatalog);
    expect(faqGroupItems(catalog, "home")).toEqual([
      { question: "Quán mở cửa lúc mấy giờ?", answer: "8:00–17:00." },
      { question: "Có bán sỉ không?", answer: "Có, từ 5kg." },
    ]);
    expect(faqGroupItems(catalog, "contact")).toEqual(staticCatalog.groups[3].items);
    expect(faqGroupItems(catalog, "coffee")).toEqual(staticCatalog.groups[1].items);
  });

  it("drops FAQs marked site-hidden and FAQs marked bot-hidden from each consumer", () => {
    const hiddenFromSite = { ...bundle, items: bundle.items.map((item) => (item.id === 2 ? { ...item, site: false } : item)) };
    const catalog = catalogFromBundle(hiddenFromSite, staticCatalog);
    expect(faqGroupItems(catalog, "home")).toHaveLength(1);
    expect(chatItemsFromBundle(bundle, "vi").map((item) => item.question)).not.toContain("Có bán sỉ không?");
  });

  it("builds public URLs per group and keeps the general group on the contact page", () => {
    expect(faqGroupUrl("home", "vi")).toBe("/vi");
    expect(faqGroupUrl("wholesale", "en")).toBe("/en/wholesale");
    expect(faqGroupUrl("general", "ja")).toBe("/ja/contact");
  });

  it("keeps static FAQs for groups that are still missing from the bundle", () => {
    const bundled = chatItemsFromBundle(bundle, "vi");
    const fallback = [
      { question: "Static contact?", answer: "Static contact answer.", group: "contact", url: "/vi/contact" },
      { question: "Static home?", answer: "Static home answer.", group: "home", url: "/vi" },
    ];
    const merged = mergeChatFaqs(bundled, fallback);
    expect(merged.map((item) => item.group)).toContain("contact");
    expect(merged.filter((item) => item.group === "home")).toHaveLength(1);
    expect(merged).toHaveLength(3);
  });

  it("bounds the chat payload by bytes while keeping the ranked head", () => {
    const items = Array.from({ length: 30 }, (_, index) => ({
      question: `Question ${index} ${"x".repeat(200)}`,
      answer: "answer ".repeat(40),
      group: "home",
      url: "/vi",
    }));
    const capped = capChatFaqs(items, 4000);
    expect(capped.length).toBeGreaterThan(0);
    expect(capped.length).toBeLessThan(items.length);
    expect(capped[0]).toEqual(items[0]);
    expect(new TextEncoder().encode(JSON.stringify(capped)).length).toBeLessThanOrEqual(4200);
  });

  it("ranks keyword matches first and keeps the rest of the bundle for paraphrases", () => {
    const items = chatItemsFromBundle(bundle, "vi");
    expect(rankChatFaqs(items, "mở cửa")).toHaveLength(1);
    expect(rankChatFaqs(items, "một câu rất khác")).toHaveLength(0);
    const ordered = orderChatFaqs(items, "mở cửa");
    expect(ordered[0].question).toContain("mở cửa");
    expect(ordered).toHaveLength(2);
    expect(orderChatFaqs(items, "mở cửa", 1)).toHaveLength(1);
  });
});
