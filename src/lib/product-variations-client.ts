import type { PackVariation } from "@/lib/data";

const CACHE_TTL_MS = 60_000;
type CacheEntry = { expiresAt: number; variations: PackVariation[] };
const cache = new Map<number, CacheEntry>();
const inFlight = new Map<number, Promise<PackVariation[]>>();

export function clearProductVariationCache(productId?: number) {
  if (productId === undefined) {
    cache.clear();
    inFlight.clear();
    return;
  }
  cache.delete(productId);
  inFlight.delete(productId);
}

export function fetchProductVariations(productId: number): Promise<PackVariation[]> {
  const cached = cache.get(productId);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.variations);

  const pending = inFlight.get(productId);
  if (pending) return pending;

  const request = fetch("/api/products/variations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productIds: [productId] }),
  }).then(async (response) => {
    if (!response.ok) throw new Error("Could not load product options");
    const data = await response.json() as { variations?: Record<number, PackVariation[]> };
    const variations = data.variations?.[productId] ?? [];
    cache.set(productId, { expiresAt: Date.now() + CACHE_TTL_MS, variations });
    return variations;
  }).finally(() => {
    inFlight.delete(productId);
  });
  inFlight.set(productId, request);
  return request;
}
