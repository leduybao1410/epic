import { describe, expect, it } from "vitest";
import { buildSupportChatContext, getSupportOrderStatusCopy, isAllowedSupportChatOrigin, looksLikeOrderCode, parseStoredSupportChatHistory, parseSupportChatPayload } from "../support-chat";

const good = { message: "Where are you?", lang: "vi", sessionId: "session_1234567890", requestId: "request_1234567890", turnstileToken: "captcha" };

describe("support chat request contract", () => {
  it("accepts supported locales and trims the message", () => {
    expect(parseSupportChatPayload({ ...good, lang: "ja", message: "  Xin chào  " })?.message).toBe("Xin chào");
  });

  it.each([
    { ...good, lang: "fr" },
    { ...good, message: " " },
    { ...good, message: "a".repeat(1001) },
    { ...good, sessionId: "short" },
    { ...good, context: Array.from({ length: 7 }, () => ({ role: "user", content: "hi" })) },
  ])("rejects invalid or oversized payloads", (payload) => {
    expect(parseSupportChatPayload(payload)).toBeNull();
  });

  it("routes private order codes without exposing them to the language model", () => {
    expect(looksLikeOrderCode("Status for #EPIC-7K3M9X please")).toBe(true);
    expect(looksLikeOrderCode("What is EPIC coffee?" )).toBe(false);
  });

  it("bounds product references and filters while excluding product answers from AI history", () => {
    const payload = parseSupportChatPayload({ ...good, productRefs: { slugs: ["ethiopia", "daily-muse-blend", "robusta-honey", "admin"], weightGrams: 500, maxPriceVnd: 300000 } });
    expect(payload?.productRefs).toEqual({ slugs: ["ethiopia", "daily-muse-blend", "robusta-honey"], weightGrams: 500, maxPriceVnd: 300000 });
    expect(buildSupportChatContext([
      { role: "user", content: "Ethiopia" },
      { role: "assistant", content: "Available at 180,000₫", productSearch: true },
    ])).toEqual([{ role: "user", content: "Ethiopia" }]);
  });

  it("restores only bounded, non-order, non-price conversation context from the current tab", () => {
    const history = [
      { role: "user", content: "Hi, my name is Bảo." },
      { role: "assistant", content: "Hello, Bảo! What can I help with?" },
      { role: "user", content: "EPIC-7K3M9X" },
      { role: "assistant", content: "The shipment is completed.", order: { status: "completed" } },
      { role: "assistant", content: "250g costs 250.000 ₫" },
      ...Array.from({ length: 7 }, (_, i) => ({ role: "user", content: `Question ${i}` })),
    ];
    expect(parseStoredSupportChatHistory(JSON.stringify(history))).toEqual(
      Array.from({ length: 6 }, (_, i) => ({ role: "user", content: `Question ${i + 1}` })),
    );
    expect(parseStoredSupportChatHistory("not-json")).toEqual([]);
  });
});

describe("localized support order status", () => {
  it("keeps tracking results and empty messages out of the next FAQ request", () => {
    const context = buildSupportChatContext([
      { role: "user", content: "Opening hours?" },
      { role: "assistant", content: "Open daily." },
      { role: "assistant", content: "Starting at 180.000₫ for 250g." },
      { role: "assistant", content: "It costs 180k for the 250g bag." },
      { role: "user", content: "EPIC-7K3M9X", orderCode: true },
      { role: "assistant", content: "", order: { status: "completed" } },
      { role: "assistant", content: " " },
    ]);
    expect(context).toEqual([
      { role: "user", content: "Opening hours?" },
      { role: "assistant", content: "Open daily." },
    ]);
    expect(parseSupportChatPayload({ ...good, context })).not.toBeNull();
  });

  it("explains a completed order and what to do if it has not arrived", () => {
    expect(getSupportOrderStatusCopy("en", "completed")).toEqual({
      label: "Completed",
      description: "EPIC has marked this order complete. If it has not arrived, use the shipment link below or contact our team.",
    });
  });

  it("localizes a pending order and safely handles unknown statuses", () => {
    expect(getSupportOrderStatusCopy("vi", "pending").label).toBe("Chờ xác nhận");
    expect(getSupportOrderStatusCopy("ja", "unexpected-internal-status")).toEqual({
      label: "注文状況を確認中",
      description: "最新の状況はお問い合わせください。",
    });
  });
});

describe("support chat Origin validation", () => {
  const allowed = ["epicroastery.coffee", "www.epicroastery.coffee"];

  it.each(["https://epicroastery.coffee", "https://www.epicroastery.coffee"])(
    "accepts configured HTTPS origin %s behind a reverse proxy",
    (origin) => expect(isAllowedSupportChatOrigin(origin, allowed, true)).toBe(true),
  );

  it.each([
    null,
    "https://attacker.example",
    "http://epicroastery.coffee",
    "https://epicroastery.coffee:8443",
    "https://epicroastery.coffee/",
    "not a URL",
  ])("rejects untrusted production origin %s", (origin) => {
    expect(isAllowedSupportChatOrigin(origin, allowed, true)).toBe(false);
  });

  it("allows local development origins only outside production", () => {
    expect(isAllowedSupportChatOrigin("http://localhost:3000", [], false)).toBe(true);
    expect(isAllowedSupportChatOrigin("http://localhost:3000", allowed, true)).toBe(false);
  });
});
