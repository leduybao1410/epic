import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Bean } from "@/lib/data";

const mocks = vi.hoisted(() => ({
  catalog: vi.fn(), guard: vi.fn(), captcha: vi.fn(),
}));

vi.mock("@/lib/support-product-catalog", () => ({ getSupportProductCatalog: mocks.catalog }));
vi.mock("@/lib/public-api/guard", () => ({ checkAgentGuard: mocks.guard }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstileForRequest: mocks.captcha }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/public-api/queries", () => ({ getFaqs: vi.fn(), getStoreInfo: vi.fn() }));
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

function request(message: string, productRefs?: unknown) {
  return new Request("https://epicroastery.coffee/api/support/chat", {
    method: "POST", headers: { origin: "https://epicroastery.coffee", "content-type": "application/json" },
    body: JSON.stringify({ message, lang: "vi", sessionId: "session_1234567890", requestId: "request_1234567890", turnstileToken: "valid-token", productRefs }),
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
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    process.env = { ...previous };
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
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
});
