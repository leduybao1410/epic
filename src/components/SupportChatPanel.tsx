"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import { Turnstile } from "@/components/Turnstile";
import { buildSupportChatContext, getSupportOrderStatusCopy, parseStoredSupportChatHistory } from "@/lib/support-chat";
import { isCoffeeProductQuestion, type SupportProductCard } from "@/lib/support-products";

type Props = { lang: string; initialDraft?: string; onClose: () => void };
type OrderSummary = { status: string; trackingCode?: string; trackingUrl?: string; expectedDelivery?: string };
type Message = { role: "user" | "assistant"; content: string; orderCode?: boolean; order?: OrderSummary; products?: SupportProductCard[]; productSearch?: boolean; catalogLink?: string };

const COPY: Record<string, { title:string; intro:string; privacy:string; placeholder:string; send:string; close:string; verify:string; error:string; busy:string; suggestions:string[]; contact:string; orderStatus:string; trackingCode:string; expectedDelivery:string; trackShipment:string; viewProduct:string; browseCoffee:string; inStock:string; soldOut:string; priceUnavailable:string; morePacks:string; notes:string; origin:string }> = {
  en:{title:"EPIC support",intro:"Ask about our coffee, café or services. I can also help track an order.",privacy:"We save redacted chats for support review for up to 30 days. Please don't share passwords, payment details, or verification codes.",placeholder:"Type your question…",send:"Send",close:"Close chat",verify:"Complete the quick security check to send a message.",error:"I couldn't send that just now. Please try again or contact our team.",busy:"Thinking…",suggestions:["How can I track an order?","Which coffee suits espresso?","What are your opening hours?","How do Ethiopia and Brazil differ in flavor?","Which coffee has chocolate notes and low acidity?","What pack sizes and prices are available?","Do you offer samples or wholesale for cafés?"],contact:"Contact our team",orderStatus:"Order status",trackingCode:"Shipment code",expectedDelivery:"Expected delivery",trackShipment:"Track shipment",viewProduct:"View product",browseCoffee:"Browse coffee",inStock:"In stock",soldOut:"Sold out",priceUnavailable:"Check product page for price and sizes",morePacks:"Pack sizes",notes:"Tasting notes",origin:"Origin"},
  vi:{title:"Hỗ trợ EPIC",intro:"Hỏi về cà phê, quán hoặc dịch vụ. Tôi cũng có thể hỗ trợ tra cứu đơn.",privacy:"EPIC lưu hội thoại đã che thông tin nhạy cảm tối đa 30 ngày để hỗ trợ khách hàng. Vui lòng không gửi mật khẩu, thông tin thanh toán hoặc mã xác minh.",placeholder:"Nhập câu hỏi…",send:"Gửi",close:"Đóng chat",verify:"Vui lòng hoàn tất bước xác minh để gửi tin nhắn.",error:"Chưa gửi được tin nhắn. Vui lòng thử lại hoặc liên hệ EPIC.",busy:"Đang trả lời…",suggestions:["Tra cứu đơn hàng thế nào?","Cà phê nào phù hợp pha espresso?","Quán mở cửa lúc mấy giờ?","Arabica Ethiopia và Brazil khác nhau thế nào?","Có loại nào vị chocolate, ít chua không?","Cà phê hiện có những quy cách và mức giá nào?","EPIC có gửi mẫu thử hoặc báo giá sỉ cho quán không?"],contact:"Liên hệ EPIC",orderStatus:"Trạng thái đơn hàng",trackingCode:"Mã vận đơn",expectedDelivery:"Dự kiến giao",trackShipment:"Theo dõi vận chuyển",viewProduct:"Xem sản phẩm",browseCoffee:"Xem cà phê",inStock:"Còn hàng",soldOut:"Tạm hết hàng",priceUnavailable:"Xem trang sản phẩm để biết giá và trọng lượng",morePacks:"Quy cách",notes:"Hương vị",origin:"Nguồn gốc"},
  ru:{title:"Поддержка EPIC",intro:"Спросите о кофе, кафе или услугах. Также помогу отследить заказ.",privacy:"EPIC хранит очищенные от чувствительных данных чаты до 30 дней для поддержки клиентов. Не отправляйте пароли, платёжные данные и коды подтверждения.",placeholder:"Ваш вопрос…",send:"Отправить",close:"Закрыть чат",verify:"Пройдите проверку безопасности, чтобы отправить сообщение.",error:"Не удалось отправить сообщение. Попробуйте ещё раз или свяжитесь с нами.",busy:"Готовлю ответ…",suggestions:["Как отследить заказ?","Какой кофе подходит для эспрессо?","Когда вы открыты?","Чем отличаются по вкусу кофе из Эфиопии и Бразилии?","Какой кофе с шоколадными нотами и низкой кислотностью?","Какие есть упаковки и актуальные цены?","Есть ли образцы и оптовые цены для кафе?"],contact:"Связаться с нами",orderStatus:"Статус заказа",trackingCode:"Номер отправления",expectedDelivery:"Ожидаемая доставка",trackShipment:"Отследить отправление",viewProduct:"Подробнее о кофе",browseCoffee:"Выбрать кофе",inStock:"В наличии",soldOut:"Нет в наличии",priceUnavailable:"Проверьте цену и вес на странице товара",morePacks:"Фасовки",notes:"Вкусовые ноты",origin:"Происхождение"},
  hi:{title:"EPIC सहायता",intro:"कॉफी, कैफ़े या सेवाओं के बारे में पूछें। ऑर्डर ट्रैक करने में भी मदद मिलेगी।",privacy:"EPIC सहायता के लिए संवेदनशील जानकारी हटाकर चैट को 30 दिनों तक रखता है। पासवर्ड, भुगतान विवरण या सत्यापन कोड साझा न करें।",placeholder:"अपना सवाल लिखें…",send:"भेजें",close:"चैट बंद करें",verify:"संदेश भेजने के लिए सुरक्षा जाँच पूरी करें।",error:"अभी संदेश नहीं भेजा जा सका। फिर कोशिश करें या हमसे संपर्क करें।",busy:"जवाब तैयार हो रहा है…",suggestions:["ऑर्डर कैसे ट्रैक करें?","एस्प्रेसो के लिए कौन सी कॉफी अच्छी है?","आपके खुलने का समय क्या है?","इथियोपिया और ब्राज़ील की कॉफी के स्वाद में क्या अंतर है?","चॉकलेट जैसे स्वाद और कम खटास वाली कॉफी कौन सी है?","कौन से पैक आकार और कीमतें उपलब्ध हैं?","क्या कैफ़े के लिए सैंपल और थोक कीमतें मिलती हैं?"],contact:"संपर्क करें",orderStatus:"ऑर्डर की स्थिति",trackingCode:"शिपमेंट कोड",expectedDelivery:"अनुमानित डिलीवरी",trackShipment:"शिपमेंट ट्रैक करें",viewProduct:"उत्पाद देखें",browseCoffee:"कॉफी देखें",inStock:"उपलब्ध",soldOut:"स्टॉक में नहीं",priceUnavailable:"कीमत और पैक के लिए उत्पाद पेज देखें",morePacks:"पैक आकार",notes:"स्वाद नोट्स",origin:"मूल स्थान"},
  zh:{title:"EPIC 客服",intro:"欢迎咨询咖啡、门店或服务，也可以查询订单。",privacy:"EPIC 会保留已遮盖敏感信息的聊天记录，最长 30 天用于客户支持。请勿发送密码、支付信息或验证码。",placeholder:"请输入问题…",send:"发送",close:"关闭聊天",verify:"请完成安全验证后发送消息。",error:"暂时无法发送，请重试或联系 EPIC。",busy:"正在回复…",suggestions:["如何查询订单？","哪款咖啡适合做浓缩？","营业时间是什么？","埃塞俄比亚和巴西咖啡的风味有什么不同？","哪款咖啡有巧克力风味且酸度较低？","目前有哪些包装规格和价格？","咖啡馆可以申请样品或批发报价吗？"],contact:"联系 EPIC",orderStatus:"订单状态",trackingCode:"物流单号",expectedDelivery:"预计送达",trackShipment:"查询物流",viewProduct:"查看商品",browseCoffee:"浏览咖啡",inStock:"有货",soldOut:"暂时缺货",priceUnavailable:"请在商品页面查看价格和规格",morePacks:"包装规格",notes:"风味",origin:"产地"},
  ko:{title:"EPIC 고객 지원",intro:"커피, 카페, 서비스에 관해 질문하거나 주문을 조회해 보세요.",privacy:"EPIC은 고객 지원을 위해 민감 정보를 가린 대화를 최대 30일 보관합니다. 비밀번호, 결제 정보, 인증 코드는 보내지 마세요.",placeholder:"질문을 입력하세요…",send:"보내기",close:"채팅 닫기",verify:"메시지를 보내려면 보안 확인을 완료해 주세요.",error:"메시지를 보내지 못했습니다. 다시 시도하거나 문의해 주세요.",busy:"답변 중…",suggestions:["주문을 어떻게 조회하나요?","에스프레소에 어떤 커피가 좋나요?","영업시간은 어떻게 되나요?","에티오피아와 브라질 커피는 맛이 어떻게 다른가요?","초콜릿 향이 나고 산미가 낮은 커피는 무엇인가요?","현재 어떤 용량과 가격이 있나요?","카페용 샘플이나 도매 견적도 받을 수 있나요?"],contact:"문의하기",orderStatus:"주문 상태",trackingCode:"운송장 번호",expectedDelivery:"예상 배송일",trackShipment:"배송 조회",viewProduct:"상품 보기",browseCoffee:"커피 보기",inStock:"재고 있음",soldOut:"품절",priceUnavailable:"가격과 용량은 상품 페이지에서 확인해 주세요",morePacks:"용량",notes:"풍미 노트",origin:"원산지"},
  ja:{title:"EPICサポート",intro:"コーヒー、カフェ、サービスについて質問できます。注文の追跡も可能です。",privacy:"EPICはサポートのため、機密情報を伏せた会話を最長30日間保存します。パスワード、決済情報、確認コードは送らないでください。",placeholder:"質問を入力…",send:"送信",close:"閉じる",verify:"送信するにはセキュリティ確認を完了してください。",error:"送信できませんでした。再試行するかお問い合わせください。",busy:"回答中…",suggestions:["注文を追跡するには？","エスプレッソに合うコーヒーは？","営業時間を教えてください","エチオピアとブラジルのコーヒーは味がどう違いますか？","チョコレートの風味で酸味が少ないコーヒーはありますか？","現在のサイズと価格を教えてください","カフェ向けのサンプルや卸価格はありますか？"],contact:"お問い合わせ",orderStatus:"注文状況",trackingCode:"送り状番号",expectedDelivery:"お届け予定",trackShipment:"配送状況を確認",viewProduct:"商品を見る",browseCoffee:"コーヒーを見る",inStock:"在庫あり",soldOut:"在庫切れ",priceUnavailable:"価格と内容量は商品ページをご確認ください",morePacks:"内容量",notes:"風味",origin:"産地"},
};

function id() { return crypto.randomUUID().replace(/-/g, ""); }
function isOrder(text: string) { return /EPIC-[A-HJ-NP-Z2-9]{6}/i.test(text); }

function renderMessageContent(content: string) {
  const urlPattern = /https?:\/\/[^\s<>"']+/gi;
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const match of content.matchAll(urlPattern)) {
    const rawUrl = match[0];
    let url = rawUrl;
    while (/[.,!?;:]$/.test(url)) url = url.slice(0, -1);
    while (/[)\]}]$/.test(url) && (url.match(/[([{]/g)?.length ?? 0) < (url.match(/[)\]}]/g)?.length ?? 0)) url = url.slice(0, -1);
    if (!url) continue;

    const start = match.index ?? 0;
    if (start > cursor) parts.push(content.slice(cursor, start));
    parts.push(<a key={`${start}-${url}`} href={url} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-orange-dark underline underline-offset-2 hover:text-ink focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-orange">{url}</a>);
    cursor = start + url.length;
  }

  if (cursor < content.length) parts.push(content.slice(cursor));
  return parts.length ? parts : content;
}

export default function SupportChatPanel({ lang, initialDraft, onClose }: Props) {
  const t = COPY[lang] ?? COPY.en;
  const [messages, setMessages] = useState<Message[]>(() => {
    try { return parseStoredSupportChatHistory(sessionStorage.getItem(`epic.support.history.${lang}`)).map((turn) => ({ ...turn })); }
    catch { return []; }
  });
  const [value, setValue] = useState(initialDraft ?? "");
  const [token, setToken] = useState("");
  const [captchaVersion, setCaptchaVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const historyStorageKey = `epic.support.history.${lang}`;
  const [sessionId] = useState(() => {
    const key = "epic.support.session";
    try { const saved = sessionStorage.getItem(key); if (saved && /^[A-Za-z0-9_-]{16,80}$/.test(saved)) return saved; const next = id(); sessionStorage.setItem(key, next); return next; }
    catch { return id(); }
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  function handleDialogKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.getAttribute("aria-hidden") !== "true" && element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  }

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    try {
      const history = buildSupportChatContext(messages);
      if (history.length) sessionStorage.setItem(historyStorageKey, JSON.stringify(history));
      else sessionStorage.removeItem(historyStorageKey);
    } catch { /* chat still works when session storage is unavailable */ }
  }, [historyStorageKey, messages]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [messages, busy]);

  async function send(text = value) {
    const message = text.trim();
    if (!message || busy || !token) return;
    setError(""); setBusy(true); setValue(""); setToken("");
    const orderCode = isOrder(message);
    const previousProducts = [...messages].reverse().find((item) => item.products?.length)?.products ?? [];
    const productFollowup = /^(?:\d+(?:\.\d+)?\s*(?:g|kg)|anything cheaper|cheaper|lower budget|under\s+\d|below\s+\d|budget\s+\d|compare (?:those|these|both|them)(?: two)?|which of those|those two|500g\??|1kg\??|còn loại nào|rẻ hơn|so sánh (?:hai|2)|còn 500g|500g không|còn dưới \d|dưới \d|còn loại rẻ hơn|还有更便宜|比较这两个|更便宜|500克|1千克|더 저렴|둘을 비교|500g|1kg|もっと安い|この二つを比較|500g|1kg)\??$/i.test(message);
    const productRefs = productFollowup ? { slugs: previousProducts.slice(0, 3).map((product) => product.slug) } : { slugs: [] as string[] };
    const next: Message[] = [...messages, { role: "user", content: message, orderCode, productSearch: productRefs.slugs.length > 0 || isCoffeeProductQuestion(message) }];
    setMessages(next);
    const context = buildSupportChatContext(messages);
    try {
      const response = await fetch("/api/support/chat", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ message, lang, sessionId, requestId: id(), turnstileToken: token, context, productRefs }) });
      const data = await response.json();
      if (!response.ok) throw new Error("chat request failed");
      const order = data.kind === "order" && typeof data.status === "string" ? {
        status: data.status,
        trackingCode: typeof data.trackingCode === "string" ? data.trackingCode : undefined,
        trackingUrl: typeof data.trackingUrl === "string" ? data.trackingUrl : undefined,
        expectedDelivery: typeof data.expectedDelivery === "string" ? data.expectedDelivery : undefined,
      } : undefined;
      const products = data.kind === "products" && Array.isArray(data.products) ? data.products as SupportProductCard[] : undefined;
      const catalogLink = typeof data.contactUrl === "string" && data.contactUrl === `/${lang}/coffee` ? data.contactUrl : undefined;
      setMessages((current) => [...current, { role: "assistant", content: typeof data.output === "string" ? data.output : "", order, products, catalogLink, productSearch: Boolean(products?.length) }]);
    } catch { setError(t.error); }
    finally { setBusy(false); setCaptchaVersion((n) => n + 1); }
  }

  return <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/25 p-0 sm:items-end sm:bg-transparent sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="support-chat-title" onKeyDown={handleDialogKeyDown} className="flex h-[min(680px,100dvh)] w-full flex-col overflow-hidden rounded-t-2xl border border-ink/10 bg-kraft text-ink shadow-lift sm:h-[min(680px,calc(100dvh-2.5rem))] sm:max-w-[390px] sm:rounded-2xl">
      <header className="flex items-center justify-between border-b border-ink/10 bg-white/70 px-5 py-4">
        <div><p className="eyebrow">EPIC COFFEE ROASTER</p><h2 id="support-chat-title" className="font-display text-xl">{t.title}</h2></div>
        <button type="button" onClick={onClose} aria-label={t.close} className="grid h-11 w-11 place-items-center rounded-full hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-orange"><span aria-hidden="true" className="text-2xl">×</span></button>
      </header>
      <div ref={listRef} aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
        {!messages.length && <div className="space-y-4"><p className="rounded-xl border border-orange/20 bg-orange/5 p-3 text-xs leading-5 text-ink/75">{t.privacy}</p><p className="max-w-[90%] rounded-2xl rounded-tl-sm bg-white p-3 text-sm leading-6 shadow-sm">{t.intro}</p><div className="flex flex-col items-start gap-2">{t.suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={!token || busy} onClick={() => void send(suggestion)} className="min-h-11 rounded-full border border-ink/15 bg-white px-3 text-left text-sm hover:border-orange focus-visible:outline-2 focus-visible:outline-orange disabled:opacity-50">{suggestion}</button>)}</div></div>}
        {messages.map((item, i) => <div key={`${i}-${item.role}`} className={`max-w-[88%] rounded-2xl px-3 py-2.5 text-sm leading-6 ${item.role === "user" ? "ml-auto rounded-tr-sm bg-ink text-kraft" : "rounded-tl-sm bg-white shadow-sm"}`}>
          <span className="whitespace-pre-wrap">{renderMessageContent(item.content)}</span>
          {item.catalogLink && <p className="mt-2"><a href={item.catalogLink} className="font-semibold underline underline-offset-2">{t.browseCoffee}</a></p>}
          {item.order && <div role="group" aria-label={t.orderStatus} className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold uppercase tracking-wide text-ink/60">{t.orderStatus}</span><span className="rounded-full border border-orange/30 bg-orange/10 px-2.5 py-1 text-xs font-semibold text-ink">{getSupportOrderStatusCopy(lang, item.order.status).label}</span></div>
            <p>{getSupportOrderStatusCopy(lang, item.order.status).description}</p>
            {item.order.trackingCode && <p className="break-all text-xs text-ink/70">{t.trackingCode}: <span className="font-semibold text-ink">{item.order.trackingCode}</span></p>}
            {item.order.expectedDelivery && <p className="text-xs text-ink/70">{t.expectedDelivery}: <span className="font-semibold text-ink">{item.order.expectedDelivery}</span></p>}
            {item.order.trackingUrl && <a href={item.order.trackingUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-ink px-3 py-2 font-semibold text-white underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-orange">{t.trackShipment}<span aria-hidden="true" className="ml-1">↗</span></a>}
          </div>}
          {item.products?.length ? <div className="mt-3 grid gap-3" aria-label={t.viewProduct}>
            {item.products.map((product) => <article key={product.slug} className="overflow-hidden rounded-xl border border-ink/10 bg-white shadow-sm">
              {product.image && <div className="relative h-36 w-full bg-kraft"><Image src={product.image} alt="" fill sizes="(max-width: 640px) 80vw, 320px" className="object-cover" unoptimized /></div>}
              <div className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2"><h3 className="font-semibold leading-5">{product.name}</h3><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${product.inStock ? "bg-green-50 text-green-800" : "bg-orange/10 text-ink"}`}>{product.inStock ? t.inStock : t.soldOut}</span></div>
                {product.origin && <p className="text-xs text-ink/65">{t.origin}: {product.origin}</p>}
                {product.description && <p className="text-xs leading-5 text-ink/75">{product.description}</p>}
                {product.notes && <p className="text-xs leading-5"><span className="font-semibold">{t.notes}:</span> {product.notes}</p>}
                {product.packs.length ? <div className="space-y-2">
                  <p className="text-sm font-semibold">{product.packs.find((pack) => pack.inStock) ? `${product.packs.find((pack) => pack.inStock)!.weightLabel} · ${new Intl.NumberFormat(lang, { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(product.packs.find((pack) => pack.inStock)!.priceVnd)}` : t.soldOut}</p>
                  {product.packs.length > 1 && <details className="text-xs"><summary className="min-h-11 cursor-pointer py-2 font-medium underline underline-offset-2">{t.morePacks}</summary><ul className="space-y-1 pb-1">{product.packs.map((pack) => <li key={`${pack.weightGrams}-${pack.priceVnd}`} className="flex justify-between gap-3"><span>{pack.weightLabel} · {pack.inStock ? t.inStock : t.soldOut}</span><span>{new Intl.NumberFormat(lang, { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(pack.priceVnd)}</span></li>)}</ul></details>}
                </div> : <p className="text-xs text-ink/65">{t.priceUnavailable}</p>}
                <a href={product.url} aria-label={`${t.viewProduct}: ${product.name}`} className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-ink px-3 py-2 text-center font-semibold !text-kraft hover:underline focus-visible:outline-2 focus-visible:outline-orange">{t.viewProduct}<span aria-hidden="true" className="ml-1">↗</span></a>
              </div>
            </article>)}
          </div> : null}
        </div>)}
        {busy && <p className="text-sm text-ink/60" role="status">{t.busy}</p>}
        {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{error}</p>}
      </div>
      <footer className="space-y-2 border-t border-ink/10 bg-white/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <form onSubmit={(event) => { event.preventDefault(); void send(); }} className="flex gap-2">
          <input ref={inputRef} value={value} onChange={(event) => setValue(event.target.value)} maxLength={1000} placeholder={t.placeholder} aria-label={t.placeholder} className="min-w-0 flex-1 rounded-xl border border-ink/15 bg-white px-3 py-3 text-base outline-none focus:border-orange focus:ring-2 focus:ring-orange/20" />
          <button disabled={busy || !token || !value.trim()} className="min-h-12 rounded-xl bg-orange px-4 text-sm font-semibold text-white hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50">{t.send}</button>
        </form>
        <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-ink/60"><span>{t.verify}</span><a href={`/${lang}/contact`} className="shrink-0 underline underline-offset-2">{t.contact}</a></div>
        <div className="min-h-[1px]"><Turnstile key={captchaVersion} action="support_chat" onVerify={setToken} onError={() => setToken("")} /></div>
      </footer>
    </section>
  </div>;
}
