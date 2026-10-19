import type { SupportSuggestionKey } from "./support-chat-launcher";

export type FaqQuestionId = "hours" | "espresso" | "wholesale" | "tracking" | "low-acidity" | "comparison" | "packs";
export type FaqQuestion = { id: FaqQuestionId; text: string };

const FAQS: Record<string, FaqQuestion[]> = {
  en: [
    { id: "tracking", text: "How can I track an order?" },
    { id: "espresso", text: "Which coffee suits espresso?" },
    { id: "hours", text: "What are your opening hours?" },
    { id: "comparison", text: "How do Ethiopia and Brazil differ in flavor?" },
    { id: "low-acidity", text: "Which coffee has chocolate notes and low acidity?" },
    { id: "packs", text: "What pack sizes and prices are available?" },
    { id: "wholesale", text: "Do you offer samples or wholesale for cafés?" },
  ],
  vi: [
    { id: "tracking", text: "Tra cứu đơn hàng thế nào?" },
    { id: "espresso", text: "Cà phê nào phù hợp pha espresso?" },
    { id: "hours", text: "Quán mở cửa lúc mấy giờ?" },
    { id: "comparison", text: "Arabica Ethiopia và Brazil khác nhau thế nào?" },
    { id: "low-acidity", text: "Có loại nào vị chocolate, ít chua không?" },
    { id: "packs", text: "Cà phê hiện có những quy cách và mức giá nào?" },
    { id: "wholesale", text: "EPIC có gửi mẫu thử hoặc báo giá sỉ cho quán không?" },
  ],
  ru: [
    { id: "tracking", text: "Как отследить заказ?" },
    { id: "espresso", text: "Какой кофе подходит для эспрессо?" },
    { id: "hours", text: "Когда вы открыты?" },
    { id: "comparison", text: "Чем отличаются по вкусу кофе из Эфиопии и Бразилии?" },
    { id: "low-acidity", text: "Какой кофе с шоколадными нотами и низкой кислотностью?" },
    { id: "packs", text: "Какие есть упаковки и актуальные цены?" },
    { id: "wholesale", text: "Есть ли образцы и оптовые цены для кафе?" },
  ],
  hi: [
    { id: "tracking", text: "ऑर्डर कैसे ट्रैक करें?" },
    { id: "espresso", text: "एस्प्रेसो के लिए कौन सी कॉफी अच्छी है?" },
    { id: "hours", text: "आपके खुलने का समय क्या है?" },
    { id: "comparison", text: "इथियोपिया और ब्राज़ील की कॉफी के स्वाद में क्या अंतर है?" },
    { id: "low-acidity", text: "चॉकलेट जैसे स्वाद और कम खटास वाली कॉफी कौन सी है?" },
    { id: "packs", text: "कौन से पैक आकार और कीमतें उपलब्ध हैं?" },
    { id: "wholesale", text: "क्या कैफ़े के लिए सैंपल और थोक कीमतें मिलती हैं?" },
  ],
  zh: [
    { id: "tracking", text: "如何查询订单？" },
    { id: "espresso", text: "哪款咖啡适合做浓缩？" },
    { id: "hours", text: "营业时间是什么？" },
    { id: "comparison", text: "埃塞俄比亚和巴西咖啡的风味有什么不同？" },
    { id: "low-acidity", text: "哪款咖啡有巧克力风味且酸度较低？" },
    { id: "packs", text: "目前有哪些包装规格和价格？" },
    { id: "wholesale", text: "咖啡馆可以申请样品或批发报价吗？" },
  ],
  ko: [
    { id: "tracking", text: "주문을 어떻게 조회하나요?" },
    { id: "espresso", text: "에스프레소에 어떤 커피가 좋나요?" },
    { id: "hours", text: "영업시간은 어떻게 되나요?" },
    { id: "comparison", text: "에티오피아와 브라질 커피는 맛이 어떻게 다른가요?" },
    { id: "low-acidity", text: "초콜릿 향이 나고 산미가 낮은 커피는 무엇인가요?" },
    { id: "packs", text: "현재 어떤 용량과 가격이 있나요?" },
    { id: "wholesale", text: "카페용 샘플이나 도매 견적도 받을 수 있나요?" },
  ],
  ja: [
    { id: "tracking", text: "注文を追跡するには？" },
    { id: "espresso", text: "エスプレッソに合うコーヒーは？" },
    { id: "hours", text: "営業時間を教えてください" },
    { id: "comparison", text: "エチオピアとブラジルのコーヒーは味がどう違いますか？" },
    { id: "low-acidity", text: "チョコレートの風味で酸味が少ないコーヒーはありますか？" },
    { id: "packs", text: "現在のサイズと価格を教えてください" },
    { id: "wholesale", text: "カフェ向けのサンプルや卸価格はありますか？" },
  ],
};

export function getFaqQuestions(locale: string): FaqQuestion[] {
  return FAQS[locale] ?? FAQS.en;
}

const PRIORITY: Record<SupportSuggestionKey, FaqQuestionId[]> = {
  coffee: ["espresso", "low-acidity", "packs", "comparison"],
  cafe: ["hours"],
  wholesale: ["wholesale"],
  tracking: ["tracking"],
  general: [],
};

const GENERAL_ORDER: FaqQuestionId[] = ["espresso", "hours", "wholesale", "tracking", "low-acidity", "comparison", "packs"];

export function chooseFaqQuestion(locale: string, context: SupportSuggestionKey, usedIds: FaqQuestionId[]): FaqQuestion | null {
  const questions = getFaqQuestions(locale);
  const byId = new Map(questions.map((question) => [question.id, question]));
  const used = new Set(usedIds);
  for (const id of [...PRIORITY[context], ...GENERAL_ORDER]) {
    const question = byId.get(id);
    if (question && !used.has(id)) return question;
  }
  return null;
}
