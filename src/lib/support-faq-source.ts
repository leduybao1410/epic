import "server-only";
import { observedFetch } from "@/lib/wordpress-traffic";
import type { Locale } from "@/i18n/types";
import { buildStaticFaqs } from "@/lib/public-api/faqs";
import {
  catalogFromBundle,
  chatItemsFromBundle,
  chatItemsFromCatalog,
  mergeChatFaqs,
  parseFaqBundle,
  type ChatFaqItem,
  type FaqBundle,
  type FaqCatalog,
} from "@/lib/support-faq-context";

/**
 * Server-side source for administrator-managed FAQ content.
 *
 * `SUPPORT_FAQ_SOURCE=wordpress` forces the bundle compiled by the
 * `epic-support-faq` plugin; `static` forces the shipped dictionaries. When the
 * variable is unset, production uses WordPress as soon as the credentials
 * exist and local development stays static. Any fetch failure falls back to
 * the shipped locale dictionaries.
 */
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 3000;

const cache = new Map<string, { bundle: FaqBundle; at: number }>();

function config() {
  const mode = process.env.SUPPORT_FAQ_SOURCE?.trim();
  if (mode === "static") return null;
  if (mode !== "wordpress" && process.env.NODE_ENV !== "production") return null;
  const root = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  return root && secret ? { root, secret } : null;
}

export function faqSourceEnabled(): boolean {
  return Boolean(config());
}

export async function loadFaqBundle(
  lang: string,
  options: { fresh?: boolean; revalidateSeconds?: number } = {},
): Promise<FaqBundle | null> {
  const conf = config();
  if (!conf) return null;
  const cached = cache.get(lang);
  if (!options.fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.bundle;

  const headers: Record<string, string> = { "X-Epic-Secret": conf.secret, Accept: "application/json" };
  if (cached && options.fresh) headers["If-None-Match"] = `"${cached.bundle.version}"`;

  try {
    const response = await observedFetch(`${conf.root}/wp-json/epic-support/v1/faq-context?lang=${encodeURIComponent(lang)}`, {
      headers,
      ...(options.revalidateSeconds && !options.fresh ? { next: { revalidate: options.revalidateSeconds } } : { cache: "no-store" as RequestCache }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (response.status === 304) return cached?.bundle ?? null;
    if (!response.ok) return cached?.bundle ?? null;
    const bundle = parseFaqBundle(await response.json());
    if (!bundle) return cached?.bundle ?? null;
    cache.set(lang, { bundle, at: Date.now() });
    return bundle;
  } catch {
    return cached?.bundle ?? null;
  }
}

/** FAQ catalogue used by the rendered pages and `/api/public/v1/faqs`. */
export async function loadFaqCatalog(lang: Locale): Promise<FaqCatalog> {
  const staticCatalog = buildStaticFaqs(lang);
  const bundle = await loadFaqBundle(lang, { revalidateSeconds: 300 });
  return bundle ? catalogFromBundle(bundle, staticCatalog) : staticCatalog;
}

/** FAQ candidates for the chat webhook, plus the bundle metadata for tracing. */
export async function loadBotFaqs(
  lang: Locale,
  options: { fresh?: boolean } = {},
): Promise<{ items: ChatFaqItem[]; bundle: FaqBundle | null }> {
  const staticCatalog = buildStaticFaqs(lang);
  const bundle = await loadFaqBundle(lang, { fresh: options.fresh, revalidateSeconds: 60 });
  if (!bundle || bundle.items.length === 0) return { items: chatItemsFromCatalog(staticCatalog, lang), bundle: null };
  const bundled = chatItemsFromBundle(bundle, lang);
  return { items: mergeChatFaqs(bundled, chatItemsFromCatalog(staticCatalog, lang)), bundle };
}
