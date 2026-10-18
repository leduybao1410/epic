import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import type { Locale } from "@/i18n/types";
import { getFaqs, getStoreInfo } from "@/lib/public-api/queries";
import { checkAgentGuard } from "@/lib/public-api/guard";
import { lookupOrder, OrderLookupApiError, OrderLookupConfigError } from "@/lib/orderLookup";
import { verifyTurnstileForRequest } from "@/lib/turnstile";
import { isAllowedSupportChatOrigin, looksLikeOrderCode, parseSupportChatPayload } from "@/lib/support-chat";

const SUPPORT = {
  en: { needCode: "Please send your EPIC order code (EPIC- plus 6 characters).", notFound: "I couldn't find that order code. Please check it and try again.", failed: "Order tracking is temporarily unavailable. Please try again shortly.", contact: "For more help, contact EPIC at +84 528 390 442 or visit our contact page." },
  vi: { needCode: "Vui lòng gửi mã đơn hàng EPIC (EPIC- và 6 ký tự).", notFound: "Không tìm thấy mã đơn này. Vui lòng kiểm tra lại.", failed: "Tạm thời chưa thể tra cứu đơn hàng. Vui lòng thử lại sau.", contact: "Cần hỗ trợ thêm? Gọi EPIC: +84 528 390 442 hoặc xem trang liên hệ." },
  ru: { needCode: "Отправьте номер заказа EPIC (EPIC- и 6 символов).", notFound: "Номер не найден. Проверьте его и попробуйте снова.", failed: "Отслеживание временно недоступно. Попробуйте позже.", contact: "Свяжитесь с EPIC: +84 528 390 442 или посетите страницу контактов." },
  hi: { needCode: "कृपया EPIC ऑर्डर कोड भेजें (EPIC- के बाद 6 अक्षर).", notFound: "यह ऑर्डर कोड नहीं मिला। जाँचकर फिर कोशिश करें।", failed: "ऑर्डर ट्रैकिंग अभी उपलब्ध नहीं है। कृपया बाद में प्रयास करें।", contact: "सहायता के लिए EPIC से +84 528 390 442 पर संपर्क करें या संपर्क पेज देखें।" },
  zh: { needCode: "请发送您的 EPIC 订单编号（EPIC- 后接 6 个字符）。", notFound: "未找到该订单编号，请检查后重试。", failed: "订单查询暂不可用，请稍后再试。", contact: "如需帮助，请拨打 +84 528 390 442 联系 EPIC，或查看联系页面。" },
  ko: { needCode: "EPIC 주문 코드(EPIC- 뒤에 6자)를 보내 주세요.", notFound: "주문 코드를 찾을 수 없습니다. 확인 후 다시 시도해 주세요.", failed: "주문 조회를 일시적으로 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.", contact: "도움이 필요하면 +84 528 390 442로 연락하거나 연락처 페이지를 확인해 주세요." },
  ja: { needCode: "EPICの注文コード（EPIC-の後に6文字）を送ってください。", notFound: "注文コードが見つかりません。確認してもう一度お試しください。", failed: "注文追跡は一時的に利用できません。しばらくしてからお試しください。", contact: "サポートは +84 528 390 442 またはお問い合わせページをご利用ください。" },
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
  return all.map((item) => ({ item, score: terms.reduce((n, term) => n + (item.question.toLocaleLowerCase().includes(term) ? 3 : 0) + (item.answer.toLocaleLowerCase().includes(term) ? 1 : 0), 0) }))
    .filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map(({ item }) => item);
}

function approvedStoreFacts(lang: Locale) {
  const store = getStoreInfo(lang);
  return { cafe: store.cafe, roastery: store.roastery, hours: store.cafe.hours,
    sourcing: store.sourcing, payments: store.payments, shipping: store.shipping,
    services: store.services, wholesale: store.wholesale, sampleProgram: store.sampleProgram };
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

  if (looksLikeOrderCode(input.message) || /order|track|delivery|shipment|đơn hàng|tra cứu|giao hàng|заказ|ऑर्डर|订单|주문|注文/i.test(input.message)) {
    const code = input.message.match(ORDER_CODE)?.[0]?.toUpperCase();
    if (!code) return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].needCode, kind: "order" });
    try {
      const result = await lookupOrder(code);
      if (!result.found) return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].notFound, kind: "order" });
      const status = typeof result.status === "string" ? result.status.trim().toLowerCase() : "";
      return NextResponse.json({
        kind: "order",
        status: PUBLIC_ORDER_STATUSES.has(status) ? status : "unknown",
        trackingCode: typeof result.trackingCode === "string" && result.trackingCode.length <= 100 ? result.trackingCode : undefined,
        trackingUrl: publicTrackingUrl(result.trackingUrl),
        expectedDelivery: typeof result.expectedDelivery === "string" && result.expectedDelivery.length <= 120 ? result.expectedDelivery : undefined,
      }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof OrderLookupConfigError || error instanceof OrderLookupApiError) return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].failed, kind: "order" });
      throw error;
    }
  }

  const webhook = process.env.N8N_SUPPORT_CHAT_WEBHOOK_URL;
  const webhookSecret = process.env.N8N_SUPPORT_CHAT_SECRET;
  if (!webhook || !webhookSecret) return NextResponse.json({ error: "Chat is temporarily unavailable.", contact: SUPPORT[input.lang as keyof typeof SUPPORT].contact }, { status: 503 });
  const faq = rankFaqs(input.lang as Locale, input.message);
  if (!faq.length) return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "fallback" });
  if (!await reserveAiCent(input.sessionId, input.requestId)) return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "budget" });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(webhook, {
      method: "POST", headers: { "Content-Type": "application/json", "X-EPIC-Support-Key": webhookSecret },
      body: JSON.stringify({ message: input.message, lang: input.lang,
        context: input.context.filter((turn) => !looksLikeOrderCode(turn.content)), faqs: faq,
        facts: approvedStoreFacts(input.lang as Locale),
        contactUrl: `${origin}/${input.lang}/contact` }),
      cache: "no-store", signal: controller.signal,
    });
    if (!response.ok) throw new Error(`n8n returned ${response.status}`);
    const result = await response.json() as { output?: unknown; text?: unknown };
    const output = typeof result.output === "string" ? result.output : typeof result.text === "string" ? result.text : "";
    if (!output || output.length > 4000) throw new Error("Invalid chatbot response");
    return NextResponse.json({ output, kind: "faq" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ output: SUPPORT[input.lang as keyof typeof SUPPORT].contact, kind: "fallback" }, { status: 200 });
  } finally { clearTimeout(timeout); }
}

export const maxDuration = 20;
