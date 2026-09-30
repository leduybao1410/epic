import {
  jsonResponse,
  preflightResponse,
  resolveLang,
  run,
  withMeta,
} from "@/lib/public-api/core";
import { getNewsDetail } from "@/lib/public-api/queries";

export function OPTIONS() {
  return preflightResponse();
}

/**
 * One journal article by slug, including the article HTML and its table of
 * contents — the same content the article page renders.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return run(async () => {
    const { slug } = await params;
    const lang = resolveLang(request);
    return jsonResponse(withMeta(await getNewsDetail(slug, lang), { lang }), { lang });
  }, request);
}
