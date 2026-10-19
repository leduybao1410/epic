"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useI18n } from "@/i18n/use-locale";
import { getSupportLauncherClearance, getSupportSuggestionKey, isCompactSupportControl, isSupportChatDistractionSensitivePath, supportLauncherOverlapsControl, type SupportSuggestionKey } from "@/lib/support-chat-launcher";
import { hasActiveUiOverlay, setUiOverlayActive, UI_OVERLAY_CHANGE_EVENT } from "@/lib/ui-overlays";
import SupportChatMascot from "@/components/SupportChatMascot";

function ChatPanelLoading() {
  const { locale } = useI18n();
  const loading: Record<string, string> = {
    en: "Opening EPIC support…", vi: "Đang mở hỗ trợ EPIC…", ru: "Открываем поддержку EPIC…",
    hi: "EPIC सहायता खुल रही है…", zh: "正在打开 EPIC 客服…", ko: "EPIC 고객 지원을 여는 중…", ja: "EPICサポートを開いています…",
  };
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/20" role="status" aria-live="polite"><span className="rounded-full bg-kraft px-4 py-3 text-sm text-ink shadow-lift">{loading[locale] ?? loading.en}</span></div>;
}

const ChatPanel = dynamic(() => import("@/components/SupportChatPanel"), {
  ssr: false,
  loading: () => <ChatPanelLoading />,
});

const ENABLED = process.env.NEXT_PUBLIC_SUPPORT_CHAT_ENABLED === "true";
const SEEN_KEY = "epic.support.mascot_seen";
const GREETED_KEY = "epic.support.mascot_greeted";

const COPY: Record<string, { label: string; badge: string; dismiss: string; coffee: string; cafe: string; wholesale: string; tracking: string; general: string }> = {
  en: { label: "EPIC AI coffee assistant", badge: "EPIC AI support", dismiss: "Dismiss suggestion", coffee: "Which coffee suits espresso?", cafe: "What are your opening hours?", wholesale: "Do you offer samples or wholesale for cafés?", tracking: "How can I track an order?", general: "Need help choosing your coffee?" },
  vi: { label: "Trợ lý AI EPIC", badge: "Hỗ trợ EPIC AI", dismiss: "Đóng gợi ý", coffee: "Cà phê nào phù hợp pha espresso?", cafe: "Quán mở cửa lúc mấy giờ?", wholesale: "EPIC có gửi mẫu thử hoặc báo giá sỉ không?", tracking: "Tra cứu đơn hàng thế nào?", general: "Bạn cần tư vấn chọn cà phê?" },
  ru: { label: "Помощник EPIC с ИИ", badge: "Поддержка EPIC AI", dismiss: "Скрыть подсказку", coffee: "Какой кофе подходит для эспрессо?", cafe: "Когда вы открыты?", wholesale: "Есть ли образцы и оптовые цены?", tracking: "Как отследить заказ?", general: "Помочь выбрать кофе?" },
  hi: { label: "EPIC AI कॉफी सहायक", badge: "EPIC AI सहायता", dismiss: "सुझाव बंद करें", coffee: "एस्प्रेसो के लिए कौन सी कॉफी अच्छी है?", cafe: "आपके खुलने का समय क्या है?", wholesale: "क्या सैंपल और थोक कीमतें मिलती हैं?", tracking: "ऑर्डर कैसे ट्रैक करें?", general: "कॉफी चुनने में मदद चाहिए?" },
  zh: { label: "EPIC AI 咖啡助手", badge: "EPIC AI 客服", dismiss: "关闭建议", coffee: "哪款咖啡适合做浓缩？", cafe: "营业时间是什么？", wholesale: "可以申请样品或批发报价吗？", tracking: "如何查询订单？", general: "需要帮忙挑选咖啡吗？" },
  ko: { label: "EPIC AI 커피 도우미", badge: "EPIC AI 지원", dismiss: "제안 닫기", coffee: "에스프레소에 어떤 커피가 좋나요?", cafe: "영업시간은 어떻게 되나요?", wholesale: "샘플이나 도매 견적을 받을 수 있나요?", tracking: "주문을 어떻게 조회하나요?", general: "커피 선택을 도와드릴까요?" },
  ja: { label: "EPIC AIコーヒー案内", badge: "EPIC AIサポート", dismiss: "提案を閉じる", coffee: "エスプレッソに合うコーヒーは？", cafe: "営業時間を教えてください", wholesale: "サンプルや卸価格はありますか？", tracking: "注文を追跡するには？", general: "コーヒー選びをお手伝いしますか？" },
};

function readSeen() {
  try { return window.sessionStorage.getItem(SEEN_KEY) === "1"; } catch { return false; }
}

function markSeen() {
  try { window.sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* in-memory state still prevents repeat while this layout is mounted */ }
}

function readGreeted() {
  try { return window.sessionStorage.getItem(GREETED_KEY) === "1"; } catch { return false; }
}

function markGreeted() {
  try { window.sessionStorage.setItem(GREETED_KEY, "1"); } catch { /* in-memory state still prevents repeat while this layout is mounted */ }
}

function promptFor(copy: (typeof COPY)[string], key: SupportSuggestionKey) {
  return copy[key];
}

export default function SupportChat() {
  const { locale } = useI18n();
  const pathname = usePathname();
  const copy = COPY[locale] ?? COPY.en;
  const prompt = promptFor(copy, getSupportSuggestionKey(pathname));
  const restrictedPage = isSupportChatDistractionSensitivePath(pathname);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const seenInMemory = useRef(false);
  const greetedInMemory = useRef(false);
  const remainingMs = useRef(15_000);
  const [open, setOpen] = useState(false);
  const [initialDraft, setInitialDraft] = useState<string | undefined>();
  const [suggestionVisible, setSuggestionVisible] = useState(false);
  const [suggestionPaused, setSuggestionPaused] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [lowerClearance, setLowerClearance] = useState(112);
  const [controlObstructed, setControlObstructed] = useState(false);
  const greetingTimer = useRef<number | null>(null);
  const greetingRemainingMs = useRef(2_400);
  const greetingStartedAt = useRef<number | null>(null);

  const greet = useCallback(() => {
    if (restrictedPage) return;
    greetedInMemory.current = true;
    markGreeted();
    if (greetingTimer.current !== null) window.clearTimeout(greetingTimer.current);
    greetingRemainingMs.current = 2_400;
    setGreeting(true);
    if (!pageVisible) return;
    greetingStartedAt.current = Date.now();
    greetingTimer.current = window.setTimeout(() => {
      setGreeting(false);
      greetingTimer.current = null;
      greetingStartedAt.current = null;
      greetingRemainingMs.current = 2_400;
    }, greetingRemainingMs.current);
  }, [pageVisible, restrictedPage]);

  useEffect(() => {
    const updateOverlays = () => setOverlayOpen(hasActiveUiOverlay());
    updateOverlays();
    window.addEventListener(UI_OVERLAY_CHANGE_EVENT, updateOverlays);
    return () => window.removeEventListener(UI_OVERLAY_CHANGE_EVENT, updateOverlays);
  }, []);

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === "visible");
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  useEffect(() => {
    setUiOverlayActive("support-chat", open);
    return () => setUiOverlayActive("support-chat", false);
  }, [open]);

  useEffect(() => {
    const updateControlOverlap = () => {
      const launcher = document.querySelector<HTMLElement>("[data-support-chat-mascot]");
      if (!launcher) {
        setControlObstructed(false);
        return;
      }
      const launcherRect = launcher.getBoundingClientRect();
      const bubble = document.querySelector<HTMLElement>(".support-chat-suggestion");
      const bubbleRect = bubble?.getBoundingClientRect();
      const blocked = Array.from(document.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="button"]',
      )).some((control) => {
        if (launcher.contains(control) || control.closest("[data-support-chat-launcher]")) return false;
        if (control.getAttribute("aria-hidden") === "true" || control.closest('[aria-hidden="true"], [inert]')) return false;
        const style = getComputedStyle(control);
        if (style.display === "none" || style.visibility === "hidden") return false;
        const rect = control.getBoundingClientRect();
        if (!isCompactSupportControl(rect, window.innerWidth)) return false;
        const overlapsMascot = supportLauncherOverlapsControl(launcherRect, rect);
        const overlapsBubble = bubbleRect ? supportLauncherOverlapsControl(bubbleRect, rect) : false;
        return overlapsMascot || overlapsBubble;
      });
      setControlObstructed(blocked);
    };
    updateControlOverlap();
    window.addEventListener("resize", updateControlOverlap);
    window.addEventListener("scroll", updateControlOverlap, { passive: true });
    const mutation = typeof MutationObserver === "undefined" ? null : new MutationObserver(updateControlOverlap);
    if (document.body) mutation?.observe(document.body, { attributes: true, attributeFilter: ["aria-hidden", "class", "style", "disabled"], childList: true, subtree: true });
    return () => {
      window.removeEventListener("resize", updateControlOverlap);
      window.removeEventListener("scroll", updateControlOverlap);
      mutation?.disconnect();
    };
  }, [open, overlayOpen, suggestionVisible, pathname]);

  useEffect(() => () => {
    if (greetingTimer.current !== null) window.clearTimeout(greetingTimer.current);
  }, []);

  useEffect(() => {
    if (!pageVisible || controlObstructed || restrictedPage || readSeen() || seenInMemory.current) return;
    const timer = window.setTimeout(() => {
      if (hasActiveUiOverlay() || document.visibilityState !== "visible") return;
      seenInMemory.current = true;
      markSeen();
      remainingMs.current = 15_000;
      setSuggestionVisible(true);
      greet();
    }, 8_000);
    return () => window.clearTimeout(timer);
  }, [pageVisible, controlObstructed, restrictedPage, pathname, overlayOpen, greet]);

  useEffect(() => {
    if (!suggestionVisible || suggestionPaused || !pageVisible || controlObstructed) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => {
      setSuggestionVisible(false);
      remainingMs.current = 15_000;
    }, remainingMs.current);
    return () => {
      window.clearTimeout(timer);
      remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt));
    };
  }, [suggestionVisible, suggestionPaused, pageVisible, controlObstructed]);

  useEffect(() => {
    if (!pageVisible || controlObstructed || restrictedPage || readGreeted() || greetedInMemory.current) return;
    const timer = window.setTimeout(() => {
      if (!hasActiveUiOverlay() && document.visibilityState === "visible") greet();
    }, 100);
    return () => window.clearTimeout(timer);
  }, [pageVisible, controlObstructed, restrictedPage, overlayOpen, greet]);

  useEffect(() => {
    if (!greeting) return;
    if (!pageVisible) {
      if (greetingTimer.current !== null) {
        window.clearTimeout(greetingTimer.current);
        greetingTimer.current = null;
        if (greetingStartedAt.current !== null) {
          greetingRemainingMs.current = Math.max(0, greetingRemainingMs.current - (Date.now() - greetingStartedAt.current));
          greetingStartedAt.current = null;
        }
      }
      return;
    }
    if (greetingTimer.current === null) {
      greetingStartedAt.current = Date.now();
      greetingTimer.current = window.setTimeout(() => {
        setGreeting(false);
        greetingTimer.current = null;
        greetingStartedAt.current = null;
        greetingRemainingMs.current = 2_400;
      }, greetingRemainingMs.current);
    }
  }, [greeting, pageVisible]);

  useEffect(() => {
    const updateClearance = () => {
      const bar = document.querySelector<HTMLElement>("[data-epic-sticky-purchase-bar]");
      const bottomWidgets: Array<{ top: number; right: number; width: number; height: number }> = [];
      if (bar && bar.getAttribute("aria-hidden") !== "true") {
        const rect = bar.getBoundingClientRect();
        bottomWidgets.push({ top: rect.top, right: rect.right, width: rect.width, height: rect.height });
      }
      for (const widget of document.querySelectorAll<HTMLIFrameElement>('iframe[src*="merchantverse"]')) {
        if (getComputedStyle(widget).display === "none" || getComputedStyle(widget).visibility === "hidden") continue;
        const rect = widget.getBoundingClientRect();
        bottomWidgets.push({ top: rect.top, right: rect.right, width: rect.width, height: rect.height });
      }
      const next = getSupportLauncherClearance(window.innerHeight, window.innerWidth, bottomWidgets);
      setLowerClearance(Math.ceil(next));
    };
    updateClearance();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateClearance);
    document.querySelectorAll<HTMLElement>('[data-epic-sticky-purchase-bar], iframe[src*="merchantverse"]').forEach((element) => resize?.observe(element));
    const mutation = typeof MutationObserver === "undefined" ? null : new MutationObserver(updateClearance);
    if (document.body) mutation?.observe(document.body, { attributes: true, attributeFilter: ["aria-hidden", "class", "style", "src"], childList: true, subtree: true });
    window.addEventListener("resize", updateClearance);
    return () => {
      resize?.disconnect();
      mutation?.disconnect();
      window.removeEventListener("resize", updateClearance);
    };
  }, [pathname]);

  const openChat = (draft?: string) => {
    seenInMemory.current = true;
    markSeen();
    setSuggestionVisible(false);
    setInitialDraft(draft);
    setOpen(true);
  };

  const closeChat = () => setOpen(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (wasOpen.current && !overlayOpen) {
      launcherRef.current?.focus();
      wasOpen.current = false;
    }
  }, [open, overlayOpen]);

  if (!ENABLED) return null;

  const launcherStyle = { "--support-chat-lower-clearance": `${lowerClearance}px` } as CSSProperties;

  return <>
    {!overlayOpen && !open && <div className="support-chat-launcher" style={launcherStyle} data-support-chat-launcher data-suggestion-visible={suggestionVisible} data-control-obstructed={controlObstructed}>
      {suggestionVisible && !restrictedPage && <div
        className="support-chat-suggestion"
        role="group"
        aria-label={copy.label}
        aria-live="polite"
        onMouseEnter={() => setSuggestionPaused(true)}
        onMouseLeave={() => setSuggestionPaused(false)}
        onFocusCapture={() => setSuggestionPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSuggestionPaused(false);
        }}
      >
        <button type="button" onClick={() => openChat(prompt)} className="support-chat-suggestion__prompt">{prompt}</button>
        <button type="button" onClick={() => setSuggestionVisible(false)} aria-label={copy.dismiss} className="support-chat-suggestion__dismiss">×</button>
      </div>}
      <button
        ref={launcherRef}
        type="button"
        onClick={() => openChat()}
        aria-label={copy.label}
        aria-haspopup="dialog"
        className="support-chat-mascot-button"
        data-support-chat-mascot
      >
        <SupportChatMascot greeting={greeting && !restrictedPage} paused={!pageVisible} />
        <span className="support-chat-mascot-label">{copy.badge}</span>
      </button>
    </div>}
    {open && <ChatPanel lang={locale} initialDraft={initialDraft} onClose={closeChat} />}
  </>;
}
