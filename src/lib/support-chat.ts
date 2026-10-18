import { isSupportedLocale } from "@/i18n/paths";
import { parseSupportProductFilters, type SupportProductFilters } from "@/lib/support-products";

export const SUPPORT_CHAT_MAX_MESSAGE_LENGTH = 1000;
export const SUPPORT_CHAT_MAX_CONTEXT_MESSAGES = 6;

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

const ORDER_STATUS_COPY = {
  en: {
    complete: ["Completed", "EPIC has marked this order complete. If it has not arrived, use the shipment link below or contact our team."],
    preparing: ["Being prepared", "EPIC is preparing this order. Check back later for the next update."],
    waiting: ["Waiting for confirmation", "This order is waiting for payment or order confirmation. Contact our team if you need help."],
    attention: ["Needs attention", "This order needs a little help. Please contact our team so we can check it for you."],
    updated: ["Status updated", "Your order status is updated. Contact our team if you need help with the next step."],
  },
  vi: {
    complete: ["Đã hoàn tất", "EPIC đã đánh dấu đơn hàng này là hoàn tất. Nếu bạn chưa nhận được hàng, hãy mở liên kết vận chuyển bên dưới hoặc liên hệ EPIC."],
    preparing: ["Đang chuẩn bị", "EPIC đang chuẩn bị đơn hàng. Vui lòng kiểm tra lại sau để xem cập nhật tiếp theo."],
    waiting: ["Chờ xác nhận", "Đơn hàng đang chờ thanh toán hoặc xác nhận. Hãy liên hệ EPIC nếu bạn cần hỗ trợ."],
    attention: ["Cần hỗ trợ", "Đơn hàng này cần được kiểm tra thêm. Vui lòng liên hệ EPIC để được hỗ trợ."],
    updated: ["Đã cập nhật trạng thái", "Trạng thái đơn hàng đã được cập nhật. Hãy liên hệ EPIC nếu bạn cần hỗ trợ bước tiếp theo."],
  },
  ru: {
    complete: ["Выполнен", "EPIC отметил заказ как выполненный. Если вы ещё не получили его, откройте ссылку отслеживания ниже или свяжитесь с нами."],
    preparing: ["Готовится", "EPIC готовит ваш заказ. Проверьте статус позже, чтобы увидеть обновления."],
    waiting: ["Ожидает подтверждения", "Заказ ожидает оплаты или подтверждения. Если нужна помощь, свяжитесь с нами."],
    attention: ["Требуется помощь", "Нужно проверить этот заказ. Свяжитесь с нами, и мы поможем."],
    updated: ["Статус обновлён", "Статус заказа обновлён. Свяжитесь с нами, если нужна помощь со следующим шагом."],
  },
  hi: {
    complete: ["पूरा हुआ", "EPIC ने इस ऑर्डर को पूरा चिह्नित किया है। अगर आपको पार्सल नहीं मिला है, तो नीचे दिए ट्रैकिंग लिंक से देखें या हमसे संपर्क करें।"],
    preparing: ["तैयार किया जा रहा है", "EPIC आपका ऑर्डर तैयार कर रहा है। अगला अपडेट देखने के लिए बाद में फिर जाँचें।"],
    waiting: ["पुष्टि की प्रतीक्षा", "यह ऑर्डर भुगतान या पुष्टि की प्रतीक्षा में है। सहायता के लिए हमसे संपर्क करें।"],
    attention: ["ध्यान देने की ज़रूरत", "इस ऑर्डर की जाँच ज़रूरी है। मदद के लिए कृपया हमसे संपर्क करें।"],
    updated: ["स्थिति अपडेट हुई", "आपके ऑर्डर की स्थिति अपडेट हुई है। अगले कदम में मदद चाहिए तो हमसे संपर्क करें।"],
  },
  zh: {
    complete: ["已完成", "EPIC 已将此订单标记为完成。如果您还没有收到包裹，请使用下方物流链接查询或联系我们。"],
    preparing: ["正在准备", "EPIC 正在准备您的订单。请稍后再查看后续更新。"],
    waiting: ["等待确认", "此订单正在等待付款或确认。如需帮助，请联系我们。"],
    attention: ["需要协助", "此订单需要进一步确认。请联系我们为您查询。"],
    updated: ["状态已更新", "订单状态已更新。如需了解下一步，请联系我们。"],
  },
  ko: {
    complete: ["완료", "EPIC에서 이 주문을 완료로 표시했습니다. 아직 받지 못하셨다면 아래 배송 조회 링크를 이용하거나 문의해 주세요."],
    preparing: ["준비 중", "EPIC에서 주문을 준비하고 있습니다. 다음 업데이트는 나중에 다시 확인해 주세요."],
    waiting: ["확인 대기 중", "결제 또는 주문 확인을 기다리는 중입니다. 도움이 필요하면 문의해 주세요."],
    attention: ["확인이 필요해요", "이 주문을 추가로 확인해야 합니다. 문의해 주시면 도와드리겠습니다."],
    updated: ["상태 업데이트됨", "주문 상태가 업데이트되었습니다. 다음 단계에 도움이 필요하면 문의해 주세요."],
  },
  ja: {
    complete: ["完了", "EPICで注文を完了として処理しました。まだ届いていない場合は、下の配送リンクを確認するかお問い合わせください。"],
    preparing: ["準備中", "EPICで注文を準備しています。次の更新は後ほどご確認ください。"],
    waiting: ["確認待ち", "お支払いまたは注文確認を待っています。サポートが必要な場合はお問い合わせください。"],
    attention: ["確認が必要です", "注文の確認が必要です。サポートいたしますのでお問い合わせください。"],
    updated: ["注文状況を確認中", "最新の状況はお問い合わせください。"],
  },
} as const;

export function getSupportOrderStatusCopy(lang: string, status: string): { label: string; description: string } {
  const copy = ORDER_STATUS_COPY[lang as keyof typeof ORDER_STATUS_COPY] ?? ORDER_STATUS_COPY.en;
  const key = status.trim().toLowerCase();
  const category = key === "completed" ? "complete"
    : key === "processing" ? "preparing"
    : key === "pending" || key === "on-hold" || key === "on_hold" ? "waiting"
    : key === "cancelled" || key === "canceled" || key === "failed" || key === "refunded" ? "attention"
    : "updated";
  const [label, description] = copy[category];
  return { label, description };
}

/** Validate browser Origin against public host configuration, not the proxy's internal request URL. */
export function isAllowedSupportChatOrigin(
  origin: string | null,
  allowedHostnames: readonly string[],
  isProduction: boolean,
): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin || parsed.username || parsed.password) return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!isProduction && LOCAL_HOSTNAMES.has(hostname)) {
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  }

  return parsed.protocol === "https:"
    && parsed.port === ""
    && allowedHostnames.some((allowed) => allowed.trim().toLowerCase() === hostname);
}

export type SupportChatPayload = {
  message: string;
  lang: string;
  sessionId: string;
  requestId: string;
  turnstileToken: string;
  context: Array<{ role: "user" | "assistant"; content: string }>;
  productRefs: SupportProductFilters;
};

export function buildSupportChatContext(
  messages: ReadonlyArray<{ role: "user" | "assistant"; content: string; orderCode?: boolean; order?: unknown; productSearch?: boolean }>,
): SupportChatPayload["context"] {
  return messages
    .filter((message) => !message.orderCode && !message.order && !message.productSearch && message.content.trim()
      && !looksLikeOrderCode(message.content)
      && !/(?:\b(?:VND|VNĐ)\b|₫|\bđ\b|\b\d{1,3}(?:[., ]\d{3})+\s*(?:vnd|đ|₫)|(?:price|prices|cost|gia|цена|价格|가격|価格|मूल्य).{0,32}\d|\d.{0,16}(?:price|prices|cost|gia|цена|价格|가격|価格|मूल्य))/iu.test(message.content))
    .slice(-SUPPORT_CHAT_MAX_CONTEXT_MESSAGES)
    .map(({ role, content }) => ({ role, content: content.trim().slice(0, SUPPORT_CHAT_MAX_MESSAGE_LENGTH) }));
}

/** Restore a safe, bounded conversation from this browser tab's session storage. */
export function parseStoredSupportChatHistory(value: string | null): SupportChatPayload["context"] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const messages = parsed.flatMap((item): Array<{ role: "user" | "assistant"; content: string; orderCode?: boolean; order?: unknown; productSearch?: boolean }> => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return [];
      const entry = item as Record<string, unknown>;
      if ((entry.role !== "user" && entry.role !== "assistant") || typeof entry.content !== "string") return [];
      return [{
        role: entry.role,
        content: entry.content,
        ...(entry.orderCode === true ? { orderCode: true } : {}),
        ...(entry.order !== undefined ? { order: entry.order } : {}),
        ...(entry.productSearch === true ? { productSearch: true } : {}),
      }];
    });
    return buildSupportChatContext(messages);
  } catch {
    return [];
  }
}

export function parseSupportChatPayload(value: unknown): SupportChatPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.message !== "string" || typeof body.lang !== "string"
    || typeof body.sessionId !== "string" || typeof body.requestId !== "string"
    || typeof body.turnstileToken !== "string") return null;

  const message = body.message.trim();
  const contextInput = Array.isArray(body.context) ? body.context : [];
  if (!message || message.length > SUPPORT_CHAT_MAX_MESSAGE_LENGTH
    || !isSupportedLocale(body.lang) || !/^[A-Za-z0-9_-]{16,80}$/.test(body.sessionId)
    || !/^[A-Za-z0-9_-]{16,80}$/.test(body.requestId)
    || body.turnstileToken.length > 2048 || contextInput.length > SUPPORT_CHAT_MAX_CONTEXT_MESSAGES) return null;

  const context: SupportChatPayload["context"] = [];
  for (const item of contextInput) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const entry = item as Record<string, unknown>;
    if ((entry.role !== "user" && entry.role !== "assistant") || typeof entry.content !== "string"
      || !entry.content.trim() || entry.content.length > SUPPORT_CHAT_MAX_MESSAGE_LENGTH) return null;
    context.push({ role: entry.role, content: entry.content.trim() });
  }

  return { message, lang: body.lang, sessionId: body.sessionId, requestId: body.requestId,
    turnstileToken: body.turnstileToken, context, productRefs: parseSupportProductFilters(body.productRefs) };
}

export function looksLikeOrderCode(message: string): boolean {
  return /(?:#?EPIC-[A-HJ-NP-Z2-9]{6})/i.test(message);
}
