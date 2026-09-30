import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getCoffeeDetail } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/** One coffee by slug, with descriptions, all pack sizes/prices and related
 *  labels. Base pack prices are public; wholesale tiers are not. */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ slug: string }> },
) {
  return run(async () => {
    const { slug } = await ctx.params;
    const lang = resolveLang(request);
    const coffee = await getCoffeeDetail(slug, lang);
    return jsonResponse(withMeta(coffee, { lang }), { lang });
  }, request);
}
