import { describe, expect, it } from "vitest";
import { organizeProductDescription } from "../product-description";

describe("organizeProductDescription", () => {
  it("groups recognized headings and hides hashtags and decorative emoji", () => {
    const result = organizeProductDescription([
      "A bright coffee with apricot and lime.",
      "🌱 ORIGIN & PROCESS",
      "Washed in Yirgacheffe.",
      "🏭 ABOUT EPIC COFFEE ROASTER",
      "Roasted in Saigon since 2014.",
      "📦 PLEASE RECORD AN UNBOXING VIDEO",
      "Please film the parcel when opening.",
      "#coffee #epic",
    ]);

    expect(result.intro).toEqual(["A bright coffee with apricot and lime."]);
    expect(result.sections.map(({ id }) => id)).toEqual([
      "details",
      "roastery",
      "unboxing",
    ]);
    expect(result.sections[0].paragraphs).toEqual(["Washed in Yirgacheffe."]);
    expect(result.sections[1].collapsible).toBe(true);
    expect(result.sections[2].collapsible).toBe(true);
    expect(result.sections.flatMap(({ paragraphs }) => paragraphs).join(" "))
      .not.toContain("#coffee");
  });

  it("keeps plain and unrecognized product copy readable", () => {
    const result = organizeProductDescription([
      "A careful roast in small batches.",
      "Exceptional sweetness from a single lot.",
      "Washed process, 1900 meters.",
    ]);

    expect(result.intro).toEqual([
      "A careful roast in small batches.",
      "Exceptional sweetness from a single lot.",
      "Washed process, 1900 meters.",
    ]);
    expect(result.sections).toEqual([]);
  });

  it("recognizes headings written in supported locales", () => {
    const result = organizeProductDescription([
      "🏭 VỀ NHÀ RANG EPIC COFFEE ROASTER",
      "Rang tại Sài Gòn.",
      "🌱 происхождение и обработка",
      "Мытый процесс.",
      "🏭 О КОМПАНИИ EPIC COFFEE ROASTER",
      "Обжариваем кофе с 2014 года.",
      "#specialtycoffee",
    ]);

    expect(result.sections.map(({ id }) => id)).toEqual(["roastery", "details"]);
    expect(result.sections[0].paragraphs).toEqual([
      "Rang tại Sài Gòn.",
      "Обжариваем кофе с 2014 года.",
    ]);
  });

  it("removes the repeated numbered product title but keeps a story subtitle", () => {
    const result = organizeProductDescription([
      "☕ 6. CÀ PHÊ ETHIOPIA YIRGACHEFFE",
      "A delicate cup with a clean finish.",
      "📖 CÂU CHUYỆN SẢN PHẨM",
      "YIRGACHEFFE — A CLEAR, FLORAL CUP",
      "The story continues here.",
    ]);

    expect(result.intro).toEqual(["A delicate cup with a clean finish."]);
    expect(result.sections[0].paragraphs[0]).toBe("YIRGACHEFFE — A CLEAR, FLORAL CUP");
  });

  it("keeps labeled tasting, brew, and package facts visible in the details section", () => {
    const result = organizeProductDescription([
      "Tasting notes: Apricot, lime, tea",
      "Best brewed as: Pour Over or Phin",
      "Packaging: Valve zip bag",
      "ABOUT EPIC COFFEE ROASTER",
      "Roasted in Saigon since 2014.",
    ]);

    expect(result.sections.map(({ id }) => id)).toEqual(["details", "roastery"]);
    expect(result.sections[0].paragraphs).toEqual([
      "Tasting notes: Apricot, lime, tea",
      "Best brewed as: Pour Over or Phin",
      "Packaging: Valve zip bag",
    ]);
    expect(result.sections[1].paragraphs).toEqual(["Roasted in Saigon since 2014."]);
  });

  it("keeps Russian brewing copy out of the roastery section", () => {
    const result = organizeProductDescription([
      "Вкусовые ноты: абрикос, лайм, чай",
      "Подходит для приготовления: Pour Over, вьетнамский фильтр Phin (светлая обжарка)",
      "Упаковка: пакет с клапаном",
      "О КОМПАНИИ EPIC COFFEE ROASTER",
      "Epic Coffee Roaster обжаривает кофе в Сайгоне с 2014 года.",
    ]);

    expect(result.sections.map(({ id }) => id)).toEqual(["details", "roastery"]);
    expect(result.sections[0].paragraphs).toHaveLength(3);
    expect(result.sections[1].paragraphs).toEqual([
      "Epic Coffee Roaster обжаривает кофе в Сайгоне с 2014 года.",
    ]);
  });
});
