import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { trackOrderByCode } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Order tracking by code. The EPIC- code is the secret (same model as the
 * /track page), so no email/phone is required — but the response is
 * deliberately PII-free (no customer name, address, phone or email), and the
 * route is rate-limited through the agent guard to blunt enumeration.
 */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  return run(async () => {
    const lang = resolveLang(request);
    const { code } = await ctx.params;
    const order = await trackOrderByCode(code, request);
    return jsonResponse(withMeta(order, { lang }), { lang });
  });
}
