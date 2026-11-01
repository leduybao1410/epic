"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { coffeeFilters, type Bean } from "@/lib/data";
import { useI18n } from "@/i18n/use-locale";
import { trackEvent, trackUxClick } from "@/lib/analytics";
import { localizedProductCopy } from "@/lib/product-copy";
import { buildBeanSearchText, matchesSearchTokens, tokenizeQuery } from "@/lib/product-search";
import { HomeProductCard } from "@/components/HomeProductCard";
import { ProductListAnalytics } from "@/components/ProductListAnalytics";

const ALL = "All";

/** One accent per secondary filter row, drawn only from the V2 coffee-family
 *  brand palette (roast orange, coffee gold, espresso) via CSS tokens — no
 *  stray hex. Rows still read apart, but as one brand rather than the old
 *  teal/green tag-color leftovers. */
const FILTER_COLORS = {
  variety: "var(--color-orange-dark)", // roast
  country: "var(--color-gold)", // coffee gold
  process: "var(--color-orange)", // brand roast orange
  elevation: "var(--color-body-muted)", // espresso muted
} as const;

/** Elevation terms sort numerically on their first number (e.g. "800–1300m"
 *  before "1000m+") rather than alphabetically, which would put "1000m+"
 *  ahead of "600m+". */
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

/** Unique values across every bean's array field for one taxonomy axis
 *  (variety/country/process/elevation), sorted for stable chip order. Only
 *  ever reflects what's actually live in WooCommerce right now — a new
 *  attribute term shows up as a filter option with no code change. */
function collectOptions(beans: Bean[], pick: (b: Bean) => string[], numeric = false): string[] {
  const values = new Set(beans.flatMap(pick));
  return Array.from(values).sort(numeric ? (a, b) => elevationSortKey(a) - elevationSortKey(b) : undefined);
}

export function CoffeeShop({
  beans,
  loadError,
  initialQuery = "",
}: {
  beans: Bean[];
  loadError: boolean;
  /** `?q=` read on the server, so a shared link opens already narrowed. */
  initialQuery?: string;
}) {
  const [active, setActive] = useState<(typeof coffeeFilters)[number]>("All");
  const [variety, setVariety] = useState(ALL);
  const [country, setCountry] = useState(ALL);
  const [process, setProcessFilter] = useState(ALL);
  const [elevation, setElevation] = useState(ALL);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState(initialQuery);
  // Typing stays instant on a live catalogue of this size; the deferred copy
  // just lets React keep the input responsive if the list ever gets big.
  const deferredQuery = useDeferredValue(query);
  const { t, locale, translations } = useI18n();

  const varietyOptions = useMemo(() => collectOptions(beans, (b) => b.variety), [beans]);
  const countryOptions = useMemo(() => collectOptions(beans, (b) => b.country), [beans]);
  const processOptions = useMemo(() => collectOptions(beans, (b) => b.process), [beans]);
  const elevationOptions = useMemo(
    () => collectOptions(beans, (b) => b.elevation, true),
    [beans],
  );

  // One normalized haystack per bean, rebuilt only when the catalogue or the
  // active locale changes — a keystroke then costs one substring check per
  // token per bean instead of re-reading every attribute.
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

  const visibleBeans = useMemo(
    () =>
      beans.filter((b) => {
        if (!matchesSearchTokens(searchIndex.get(b.slug) ?? "", tokens)) return false;
        if (active !== "All" && b.tag !== active) return false;
        if (variety !== ALL && !b.variety.includes(variety)) return false;
        if (country !== ALL && !b.country.includes(country)) return false;
        if (process !== ALL && !b.process.includes(process)) return false;
        if (elevation !== ALL && !b.elevation.includes(elevation)) return false;
        return true;
      }),
    [active, variety, country, process, elevation, beans, searchIndex, tokens],
  );

  // Counts only the secondary (dropdown) filters — the primary Single
  // Origin/Signature/Blend row stays visible above the dropdown at all
  // times, so it doesn't need to be reflected in the toggle's badge.
  const activeSecondaryCount = [variety, country, process, elevation].filter((v) => v !== ALL)
    .length;
  const hasActiveFilters = active !== "All" || activeSecondaryCount > 0;

  // Keep `?q=` in step with the field so the URL is shareable and survives a
  // language switch (LanguageSwitcher carries the query string over). Native
  // history is deliberate: router.replace would re-run this page's live
  // WooCommerce fetch (cache: "no-store") and reset scroll on every pause.
  useEffect(() => {
    const term = query.trim();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if ((params.get("q") ?? "") === term) return;
      if (term) params.set("q", term);
      else params.delete("q");
      const search = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  // One `view_search_results` per distinct query rather than per keystroke;
  // trackEvent itself is a no-op until analytics consent is granted.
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

  function clearSearch() {
    setQuery("");
  }

  function clearFilters() {
    setActive("All");
    setVariety(ALL);
    setCountry(ALL);
    setProcessFilter(ALL);
    setElevation(ALL);
    setQuery("");
  }

  return (
    <div>
      <div className="border-b border-border px-5 pt-8 pb-6 md:px-14 md:pt-12 md:pb-8">
        <div className="eyebrow text-orange-dark">{t("coffee.eyebrow")}</div>
        <h1 className="mt-2 mb-2.5 font-display text-[clamp(2.6rem,11vw,3.6rem)] leading-[1.02] font-normal md:mt-3 md:mb-3 md:text-[56px]">
          {t("coffee.title")}
        </h1>
        <p className="max-w-[620px] text-[15px] leading-[1.55] text-body md:text-[16px]">
          {t("coffee.body")}
        </p>

        {/* Search, tier chips and the advanced-filters toggle share one
            wrapping toolbar row instead of stacking three separate rows —
            the catalogue starts ~130px higher while the chips still wrap
            freely (no clipped single row, so every label stays readable).
            Search filters the catalogue already on the page: no request
            while typing, and every taxonomy attribute (plus both the
            localized and the raw WooCommerce product name) is searchable. */}
        <div className="mt-5 md:mt-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <form
              role="search"
              onSubmit={(event) => event.preventDefault()}
              className="w-full shrink-0 sm:w-[360px] lg:w-[380px]"
            >
              <label htmlFor="coffee-search" className="sr-only">
                {t("coffee.searchLabel", "Search coffees")}
              </label>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-4 h-[17px] w-[17px] -translate-y-1/2 text-body-muted" />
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
                  className="h-11 w-full appearance-none rounded-full border border-border-strong bg-transparent pr-12 pl-11 font-mono text-[13px] tracking-[0.02em] text-ink transition-colors placeholder:text-muted focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-orange/40 [&::-webkit-search-cancel-button]:appearance-none"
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

            {coffeeFilters.map((f) => {
              const isActive = active === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => { setActive(f); trackUxClick("catalog_filter", "catalog", locale); }}
                  className={`min-h-11 cursor-pointer rounded-full border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                    isActive
                      ? "border-ink bg-ink text-kraft"
                      : "bg-transparent text-body hover:border-ink"
                  }`}
                >
                  {t(`coffee.filters.${f}`)}
                </button>
              );
            })}

            {/* Secondary filters, one row per WooCommerce attribute — tucked
                behind a toggle so the page opens uncluttered, and only expands
                when someone actually wants to narrow the list down. Options
                come straight from the beans on the page, so a new attribute
                term in WooCommerce shows up here automatically. */}
            <button
              type="button"
              onClick={() => { setFiltersOpen((open) => !open); trackUxClick("catalog_filter", "catalog", locale); }}
              aria-expanded={filtersOpen}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                filtersOpen
                  ? "border-ink bg-ink text-kraft"
                  : "border-border-strong bg-transparent text-body hover:border-ink"
              }`}
            >
              <SlidersIcon className="h-[15px] w-[15px]" />
              {t("coffee.moreFilters", "More filters")}
              {activeSecondaryCount > 0 && (
                <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange px-1 font-mono text-[10px] text-white">
                  {activeSecondaryCount}
                </span>
              )}
              <ChevronIcon
                className={`h-3.5 w-3.5 transition-transform duration-200 ${filtersOpen ? "rotate-180" : ""}`}
              />
            </button>
          </div>

          <div
            className={`grid transition-all duration-300 ease-in-out ${
              filtersOpen ? "mt-3 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="flex flex-col gap-3 overflow-hidden">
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
              {hasActiveFilters && (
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

      {/* Always rendered so the field's aria-describedby never dangles —
          visually hidden when there is nothing to announce. */}
      {!(loadError && beans.length === 0) && (
        <div
          id="coffee-search-status"
          className={
            visibleBeans.length > 0
              ? "px-5 pt-5 font-mono text-[12px] text-body-muted md:px-14"
              : "sr-only"
          }
          aria-live="polite"
        >
          {searching
            ? t("coffee.searchResultCount", "{} results for “{q}”")
                .replace("{}", String(visibleBeans.length))
                .replace("{q}", deferredQuery.trim())
            : t("coffee.resultCount", "{} coffees").replace("{}", String(visibleBeans.length))}
        </div>
      )}

      {loadError && beans.length === 0 ? (
        <p className="px-5 md:px-14 py-16 text-[15px] text-orange-dark">{t("coffee.loadError")}</p>
      ) : visibleBeans.length === 0 ? (
        <div className="px-5 py-16 text-[15px] text-body-muted md:px-14">
          {searching
            ? t("coffee.noSearchResults", "No coffees match your search.")
            : t("coffee.noResults", "No coffees match these filters.")}{" "}
          <button
            type="button"
            onClick={searching && !hasActiveFilters ? clearSearch : clearFilters}
            className="cursor-pointer text-orange-dark underline-offset-2 hover:underline"
          >
            {searching && hasActiveFilters
              ? t("coffee.clearSearchAndFilters", "Clear search and filters")
              : searching
                ? t("coffee.clearSearch", "Clear search")
                : t("coffee.clearFilters", "Clear filters")}
          </button>
        </div>
      ) : (
        <>
          <ProductListAnalytics beans={visibleBeans} listName="Shop grid" />
          <div className="grid grid-cols-1 gap-x-7 gap-y-8 px-5 md:px-14 pt-5 pb-24 sm:grid-cols-2 md:grid-cols-4">
            {visibleBeans.map((bean) => <HomeProductCard key={bean.slug} bean={bean} listName="Shop grid" />)}
          </div>
        </>
      )}
    </div>
  );
}

/** One row of "All / option / option / …" chips for a single taxonomy axis.
 *  Renders nothing if there's fewer than two options to choose between —
 *  e.g. before more single-country products exist, the Country row simply
 *  doesn't show up rather than offering a filter with no effect. Each row
 *  gets its own icon + accent color so the four rows read apart from each
 *  other at a glance instead of blurring into one long chip list. */
function FilterChipGroup({
  icon,
  color,
  label,
  options,
  active,
  onChange,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
  options: string[];
  active: string;
  onChange: (value: string) => void;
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
        const isActive = active === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => { onChange(opt); trackUxClick("catalog_filter", "catalog", locale); }}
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
