import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.stubEnv("WC_URL", "https://shop.example");
  vi.stubEnv("WC_CONSUMER_KEY", "key");
  vi.stubEnv("WC_CONSUMER_SECRET", "secret");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const reset = () => new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });

it("retries a reset and preserves a confirmed missing slug", async () => {
  fetchMock.mockRejectedValueOnce(reset()).mockResolvedValueOnce(Response.json([]));
  const { getProductBySlug } = await import("@/lib/products");

  await expect(getProductBySlug("missing")).resolves.toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ cache: "no-store" });
});

it("limits a persistent reset to two attempts", async () => {
  fetchMock.mockRejectedValue(reset());
  const { getProductBySlug, ProductsUnavailableError } = await import("@/lib/products");

  await expect(getProductBySlug("coffee")).rejects.toBeInstanceOf(ProductsUnavailableError);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each([
  () => new Response(null, { status: 401 }),
  () => new Response("{"),
  () => Response.json({ unexpected: true }),
])("classifies an invalid response without retrying it", async (response) => {
  fetchMock.mockResolvedValueOnce(response());
  const { getProductBySlug, ProductsUnavailableError } = await import("@/lib/products");

  await expect(getProductBySlug("coffee")).rejects.toBeInstanceOf(ProductsUnavailableError);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("propagates an unavailable variation lookup in strict mode", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  const { getProductVariations, ProductsUnavailableError } = await import("@/lib/products");

  await expect(getProductVariations(1, { strict: true })).rejects.toBeInstanceOf(ProductsUnavailableError);
});
