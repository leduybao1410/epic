import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = JSON.parse(readFileSync(new URL("../../../integrations/n8n/epic-support-chat.workflow.json", import.meta.url), "utf8"));
const preparePrompt = workflow.nodes.find(({ name }: { name: string }) => name === "Prepare grounded prompt").parameters.jsCode as string;

function runPreparePrompt(body: Record<string, unknown>) {
  return new Function("$input", preparePrompt)({ first: () => ({ json: { body } }) })[0].json;
}

describe("EPIC support chat n8n workflow", () => {
  it("keeps FAQ prompts under the model input cap for multibyte languages", () => {
    const faqs = Array.from({ length: 30 }, (_, index) => ({
      question: `कैफ़े के बारे में सामान्य प्रश्न ${index} `.repeat(6),
      answer: "हमारे थोक कॉफी कार्यक्रम और नमूना किट की जानकारी के लिए कृपया हमसे संपर्क करें। ".repeat(12),
      url: "/hi/wholesale",
    }));
    const result = runPreparePrompt({
      message: "थोक कॉफी के बारे में बताएं",
      lang: "hi",
      context: [],
      faqs,
      facts: { wholesale: { minimumKg: 5 }, services: Array.from({ length: 10 }, () => "सेवा विवरण ".repeat(20)) },
      contactUrl: "https://epicroastery.coffee/hi/contact",
    });

    expect(Buffer.byteLength(JSON.stringify(result.messages))).toBeLessThanOrEqual(20_000);
  });

  it("keeps the current question and recent context when long FAQ history reaches the cap", () => {
    const result = runPreparePrompt({
      message: "थोक कॉफी के बारे में बताएं",
      lang: "hi",
      context: Array.from({ length: 6 }, (_, index) => ({ role: index % 2 ? "assistant" : "user", content: "कृपया हमारी कॉफी और कैफ़े के बारे में जानकारी दें। ".repeat(18) })),
      faqs: Array.from({ length: 30 }, (_, index) => ({ question: `प्रश्न ${index}`, answer: "थोक कॉफी कार्यक्रम और नमूना किट की जानकारी। ".repeat(8) })),
      facts: { wholesale: { minimumKg: 5 } },
      contactUrl: "https://epicroastery.coffee/hi/contact",
    });

    expect(Buffer.byteLength(JSON.stringify(result.messages))).toBeLessThanOrEqual(20_000);
    expect(result.messages.at(-1)).toEqual({ role: "user", content: "थोक कॉफी के बारे में बताएं" });
    expect(result.messages.at(-2)?.content).toContain("कैफ़े");
  });

  it("instructs FAQ mode to answer the supported question without listing unrelated products", () => {
    const result = runPreparePrompt({
      message: "Do you offer wholesale coffee?",
      lang: "en",
      context: [],
      faqs: [{ question: "Do you offer wholesale coffee?", answer: "Yes, wholesale starts at 5kg per month." }],
      facts: { wholesale: { minimumKg: 5 } },
      contactUrl: "https://epicroastery.coffee/en/contact",
    });

    expect(result.messages[0].content).toContain("Do not return product lists or product recommendations in FAQ mode");
  });
});
