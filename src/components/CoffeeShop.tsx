"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { coffeeFilters, type Bean } from "@/lib/data";
import {
  BREW_PARAM,
  COUNTRY_PARAM,
  FEATURED_ORIGINS,
  TASTE_PARAM,
  isRobustaBean,
  matchesOriginCountry,
  matchesTasteProfile,
  partitionBeansByTaste,
  type BrewPreset,
  type FeaturedOrigin,
  type TasteProfile,
} from "@/lib/coffee-recommendations";
import { useI18n } from "@/i18n/use-locale";
import { trackEvent, trackUxClick } from "@/lib/analytics";
import { localizedProductCopy } from "@/lib/product-copy";
import {
  buildBeanSearchText,
  matchesSearchTokens,
  tokenizeQuery,
} from "@/lib/product-search";
import { HomeProductCard } from "@/components/HomeProductCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";

const ALL = "All";

type PhinBrew = "phin" | "espresso";
type PouroverBrew = "pourover" | "coldbrew";

/** One accent per secondary filter row, drawn only from the V2 coffee-family
 *  brand palette (roast orange, coffee gold, espresso) via CSS tokens — no
 *  stray hex. */
const FILTER_COLORS = {
  variety: "var(--color-orange-dark)",
  country: "var(--color-gold)",
  process: "var(--color-orange)",
  elevation: "var(--color-body-muted)",
} as const;

function elevationSortKey(value: string): number {
  return Number(value.match(/\d+/)?.[0] ?? 0);
}

function BeanIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <ellipse
        cx="12"
        cy="12"
        rx="6.5"
        ry="9"
        transform="rotate(25 12 12)"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M8.3 6.3c1.6 2.1 1.6 9.3 0 11.4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        transform="rotate(25 12 12)"
      />
    </svg>
  );
}

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
      <ellipse cx="12" cy="12" rx="3.4" ry="8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4 12h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function DropletIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3.2c3 4 6.2 7.6 6.2 11.3a6.2 6.2 0 1 1-12.4 0c0-3.7 3.2-7.3 6.2-11.3z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MountainIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M3 18.5l5-9 3 4 3-5.5 7 10.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SlidersIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <line x1="4" y1="7" x2="20" y2="7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="4" y1="12" x2="20" y2="12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="4" y1="17" x2="20" y2="17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="9" cy="7" r="1.9" fill="currentColor" />
      <circle cx="16" cy="12" r="1.9" fill="currentColor" />
      <circle cx="10" cy="17" r="1.9" fill="currentColor" />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6 9l6 6 6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.5 15.5 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function collectOptions(
  beans: Bean[],
  pick: (b: Bean) => string[],
  numeric = false,
): string[] {
  const values = new Set(beans.flatMap(pick));
  return Array.from(values).sort(
    numeric ? (a, b) => elevationSortKey(a) - elevationSortKey(b) : undefined,
  );
}

export function CoffeeShop({
  beans,
  loadError,
  initialQuery = "",
  initialTaste = null,
  initialCountry = null,
  initialBrew = null,
}: {
  beans: Bean[];
  loadError: boolean;
  /** `?q=` read on the server, so a shared link opens already narrowed. */
  initialQuery?: string;
  /** `?taste=` read on the server, so links from the homepage land directly on a gu. */
  initialTaste?: TasteProfile | null;
  /** `?country=` read on the server, so origin pills land directly on that country. */
  initialCountry?: string | null;
  /** `?brew=` read on the server, pre-selecting the sub-brew preset. */
  initialBrew?: BrewPreset | null;
}) {
  const [taste, setTaste] = useState<TasteProfile | null>(initialTaste);
  const [phinBrew, setPhinBrew] = useState<PhinBrew>(
    initialBrew === "espresso" ? "espresso" : "phin",
  );
  const [pouroverBrew, setPouroverBrew] = useState<PouroverBrew>(
    initialBrew === "coldbrew" ? "coldbrew" : "pourover",
  );
  const [active, setActive] = useState<(typeof coffeeFilters)[number]>("All");
  const [variety, setVariety] = useState(ALL);
  const [country, setCountry] = useState(initialCountry ?? ALL);
  const [process, setProcessFilter] = useState(ALL);
  const [elevation, setElevation] = useState(ALL);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const { t, locale, translations } = useI18n();

  const varietyOptions = useMemo(() => collectOptions(beans, (b) => b.variety), [beans]);
  const countryOptions = useMemo(() => collectOptions(beans, (b) => b.country), [beans]);
  const processOptions = useMemo(() => collectOptions(beans, (b) => b.process), [beans]);
  const elevationOptions = useMemo(
    () => collectOptions(beans, (b) => b.elevation, true),
    [beans],
  );

  // Featured origin pills that actually match at least one bean in the catalog.
  const featuredOriginOptions = useMemo<FeaturedOrigin[]>(
    () =>
      FEATURED_ORIGINS.filter((origin) =>
        beans.some((bean) => matchesOriginCountry(bean, origin)),
      ),
    [beans],
  );

  const grouped = useMemo(() => partitionBeansByTaste(beans), [beans]);

  const phinInStockCount = useMemo(
    () => grouped.phinEspresso.filter((b) => b.inStock).length,
    [grouped],
  );
  const pouroverInStockCount = useMemo(
    () => grouped.pouroverColdbrew.filter((b) => b.inStock).length,
    [grouped],
  );

  const searchIndex = useMemo(() => {
    const index = new Map<string, string>();
    for (const bean of beans) {
      const copy = localizedProductCopy(bean, translations, undefined, locale);
      index.set(
        bean.slug,
        buildBeanSearchText(bean, copy, [t(`coffee.filters.${bean.tag}`, bean.tag)]),
      );
    }
    return index;
  }, [beans, locale, translations, t]);

  const tokens = useMemo(() => tokenizeQuery(deferredQuery), [deferredQuery]);
  const searching = tokens.length > 0;

  const activeBrew: BrewPreset | null =
    taste === "phin-espresso"
      ? phinBrew
      : taste === "pourover-coldbrew"
        ? pouroverBrew
        : null;

  const isFeaturedCountryActive =
    country !== ALL &&
    featuredOriginOptions.some(
      (origin) => origin.toLowerCase() === country.toLowerCase(),
    );

  // Secondary filters include tier, variety, country, process, elevation.
  const hasSecondaryFilters =
    active !== "All" ||
    variety !== ALL ||
    country !== ALL ||
    process !== ALL ||
    elevation !== ALL;

  // Badge count on "More filters" reflects filters inside the collapsible drawer
  // (excluding featured origin pills already highlighted in the primary toolbar).
  const drawerActiveCount = [
    active !== "All" ? active : ALL,
    variety,
    country !== ALL && !isFeaturedCountryActive ? country : ALL,
    process,
    elevation,
  ].filter((v) => v !== ALL).length;

  const hasAnyFilter = taste !== null || hasSecondaryFilters || searching;
  const isDefaultGroupedView = taste === null && !searching && !hasSecondaryFilters;

  const visibleBeans = useMemo(() => {
    const filtered = beans.filter((b) => {
      if (taste && !matchesTasteProfile(b, taste)) return false;
      if (!matchesSearchTokens(searchIndex.get(b.slug) ?? "", tokens)) return false;
      if (active !== "All" && b.tag !== active) return false;
      if (variety !== ALL && !b.variety.includes(variety)) return false;
      if (country !== ALL && !matchesOriginCountry(b, country)) return false;
      if (process !== ALL && !b.process.includes(process)) return false;
      if (elevation !== ALL && !b.elevation.includes(elevation)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => Number(b.inStock) - Number(a.inStock));
  }, [taste, active, variety, country, process, elevation, beans, searchIndex, tokens]);

  // Sync `?q=`, `?taste=`, `?country=`, `?brew=` via native history.replaceState
  // so links are shareable and survive language switches without re-triggering
  // the server WooCommerce fetch or resetting scroll.
  useEffect(() => {
    const term = query.trim();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const nextQ = term || null;
      const nextTaste = taste;
      const nextCountry = country !== ALL ? country : null;
      const nextBrew = taste && activeBrew ? activeBrew : null;

      const currentQ = params.get("q");
      const currentTaste = params.get(TASTE_PARAM);
      const currentCountry = params.get(COUNTRY_PARAM);
      const currentBrew = params.get(BREW_PARAM);

      if (
        currentQ === nextQ &&
        currentTaste === nextTaste &&
        currentCountry === nextCountry &&
        currentBrew === nextBrew
      ) {
        return;
      }

      if (nextQ) params.set("q", nextQ);
      else params.delete("q");

      if (nextTaste) params.set(TASTE_PARAM, nextTaste);
      else params.delete(TASTE_PARAM);

      if (nextCountry) params.set(COUNTRY_PARAM, nextCountry);
      else params.delete(COUNTRY_PARAM);

      if (nextBrew) params.set(BREW_PARAM, nextBrew);
      else params.delete(BREW_PARAM);

      const search = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, taste, country, activeBrew]);

  // One `view_search_results` per distinct query rather than per keystroke.
  const lastTrackedQuery = useRef("");
  const resultCount = visibleBeans.length;
  useEffect(() => {
    const term = deferredQuery.trim();
    if (tokens.length === 0 || !term || term === lastTrackedQuery.current) return;
    const timer = window.setTimeout(() => {
      lastTrackedQuery.current = term;
      trackEvent("view_search_results", {
        search_term: term,
        results_count: resultCount,
        source: "catalog",
      });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [deferredQuery, tokens, resultCount]);

  function selectTaste(next: TasteProfile) {
    setTaste((current) => (current === next ? null : next));
    trackUxClick("catalog_filter", "catalog", locale);
  }

  function toggleOrigin(origin: string) {
    setCountry((current) =>
      current.toLowerCase() === origin.toLowerCase() ? ALL : origin,
    );
    trackUxClick("catalog_filter", "catalog", locale);
  }

  function clearSearch() {
    setQuery("");
  }

  function clearFilters() {
    setTaste(null);
    setActive("All");
    setVariety(ALL);
    setCountry(ALL);
    setProcessFilter(ALL);
    setElevation(ALL);
    setQuery("");
  }

  const activeCountryLabel = useMemo(() => {
    if (country === ALL) return null;
    const featured = FEATURED_ORIGINS.find(
      (origin) => origin.toLowerCase() === country.toLowerCase(),
    );
    return featured
      ? t(`home.origins.countries.${featured}.name`, featured)
      : country;
  }, [country, t]);

  return (
    <div>
      {/* Compact Catalog Header + Front-and-Center Taste Recommendation Bar */}
      <div className="border-b border-border px-5 pt-7 pb-6 md:px-14 md:pt-10 md:pb-8">
        <div className="eyebrow text-orange-dark">{t("coffee.eyebrow")}</div>
        <h1 className="mt-2 mb-2 font-display text-[clamp(2.25rem,9vw,3.35rem)] leading-[1.04] font-normal md:mt-2.5 md:text-[50px]">
          {t("coffee.title")}
        </h1>
        <p className="max-w-[64ch] text-[15px] leading-[1.55] text-body md:text-[16px]">
          {t("coffee.body")}
        </p>

        {/* Top Interactive 2-Gu Taste Recommendation Cards */}
        <div className="mt-5 md:mt-6">
          <div className="mb-2.5 font-mono text-[11px] tracking-[0.14em] text-body-muted uppercase">
            {t("coffee.tastePickerLabel", "Choose your brew style")}
          </div>
          <div
            role="group"
            aria-label={t("coffee.tastePickerLabel", "Choose your brew style")}
            className="grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            {/* Card 1 — Phin & Espresso (Blend) */}
            <button
              type="button"
              aria-pressed={taste === "phin-espresso"}
              onClick={() => selectTaste("phin-espresso")}
              className={`flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-colors sm:p-5 ${
                taste === "phin-espresso"
                  ? "border-ink bg-ink text-kraft shadow-soft"
                  : "border-border-strong bg-alt/60 text-ink hover:border-ink"
              }`}
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.06em] uppercase ${
                    taste === "phin-espresso"
                      ? "bg-orange text-white"
                      : "bg-foam text-orange-dark"
                  }`}
                >
                  {t("coffee.phinEspresso.badge", "Recommended: Blend")}
                </span>
                {phinInStockCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tracking-[0.04em] ${
                      taste === "phin-espresso" ? "text-panel-body" : "text-body-muted"
                    }`}
                  >
                    {t("coffee.inStockCount", "{} ready to ship").replace(
                      "{}",
                      String(phinInStockCount),
                    )}
                  </span>
                )}
              </div>
              <span className="mt-2.5 font-display text-[21px] leading-[1.15] font-normal sm:text-[24px]">
                {t("coffee.phinEspresso.title", "Phin & Espresso")}
              </span>
              <span
                className={`mt-1 text-[13.5px] leading-[1.5] ${
                  taste === "phin-espresso" ? "text-panel-body" : "text-body-muted"
                }`}
              >
                {t(
                  "coffee.phinEspresso.description",
                  "Rich, balanced Blends crafted for Vietnamese phin and espresso machines.",
                )}
              </span>
            </button>

            {/* Card 2 — Pour Over & Cold Brew (Single Origin, No Robusta) */}
            <button
              type="button"
              aria-pressed={taste === "pourover-coldbrew"}
              onClick={() => selectTaste("pourover-coldbrew")}
              className={`flex min-h-11 cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition-colors sm:p-5 ${
                taste === "pourover-coldbrew"
                  ? "border-ink bg-ink text-kraft shadow-soft"
                  : "border-border-strong bg-alt/60 text-ink hover:border-ink"
              }`}
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 font-mono text-[11px] tracking-[0.06em] uppercase ${
                    taste === "pourover-coldbrew"
                      ? "bg-orange text-white"
                      : "bg-foam text-orange-dark"
                  }`}
                >
                  {t("coffee.pouroverColdbrew.badge", "Recommended: Single Origin")}
                </span>
                {pouroverInStockCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tracking-[0.04em] ${
                      taste === "pourover-coldbrew"
                        ? "text-panel-body"
                        : "text-body-muted"
                    }`}
                  >
                    {t("coffee.inStockCount", "{} ready to ship").replace(
                      "{}",
                      String(pouroverInStockCount),
                    )}
                  </span>
                )}
              </div>
              <span className="mt-2.5 font-display text-[21px] leading-[1.15] font-normal sm:text-[24px]">
                {t("coffee.pouroverColdbrew.title", "Pour Over & Cold Brew")}
              </span>
              <span
                className={`mt-1 text-[13.5px] leading-[1.5] ${
                  taste === "pourover-coldbrew" ? "text-panel-body" : "text-body-muted"
                }`}
              >
                {t(
                  "coffee.pouroverColdbrew.description",
                  "Bright, expressive Single Origins for Pour Over and Cold Brew.",
                )}
              </span>
            </button>
          </div>

          {/* Sub-brew preset toggle when a taste card is active */}
          {taste !== null && activeBrew && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-alt/45 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {taste === "phin-espresso" ? (
                  <>
                    <SubBrewPill
                      label={t("coffee.phinEspresso.subPills.phin", "Phin filter")}
                      active={phinBrew === "phin"}
                      onClick={() => {
                        setPhinBrew("phin");
                        trackUxClick("brew_method", "catalog", locale);
                      }}
                    />
                    <SubBrewPill
                      label={t(
                        "coffee.phinEspresso.subPills.espresso",
                        "Espresso machine",
                      )}
                      active={phinBrew === "espresso"}
                      onClick={() => {
                        setPhinBrew("espresso");
                        trackUxClick("brew_method", "catalog", locale);
                      }}
                    />
                  </>
                ) : (
                  <>
                    <SubBrewPill
                      label={t("coffee.pouroverColdbrew.subPills.pourover", "Pour Over")}
                      active={pouroverBrew === "pourover"}
                      onClick={() => {
                        setPouroverBrew("pourover");
                        trackUxClick("brew_method", "catalog", locale);
                      }}
                    />
                    <SubBrewPill
                      label={t("coffee.pouroverColdbrew.subPills.coldbrew", "Cold Brew")}
                      active={pouroverBrew === "coldbrew"}
                      onClick={() => {
                        setPouroverBrew("coldbrew");
                        trackUxClick("brew_method", "catalog", locale);
                      }}
                    />
                  </>
                )}
              </div>
              <p className="text-[13px] leading-[1.45] text-body-muted">
                {t(
                  "productDetail.preselectedForBrew",
                  "Pre-selected roast & grind for {brew} — adjust anytime.",
                ).replace(
                  "{brew}",
                  t(`productDetail.brewPresetLabels.${activeBrew}`, activeBrew),
                )}
              </p>
            </div>
          )}
        </div>

        {/* Compact Toolbar Row: Reset taste + Quick Origin Pills + Search + More Filters */}
        <div className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            {taste !== null && (
              <button
                type="button"
                onClick={() => {
                  setTaste(null);
                  trackUxClick("catalog_filter", "catalog", locale);
                }}
                className="min-h-11 cursor-pointer rounded-full border border-border-strong bg-kraft px-4 py-2 font-mono text-[12px] tracking-[0.05em] text-ink uppercase transition-colors hover:border-ink"
              >
                {t("coffee.allTab", "All (by taste)")}
              </button>
            )}

            {featuredOriginOptions.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-2"
                role="group"
                aria-label={t("coffee.originsLabel", "Shop by origin")}
              >
                {featuredOriginOptions.map((origin) => {
                  const isActive =
                    country !== ALL &&
                    country.toLowerCase() === origin.toLowerCase();
                  return (
                    <button
                      key={origin}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => toggleOrigin(origin)}
                      className={`min-h-11 cursor-pointer rounded-full border px-3.5 py-2 font-mono text-[12px] tracking-[0.05em] uppercase transition-colors ${
                        isActive
                          ? "border-ink bg-ink text-kraft"
                          : "border-border-strong bg-transparent text-body hover:border-ink"
                      }`}
                    >
                      {t(`home.origins.countries.${origin}.name`, origin)}
                    </button>
                  );
                })}
              </div>
            )}

            <form
              role="search"
              onSubmit={(event) => event.preventDefault()}
              className="w-full shrink-0 sm:ml-auto sm:w-[300px] lg:w-[340px]"
            >
              <label htmlFor="coffee-search" className="sr-only">
                {t("coffee.searchLabel", "Search coffees")}
              </label>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 h-[16px] w-[16px] -translate-y-1/2 text-body-muted" />
                <input
                  id="coffee-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && query) {
                      event.preventDefault();
                      clearSearch();
                    }
                  }}
                  placeholder={t("coffee.searchPlaceholder", "Search by name, flavour, origin…")}
                  aria-describedby="coffee-search-status"
                  autoComplete="off"
                  enterKeyHint="search"
                  spellCheck={false}
                  className="h-11 w-full appearance-none rounded-full border border-border-strong bg-transparent pr-11 pl-10 font-mono text-[13px] tracking-[0.02em] text-ink transition-colors placeholder:text-muted focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-orange/40 [&::-webkit-search-cancel-button]:appearance-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label={t("coffee.searchClear", "Clear search")}
                    className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-body-muted transition-colors hover:text-ink"
                  >
                    <CloseIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </form>

            <button
              type="button"
              onClick={() => {
                setFiltersOpen((open) => !open);
                trackUxClick("catalog_filter", "catalog", locale);
              }}
              aria-expanded={filtersOpen}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                filtersOpen || drawerActiveCount > 0
                  ? "border-ink bg-ink text-kraft"
                  : "border-border-strong bg-transparent text-body hover:border-ink"
              }`}
            >
              <SlidersIcon className="h-[15px] w-[15px]" />
              {t("coffee.moreFilters", "More filters")}
              {drawerActiveCount > 0 && (
                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange px-1 font-mono text-[10px] text-white">
                  {drawerActiveCount}
                </span>
              )}
              <ChevronIcon
                className={`h-3.5 w-3.5 transition-transform duration-200 ${filtersOpen ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          {/* Collapsible Advanced Filters Drawer (Tier, Variety, Country, Process, Elevation) */}
          <div
            className={`grid transition-all duration-300 ease-in-out ${
              filtersOpen ? "mt-3.5 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="flex flex-col gap-3 overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                {coffeeFilters.map((f) => {
                  const isActive = active === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setActive(f);
                        trackUxClick("catalog_filter", "catalog", locale);
                      }}
                      className={`min-h-11 cursor-pointer rounded-full border px-3.5 py-1.5 font-mono text-[11px] tracking-[0.06em] uppercase transition-colors ${
                        isActive
                          ? "border-ink bg-ink text-kraft"
                          : "border-border-strong bg-transparent text-body hover:border-ink"
                      }`}
                    >
                      {t(`coffee.filters.${f}`)}
                    </button>
                  );
                })}
              </div>
              <FilterChipGroup
                icon={<BeanIcon className="h-[15px] w-[15px]" />}
                color={FILTER_COLORS.variety}
                label={t("coffee.filterVariety", "Variety")}
                options={varietyOptions}
                active={variety}
                onChange={setVariety}
              />
              <FilterChipGroup
                icon={<GlobeIcon className="h-[15px] w-[15px]" />}
                color={FILTER_COLORS.country}
                label={t("coffee.filterCountry", "Country")}
                options={countryOptions}
                active={country}
                onChange={setCountry}
                caseInsensitive
              />
              <FilterChipGroup
                icon={<DropletIcon className="h-[15px] w-[15px]" />}
                color={FILTER_COLORS.process}
                label={t("coffee.filterProcess", "Process")}
                options={processOptions}
                active={process}
                onChange={setProcessFilter}
              />
              <FilterChipGroup
                icon={<MountainIcon className="h-[15px] w-[15px]" />}
                color={FILTER_COLORS.elevation}
                label={t("coffee.filterElevation", "Elevation")}
                options={elevationOptions}
                active={elevation}
                onChange={setElevation}
              />
              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="w-fit cursor-pointer font-mono text-[11px] tracking-[0.06em] text-orange-dark underline-offset-2 hover:underline"
                >
                  {t("coffee.clearFilters", "Clear filters")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live status announcement — always present so aria-describedby never dangles */}
      {!(loadError && beans.length === 0) && (
        <div
          id="coffee-search-status"
          className={
            !isDefaultGroupedView && visibleBeans.length > 0
              ? "flex flex-wrap items-center justify-between gap-3 px-5 pt-5 md:px-14"
              : "sr-only"
          }
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center gap-2 font-mono text-[12px] text-body-muted">
            <span>
              {searching
                ? t("coffee.searchResultCount", "{} results for “{q}”")
                    .replace("{}", String(visibleBeans.length))
                    .replace("{q}", deferredQuery.trim())
                : t("coffee.resultCount", "{} coffees").replace(
                    "{}",
                    String(visibleBeans.length),
                  )}
            </span>
            {taste && (
              <span className="rounded-full bg-alt px-2.5 py-0.5 text-[11px] text-ink">
                {taste === "phin-espresso"
                  ? t("coffee.phinEspresso.title", "Phin & Espresso")
                  : t("coffee.pouroverColdbrew.title", "Pour Over & Cold Brew")}
              </span>
            )}
            {activeCountryLabel && (
              <span className="rounded-full bg-alt px-2.5 py-0.5 text-[11px] text-ink">
                {activeCountryLabel}
              </span>
            )}
          </div>
          {!isDefaultGroupedView && hasAnyFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="cursor-pointer font-mono text-[11px] tracking-[0.06em] text-orange-dark uppercase underline-offset-2 hover:underline"
            >
              {t("coffee.clearFilters", "Clear filters")}
            </button>
          )}
        </div>
      )}

      {/* Main Catalog Body */}
      {loadError && beans.length === 0 ? (
        <p className="px-5 py-16 text-[15px] text-orange-dark md:px-14">
          {t("coffee.loadError")}
        </p>
      ) : isDefaultGroupedView ? (
        <div className="space-y-14 px-5 pt-8 pb-24 md:px-14 md:pt-10">
          {/* Shelf 1: Gu Pha Phin & Pha Máy — Đề xuất Blend */}
          {grouped.phinEspresso.length > 0 && (
            <section aria-labelledby="shelf-phin-espresso">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
                <div>
                  <span className="inline-flex items-center rounded-full bg-foam px-3 py-1 font-mono text-[11px] tracking-[0.06em] text-orange-dark uppercase">
                    {t("coffee.phinEspresso.badge", "Recommended: Blend")}
                  </span>
                  <h2
                    id="shelf-phin-espresso"
                    className="mt-2.5 font-display text-[28px] leading-[1.1] font-normal sm:text-[34px]"
                  >
                    {t("coffee.phinEspresso.title", "Phin & Espresso")}
                  </h2>
                  <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-[1.55] text-body-muted">
                    {t(
                      "coffee.phinEspresso.description",
                      "Rich, balanced Blends crafted for Vietnamese phin and espresso machines.",
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SubBrewPill
                    label={t("coffee.phinEspresso.subPills.phin", "Phin filter")}
                    active={phinBrew === "phin"}
                    onClick={() => {
                      setPhinBrew("phin");
                      trackUxClick("brew_method", "catalog", locale);
                    }}
                  />
                  <SubBrewPill
                    label={t(
                      "coffee.phinEspresso.subPills.espresso",
                      "Espresso machine",
                    )}
                    active={phinBrew === "espresso"}
                    onClick={() => {
                      setPhinBrew("espresso");
                      trackUxClick("brew_method", "catalog", locale);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => selectTaste("phin-espresso")}
                    className="min-h-11 cursor-pointer px-2 font-mono text-[12px] tracking-[0.05em] text-orange-dark uppercase transition-colors hover:text-ink"
                  >
                    {t("coffee.viewAllSection", "Filter this group →")}
                  </button>
                </div>
              </div>
              <ProductListAnalytics
                beans={grouped.phinEspresso}
                listName="Shop shelf · Phin & Espresso"
              />
              <div className="grid grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {grouped.phinEspresso.map((bean) => (
                  <HomeProductCard
                    key={bean.slug}
                    bean={bean}
                    recommendedBrew={phinBrew}
                    listName="Shop shelf · Phin & Espresso"
                  />
                ))}
              </div>
            </section>
          )}

          {/* Shelf 2: Gu Pour Over & Cold Brew — Single Origin (Trừ Robusta) */}
          {grouped.pouroverColdbrew.length > 0 && (
            <section aria-labelledby="shelf-pourover-coldbrew">
              <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
                <div>
                  <span className="inline-flex items-center rounded-full bg-foam px-3 py-1 font-mono text-[11px] tracking-[0.06em] text-orange-dark uppercase">
                    {t("coffee.pouroverColdbrew.badge", "Recommended: Single Origin")}
                  </span>
                  <h2
                    id="shelf-pourover-coldbrew"
                    className="mt-2.5 font-display text-[28px] leading-[1.1] font-normal sm:text-[34px]"
                  >
                    {t("coffee.pouroverColdbrew.title", "Pour Over & Cold Brew")}
                  </h2>
                  <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-[1.55] text-body-muted">
                    {t(
                      "coffee.pouroverColdbrew.description",
                      "Bright, expressive Single Origins for Pour Over and Cold Brew.",
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SubBrewPill
                    label={t("coffee.pouroverColdbrew.subPills.pourover", "Pour Over")}
                    active={pouroverBrew === "pourover"}
                    onClick={() => {
                      setPouroverBrew("pourover");
                      trackUxClick("brew_method", "catalog", locale);
                    }}
                  />
                  <SubBrewPill
                    label={t("coffee.pouroverColdbrew.subPills.coldbrew", "Cold Brew")}
                    active={pouroverBrew === "coldbrew"}
                    onClick={() => {
                      setPouroverBrew("coldbrew");
                      trackUxClick("brew_method", "catalog", locale);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => selectTaste("pourover-coldbrew")}
                    className="min-h-11 cursor-pointer px-2 font-mono text-[12px] tracking-[0.05em] text-orange-dark uppercase transition-colors hover:text-ink"
                  >
                    {t("coffee.viewAllSection", "Filter this group →")}
                  </button>
                </div>
              </div>
              <ProductListAnalytics
                beans={grouped.pouroverColdbrew}
                listName="Shop shelf · Pour Over & Cold Brew"
              />
              <div className="grid grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {grouped.pouroverColdbrew.map((bean) => (
                  <HomeProductCard
                    key={bean.slug}
                    bean={bean}
                    recommendedBrew={pouroverBrew}
                    listName="Shop shelf · Pour Over & Cold Brew"
                  />
                ))}
              </div>
            </section>
          )}

          {/* Shelf 3: Robusta Nguyên Chất & Trà Vỏ Cà Phê */}
          {grouped.other.length > 0 && (
            <section aria-labelledby="shelf-other">
              <div className="mb-6 border-b border-border pb-5">
                <h2
                  id="shelf-other"
                  className="font-display text-[26px] leading-[1.12] font-normal sm:text-[32px]"
                >
                  {t("coffee.otherSection.title", "Single-origin Robusta & Cascara")}
                </h2>
                <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-[1.55] text-body-muted">
                  {t(
                    "coffee.otherSection.description",
                    "Bold pure Vietnamese Robusta lots and bright Cascara coffee cherry tea.",
                  )}
                </p>
              </div>
              <ProductListAnalytics
                beans={grouped.other}
                listName="Shop shelf · Robusta & Cascara"
              />
              <div className="grid grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
                {grouped.other.map((bean) => (
                  <HomeProductCard
                    key={bean.slug}
                    bean={bean}
                    recommendedBrew={isRobustaBean(bean) ? "phin" : null}
                    listName="Shop shelf · Robusta & Cascara"
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : visibleBeans.length === 0 ? (
        <div className="px-5 py-16 text-[15px] text-body-muted md:px-14">
          {searching
            ? t("coffee.noSearchResults", "No coffees match your search.")
            : t("coffee.noResults", "No coffees match these filters.")}{" "}
          <button
            type="button"
            onClick={searching && !hasSecondaryFilters && !taste ? clearSearch : clearFilters}
            className="cursor-pointer text-orange-dark underline-offset-2 hover:underline"
          >
            {searching && (hasSecondaryFilters || taste)
              ? t("coffee.clearSearchAndFilters", "Clear search and filters")
              : searching
                ? t("coffee.clearSearch", "Clear search")
                : t("coffee.clearFilters", "Clear filters")}
          </button>
        </div>
      ) : (
        <>
          <ProductListAnalytics beans={visibleBeans} listName="Shop grid" />
          <div className="grid grid-cols-1 gap-x-7 gap-y-8 px-5 pt-5 pb-24 sm:grid-cols-2 md:px-14 lg:grid-cols-4">
            {visibleBeans.map((bean) => (
              <HomeProductCard
                key={bean.slug}
                bean={bean}
                recommendedBrew={activeBrew}
                listName="Shop grid"
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SubBrewPill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 cursor-pointer rounded-full border px-3.5 py-2 font-mono text-[11.5px] tracking-[0.05em] uppercase transition-colors ${
        active
          ? "border-ink bg-ink text-kraft"
          : "border-border-strong bg-kraft text-body hover:border-ink"
      }`}
    >
      {label}
    </button>
  );
}

function FilterChipGroup({
  icon,
  color,
  label,
  options,
  active,
  onChange,
  caseInsensitive = false,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
  options: string[];
  active: string;
  onChange: (value: string) => void;
  caseInsensitive?: boolean;
}) {
  const { t, locale } = useI18n();
  if (options.length < 2) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className="flex items-center gap-[6px] font-mono text-[11px] tracking-[0.08em] uppercase"
        style={{ color }}
      >
        {icon}
        {label}
      </span>
      {[ALL, ...options].map((opt) => {
        const isActive = caseInsensitive
          ? active.toLowerCase() === opt.toLowerCase()
          : active === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => {
              onChange(opt);
              trackUxClick("catalog_filter", "catalog", locale);
            }}
            style={isActive ? { backgroundColor: color, borderColor: color } : undefined}
            className={`min-h-11 cursor-pointer rounded-full border px-3 py-[6px] font-mono text-[11px] tracking-[0.04em] transition-colors ${
              isActive
                ? "text-white"
                : "border-border-strong bg-transparent text-body hover:border-ink"
            }`}
          >
            {opt === ALL ? t("coffee.filters.All") : opt}
          </button>
        );
      })}
    </div>
  );
}
