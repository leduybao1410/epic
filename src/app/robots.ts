import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

// Two decisions are deliberately separated here, because "let AI cite us" and
// "let AI train on us" are different choices with different consequences:
//
//  • SEARCH / CITATION bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot,
//    Googlebot, Bingbot) fetch pages in real time to answer a user's question
//    and link back to the source. Allowing these is what makes the site
//    eligible to appear in ChatGPT, Perplexity, Copilot and AI Overviews.
//  • TRAINING bots (GPTBot, ClaudeBot, Google-Extended, CCBot, etc.) harvest
//    content for model training. They don't drive citations directly, but the
//    brand facts they ingest (address, hours, specialities) shape what models
//    know about Epic later.
//
// Both groups are currently allowed, since visibility is the goal. To opt out
// of training while staying citation-eligible, move a user agent from the
// allow list below into a `disallow: "/"` rule — the two lists are separate
// for exactly that reason.
const AI_SEARCH_BOTS = [
  "OAI-SearchBot", // ChatGPT search citations
  "PerplexityBot", // Perplexity answers
  "Claude-SearchBot", // Claude search citations
  "Googlebot", // Google Search + AI Overviews / AI Mode
  "Google-Extended", // Gemini grounding
  "Bingbot", // Bing + Microsoft Copilot
];

const AI_TRAINING_BOTS = [
  "GPTBot", // OpenAI model training
  "ClaudeBot", // Anthropic model training
  "CCBot", // Common Crawl (feeds many models)
  "Applebot-Extended", // Apple Intelligence
  "meta-externalagent", // Meta AI
];

// Checkout is a transactional flow with no unique content to rank, and
// gating it out of crawl also keeps in-progress orders out of search
// results. /api is server-only plumbing, never meant to be indexed — EXCEPT
// /api/public/, the intentionally bot-facing open API (see
// AI_BOT_API_PLAN.md). Crawlers use longest-match, so the longer allow
// prefix wins over the broader /api/ disallow within the same rule.
const DISALLOW = ["/api/", "/*/checkout"];
const ALLOW = ["/", "/api/public/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ALLOW,
        disallow: DISALLOW,
      },
      {
        // Explicit allow signals intent and survives a future tightening of
        // the wildcard rule. Same paths, same allows/disallows as the wildcard.
        userAgent: [...AI_SEARCH_BOTS, ...AI_TRAINING_BOTS],
        allow: ALLOW,
        disallow: DISALLOW,
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
