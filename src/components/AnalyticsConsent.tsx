"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/context/LocaleContext";
import {
  GA_CONSENT_EVENT,
  GA_CONSENT_STORAGE_KEY,
  GA_MEASUREMENT_ID,
  setAnalyticsConsent,
} from "@/lib/analytics";
import { setUiOverlayActive } from "@/lib/ui-overlays";

const COPY = {
  vi: {
    title: "Quyền riêng tư của bạn",
    body: "EPIC dùng cookie phân tích để hiểu khách truy cập sử dụng website ra sao và cải thiện trải nghiệm. Bạn có thể đồng ý hoặc từ chối; lựa chọn này không ảnh hưởng việc mua hàng.",
    accept: "Đồng ý phân tích",
    reject: "Từ chối",
    settings: "Cài đặt cookie",
  },
  en: {
    title: "Your privacy choices",
    body: "EPIC uses analytics cookies to understand how visitors use this website and improve the experience. You can accept or reject them; your choice does not affect shopping.",
    accept: "Accept analytics",
    reject: "Reject",
    settings: "Cookie settings",
  },
  ru: {
    title: "Ваш выбор конфиденциальности",
    body: "EPIC использует аналитические файлы cookie, чтобы понимать, как посетители пользуются сайтом, и улучшать его. Вы можете принять или отклонить их; это не повлияет на покупку.",
    accept: "Разрешить аналитику",
    reject: "Отклонить",
    settings: "Настройки cookie",
  },
  hi: {
    title: "आपकी गोपनीयता पसंद",
    body: "EPIC यह समझने और अनुभव बेहतर करने के लिए एनालिटिक्स कुकीज़ का उपयोग करता है कि लोग वेबसाइट का उपयोग कैसे करते हैं। आप इन्हें स्वीकार या अस्वीकार कर सकते हैं; इससे खरीदारी प्रभावित नहीं होगी।",
    accept: "एनालिटिक्स स्वीकारें",
    reject: "अस्वीकार करें",
    settings: "कुकी सेटिंग",
  },
  ja: {
    title: "プライバシー設定",
    body: "EPICは、サイトの利用状況を把握して体験を改善するために分析Cookieを使用します。承諾または拒否を選べます。選択によって購入に影響はありません。",
    accept: "分析を許可",
    reject: "拒否",
    settings: "Cookie設定",
  },
  ko: {
    title: "개인정보 선택",
    body: "EPIC은 방문자의 웹사이트 이용 방식을 파악하고 경험을 개선하기 위해 분석 쿠키를 사용합니다. 동의하거나 거부할 수 있으며 구매에는 영향을 주지 않습니다.",
    accept: "분석 동의",
    reject: "거부",
    settings: "쿠키 설정",
  },
  zh: {
    title: "隐私偏好",
    body: "EPIC 使用分析 Cookie 了解访客如何使用网站并改进体验。您可以接受或拒绝；此选择不会影响购物。",
    accept: "接受分析",
    reject: "拒绝",
    settings: "Cookie 设置",
  },
} as const;

export function AnalyticsConsent() {
  const { locale } = useLocale();
  const [choice, setChoice] = useState<"granted" | "denied" | null>(null);
  const [open, setOpen] = useState(false);
  const copy = COPY[locale] ?? COPY.en;

  useEffect(() => {
    setUiOverlayActive("analytics-consent", open);
    return () => setUiOverlayActive("analytics-consent", false);
  }, [open]);

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;
    try {
      const saved = window.localStorage.getItem(GA_CONSENT_STORAGE_KEY);
      if (saved === "granted" || saved === "denied") {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrate the UI from the persisted privacy choice.
        setChoice(saved);
        return;
      }
    } catch {
      // Keep the prompt visible when browser storage is disabled.
    }
    setOpen(true);
  }, []);

  function chooseConsent(next: "granted" | "denied") {
    setAnalyticsConsent(next);
    try {
      window.localStorage.setItem(GA_CONSENT_STORAGE_KEY, next);
    } catch {
      // If storage is unavailable, the current choice still applies in memory.
    }
    setChoice(next);
    setOpen(false);
    window.dispatchEvent(new CustomEvent(GA_CONSENT_EVENT, { detail: next }));
  }

  if (!GA_MEASUREMENT_ID) return null;

  return (
    <>
      {!open && choice && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-3 left-3 z-[90] rounded-full border border-ink/20 bg-kraft/95 px-3 py-2 text-xs text-ink shadow-soft backdrop-blur"
        >
          {copy.settings}
        </button>
      )}
      {open && (
        <section
          aria-label={copy.title}
          aria-describedby="analytics-consent-description"
          className="fixed inset-x-3 bottom-3 z-[100] mx-auto max-w-3xl rounded-2xl border border-ink/15 bg-kraft p-5 text-ink shadow-lift md:inset-x-6 md:bottom-6 md:flex md:items-center md:gap-8 md:p-6"
        >
          <div className="flex-1">
            <h2 className="font-display text-xl">{copy.title}</h2>
            <p id="analytics-consent-description" className="mt-2 text-sm leading-6 text-body-muted">
              {copy.body}
            </p>
          </div>
          <div className="mt-4 flex shrink-0 gap-2 md:mt-0">
            <button type="button" onClick={() => chooseConsent("denied")} className="btn btn-outline btn-sm">
              {copy.reject}
            </button>
            <button type="button" onClick={() => chooseConsent("granted")} className="btn btn-primary btn-sm">
              {copy.accept}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
