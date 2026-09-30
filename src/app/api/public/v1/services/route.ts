import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getStoreInfo, getServicesInfo } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/** B2B service catalog (wholesale, OEM, café setup, machines, cupping). */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    const store = getStoreInfo(lang);
    return jsonResponse(
      withMeta(getServicesInfo(lang), { lang, wholesale: store.wholesale }),
      { lang },
    );
  }, request);
}
