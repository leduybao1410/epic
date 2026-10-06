export type ProductDescriptionSectionId = "details" | "story" | "roastery" | "unboxing";

export type ProductDescriptionSection = {
  id: ProductDescriptionSectionId;
  paragraphs: string[];
  collapsible: boolean;
};

export type OrganizedProductDescription = {
  intro: string[];
  sections: ProductDescriptionSection[];
};

const HEADING_RULES: Array<[ProductDescriptionSectionId, RegExp]> = [
  ["roastery", /(?:about|from|meet|về|nha rang|nhà rang|xưởng rang|обжар|ростер|компани|coffee roaster|roastery|咖啡烘焙|烘焙坊|로스터|로스팅|커피 로스터|रोस्टरी|रोस्टर|ロースター|コーヒーロースター|焙煎所)/i],
  ["unboxing", /(?:unbox|package|packaging|record.*video|quay video|mở hộp|открой|распаков|开箱|开封|언박싱|포장|開封|開梱|開封動画|अनबॉक्स)/i],
  ["story", /(?:story|farm|producer|origin story|câu chuyện|nông trại|người trồng|истори|ферм|農園|ストーリー|농장|농부|이야기|农场|庄园|故事|कहानी|किसान|खेत)/i],
  ["details", /(?:origin|process|brew|brewing|roast|tasting|flavor|flavour|specification|product detail|thông tin|sơ chế|pha chế|hương vị|đặc điểm|происхожд|обработ|завар|вкус|特征|处理|冲煮|风味|원산지|가공|추출|맛|정보|産地|精製|抽出|風味|詳細|मूल|प्रक्रिया|स्वाद|जानकारी)/i],
];

const DETAIL_LABEL = /^(?:tasting notes?|flavou?rs?|best brewed as|brew(?:ing)? methods?|suitable for|packaging|package|net weight|weight|hương vị|vị giác|phù hợp pha|đóng gói|quy cách|vị|вкусовые ноты|подходит для приготовления|способ приготовления|упаковка|вес|风味|口味|推荐冲泡|包装|重量|풍미|추천 추출|포장|중량|風味|おすすめの抽出方法|包装|重量|स्वाद|बनाने का तरीका|पैकेजिंग)\s*:/i;

const EMOJI = /[\p{Extended_Pictographic}\uFE0F\u200D]/gu;

function cleanParagraph(value: string): string {
  return value
    .replace(EMOJI, "")
    .replace(/^\s*(?:\d+[.)、:-]\s*)+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function isProductCopySubtitle(value: string): boolean {
  const text = value.trim();
  const letters = text.match(/[\p{L}]/gu) ?? [];
  const upper = text.match(/[\p{Lu}]/gu) ?? [];
  return letters.length >= 8 && text.length <= 110 && upper.length / letters.length > 0.82;
}

function isHashtagOnly(value: string): boolean {
  const text = value.replace(EMOJI, "").trim();
  return Boolean(text) && text.split(/\s+/).every((token) => /^#[\p{L}\p{N}_-]+$/u.test(token));
}

function heading(value: string): ProductDescriptionSectionId | null {
  const text = cleanParagraph(value).replace(/^#+\s*/, "").replace(/[*_`]/g, "");
  if (!text || text.length > 100 || /[:.!?。！？]\s*$/.test(text) || DETAIL_LABEL.test(text)) return null;
  for (const [id, rule] of HEADING_RULES) {
    if (rule.test(text) && text.split(/\s+/).length <= 12) return id;
  }
  return null;
}

/**
 * Groups the common human-authored headings used in Shopee product copy.
 * Unknown paragraphs remain in the visible introduction so adapted copy is
 * never silently discarded. This is presentation-only: source copy is kept.
 */
export function organizeProductDescription(paragraphs: string[]): OrganizedProductDescription {
  const intro: string[] = [];
  const sections: ProductDescriptionSection[] = [];
  let current: ProductDescriptionSection | null = null;

  for (const raw of paragraphs) {
    const trimmed = raw.trim();
    if (!trimmed || isHashtagOnly(trimmed)) continue;
    const id = heading(trimmed);
    if (id) {
      current = sections.find((section) => section.id === id) ?? null;
      if (!current) {
        current = {
          id,
          paragraphs: [],
          collapsible: id === "roastery" || id === "unboxing",
        };
        sections.push(current);
      }
      continue;
    }

    const text = cleanParagraph(trimmed);
    if (!text || isHashtagOnly(text)) continue;
    if (DETAIL_LABEL.test(text)) {
      current = sections.find((section) => section.id === "details") ?? null;
      if (!current) {
        current = { id: "details", paragraphs: [], collapsible: false };
        sections.push(current);
      }
      current.paragraphs.push(text);
      continue;
    }
    if (current) current.paragraphs.push(text);
    else intro.push(text);
  }

  if (intro.length > 0 && isProductCopySubtitle(intro[0])) intro.shift();

  return {
    intro,
    sections: sections.filter((section) => section.paragraphs.length > 0),
  };
}
