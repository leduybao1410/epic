import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getQuoteOptions } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/** Valid `topic` values for POST /quote-requests. */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(withMeta(getQuoteOptions(lang), { lang }), { lang });
  }, request);
}
