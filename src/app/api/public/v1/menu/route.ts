import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getCafeMenu } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * Café drink menu — the pour-over board and espresso bar, with localized
 * tasting notes. Read-only, unauthenticated, no prices (the shop page shows
 * the board without pricing; see src/lib/public-api/menu.ts).
 */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(withMeta(getCafeMenu(lang), { lang }), { lang });
  }, request);
}
