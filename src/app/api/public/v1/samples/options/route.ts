import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getSampleOptions } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Valid values an agent must send to POST /sample-requests — taste, brew and
 * the delivery fields the endpoint requires. Lets a bot construct a correct
 * request without scraping the form.
 */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(withMeta(getSampleOptions(lang), { lang }), { lang });
  }, request);
}
