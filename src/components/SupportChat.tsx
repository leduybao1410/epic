"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useI18n } from "@/i18n/use-locale";
import { getSupportLauncherClearance, getSupportSuggestionKey, isCompactSupportControl, isSupportChatDistractionSensitivePath, supportLauncherOverlapsControl } from "@/lib/support-chat-launcher";
import { hasActiveUiOverlay, setUiOverlayActive, UI_OVERLAY_CHANGE_EVENT } from "@/lib/ui-overlays";
import SupportChatMascot from "@/components/SupportChatMascot";
import { advanceFaqSuggestionSession, FAQ_SUGGESTION_DURATION_MS, getFaqSuggestionDelay, getRemainingEligibleTime, parseFaqSuggestionSession, SUPPORT_GREETING_DURATION_MS, type FaqSuggestionSession } from "@/lib/support-chat-experience";
import { chooseFaqQuestion, type FaqQuestion } from "@/lib/support-chat-faqs";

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
const GREETED_KEY = "epic.support.mascot_greeted";
const SUGGESTION_SESSION_KEY = "epic.support.faq_suggestions";

const COPY: Record<string, { label: string; badge: string; dismiss: string }> = {
  en: { label: "EPIC AI coffee assistant", badge: "EPIC AI support", dismiss: "Dismiss suggestion" },
  vi: { label: "Trợ lý AI EPIC", badge: "Hỗ trợ EPIC AI", dismiss: "Đóng gợi ý" },
  ru: { label: "Помощник EPIC с ИИ", badge: "Поддержка EPIC AI", dismiss: "Скрыть подсказку" },
  hi: { label: "EPIC AI कॉफी सहायक", badge: "EPIC AI सहायता", dismiss: "सुझाव बंद करें" },
  zh: { label: "EPIC AI 咖啡助手", badge: "EPIC AI 客服", dismiss: "关闭建议" },
  ko: { label: "EPIC AI 커피 도우미", badge: "EPIC AI 지원", dismiss: "제안 닫기" },
  ja: { label: "EPIC AIコーヒー案内", badge: "EPIC AIサポート", dismiss: "提案を閉じる" },
};

function readFaqSession(): FaqSuggestionSession {
  if (typeof window === "undefined") return parseFaqSuggestionSession(null);
  try { return parseFaqSuggestionSession(window.sessionStorage.getItem(SUGGESTION_SESSION_KEY)); }
  catch { return parseFaqSuggestionSession(null); }
}

function readGreeted() {
  try { return window.sessionStorage.getItem(GREETED_KEY) === "1"; } catch { return false; }
}

function markGreeted() {
  try { window.sessionStorage.setItem(GREETED_KEY, "1"); } catch { /* in-memory state still prevents repeat while this layout is mounted */ }
}

export default function SupportChat() {
  const { locale } = useI18n();
  const pathname = usePathname();
  const copy = COPY[locale] ?? COPY.en;
  const restrictedPage = isSupportChatDistractionSensitivePath(pathname);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const greetedInMemory = useRef(false);
  const [open, setOpen] = useState(false);
  const [initialDraft, setInitialDraft] = useState<string | undefined>();
  const [suggestionVisible, setSuggestionVisible] = useState(false);
  const [suggestionPaused, setSuggestionPaused] = useState(false);
  const [suggestionQuestion, setSuggestionQuestion] = useState<(FaqQuestion & { pathname: string }) | null>(null);
  const [faqSession, setFaqSession] = useState<FaqSuggestionSession>(readFaqSession);
  const faqSessionRef = useRef(faqSession);
  const suggestionDelayRemaining = useRef(getFaqSuggestionDelay(faqSession) ?? 0);
  const suggestionDelayStartedAt = useRef<number | null>(null);
  const suggestionDurationRemaining = useRef(FAQ_SUGGESTION_DURATION_MS);
  const suggestionDurationStartedAt = useRef<number | null>(null);
  const [pageVisible, setPageVisible] = useState(true);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [mascotFocused, setMascotFocused] = useState(false);
  const [lowerClearance, setLowerClearance] = useState(112);
  const [controlObstructed, setControlObstructed] = useState(false);
  const greetingTimer = useRef<number | null>(null);
  const greetingRemainingMs = useRef(SUPPORT_GREETING_DURATION_MS);
  const greetingStartedAt = useRef<number | null>(null);
  const visibleSuggestion = suggestionVisible && suggestionQuestion?.pathname === pathname;

  const greet = useCallback(() => {
    if (restrictedPage) return;
    greetedInMemory.current = true;
    markGreeted();
    if (greetingTimer.current !== null) window.clearTimeout(greetingTimer.current);
    greetingRemainingMs.current = SUPPORT_GREETING_DURATION_MS;
    setGreeting(true);
    if (!pageVisible) return;
    greetingStartedAt.current = Date.now();
    greetingTimer.current = window.setTimeout(() => {
      setGreeting(false);
      greetingTimer.current = null;
      greetingStartedAt.current = null;
      greetingRemainingMs.current = SUPPORT_GREETING_DURATION_MS;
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
    if ((suggestionVisible && !suggestionQuestion) || visibleSuggestion || !pageVisible || controlObstructed || restrictedPage || overlayOpen || open || faqSession.suppressed) return;
    const changingPage = suggestionVisible && suggestionQuestion?.pathname !== pathname;
    const delay = getFaqSuggestionDelay(faqSession);
    if (delay === null) return;
    if (changingPage || suggestionDelayRemaining.current <= 0) suggestionDelayRemaining.current = delay;
    const waitMs = suggestionDelayRemaining.current;
    const startedAt = Date.now();
    suggestionDelayStartedAt.current = startedAt;
    const timer = window.setTimeout(() => {
      if (hasActiveUiOverlay() || document.visibilityState !== "visible") return;
      const question = chooseFaqQuestion(locale, getSupportSuggestionKey(pathname), faqSessionRef.current.shownIds);
      if (!question) return;
      const next = advanceFaqSuggestionSession(faqSessionRef.current, { type: "shown", questionId: question.id });
      faqSessionRef.current = next;
      setFaqSession(next);
      try { window.sessionStorage.setItem(SUGGESTION_SESSION_KEY, JSON.stringify(next)); } catch { /* retain the session in memory for this tab */ }
      setSuggestionQuestion({ ...question, pathname });
      setSuggestionPaused(false);
      setSuggestionVisible(true);
      suggestionDurationRemaining.current = FAQ_SUGGESTION_DURATION_MS;
      suggestionDelayRemaining.current = FAQ_SUGGESTION_DURATION_MS;
      suggestionDelayStartedAt.current = null;
      greet();
    }, waitMs);
    return () => {
      window.clearTimeout(timer);
      if (suggestionDelayStartedAt.current !== null) {
        suggestionDelayRemaining.current = getRemainingEligibleTime(waitMs, Date.now() - suggestionDelayStartedAt.current);
        suggestionDelayStartedAt.current = null;
      }
    };
  }, [suggestionVisible, suggestionQuestion, visibleSuggestion, pageVisible, controlObstructed, restrictedPage, overlayOpen, open, faqSession, locale, pathname, greet]);

  useEffect(() => {
    if (!visibleSuggestion || suggestionPaused || !pageVisible || controlObstructed || restrictedPage || overlayOpen || open) return;
    const waitMs = suggestionDurationRemaining.current;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => {
      setSuggestionVisible(false);
      setSuggestionQuestion(null);
      suggestionDurationRemaining.current = FAQ_SUGGESTION_DURATION_MS;
      suggestionDurationStartedAt.current = null;
      suggestionDelayRemaining.current = getFaqSuggestionDelay(faqSessionRef.current) ?? 0;
    }, waitMs);
    suggestionDurationStartedAt.current = startedAt;
    return () => {
      window.clearTimeout(timer);
      if (suggestionDurationStartedAt.current !== null) {
        suggestionDurationRemaining.current = getRemainingEligibleTime(waitMs, Date.now() - suggestionDurationStartedAt.current);
        suggestionDurationStartedAt.current = null;
      }
    };
  }, [visibleSuggestion, suggestionPaused, pageVisible, controlObstructed, restrictedPage, overlayOpen, open]);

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
        greetingRemainingMs.current = SUPPORT_GREETING_DURATION_MS;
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
    const next = advanceFaqSuggestionSession(faqSessionRef.current, { type: "chat-opened" });
    faqSessionRef.current = next;
    setFaqSession(next);
    try { window.sessionStorage.setItem(SUGGESTION_SESSION_KEY, JSON.stringify(next)); } catch { /* retain the session in memory for this tab */ }
    setSuggestionVisible(false);
    setSuggestionQuestion(null);
    setInitialDraft(draft);
    setOpen(true);
  };

  const dismissSuggestion = () => {
    const next = advanceFaqSuggestionSession(faqSessionRef.current, { type: "dismissed" });
    faqSessionRef.current = next;
    setFaqSession(next);
    try { window.sessionStorage.setItem(SUGGESTION_SESSION_KEY, JSON.stringify(next)); } catch { /* retain the session in memory for this tab */ }
    setSuggestionVisible(false);
    setSuggestionQuestion(null);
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
    {!overlayOpen && !open && <div className="support-chat-launcher" style={launcherStyle} data-support-chat-launcher data-suggestion-visible={visibleSuggestion} data-control-obstructed={controlObstructed}>
      {visibleSuggestion && suggestionQuestion && !restrictedPage && <div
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
        <button type="button" onClick={() => openChat(suggestionQuestion.text)} className="support-chat-suggestion__prompt">{suggestionQuestion.text}</button>
        <button type="button" onClick={dismissSuggestion} aria-label={copy.dismiss} className="support-chat-suggestion__dismiss">×</button>
      </div>}
      <button
        ref={launcherRef}
        type="button"
        onClick={() => openChat()}
        aria-label={copy.label}
        aria-haspopup="dialog"
        className="support-chat-mascot-button"
        data-support-chat-mascot
        onFocus={() => setMascotFocused(true)}
        onBlur={() => setMascotFocused(false)}
      >
        <SupportChatMascot greeting={greeting && !restrictedPage} focused={mascotFocused} paused={!pageVisible || controlObstructed} restrictedPage={restrictedPage} overlayOpen={overlayOpen || open} />
        <span className="support-chat-mascot-label">{copy.badge}</span>
      </button>
    </div>}
    {open && <ChatPanel lang={locale} initialDraft={initialDraft} onClose={closeChat} />}
  </>;
}
