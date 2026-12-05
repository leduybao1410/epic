import { recordStorefrontVisit, withWordPressFlow } from "@/lib/wordpress-traffic";
import { NextResponse } from "next/server";
import type { PackVariation } from "@/lib/data";
import { getProductVariations } from "@/lib/products";

type VariationsRequestBody = {
  productIds?: unknown;
};

/**
 * Live pack-size variations for one or more products, keyed by product id —
 * what the cart sidebar uses to render its size-switch buttons. The sidebar
 * can't rely on `bean.variations` being populated on a cart line (lines
 * added from the shop grid / quick view carry the bulk-listed bean, which
 * deliberately omits per-product variations — that's an extra API call per
 * product, only done on the product detail page), so it asks here on open,
 * once per distinct product, and renders the switcher from the result. Data
 * is fetched live from WooCommerce (`getProductVariations`, cache: no-store)
 * so a size/price/stock change shows up as soon as the sidebar opens — never
 * a cached copy. Read-only; a missing/empty variation set simply comes back
 * as an empty array and the line falls back to the PACK_OPTIONS row.
 */
export async function POST(request: Request) {
  recordStorefrontVisit("variations", false);
  return withWordPressFlow("variations", () => handlePost(request));
}

async function handlePost(request: Request) {
  let body: VariationsRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const productIds = Array.isArray(body?.productIds)
    ? body.productIds
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n >= 1)
    : [];
  if (productIds.length === 0) {
    return NextResponse.json({ variations: {} });
  }

  const variations: Record<number, PackVariation[]> = {};
  await Promise.all(
    productIds.map(async (id) => {
      variations[id] = await getProductVariations(id);
    }),
  );

  return NextResponse.json({ variations });
}
