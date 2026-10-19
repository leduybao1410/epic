import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import type { Locale } from "@/i18n/types";
import { getFaqs, getStoreInfo } from "@/lib/public-api/queries";
import { checkAgentGuard } from "@/lib/public-api/guard";
import { lookupOrder, OrderLookupApiError, OrderLookupConfigError } from "@/lib/orderLookup";
import { verifyTurnstileForRequest } from "@/lib/turnstile";
import { buildSupportChatContext, getSupportOrderStatusCopy, isAllowedSupportChatOrigin, looksLikeOrderCode, parseSupportChatPayload } from "@/lib/support-chat";
import { finishSupportChatRecording, startSupportChatRecording } from "@/lib/support-chat-recorder";
import { getSupportTranscriptCards } from "@/lib/support-chat-recording";
import { getSupportProductCatalog } from "@/lib/support-product-catalog";
import { getCheaperSupportProducts, getSupportProductSearch, isCheaperSupportProductQuestion, isCoffeeProductQuestion, isSupportProductAdviceQuestion, parseSupportProductFiltersFromMessage } from "@/lib/support-products";

const SUPPORT = {
  en: { needCode: "Please send your EPIC order code (EPIC- plus 6 characters).", notFound: "I couldn't find that order code. Please check it and try again.", failed: "Order tracking is temporarily unavailable. Please try again shortly.", contact: "For more help, contact EPIC at +84 528 390 442 or visit our contact page." },
  vi: { needCode: "Vui lòng gửi mã đơn hàng EPIC (EPIC- và 6 ký tự).", notFound: "Không tìm thấy mã đơn này. Vui lòng kiểm tra lại.", failed: "Tạm thời chưa thể tra cứu đơn hàng. Vui lòng thử lại sau.", contact: "Cần hỗ trợ thêm? Gọi EPIC: +84 528 390 442 hoặc xem trang liên hệ." },
  ru: { needCode: "Отправьте номер заказа EPIC (EPIC- и 6 символов).", notFound: "Номер не найден. Проверьте его и попробуйте снова.", failed: "Отслеживание временно недоступно. Попробуйте позже.", contact: "Свяжитесь с EPIC: +84 528 390 442 или посетите страницу контактов." },
  hi: { needCode: "कृपया EPIC ऑर्डर कोड भेजें (EPIC- के बाद 6 अक्षर).", notFound: "यह ऑर्डर कोड नहीं मिला। जाँचकर फिर कोशिश करें।", failed: "ऑर्डर ट्रैकिंग अभी उपलब्ध नहीं है। कृपया बाद में प्रयास करें।", contact: "सहायता के लिए EPIC से +84 528 390 442 पर संपर्क करें या संपर्क पेज देखें।" },
  zh: { needCode: "请发送您的 EPIC 订单编号（EPIC- 后接 6 个字符）。", notFound: "未找到该订单编号，请检查后重试。", failed: "订单查询暂不可用，请稍后再试。", contact: "如需帮助，请拨打 +84 528 390 442 联系 EPIC，或查看联系页面。" },
  ko: { needCode: "EPIC 주문 코드(EPIC- 뒤에 6자)를 보내 주세요.", notFound: "주문 코드를 찾을 수 없습니다. 확인 후 다시 시도해 주세요.", failed: "주문 조회를 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.", contact: "도움이 필요하면 +84 528 390 442로 연락하거나 연락처 페이지를 확인해 주세요." },
  ja: { needCode: "EPICの注文コード（EPIC-の後に6文字）を送ってください。", notFound: "注文コードが見つかりません。確認してもう一度お試しください。", failed: "注文追跡は一時的に利用できません。しばらくしてからお試しください。", contact: "サポートは +84 528 390 442 またはお問い合わせページをご利用ください。" },
} as const;

const PRODUCT_COPY = {
  en: { disabled: "Browse EPIC coffees and current prices on our coffee page.", found: "Here are current coffees that match your search.", empty: "I couldn't find a matching coffee. Try an origin, flavor, brewing method or pack size.", unavailable: "I can't verify the current coffee catalog right now. Please check the coffee page or contact EPIC.", adviceFallback: "These current products may help. Their prices and availability are shown on the cards." },
  vi: { disabled: "Bạn có thể xem các loại cà phê và giá hiện tại trên trang cà phê EPIC.", found: "Đây là các loại cà phê hiện có phù hợp với tìm kiếm của bạn.", empty: "Mình chưa tìm thấy loại cà phê phù hợp. Bạn có thể thử tìm theo vùng trồng, hương vị, cách pha hoặc trọng lượng.", unavailable: "Hiện chưa thể xác minh danh mục cà phê. Vui lòng xem trang cà phê hoặc liên hệ EPIC.", adviceFallback: "Các sản phẩm hiện tại dưới đây có thể phù hợp. Giá và tình trạng hàng được hiển thị trên từng thẻ." },
  ru: { disabled: "Актуальные сорта и цены смотрите на странице кофе EPIC.", found: "Вот актуальные сорта кофе по вашему запросу.", empty: "Не удалось найти подходящий кофе. Укажите регион, вкус, способ заваривания или вес упаковки.", unavailable: "Сейчас не удаётся проверить каталог кофе. Посетите страницу кофе или свяжитесь с EPIC.", adviceFallback: "Возможно, вам подойдут эти товары. Актуальные цены и наличие указаны на карточках." },
  hi: { disabled: "EPIC के कॉफी पेज पर मौजूदा कॉफी और कीमतें देखें।", found: "आपकी खोज से मेल खाने वाली मौजूदा कॉफी यहाँ हैं।", empty: "मिलती-जुलती कॉफी नहीं मिली। मूल स्थान, स्वाद, बनाने की विधि या पैक का वजन आज़माएँ।", unavailable: "अभी कॉफी कैटलॉग की पुष्टि नहीं हो सकी। कॉफी पेज देखें या EPIC से संपर्क करें।", adviceFallback: "ये मौजूदा उत्पाद आपके लिए उपयोगी हो सकते हैं। कीमत और उपलब्धता कार्ड पर दी गई है।" },
  zh: { disabled: "请在 EPIC 咖啡页面查看当前产品和价格。", found: "以下是符合您搜索条件的当前咖啡产品。", empty: "没有找到匹配的咖啡。试试产地、风味、冲煮方式或包装重量。", unavailable: "目前无法确认咖啡目录。请查看咖啡页面或联系 EPIC。", adviceFallback: "这些当前产品可能适合您，价格和库存状态请查看产品卡片。" },
  ko: { disabled: "EPIC 커피 페이지에서 현재 제품과 가격을 확인해 주세요.", found: "검색 조건에 맞는 현재 커피 제품입니다.", empty: "일치하는 커피를 찾지 못했습니다. 원산지, 풍미, 추출 방법 또는 용량으로 검색해 보세요.", unavailable: "현재 커피 목록을 확인할 수 없습니다. 커피 페이지를 보거나 EPIC에 문의해 주세요.", adviceFallback: "아래 제품이 도움이 될 수 있습니다. 현재 가격과 재고는 카드에서 확인해 주세요." },
  ja: { disabled: "EPICのコーヒーページで現在の商品と価格をご確認ください。", found: "検索に合う現在のコーヒー商品はこちらです。", empty: "該当するコーヒーが見つかりません。産地、風味、抽出方法、内容量でお試しください。", unavailable: "現在コーヒー商品を確認できません。コーヒーページをご覧いただくか、EPICへお問い合わせください。", adviceFallback: "こちらの商品がご希望に合うかもしれません。現在の価格と在庫はカードをご確認ください。" },
} as const;

const ORDER_CODE = /EPIC-[A-HJ-NP-Z2-9]{6}/i;
const PUBLIC_ORDER_STATUSES = new Set(["completed", "processing", "pending", "on-hold", "on_hold", "cancelled", "canceled", "failed", "refunded"]);

function publicTrackingUrl(value: string | null): string | undefined {
  if (!value || value.length > 2048) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function rankFaqs(lang: Locale, query: string) {
  const terms = query.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
  const all = getFaqs(lang).groups.flatMap((group) => group.items.map((item) => ({ ...item, url: `/${lang}/${group.id === "general" ? "" : group.id}` })));
  const ranked = all.map((item) => ({ item, score: terms.reduce((n, term) => n + (item.question.toLocaleLowerCase().includes(term) ? 3 : 0) + (item.answer.toLocaleLowerCase().includes(term) ? 1 : 0), 0) }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(({ item }) => item);
  // If keyword matching misses a paraphrase, let the grounded model select
  // from the localized FAQ catalogue instead of returning contact details early.
  return ranked.length ? ranked : all;
}

function approvedStoreFacts(lang: Locale) {
  const store = getStoreInfo(lang);
  return { cafe: store.cafe, roastery: store.roastery, hours: store.cafe.hours,
    sourcing: store.sourcing, payments: store.payments, shipping: store.shipping,
    services: store.services, wholesale: store.wholesale, sampleProgram: store.sampleProgram };
}

function explicitOrderTracking(message: string): boolean {
  return /\b(track|tracking|shipment|delivery status|order status|where is my order|tra cứu đơn|kiểm tra đơn|theo dõi đơn|đơn hàng.*(đâu|trạng thái)|заказ.*(отслед|статус)|статус заказа|ऑर्डर.*(ट्रैक|स्थिति)|订单.*(查询|状态)|배송.*(조회|상태)|주문.*(조회|상태)|注文.*(追跡|状況)|配達状況)\b/i.test(message);
}

function hasOrderKeyword(message: string): boolean {
  return /\b(order|заказ|ऑर्डर)\b|订单|주문|注文|đơn hàng/i.test(message);
}

function isWholesaleSupportQuestion(message: string): boolean {
  return /\b(wholesale|wholesaler|bulk (?:order|pricing|coffee)|trade account|b2b|oem|private label|minimum order|monthly minimum|sample kit|café setup|cafe setup|barista training)\b|bán sỉ|giá sỉ|đơn sỉ|lấy sỉ|批发|도매|卸売|थोक|оптов/iu.test(message);
}

async function reserveAiCent(sessionId: string, requestId: string): Promise<boolean> {
  const base = process.env.WC_URL?.replace(/\/$/, "");
  const secret = process.env.EPIC_AGENT_SHARED_SECRET;
  if (!base || !secret) return false;
  const fingerprint = createHmac("sha256", secret).update(`${sessionId}:${requestId}`).digest("hex");
  try {
    const response = await fetch(`${base}/wp-json/epic-agent/v1/budget-reserve`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Epic-Secret": secret },
      body: JSON.stringify({ fingerprint }), cache: "no-store", signal: AbortSignal.timeout(2000),
    });
    return response.ok && (await response.json()).allow === true;
  } catch { return false; }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const allowedHostnames = (process.env.SUPPORT_CHAT_ALLOWED_HOSTNAMES ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (process.env.NODE_ENV === "production" && !allowedHostnames.length) {
    return NextResponse.json({ error: "Chat is not configured." }, { status: 503 });
  }
  if (!isAllowedSupportChatOrigin(origin, allowedHostnames, process.env.NODE_ENV === "production")) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 24_000) return NextResponse.json({ error: "Message is too large." }, { status: 413 });
  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const input = parseSupportChatPayload(raw);
  if (!input) return NextResponse.json({ error: "Invalid chat message." }, { status: 400 });

  if (!allowedHostnames.length) return NextResponse.json({ error: "Chat is not configured." }, { status: 503 });
  const captcha = await verifyTurnstileForRequest(input.turnstileToken, request, { action: "support_chat", allowedHostnames });
  if (!captcha.ok) return captcha.response;

  const gate = await checkAgentGuard({ route: "POST /api/support/chat", action: "chat", chatSession: input.sessionId, request });
  if (!gate.allow) return NextResponse.json({ error: "Please wait a moment and try again." }, { status: 429, headers: { "Retry-After": String(gate.retryAfterSeconds) } });

  const recording = await startSupportChatRecording({ sessionId: input.sessionId, requestId: input.requestId, locale: input.lang, message: input.message });
  const recordedJson = async (body: Record<string, unknown>, options: { status?: number; headers?: HeadersInit } = {}, forcedOutcome?: "answered" | "fallback" | "error") => {
    const kind = typeof body.kind === "string" ? body.kind : "fallback";
    const orderCopy = kind === "order" && typeof body.status === "string" ? getSupportOrderStatusCopy(input.lang, body.status) : undefined;
    const responseText = typeof body.output === "string" ? body.output
      : orderCopy?.description ?? (typeof body.error === "string" ? body.error : "The support request could not be completed.");
    const cards = getSupportTranscriptCards(body, orderCopy);
    const productCopy = PRODUCT_COPY[input.lang as keyof typeof PRODUCT_COPY];
    const supportCopy = SUPPORT[input.lang as keyof typeof SUPPORT];
    const knownFallback = kind === "products" && new Set<string>([productCopy.disabled, productCopy.empty, productCopy.adviceFallback, productCopy.unavailable]).has(responseText)
      || kind === "order" && new Set<string>([supportCopy.notFound, supportCopy.failed]).has(responseText);
    const outcome = forcedOutcome ?? (["fallback", "budget"].includes(kind) || body.error || knownFallback ? "fallback" : "answered");
    const safeKind = ["faq", "order", "products", "fallback", "budget", "error"].includes(kind) ? kind as "faq" | "order" | "products" | "fallback" | "budget" | "error" : "fallback";
    await finishSupportChatRecording({ recording, response: responseText, kind: safeKind, outcome, cards });
    return NextResponse.json(body, options);
  };

  try {
  if (looksLikeOrderCode(input.message) || explicitOrderTracking(input.message)
    || (hasOrderKeyword(input.message) && !isCoffeeProductQuestion(input.message))) {
    const code = input.message.match(ORDER_CODE)?.[0]?.toUpperCase();
    if (!code) return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].needCode, kind: "order" });
    try {
      const result = await lookupOrder(code);
      if (!result.found) return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].notFound, kind: "order" });
      const status = typeof result.status === "string" ? result.status.trim().toLowerCase() : "";
      return recordedJson({
        kind: "order",
        status: PUBLIC_ORDER_STATUSES.has(status) ? status : "unknown",
        trackingCode: typeof result.trackingCode === "string" && result.trackingCode.length <= 100 ? result.trackingCode : undefined,
        trackingUrl: publicTrackingUrl(result.trackingUrl),
        expectedDelivery: typeof result.expectedDelivery === "string" && result.expectedDelivery.length <= 120 ? result.expectedDelivery : undefined,
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof OrderLookupConfigError || error instanceof OrderLookupApiError) return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].failed, kind: "order" });
      throw error;
    }
  }

  const messageFilters = parseSupportProductFiltersFromMessage(input.message);
  const productFilters = { ...input.productRefs, ...messageFilters, slugs: input.productRefs.slugs };
  const wholesaleIntent = isWholesaleSupportQuestion(input.message);
  const productIntent = !wholesaleIntent && (input.productRefs.slugs.length > 0 || isCoffeeProductQuestion(input.message));
  if (productIntent) {
    const copy = PRODUCT_COPY[input.lang as keyof typeof PRODUCT_COPY];
    if (process.env.SUPPORT_CHAT_PRODUCT_SEARCH_ENABLED !== "true") {
      return recordedJson({ output: copy.disabled, kind: "products", products: [], contactUrl: `/${input.lang}/coffee` });
    }
    let products;
    try {
      const catalog = await getSupportProductCatalog();
      const cheaperFollowup = input.productRefs.slugs.length > 0 && isCheaperSupportProductQuestion(input.message);
      const search = getSupportProductSearch(catalog, input.message, input.lang as Locale, productFilters);
      products = cheaperFollowup ? getCheaperSupportProducts(catalog, input.productRefs.slugs, input.lang as Locale) : search.products;
      if (products.length && !products[0].inStock) {
        const alternatives = products.slice(1).filter((product) => product.inStock).slice(0, 2);
        products = [products[0], ...alternatives];
      }
      if (!products.length) return recordedJson({ output: copy.empty, kind: "products", products: [] }, { headers: { "Cache-Control": "no-store" } });
      const advise = !cheaperFollowup && isSupportProductAdviceQuestion(input.message, input.productRefs.slugs.length || products.length);
      if (!advise) return recordedJson({ output: copy.found, kind: "products", products }, { headers: { "Cache-Control": "no-store" } });
      const webhook = process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL;
      const webhookSecret = process.env.N8N_SUPPORT_CHAT_SECRET;
      if (!webhook || !webhookSecret || !await reserveAiCent(input.sessionId, input.requestId)) {
        return recordedJson({ output: copy.adviceFallback, kind: "products", products }, { headers: { "Cache-Control": "no-store" } });
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await fetch(webhook, {
          method: "POST", headers: { "Content-Type": "application/json", "X-EPIC-Support-Key": webhookSecret },
          body: JSON.stringify({ mode: "product_advice", message: input.message, lang: input.lang,
            context: buildSupportChatContext(input.context), products: products.map(({ slug, name, description, notes, origin, inStock, packs }) => ({ slug, name, description, notes, origin, inStock, packSizes: packs.map((pack) => ({ weightLabel: pack.weightLabel, inStock: pack.inStock })) })) }),
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error(`n8n returned ${response.status}`);
        const result = await response.json() as { output?: unknown; productSlugs?: unknown };
        const candidateSlugs = new Set(products.map((product) => product.slug));
        const returnedSlugs = Array.isArray(result.productSlugs) ? result.productSlugs.filter((slug): slug is string => typeof slug === "string") : [];
        if (returnedSlugs.some((slug) => !candidateSlugs.has(slug))) throw new Error("Product advice referenced an unknown product");
        const output = typeof result.output === "string" ? result.output.trim() : "";
        if (!output || output.length > 4000) throw new Error("Invalid product advice response");
        return recordedJson({ output, kind: "products", products }, { headers: { "Cache-Control": "no-store" } });
      } catch {
        return recordedJson({ output: copy.adviceFallback, kind: "products", products }, { headers: { "Cache-Control": "no-store" } });
      } finally { clearTimeout(timeout); }
    } catch {
      return recordedJson({ output: copy.unavailable, kind: "fallback", products: [], contactUrl: `/${input.lang}/coffee` }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  const webhook = process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL;
  const webhookSecret = process.env.N8N_SUPPORT_CHAT_SECRET;
  if (!webhook || !webhookSecret) return recordedJson({ error: "Chat is temporarily unavailable.", contact: SUPPORT[input.lang as keyof typeof SUPPORT].contact }, { status: 503 });
  const faq = rankFaqs(input.lang as Locale, input.message);
  const context = buildSupportChatContext(input.context);
  if (!faq.length && !context.length) return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "fallback" });
  if (!await reserveAiCent(input.sessionId, input.requestId)) return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "budget" });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(webhook, {
      method: "POST", headers: { "Content-Type": "application/json", "X-EPIC-Support-Key": webhookSecret },
      body: JSON.stringify({ message: input.message, lang: input.lang,
        context, faqs: faq,
        facts: approvedStoreFacts(input.lang as Locale),
        contactUrl: `${origin}/${input.lang}/contact` }),
      cache: "no-store", signal: controller.signal,
    });
    if (!response.ok) throw new Error(`n8n returned ${response.status}`);
    const result = await response.json() as { output?: unknown; text?: unknown };
    const output = typeof result.output === "string" ? result.output : typeof result.text === "string" ? result.text : "";
    if (!output || output.length > 4000) throw new Error("Invalid chatbot response");
    return recordedJson({ output, kind: "faq" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return recordedJson({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "fallback" }, { status: 200 });
  } finally { clearTimeout(timeout); }
  } catch {
    return recordedJson({ error: "Support request could not be completed.", kind: "error" }, { status: 500 }, "error");
  }
}

export const maxDuration = 20;
