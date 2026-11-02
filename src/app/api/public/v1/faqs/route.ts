import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getFaqs } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * FAQ answers as data — the same question/answer sets each page renders and
 * marks up with FAQPage (general/coffee/visit/roastery/wholesale). Read-only,
 * unauthenticated, bilingual via `lang`.
 */
export async function GET(request: Request) {
  return run(async () => {
    const lang = resolveLang(request);
    return jsonResponse(withMeta(await getFaqs(lang), { lang }), { lang });
  }, request);
}
