"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { coffeeFilters, type Bean } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { beanToGaItem, trackSelectItem, trackViewItemList } from "@/lib/analytics";

const ALL = "All";

/** One accent color per secondary filter row — sourced from the site's own
 *  palette (globals.css / the existing BeanTag color set in data.ts), just
 *  applied per taxonomy axis instead of per tag, so each row reads as its
 *  own thing at a glance. */
const FILTER_COLORS = {
  variety: "#2C9E93", // teal
  country: "#3E7248", // green
  process: "#c2410c", // brand orange
  elevation: "#8a7c63", // kraft brown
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

/** Unique values across every bean's array field for one taxonomy axis
 *  (variety/country/process/elevation), sorted for stable chip order. Only
 *  ever reflects what's actually live in WooCommerce right now — a new
 *  attribute term shows up as a filter option with no code change. */
function collectOptions(beans: Bean[], pick: (b: Bean) => string[], numeric = false): string[] {
  const values = new Set(beans.flatMap(pick));
  return Array.from(values).sort(numeric ? (a, b) => elevationSortKey(a) - elevationSortKey(b) : undefined);
}

export function CoffeeShop({ beans, loadError }: { beans: Bean[]; loadError: boolean }) {
  const [active, setActive] = useState<(typeof coffeeFilters)[number]>("All");
  const [variety, setVariety] = useState(ALL);
  const [country, setCountry] = useState(ALL);
  const [process, setProcessFilter] = useState(ALL);
  const [elevation, setElevation] = useState(ALL);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { addToBag } = useCart();
  const { t } = useI18n();

  const varietyOptions = useMemo(() => collectOptions(beans, (b) => b.variety), [beans]);
  const countryOptions = useMemo(() => collectOptions(beans, (b) => b.country), [beans]);
  const processOptions = useMemo(() => collectOptions(beans, (b) => b.process), [beans]);
  const elevationOptions = useMemo(
    () => collectOptions(beans, (b) => b.elevation, true),
    [beans],
  );

  const visibleBeans = useMemo(
    () =>
      beans.filter((b) => {
        if (active !== "All" && b.tag !== active) return false;
        if (variety !== ALL && !b.variety.includes(variety)) return false;
        if (country !== ALL && !b.country.includes(country)) return false;
        if (process !== ALL && !b.process.includes(process)) return false;
        if (elevation !== ALL && !b.elevation.includes(elevation)) return false;
        return true;
      }),
    [active, variety, country, process, elevation, beans],
  );

  // GA4 — view_item_list for the grid as it currently stands. Refires when
  // the visible set changes (a filter narrowing the list is a new list view),
  // deduped by the concatenated slugs so re-renders don't spam the event.
  const lastListKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (visibleBeans.length === 0) return;
    const key = visibleBeans.map((b) => b.slug).join(",");
    if (key === lastListKeyRef.current) return;
    lastListKeyRef.current = key;
    trackViewItemList(visibleBeans.map((b) => beanToGaItem(b)), "Shop grid");
  }, [visibleBeans]);

  // Counts only the secondary (dropdown) filters — the primary Single
  // Origin/Signature/Blend row stays visible above the dropdown at all
  // times, so it doesn't need to be reflected in the toggle's badge.
  const activeSecondaryCount = [variety, country, process, elevation].filter((v) => v !== ALL)
    .length;
  const hasActiveFilters = active !== "All" || activeSecondaryCount > 0;

  function clearFilters() {
    setActive("All");
    setVariety(ALL);
    setCountry(ALL);
    setProcessFilter(ALL);
    setElevation(ALL);
  }

  return (
    <div>
      <div className="border-b border-border px-14 pt-[76px] pb-10">
        <div className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
          {t("coffee.eyebrow")}
        </div>
        <h1 className="my-[14px] font-display text-[68px] leading-[1.02] font-normal">
          {t("coffee.title")}
        </h1>
        <p className="max-w-[620px] text-[17px] leading-[1.6] text-body">
          {t("coffee.body")}
        </p>
        <div className="mt-[30px] flex flex-wrap gap-[10px]">
          {coffeeFilters.map((f) => {
            const isActive = active === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setActive(f)}
                className={`cursor-pointer rounded-full border border-border-strong px-[18px] py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
                  isActive
                    ? "border-ink bg-ink text-kraft"
                    : "bg-transparent text-body hover:border-ink"
                }`}
              >
                {t(`coffee.filters.${f}`)}
              </button>
            );
          })}
        </div>

        {/* Secondary filters, one row per WooCommerce attribute — tucked
            behind a toggle so the page opens uncluttered, and only expands
            when someone actually wants to narrow the list down. Options
            come straight from the beans on the page, so a new attribute
            term in WooCommerce shows up here automatically. */}
        <button
          type="button"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          className={`mt-5 inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-[9px] font-mono text-[12px] tracking-[0.06em] uppercase transition-colors ${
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

        <div
          className={`grid transition-all duration-300 ease-in-out ${
            filtersOpen ? "mt-4 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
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

      {loadError && beans.length === 0 ? (
        <p className="px-14 py-16 text-[15px] text-orange-dark">{t("coffee.loadError")}</p>
      ) : visibleBeans.length === 0 ? (
        <div className="px-14 py-16 text-[15px] text-body-muted">
          {t("coffee.noResults", "No coffees match these filters.")}{" "}
          <button
            type="button"
            onClick={clearFilters}
            className="cursor-pointer text-orange-dark underline-offset-2 hover:underline"
          >
            {t("coffee.clearFilters", "Clear filters")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-x-7 gap-y-8 px-14 pt-12 pb-24 sm:grid-cols-2 md:grid-cols-4">
          {visibleBeans.map((b) => (
            <BeanCard key={b.slug} bean={b} onAdd={() => addToBag(b)} />
          ))}
        </div>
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
  const { t } = useI18n();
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
            onClick={() => onChange(opt)}
            style={isActive ? { backgroundColor: color, borderColor: color } : undefined}
            className={`cursor-pointer rounded-full border px-3 py-[6px] font-mono text-[11px] tracking-[0.04em] transition-colors ${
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

function BeanCard({ bean, onAdd }: { bean: Bean; onAdd: () => void }) {
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const [justAdded, setJustAdded] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  function handleAdd(e: React.MouseEvent) {
    // Card is a Link to the product detail page — the add-to-bag button
    // sits inside it, so stop the click from bubbling into a navigation.
    e.preventDefault();
    e.stopPropagation();
    onAdd();
    setJustAdded(true);
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => setJustAdded(false), 1500);
  }

  return (
    <Link
      href={localizedPath(`/coffee/${bean.slug}`)}
      onClick={() => trackSelectItem(beanToGaItem(bean), "Shop grid")}
      className="group flex h-full flex-col"
    >
      <div
        className={`relative flex aspect-[4/5] items-center justify-center overflow-hidden rounded-2xl font-mono text-[12px] text-muted ${
          bean.image ? "" : "bg-alt"
        } ${justAdded ? "animate-add-flash-ring" : ""}`}
        style={{ opacity: bean.inStock ? 1 : 0.5 }}
      >
        {bean.image ? (
          // Product photos are served from the shop owner's own
          // WordPress/WooCommerce site, whose domain isn't known at build
          // time (it comes from the WC_URL env var), so next/image's static
          // remotePatterns allowlist doesn't fit here.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={bean.image}
            alt={bean.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <span>[ bag — {bean.name} ]</span>
        )}
        <span className="absolute top-3 left-3 rounded-full border border-kraft/60 bg-kraft/90 px-[9px] py-1 text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur-sm">
          {t(`coffee.filters.${bean.tag}`)}
        </span>
        {!bean.inStock && (
          <span className="absolute top-3 right-3 rounded-full bg-ink px-[9px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">
            {t("coffee.outOfStock")}
          </span>
        )}
      </div>
      <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
        {bean.origin}
      </div>
      <div className="mt-1 mb-0.5 font-display text-[26px] transition-colors group-hover:text-orange">
        {bean.name}
      </div>
      <div className="mb-3 min-h-[38px] text-[13px] leading-[1.5] text-body-muted">
        {t(`products.${bean.slug}.notes`, bean.notes)}
      </div>
      <div className="mt-auto flex items-center justify-between border-t border-border pt-3">
        <span className="font-mono text-[15px]">{bean.price}</span>
        <button
          type="button"
          onClick={handleAdd}
          disabled={!bean.inStock}
          aria-live="polite"
          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[12px] tracking-[0.08em] uppercase transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:text-body-muted ${
            justAdded
              ? "bg-ink text-kraft"
              : "text-orange hover:bg-alt hover:text-ink disabled:hover:bg-transparent"
          }`}
        >
          {bean.inStock
            ? justAdded
              ? t("coffee.added", "Added ✓")
              : t("coffee.addToBag")
            : t("coffee.outOfStock")}
        </button>
      </div>
    </Link>
  );
}
