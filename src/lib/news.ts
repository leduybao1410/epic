import type { Locale } from "@/i18n/types";

export type NewsCategory = "roastery-update" | "bean-release" | "event" | "press";

/** Stable filter order — mirrors `coffeeFilters` in data.ts (an "All" chip
 *  first, then every category in a fixed, deliberate order rather than
 *  whatever order posts happen to be declared in). */
export const newsCategories: ("All" | NewsCategory)[] = [
  "All",
  "roastery-update",
  "bean-release",
  "event",
  "press",
];

export type NewsPost = {
  slug: string;
  category: NewsCategory;
  /** ISO date (YYYY-MM-DD) — the post's publish date. Posts are always
   *  read back out sorted newest-first by this field. */
  date: string;
  /**
   * English fallback copy — same pattern as `Bean.name`/`Bean.notes` in
   * data.ts: this is the text used when no locale override exists. The
   * real display copy for a bilingual visitor comes from
   * `news.posts.<slug>.title` / `.excerpt` / `.body` in
   * src/locales/{en,vi}.json when present (see `postTitle`/`postExcerpt`/
   * `postBody` below) — swap this whole array for a real CMS response
   * later, the page/card components don't change since they only ever go
   * through the helpers below.
   */
  title: string;
  excerpt: string;
  body: string[];
};

/* Post content is NOT fetched live — unlike the coffee catalog (WooCommerce)
   this is placeholder editorial content until a CMS is wired up. See the
   handoff notes: swapping in a real CMS later only needs a new
   implementation of the functions below that still returns NewsPost[]. */
const posts: NewsPost[] = [
  {
    slug: "new-roaster-install",
    category: "roastery-update",
    date: "2026-08-15",
    title: "A second drum roaster joins the Sài Gòn roastery",
    excerpt:
      "We've added a second drum roaster to keep pace with wholesale demand — same profiles, twice the batches.",
    body: [
      "After a decade running a single drum, we've installed a second roaster on the floor this month. Every profile is being re-dialled and cross-checked against the original before it goes into rotation, so nothing changes on the cup — we just get there faster on wholesale and OEM orders.",
    ],
  },
  {
    slug: "cau-dat-harvest-2026",
    category: "bean-release",
    date: "2026-08-02",
    title: "The 2026 Cầu Đất harvest is in — and it's our best robusta yet",
    excerpt:
      "This year's red basalt lots came in cleaner and sweeter than any harvest since we started sourcing at Cầu Đất.",
    body: [
      "A dry stretch through the ripening window meant this year's cherries came in more even than usual — less green fruit to sort out, more consistent sugar across the lot. The first roasted bags are on the shop shelf now under Robusta Natural, with a second, smaller honey-processed lot to follow once it finishes resting.",
    ],
  },
  {
    slug: "cupping-night-district-3",
    category: "event",
    date: "2026-07-20",
    title: "Cupping night returns to the Quận 3 café",
    excerpt:
      "Join us on the last Friday of the month to cup four single origins side by side with the roasters who made them.",
    body: [
      "We're bringing the monthly cupping table back to the café bar — four single-origin lots, poured and broken together, with whoever roasted them that week walking the table through what they tasted for. No booking needed, just show up by 19:00; seats at the table are first-come.",
    ],
  },
  {
    slug: "vietnam-coffee-week-feature",
    category: "press",
    date: "2026-07-10",
    title: "Epic featured in Vietnam Coffee Week's roaster spotlight",
    excerpt:
      "Vietnam Coffee Week sat down with our head roaster to talk robusta, direct sourcing and a decade in Sài Gòn.",
    body: [
      "The feature covers why we still hand-sort green beans before every roast, how the Cầu Đất relationship started, and what a decade of dialling the same drum roaster has taught us about consistency over novelty. The full interview is up on Vietnam Coffee Week's site now.",
    ],
  },
  {
    slug: "ethiopia-yirgacheffe-restock",
    category: "bean-release",
    date: "2026-06-28",
    title: "Ethiopia Yirgacheffe is back on the pour-over board",
    excerpt:
      "A washed lot from the Yirgacheffe co-op returns with jasmine and lychee up front — limited to 40kg.",
    body: [
      "It's a small lot — 40kg landed, roasted in three small batches to keep it fresh on the shelf — so it's on the pour-over board at the café first and the shop while it lasts. Expect jasmine and lychee up front, easing into a clean, tea-like finish.",
    ],
  },
  {
    slug: "barista-training-partners",
    category: "roastery-update",
    date: "2026-06-12",
    title: "Now offering barista training for wholesale partners",
    excerpt:
      "Grinder dial-in, brew recipes and hands-on coaching — free with every new wholesale account.",
    body: [
      "Every new wholesale account now includes a half-day on-site session: grinder dial-in for the specific beans you're running, brew recipes for your equipment, and hands-on coaching for the bar team. It's part of the standard set-up service — no extra line item.",
    ],
  },
  {
    slug: "open-day-roastery-tour",
    category: "event",
    date: "2026-05-30",
    title: "Roastery open day: come see where your coffee is roasted",
    excerpt:
      "One Saturday a month we open the roastery floor for tours, tastings and a look at the drum in action.",
    body: [
      "Green bean sorting, a live roast on the drum, and a guided tasting through what just came off it — open to anyone, no coffee background required. We run it one Saturday a month; the next date is always posted here and on the café counter.",
    ],
  },
  {
    slug: "robusta-natural-award",
    category: "press",
    date: "2026-05-05",
    title: "Our Robusta Natural took silver at the Vietnam Amazing Cup",
    excerpt:
      "Ten years of dialling one profile paid off — Robusta Natural placed second in this year's national cupping competition.",
    body: [
      "Robusta Natural has been on our board since day one, and this is the first time it's been judged outside our own bar. Second place, nationally, against entries most people wouldn't expect to see robusta in at all — we'll take it.",
    ],
  },
];

/** All posts, newest first — the single source every helper below reads
 *  from, so a slug only ever needs to change in one place. */
function allPostsSorted(): NewsPost[] {
  return [...posts].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** The single latest post — used for the news page's featured banner. */
export function getFeaturedPost(): NewsPost {
  return allPostsSorted()[0];
}

/**
 * The `n` most recent posts. Pass `excludeSlug` to skip one post (e.g. the
 * featured post, so the grid below the banner doesn't repeat it).
 */
export function getRecentPosts(n: number, excludeSlug?: string): NewsPost[] {
  return allPostsSorted()
    .filter((p) => p.slug !== excludeSlug)
    .slice(0, n);
}

/** Every post except one, newest first — powers the news page's filterable
 *  grid (everything other than the featured banner post). */
export function getOtherPosts(excludeSlug: string): NewsPost[] {
  return allPostsSorted().filter((p) => p.slug !== excludeSlug);
}

export function getPostBySlug(slug: string): NewsPost | null {
  return posts.find((p) => p.slug === slug) ?? null;
}

/** Up to `n` other posts related to `post` — same category first, then
 *  most recent, never including `post` itself. */
export function getRelatedPosts(post: NewsPost, n = 3): NewsPost[] {
  const others = allPostsSorted().filter((p) => p.slug !== post.slug);
  const sameCategory = others.filter((p) => p.category === post.category);
  const rest = others.filter((p) => p.category !== post.category);
  return [...sameCategory, ...rest].slice(0, n);
}

/** Locale-aware "Aug 15, 2026" / "15 Th8, 2026" date formatting for a post's
 *  ISO `date` field. */
export function formatPostDate(dateIso: string, locale: Locale): string {
  const date = new Date(`${dateIso}T00:00:00`);
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}
