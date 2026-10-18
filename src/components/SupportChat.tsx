"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useI18n } from "@/i18n/use-locale";

const ChatPanel = dynamic(() => import("@/components/SupportChatPanel"), { ssr: false });
const ENABLED = process.env.NEXT_PUBLIC_SUPPORT_CHAT_ENABLED === "true";

export default function SupportChat() {
  const { locale } = useI18n();
  const [open, setOpen] = useState(false);
  if (!ENABLED) return null;
  const labels: Record<string, string> = { en: "Chat with EPIC", vi: "Trò chuyện với EPIC", ru: "Чат с EPIC", hi: "EPIC से चैट करें", zh: "联系 EPIC", ko: "EPIC 채팅", ja: "EPICに相談" };
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={labels[locale] ?? labels.en}
      className="fixed bottom-5 right-5 z-40 flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-kraft shadow-lift transition hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h.01M12 11h.01M16 11h.01" strokeLinecap="round" strokeWidth="2.5"/></svg>
      <span>{labels[locale] ?? labels.en}</span>
    </button>
    {open && <ChatPanel lang={locale} onClose={() => setOpen(false)} />}
  </>;
}
