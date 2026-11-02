import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bean } from "@/lib/data";

const mocks = vi.hoisted(() => ({
  catalog: vi.fn(), guard: vi.fn(), captcha: vi.fn(), faqs: vi.fn(), store: vi.fn(),
}));

vi.mock("@/lib/support-product-catalog", () => ({ getSupportProductCatalog: mocks.catalog }));
vi.mock("@/lib/public-api/guard", () => ({ checkAgentGuard: mocks.guard }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstileForRequest: mocks.captcha }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/public-api/queries", () => ({ getStoreInfo: mocks.store }));
vi.mock("@/lib/support-faq-source", () => ({ loadBotFaqs: mocks.faqs }));
vi.mock("@/lib/orderLookup", () => ({ lookupOrder: vi.fn(), OrderLookupApiError: class extends Error {}, OrderLookupConfigError: class extends Error {} }));

import { POST } from "./route";
import { isSupportProductAdviceQuestion } from "@/lib/support-products";

const product: Bean = {
  id: 1, productType: "variable", slug: "ethiopia", name: "Ethiopia Yirgacheffe", origin: "Yirgacheffe · Ethiopia",
  notes: "Jasmine, citrus", price: "100.000₫", tag: "SINGLE ORIGIN", variety: ["Arabica"], country: ["Ethiopia"],
  region: ["Yirgacheffe"], elevation: [], process: ["Washed"], brewMethods: ["pour-over"], weightGrams: 250,
  weightKnown: true, inStock: true, image: "https://admin.epicroastery.coffee/wp-content/uploads/coffee.jpg", images: [],
  wholesaleTiers: [{ minKg: 5, pricePerKg: 1 }], description: ["Floral"], excerpt: ["Floral coffee"], variations: [
    { variationId: 7, weightLabel: "250g", price: "180.000₫", weightGrams: 250, weightKnown: true, inStock: true, sku: "" },
  ],
};

function request(message: string, productRefs?: unknown, context: Array<{ role: "user" | "assistant"; content: string }> = []) {
  return new Request("https://epicroastery.coffee/api/support/chat", {
    method: "POST", headers: { origin: "https://epicroastery.coffee", "content-type": "application/json" },
    body: JSON.stringify({ message, lang: "vi", sessionId: "session_1234567890", requestId: "request_1234567890", turnstileToken: "valid-token", productRefs, context }),
  });
}

describe("support chat product branch", () => {
  const previous = { ...process.env };
  beforeEach(() => {
    process.env.SUPPORT_CHAT_ALLOWED_HOSTNAMES = "epicroastery.coffee";
    process.env.SUPPORT_CHAT_PRODUCT_SEARCH_ENABLED = "true";
    vi.stubEnv("NODE_ENV", "test");
    mocks.catalog.mockResolvedValue([product]);
    mocks.guard.mockResolvedValue({ allow: true });
    mocks.captcha.mockResolvedValue({ ok: true });
    mocks.faqs.mockResolvedValue({ items: [], bundle: null });
    mocks.store.mockReturnValue({ cafe: {}, roastery: {}, hours: {}, sourcing: {}, payments: {}, shipping: {}, services: {}, wholesale: {}, sampleProgram: {} });
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    process.env = { ...previous };
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("passes the FAQ catalogue to n8n when the question is a semantic paraphrase", async () => {
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL = "https://epic-n8n.n1.tinhgon.xyz/webhook/epic-support-chat";
    process.env.N8N_SUPPORT_CHAT_SECRET = "test-webhook-secret";
    mocks.faqs.mockResolvedValue({
      items: [{ question: "When is the cafe open?", answer: "The cafe is open daily from 8am to 5pm.", group: "visit", url: "/vi/visit" }],
      bundle: { version: "bundle-1", item_count: 1, bytes: 120, truncated: false },
    });
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("budget-reserve")
      ? Response.json({ allow: true })
      : Response.json({ output: "The cafe closes at 5pm daily." }));

    const response = await POST(request("What time do you close?"));
    const body = await response.json();

    expect(body.output).toBe("The cafe closes at 5pm daily.");
    expect(fetch).toHaveBeenCalledTimes(2);
    const webhookBody = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    expect(webhookBody.faqs).toMatchObject([{ question: "When is the cafe open?", answer: "The cafe is open daily from 8am to 5pm." }]);
    expect(webhookBody.faqBundle).toEqual({ version: "bundle-1", count: 1, bytes: 120, truncated: false });
  });

  it("answers wholesale coffee questions from wholesale FAQs instead of returning product cards", async () => {
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL = "https://epic-n8n.n1.tinhgon.xyz/webhook/epic-support-chat";
    process.env.N8N_SUPPORT_CHAT_SECRET = "test-webhook-secret";
    mocks.faqs.mockResolvedValue({
      items: [{ question: "What is the minimum order for wholesale coffee?", answer: "Wholesale orders start at 5kg per month.", group: "wholesale", url: "/vi/wholesale" }],
      bundle: null,
    });
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("budget-reserve")
      ? Response.json({ allow: true })
      : Response.json({ output: "Wholesale starts at 5kg per month. Please request a quote for pricing." }));

    const response = await POST(request("Do you offer wholesale coffee?"));
    const body = await response.json();

    expect(body.kind).toBe("faq");
    expect(body.output).toContain("5kg per month");
    expect(mocks.catalog).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(2);
    const webhookBody = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    expect(webhookBody.faqs[0].question).toContain("wholesale");
  });

  it("answers factual product questions with WooCommerce cards and zero AI requests", async () => {
    const response = await POST(request("giá cà phê Ethi"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.kind).toBe("products");
    expect(body.products[0].slug).toBe("ethiopia");
    expect(body.products[0].packs[0]).toMatchObject({ weightLabel: "250g", priceVnd: 180000, inStock: true });
    expect(body.products[0].wholesaleTiers).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses recent chat context for a follow-up even when it does not match a stored FAQ", async () => {
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL = "https://epic-n8n.n1.tinhgon.xyz/webhook/epic-support-chat";
    process.env.N8N_SUPPORT_CHAT_SECRET = "test-webhook-secret";
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("budget-reserve")
      ? Response.json({ allow: true })
      : Response.json({ output: "Bạn vừa cho mình biết tên là Bảo." }));

    const context = [
      { role: "user" as const, content: "Hi, my name is Bảo." },
      { role: "assistant" as const, content: "Chào Bảo! Mình có thể giúp gì cho bạn?" },
    ];
    const response = await POST(request("What is my name?", undefined, context));
    const body = await response.json();

    expect(body.output).toContain("Bảo");
    expect(fetch).toHaveBeenCalledTimes(2);
    const webhookBody = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    expect(webhookBody.context).toEqual(context);
  });

  it("does not load the catalog or call AI when CAPTCHA verification fails", async () => {
    mocks.captcha.mockResolvedValue({ ok: false, response: Response.json({ error: "captcha" }, { status: 400 }) });
    const response = await POST(request("giá cà phê Ethi"));
    expect(response.status).toBe(400);
    expect(mocks.catalog).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("routes buying coffee to product search and vague order status to code entry", async () => {
    const coffee = await (await POST(request("I want to order Ethiopia"))).json();
    expect(coffee.kind).toBe("products");
    expect(mocks.catalog).toHaveBeenCalledTimes(1);
    mocks.catalog.mockClear();
    const order = await (await POST(request("Can you check my order?"))).json();
    expect(order.kind).toBe("order");
    expect(order.output).toContain("EPIC-");
    expect(mocks.catalog).not.toHaveBeenCalled();
  });

  it("reserves once for advice, excludes prices from the prompt and keeps server prices on cards", async () => {
    expect(isSupportProductAdviceQuestion("Recommend a floral Ethiopia coffee", 1)).toBe(true);
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL = "https://epic-n8n.n1.tinhgon.xyz/webhook/epic-support-chat";
    process.env.N8N_SUPPORT_CHAT_SECRET = "test-webhook-secret";
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("budget-reserve")
      ? Response.json({ allow: true })
      : Response.json({ output: "This coffee has a floral profile.", productSlugs: ["ethiopia"] }));
    const response = await POST(request("Recommend a floral Ethiopia coffee"));
    const body = await response.json();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(body.output).toContain("floral");
    expect(body.products[0].packs[0].priceVnd).toBe(180000);
    const webhookBody = JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body));
    expect(webhookBody.mode).toBe("product_advice");
    expect(JSON.stringify(webhookBody.products)).not.toContain("180000");
  });

  it("falls back to verified cards when advice refers to an unreturned product", async () => {
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL = "https://epic-n8n.n1.tinhgon.xyz/webhook/epic-support-chat";
    process.env.N8N_SUPPORT_CHAT_SECRET = "test-webhook-secret";
    vi.mocked(fetch).mockImplementation(async (input) => String(input).includes("budget-reserve")
      ? Response.json({ allow: true })
      : Response.json({ output: "Choose Robusta.", productSlugs: ["not-in-catalog"] }));
    const body = await (await POST(request("Recommend a floral Ethiopia coffee"))).json();
    expect(body.output).toContain("Các sản phẩm hiện tại");
    expect(body.products[0].slug).toBe("ethiopia");
  });

  it("records accepted product requests through bounded server-side archive writes", async () => {
    process.env.SUPPORT_CHAT_RECORDING_ENABLED = "true";
    process.env.WC_URL = "https://admin.epicroastery.coffee";
    process.env.EPIC_AGENT_SHARED_SECRET = "test-only-secret";
    const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      writes.push({ url, body });
      if (url.includes("turns/start")) return Response.json({ turnId: 12 });
      return Response.json({ ok: true });
    });

    const response = await POST(request("giá cà phê Ethi"));
    expect(response.status).toBe(200);
    expect(writes).toHaveLength(2);
    expect(writes[0].url).toContain("epic-support/v1/turns/start");
    expect(writes[0].body.message).toBe("giá cà phê Ethi");
    expect(writes[1].url).toContain("epic-support/v1/turns/12/finish");
    expect(writes[1].body.kind).toBe("products");
    expect(JSON.stringify(writes[1].body.cards)).not.toContain("ethiopia");
    expect(JSON.stringify(writes[1].body.cards)).toContain("180000");
  });
});
