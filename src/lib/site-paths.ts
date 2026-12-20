/**
 * The locale-invariant pages that are always in the indexable site tree —
 * one list, shared by the sitemap generator (`src/app/sitemap.ts`) and the
 * machine-readable catalog (`src/lib/catalog.ts`), so the two can never
 * disagree about which static URLs exist.
 *
 * `path` is unprefixed ("/coffee", "" for home); consumers localize it per
 * locale with `localizePath` before emitting a URL.
 */
export type StaticPath = {
  path: string;
  priority: number;
  changeFrequency: "daily" | "weekly";
};

export const STATIC_PATHS: StaticPath[] = [
  { path: "", priority: 1, changeFrequency: "daily" },
  { path: "/coffee", priority: 0.9, changeFrequency: "daily" },
  { path: "/roastery", priority: 0.6, changeFrequency: "weekly" },
  { path: "/shop", priority: 0.6, changeFrequency: "weekly" },
  { path: "/news", priority: 0.6, changeFrequency: "weekly" },
  { path: "/wholesale", priority: 0.5, changeFrequency: "weekly" },
  { path: "/promotion", priority: 0.7, changeFrequency: "weekly" },
  { path: "/promotion/thue-may-pha-che-tu-dong-2027", priority: 0.7, changeFrequency: "weekly" },
  { path: "/visit", priority: 0.6, changeFrequency: "weekly" },
  { path: "/contact", priority: 0.5, changeFrequency: "weekly" },
  { path: "/shipping", priority: 0.3, changeFrequency: "weekly" },
  { path: "/returns", priority: 0.3, changeFrequency: "weekly" },
  { path: "/warranty", priority: 0.3, changeFrequency: "weekly" },
  { path: "/terms", priority: 0.3, changeFrequency: "weekly" },
  { path: "/payment", priority: 0.3, changeFrequency: "weekly" },
];
