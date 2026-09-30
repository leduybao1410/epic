import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getStoreInfo } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/** Verified NAP + hours + services + shipping/payment facts for answer engines. */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(withMeta(getStoreInfo(lang), { lang }), { lang });
  }, request);
}
