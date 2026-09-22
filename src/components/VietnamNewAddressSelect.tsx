"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

/**
 * Post-2025-merger (new format) Vietnam address pickers — the government's
 * 34-province, 2-tier structure (province + ward, no district), served from
 * bundled data by /api/viettelpost/new-provinces and
 * /api/viettelpost/new-wards.
 *
 * Both the province and the ward use the same searchable,
 * accent-insensitive combobox (SearchableSelect) — a plain <select> is
 * painful once a province has 100+ wards, and typing "da lat" should match
 * "Đà Lạt" either way.
 *
 * Extracted from the checkout page's own new-format pickers so any other
 * form that needs a structured Vietnam address (e.g. the free-sample request
 * form on /roastery) can reuse the same behaviour. Only an exact match —
 * typed or picked — is ever committed via onChange, so a half-typed search
 * can't silently submit the wrong value. Codes are the government's own
 * (ViettelPost resolves the province name against its live master data
 * server-side).
 */

export type NewProvince = { code: string; name: string };
export type NewWard = { code: string; name: string };

/** Shared with the checkout page's own address selects. */
export const addressSelectClassName =
  "w-full rounded-lg border border-border-strong bg-transparent px-3 py-[10px] text-[14px] disabled:opacity-40";

/**
 * Accent-insensitive normalization for matching/ranking Vietnamese names as
 * the user types — mirrors the `normalizeVN()` used by the WP plugin's admin
 * ward combo (assets/admin.js): NFD-decompose, strip combining marks, fold
 * đ/Đ, lowercase, trim.
 */
export function normalizeVN(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Ranks options for a live suggestion list: prefix matches first, then by
 * where the match falls, then shorter names, then alphabetically. Capped at
 * 30 results so a long list (e.g. Hà Nội post-merger wards) doesn't render an
 * unbounded dropdown. Works with the province/ward new-format shape
 * ({ name }), plus an optional legacy { WardName } alias.
 */
export function filterOptions<T extends { WardName?: string; name?: string }>(
  options: T[],
  query: string,
): T[] {
  const q = normalizeVN(query);
  if (!q) return [];
  const nameOf = (item: T): string => (item.WardName ? item.WardName : item.name ?? "");
  const scored: { item: T; rank: number; index: number; length: number }[] = [];
  for (const item of options) {
    const normName = normalizeVN(nameOf(item));
    const index = normName.indexOf(q);
    if (index === -1) continue;
    scored.push({ item, rank: index === 0 ? 0 : 1, index, length: normName.length });
  }
  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.index !== b.index) return a.index - b.index;
    if (a.length !== b.length) return a.length - b.length;
    return nameOf(a.item).localeCompare(nameOf(b.item));
  });
  return scored.slice(0, 30).map((s) => s.item);
}

/**
 * Searchable, accent-insensitive combobox over `{ code, name }` options.
 * A text input with a live, ranked suggestion list (not a native
 * <datalist>, which can't match "Da Lat" against "Đà Lạt"). Only an exact
 * match — typed or picked — is ever committed; a half-typed search clears
 * the selection.
 */
function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: { code: string; name: string }[];
  value: string;
  onChange: (code: string, name: string) => void;
  placeholder: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const blurTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queryRef = useRef("");
  const listboxId = useId();

  useEffect(() => {
    return () => {
      if (blurTimeout.current) clearTimeout(blurTimeout.current);
    };
  }, []);

  const suggestions = useMemo(() => filterOptions(options, query), [options, query]);

  function selectOption(opt: { code: string; name: string }) {
    onChange(opt.code, opt.name);
    queryRef.current = opt.name;
    setQuery(opt.name);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleInputChange(text: string) {
    queryRef.current = text;
    setQuery(text);
    setOpen(true);
    setActiveIndex(filterOptions(options, text).length > 0 ? 0 : -1);
    const exact = options.find((o) => normalizeVN(o.name) === normalizeVN(text));
    if (exact) {
      onChange(exact.code, exact.name);
    } else if (value) {
      onChange("", "");
    }
  }

  function handleBlur() {
    blurTimeout.current = setTimeout(() => {
      const exact = options.find((o) => normalizeVN(o.name) === normalizeVN(query));
      if (!exact && value) onChange("", "");
      setOpen(false);
    }, 150);
  }

  return (
    <span className="relative block">
      <input
        type="text"
        required
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listboxId}
        value={query}
        placeholder={placeholder}
        onChange={(e) => handleInputChange(e.target.value)}
        onFocus={() => {
          if (blurTimeout.current) clearTimeout(blurTimeout.current);
          if (query) setOpen(true);
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            if (open && activeIndex >= 0 && suggestions[activeIndex]) {
              e.preventDefault();
              selectOption(suggestions[activeIndex]);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={addressSelectClassName}
      />
      {open && suggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-[260px] overflow-y-auto rounded-xl border border-border-strong bg-kraft shadow-lg"
        >
          {suggestions.map((o, i) => (
            <li
              key={o.code}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                selectOption(o);
              }}
              onMouseEnter={() => setActiveIndex(i)}
              className={`cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap px-3 py-2 text-[14px] ${
                i === activeIndex ? "bg-ink text-kraft" : "text-ink"
              }`}
            >
              {o.name}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** Post-merger province/city picker — the government's 34-province list. */
export function NewProvinceSelect({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (id: string, name: string) => void;
  placeholder: string;
}) {
  const [provinces, setProvinces] = useState<NewProvince[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/viettelpost/new-provinces")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setProvinces(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setProvinces([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SearchableSelect
      options={provinces}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
    />
  );
}

/** Post-merger ward/commune picker — the wards of the chosen province (2-tier: no district). */
export function NewWardSelect({
  provinceId,
  value,
  onChange,
  placeholder,
}: {
  provinceId: string;
  value: string;
  onChange: (code: string, name: string) => void;
  placeholder: string;
}) {
  const [wards, setWards] = useState<NewWard[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/viettelpost/new-wards?provinceId=${provinceId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setWards(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setWards([]);
      });
    return () => {
      cancelled = true;
    };
  }, [provinceId]);

  return (
    <SearchableSelect options={wards} value={value} onChange={onChange} placeholder={placeholder} />
  );
}
