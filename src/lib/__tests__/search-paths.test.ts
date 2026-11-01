import { describe, expect, it } from "vitest";
import { siteSearchPath, type SiteSearchPathType } from "@/lib/search-paths";

describe("siteSearchPath", () => {
  it("prefixes product and article paths with the requested locale", () => {
    expect(siteSearchPath("coffee", "coffee:robusta-natural", { slug: "robusta-natural" }, "vi")).toBe(
      "/vi/coffee/robusta-natural",
    );
    expect(siteSearchPath("news", "news:phin-guide", { slug: "phin-guide" }, "ja")).toBe(
      "/ja/news/phin-guide",
    );
  });

  it("does not double-prefix a path that already carries a locale", () => {
    expect(siteSearchPath("coffee", "coffee:ethiopia", { slug: "ethiopia" }, "en")).toBe(
      "/en/coffee/ethiopia",
    );
  });

  it("points anchor content at the page that actually renders it", () => {
    expect(siteSearchPath("faq", "faq:shipping:2", { group: "shipping" }, "vi")).toBe("/vi#faq-shipping");
    expect(siteSearchPath("service", "service:oem", { serviceId: "oem" }, "vi")).toBe(
      "/vi/wholesale#oem",
    );
    expect(siteSearchPath("menu", "menu:espresso-bar", {}, "vi")).toBe("/vi/shop#espresso-bar");
    expect(siteSearchPath("store", "store:info", {}, "en")).toBe("/en/visit");
  });

  it("still resolves the page when an anchor id is missing", () => {
    expect(siteSearchPath("faq", "faq:x:0", {}, "en")).toBe("/en");
    expect(siteSearchPath("menu", "menu:", {}, "en")).toBe("/en/shop");
    expect(siteSearchPath("service", "service:x", {}, "en")).toBe("/en/wholesale");
  });

  it("returns null for a missing slug or an unknown type", () => {
    expect(siteSearchPath("coffee", "coffee:x", {}, "en")).toBeNull();
    expect(siteSearchPath("news", "news:x", { slug: 42 }, "en")).toBeNull();
    expect(siteSearchPath("unknown" as SiteSearchPathType, "unknown:x", {}, "en")).toBeNull();
  });
});
