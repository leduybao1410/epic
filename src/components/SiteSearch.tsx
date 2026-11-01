"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { LuSearch, LuX } from "react-icons/lu";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { trackEvent, trackUxClick } from "@/lib/analytics";
import { setUiOverlayActive } from "@/lib/ui-overlays";

/**
 * Site-wide search for the header: a command-palette style dialog over
 * `/api/search` (coffee, journal and cafe-menu hits).
 *
 * The dialog is rendered through a portal to `document.body` on purpose: the
 * sticky <nav> carries `backdrop-blur`, and a `backdrop-filter` ancestor
 * becomes the containing block for `position: fixed` descendants — without
 * the portal the overlay would be clipped inside the header.
 *
 * State lives in NavBar (`open`, `onOpen`, `onClose`) so both the desktop and
 * the mobile trigger share one dialog and one keyboard shortcut. Every open
 * costs nothing until the visitor types: no request until 2+ characters,
 * 300ms debounce, in-flight requests aborted, and a short-lived client cache
 * so retyping a query is instant.
 */

type SearchResult = {
  id: string;
  type: string;
  title: string;
  snippet: string;
  path: string;
};

type SearchPayload = {
  query: string;
  lang: string;
  total: number;
  results: SearchResult[];
  failedSources: string[];
};

type SearchStatus = "idle" | "loading" | "done" | "error";

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 50;
/** Result types the endpoint returns, in the order they should appear. */
const GROUP_ORDER = ["coffee", "news", "menu"] as const;

/** Module scope so it survives dialog close/reopen and is shared by every
 *  trigger instance on the page. */
const clientCache = new Map<string, { storedAt: number; payload: SearchPayload }>();

function readClientCache(key: string): SearchPayload | null {
  const entry = clientCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.storedAt > CACHE_TTL_MS) {
    clientCache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeClientCache(key: string, payload: SearchPayload) {
  if (clientCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = clientCache.keys().next().value;
    if (oldest !== undefined) clientCache.delete(oldest);
  }
  clientCache.set(key, { storedAt: Date.now(), payload });
}

/** Header button that opens the dialog. Styling comes from the call site so
 *  the desktop (bordered round) and mobile (bare icon) headers keep their own
 *  existing rhythm. */
export function SearchTrigger({
  onOpen,
  className,
}: {
  onOpen: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("search.open", "Search")}
      aria-keyshortcuts="Meta+K Control+K /"
      title={t("search.open", "Search")}
      className={className}
    >
      <LuSearch size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  );
}

export function SiteSearchDialog({
  open,
  onOpen,
  onClose,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const localizedPath = useLocalizedPath();
  const { t, locale } = useI18n();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerFocusRef = useRef<HTMLElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const latestTermRef = useRef("");
  const lastTrackedQuery = useRef("");

  // `/` and ⌘K / Ctrl+K from anywhere on the site — never while the visitor is
  // already typing in a field, and never stealing the browser's own Cmd+K.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing =
        target?.isContentEditable || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      const commandK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (commandK || (slash && !typing)) {
        event.preventDefault();
        if (!open) onOpen();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpen, open]);

  // While open: remember what to restore focus to, lock scrolling, and tell
  // the other overlays (support chat launcher, purchase bar) to stand down.
  useEffect(() => {
    if (!open) return;
    triggerFocusRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setUiOverlayActive("site-search", true);
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => {
      window.clearTimeout(focusTimer);
      setUiOverlayActive("site-search", false);
      document.body.style.overflow = previousOverflow;
      triggerFocusRef.current?.focus?.();
    };
  }, [open]);

  const trackResults = useCallback((data: SearchPayload, term: string) => {
    const key = `${data.lang}|${term}`;
    if (lastTrackedQuery.current === key) return;
    lastTrackedQuery.current = key;
    trackEvent("view_search_results", {
      search_term: term,
      results_count: data.results.length,
      source: "header",
    });
  }, []);

  // Debounced search. `open` is a dependency so closing the dialog aborts any
  // pending timer and in-flight request instead of updating a hidden dialog.
  // Status transitions caused by typing happen in the input handler below —
  // only the async result handlers set state here.
  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }
    const term = query.trim();
    latestTermRef.current = term;

    if (term.length < MIN_QUERY_LENGTH) {
      abortRef.current?.abort();
      return;
    }

    const timer = window.setTimeout(async () => {
      const key = `${locale}|${term.toLocaleLowerCase()}`;
      const cached = readClientCache(key);
      if (cached) {
        setPayload(cached);
        setStatus("done");
        setActiveIndex(-1);
        trackResults(cached, term);
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(term)}&lang=${encodeURIComponent(locale)}`,
          { signal: controller.signal, headers: { Accept: "application/json" } },
        );
        if (!response.ok) throw new Error(`search failed (${response.status})`);
        const data = (await response.json()) as SearchPayload;
        // A slower earlier request must never overwrite a newer query's results.
        if (latestTermRef.current !== term) return;
        writeClientCache(key, data);
        setPayload(data);
        setStatus("done");
        setActiveIndex(-1);
        trackResults(data, term);
      } catch (error) {
        if ((error as Error)?.name === "AbortError") return;
        if (latestTermRef.current !== term) return;
        setPayload(null);
        setStatus("error");
      }
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [locale, open, query, trackResults]);

  // Warm the route for the top hits so Enter feels instant. Hashes are
  // dropped: prefetching only needs the page, and `/vi#faq-x` style paths
  // come from FAQ hits.
  useEffect(() => {
    if (!payload) return;
    for (const result of payload.results.slice(0, 4)) router.prefetch(result.path.split("#")[0]);
  }, [payload, router]);

  const groups = useMemo(() => {
    const byType = new Map<string, SearchResult[]>();
    for (const result of payload?.results ?? []) {
      const list = byType.get(result.type);
      if (list) list.push(result);
      else byType.set(result.type, [result]);
    }
    const ordered = [
      ...GROUP_ORDER.filter((type) => byType.has(type)),
      ...[...byType.keys()].filter((type) => !GROUP_ORDER.includes(type as (typeof GROUP_ORDER)[number])),
    ];
    return ordered.map((type) => ({
      type,
      label: t(`search.types.${type}`, type),
      items: byType.get(type) ?? [],
    }));
  }, [payload, t]);

  const optionIndexById = useMemo(() => {
    const map = new Map<string, number>();
    let index = 0;
    for (const group of groups) {
      for (const result of group.items) map.set(result.id, index++);
    }
    return map;
  }, [groups]);

  const flatResults = useMemo(() => groups.flatMap((group) => group.items), [groups]);

  const go = useCallback(
    (result: SearchResult) => {
      trackUxClick("site_search_select", "header_search", locale);
      onClose();
      router.push(result.path);
    },
    [locale, onClose, router],
  );

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (flatResults.length === 0) return;
      setActiveIndex((index) => (index + 1) % flatResults.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (flatResults.length === 0) return;
      setActiveIndex((index) => (index <= 0 ? flatResults.length - 1 : index - 1));
      return;
    }
    if (event.key === "Enter") {
      const target = flatResults[activeIndex] ?? flatResults[0];
      if (target) {
        event.preventDefault();
        go(target);
      }
    }
  }

  // Keep Tab inside the dialog — its option rows are not tabbable, so the
  // focusable set is small (input, close button, quick links, footer action).
  // Escape works from anywhere inside, not just the input.
  function onDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
      'input, button, a[href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    }
  }

  function openCoffeeResults() {
    const term = query.trim();
    onClose();
    router.push(`${localizedPath("/coffee")}${term ? `?q=${encodeURIComponent(term)}` : ""}`);
  }

  if (!open || typeof document === "undefined") return null;

  const term = query.trim();
  const showHint = status === "idle" && term.length > 0 && term.length < MIN_QUERY_LENGTH;
  const showEmpty = status === "done" && flatResults.length === 0;
  const activeResult = flatResults[activeIndex];
  const statusMessage =
    status === "loading"
      ? t("search.loading", "Searching…")
      : status === "done"
        ? t("search.resultCount", "{} results").replace("{}", String(flatResults.length))
        : "";

  return createPortal(
    <div className="fixed inset-0 z-[230]">
      <div
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="site-search-title"
        onKeyDown={onDialogKeyDown}
        className="absolute inset-x-0 top-0 mx-auto flex max-h-[100dvh] w-full flex-col overflow-hidden border-b border-border bg-kraft shadow-xl md:top-[10vh] md:max-h-[76vh] md:max-w-[640px] md:rounded-2xl md:border"
      >
        <h2 id="site-search-title" className="sr-only">
          {t("search.title", "Search EPIC")}
        </h2>

        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <LuSearch size={19} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-body-muted" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={flatResults.length > 0}
            aria-controls={flatResults.length > 0 ? "site-search-results" : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeResult ? `site-search-option-${activeResult.id}` : undefined}
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              setActiveIndex(-1);
              setStatus(next.trim().length < MIN_QUERY_LENGTH ? "idle" : "loading");
            }}
            onKeyDown={onInputKeyDown}
            placeholder={t("search.placeholder", "Search coffee, journal, drinks…")}
            autoComplete="off"
            enterKeyHint="search"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent font-mono text-[15px] text-ink placeholder:text-muted focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={t("search.close", "Close search")}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-body-muted transition-colors hover:text-ink"
          >
            <LuX size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {statusMessage}
        </p>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {status === "idle" && term.length === 0 && (
            <div className="px-4 py-5">
              <p className="font-mono text-[11px] tracking-[0.08em] text-body-muted uppercase">
                {t("search.suggestions", "Popular")}
              </p>
              <div className="mt-3 flex flex-col">
                {[
                  { path: localizedPath("/coffee"), label: t("search.suggestCoffee", "Coffee we roast") },
                  { path: localizedPath("/news"), label: t("search.suggestNews", "Journal") },
                  { path: localizedPath("/visit"), label: t("search.suggestVisit", "Visit the cafe") },
                ].map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push(item.path);
                    }}
                    className="cursor-pointer rounded-lg px-2 py-2.5 text-left text-[15px] text-body transition-colors hover:bg-alt hover:text-ink"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="mt-4 font-mono text-[11px] text-body-muted">
                {t("search.hint", "Type at least 2 characters")}
              </p>
            </div>
          )}

          {showHint && (
            <p className="px-4 py-8 text-center text-[14px] text-body-muted">
              {t("search.hint", "Type at least 2 characters")}
            </p>
          )}

          {status === "loading" && flatResults.length === 0 && (
            <div className="flex flex-col gap-2 px-4 py-5" aria-hidden="true">
              {[0, 1, 2].map((row) => (
                <div key={row} className="h-12 animate-pulse rounded-lg bg-alt" />
              ))}
            </div>
          )}

          {status === "error" && (
            <p className="px-4 py-8 text-center text-[14px] text-orange-dark">
              {t("search.error", "Search is temporarily unavailable — please try again.")}
            </p>
          )}

          {showEmpty && (
            <p className="px-4 py-8 text-center text-[14px] text-body-muted">
              {t("search.noResults", "No results for “{q}”.").replace("{q}", term)}
            </p>
          )}

          {(status === "done" || (status === "loading" && payload)) && flatResults.length > 0 && (
            <div
              id="site-search-results"
              role="listbox"
              aria-label={t("search.resultsLabel", "Search results")}
              className="py-2"
            >
              {groups.map((group) => (
                <div key={group.type} role="group" aria-label={group.label}>
                  <p className="px-4 pt-3 pb-1 font-mono text-[10px] tracking-[0.1em] text-body-muted uppercase">
                    {group.label}
                  </p>
                  {group.items.map((result) => {
                    const index = optionIndexById.get(result.id) ?? -1;
                    const active = index === activeIndex;
                    return (
                      <div
                        key={result.id}
                        id={`site-search-option-${result.id}`}
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(result)}
                        className={`mx-2 cursor-pointer rounded-lg px-2 py-2.5 transition-colors ${
                          active ? "bg-alt" : "hover:bg-alt"
                        }`}
                      >
                        <p className="font-display text-[17px] leading-[1.25] text-ink">{result.title}</p>
                        {result.snippet && (
                          <p className="mt-0.5 line-clamp-1 text-[13px] text-body-muted">{result.snippet}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {term.length >= MIN_QUERY_LENGTH &&
          status !== "error" &&
          groups.some((group) => group.type === "coffee") && (
            <div className="border-t border-border px-4 py-3">
              <button
                type="button"
                onClick={openCoffeeResults}
                className="cursor-pointer font-mono text-[12px] tracking-[0.04em] text-orange-dark underline-offset-2 hover:underline"
              >
                {t("search.viewAllCoffee", "See all matching coffees →")}
              </button>
            </div>
          )}
      </div>
    </div>,
    document.body,
  );
}
