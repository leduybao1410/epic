"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LuChevronDown, LuPackageSearch, LuShoppingBag } from "react-icons/lu";
import { navItems } from "@/lib/data";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { stripLocaleSegment } from "@/i18n/paths";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { SearchTrigger, SiteSearchDialog } from "@/components/SiteSearch";
import { AccountButton } from "@/components/AccountButton";
import { setUiOverlayActive } from "@/lib/ui-overlays";

/** Space-reserving placeholder for <LanguageSwitcher>, which reads
 *  `useSearchParams()` and so must sit inside a Suspense boundary for the
 *  layout to stay statically prerenderable. Invisible but sized to the real
 *  control, so the header doesn't shift when it fills in. */
function LanguageSwitcherFallback() {
  return (
    <span
      aria-hidden="true"
      className="inline-block h-[31px] w-[74px] rounded-full border border-border-strong opacity-0"
    />
  );
}

export function NavBar() {
  const pathname = usePathname();
  const { count, pulse, toggleSidebar } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const activePath = stripLocaleSegment(pathname);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const closeMenu = () => setIsMenuOpen(false);
  const openSearch = () => {
    // The drawer and the search overlay both lock scrolling; never stack them.
    setIsMenuOpen(false);
    setIsSearchOpen(true);
  };

  // Bump the cart badge whenever an item is added — tied to CartContext's
  // `pulse` counter (which only fires on addToBag) rather than `count`, so
  // it doesn't false-trigger on the initial localStorage hydration or when
  // a quantity is edited/removed from the cart page.
  const [cartBump, setCartBump] = useState(false);
  const isFirstPulse = useRef(true);

  useEffect(() => {
    if (isFirstPulse.current) {
      isFirstPulse.current = false;
      return;
    }
    setCartBump(true);
    const timer = setTimeout(() => setCartBump(false), 550);
    return () => clearTimeout(timer);
  }, [pulse]);

  useEffect(() => {
    setUiOverlayActive("mobile-navigation", isMenuOpen);
    return () => setUiOverlayActive("mobile-navigation", false);
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMenuOpen]);

  return (
    <>
      <nav className="sticky top-0 z-[100] flex items-center justify-between gap-4 border-b border-border bg-kraft/92 px-5 py-4 backdrop-blur-md md:gap-6 md:px-14 md:py-[22px]">
        <Link
          href={localizedPath("/")}
          className="shrink-0 font-display text-2xl font-semibold tracking-[0.02em] whitespace-nowrap text-ink md:text-[28px]"
        >
          EPIC{" "}
          <span className="hidden font-sans text-[13px] font-medium tracking-[0.32em] text-muted sm:inline xl:hidden 2xl:inline">
            COFFEE ROASTER
          </span>
        </Link>

        <div className="hidden items-center gap-6 text-sm tracking-[0.05em] whitespace-nowrap xl:flex xl:gap-8">
          {navItems.map((item) => {
            const active = activePath === item.href;
            const childActive = item.children?.some(
              (child) => activePath === child.href
            );
            if (item.children?.length) {
              return (
                <div key={item.href} className="group relative">
                  <Link
                    href={localizedPath(item.href)}
                    className={`flex items-center gap-1 border-b-2 pb-[3px] transition-colors ${active || childActive
                      ? "border-orange text-orange"
                      : "border-transparent text-body hover:text-orange"
                      }`}
                  >
                    {t(`nav.${item.key}`)}
                    <LuChevronDown
                      size={14}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="transition-transform duration-150 group-hover:rotate-180"
                    />
                  </Link>
                  <div className="invisible absolute top-full left-1/2 z-[120] -translate-x-1/2 pt-3 opacity-0 transition-all duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                    <div className="min-w-[180px] rounded-xl border border-border bg-kraft py-2 shadow-lg">
                      {item.children.map((child) => {
                        const childIsActive = activePath === child.href;
                        return (
                          <Link
                            key={child.href}
                            href={localizedPath(child.href)}
                            className={`block px-5 py-2 transition-colors ${childIsActive
                              ? "text-orange"
                              : "text-body hover:text-orange"
                              }`}
                          >
                            {t(`nav.${child.key}`)}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            }
            return (
              <Link
                key={item.href}
                href={localizedPath(item.href)}
                className={`border-b-2 pb-[3px] transition-colors ${active
                  ? "border-orange text-orange"
                  : "border-transparent text-body hover:text-orange"
                  }`}
              >
                {t(`nav.${item.key}`)}
              </Link>
            );
          })}
        </div>

        <div className="hidden items-center gap-4 xl:flex">
          <SearchTrigger
            onOpen={openSearch}
            className="flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-ink text-ink transition-colors hover:border-orange hover:text-orange"
          />
          {/* LanguageSwitcher reads useSearchParams; Suspense keeps it from
              forcing the (now statically prerendered) routes to bail out to
              client rendering at the boundary. */}
          <Suspense fallback={<LanguageSwitcherFallback />}>
            <LanguageSwitcher />
          </Suspense>
          <Link
            href={localizedPath("/track")}
            aria-label={t("nav.trackOrder")}
            title={t("nav.trackOrder")}
            className="btn btn-outline btn-sm"
          >
            <LuPackageSearch size={16} strokeWidth={1.5} />
            <span className="hidden 2xl:inline">{t("nav.trackOrder")}</span>
          </Link>
          <Link href={localizedPath("/coffee")} className="btn btn-primary btn-sm">
            {t("nav.shopBtn")}
          </Link>
          <AccountButton />
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={t("nav.cart")}
            title={t("nav.cart")}
            className="relative flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-ink text-ink transition-colors hover:border-orange hover:text-orange"
          >
            <LuShoppingBag size={18} strokeWidth={1.5} />
            {count > 0 && (
              <span
                className={`absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-orange font-mono text-[12px] text-white ${cartBump ? "animate-cart-bump" : ""
                  }`}
              >
                {count}
              </span>
            )}
          </button>
        </div>

        <SearchTrigger
          onOpen={openSearch}
          className="relative ml-auto flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center text-ink xl:hidden"
        />

        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={t("nav.cart")}
          className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center text-ink xl:hidden"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 7h12l-1 13H7L6 7Z" />
            <path d="M9 7V5a3 3 0 0 1 6 0v2" />
          </svg>
          {count > 0 && (
            <span
              className={`absolute top-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-orange font-mono text-[10px] text-white ${cartBump ? "animate-cart-bump" : ""
                }`}
            >
              {count}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsMenuOpen(true)}
          aria-label={t("nav.openMenu", "Open menu")}
          aria-expanded={isMenuOpen}
          aria-controls="mobile-menu"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center text-ink xl:hidden"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <line x1="3" y1="7" x2="21" y2="7" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="17" x2="21" y2="17" />
          </svg>
          {count > 0 && (
            <span
              className={`absolute top-0 right-0 flex h-4 w-4 items-center justify-center rounded-full bg-orange font-mono text-[10px] text-white ${cartBump ? "animate-cart-bump" : ""
                }`}
            >
              {count}
            </span>
          )}
        </button>
      </nav>

      {/* Backdrop + sidebar for the mobile menu. Kept mounted (rather than
          conditionally rendered) so the slide/fade transitions can play. */}
      <div
        className={`fixed inset-0 z-[110] xl:hidden ${isMenuOpen ? "" : "pointer-events-none"}`}
      >
        <div
          onClick={() => setIsMenuOpen(false)}
          aria-hidden="true"
          className={`absolute inset-0 bg-ink/40 transition-opacity duration-300 ${isMenuOpen ? "opacity-100" : "opacity-0"
            }`}
        />
        <div
          id="mobile-menu"
          role="dialog"
          aria-modal="true"
          aria-hidden={!isMenuOpen}
          className={`absolute top-0 right-0 flex h-full w-[82%] max-w-[340px] flex-col gap-8 border-l border-border bg-kraft px-7 py-6 shadow-xl transition-transform duration-300 ${isMenuOpen ? "translate-x-0" : "translate-x-full"
            }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-semibold tracking-[0.02em] text-ink">
              EPIC
            </span>
            <button
              type="button"
              onClick={() => setIsMenuOpen(false)}
              aria-label={t("nav.closeMenu", "Close menu")}
              className="flex h-10 w-10 items-center justify-center text-ink"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="5" y1="5" x2="19" y2="19" />
                <line x1="19" y1="5" x2="5" y2="19" />
              </svg>
            </button>
          </div>

          <div className="flex flex-col gap-1 text-base tracking-[0.03em]">
            {navItems.map((item) => {
              const active = activePath === item.href;
              const childActive = item.children?.some(
                (child) => activePath === child.href
              );
              return (
                <div key={item.href} className="border-b border-border">
                  <Link
                    href={localizedPath(item.href)}
                    onClick={closeMenu}
                    className={`block py-3 transition-colors ${active || childActive ? "text-orange" : "text-body hover:text-orange"
                      }`}
                  >
                    {t(`nav.${item.key}`)}
                  </Link>
                  {item.children?.length ? (
                    <div className="-mt-1 flex flex-col pb-2">
                      {item.children.map((child) => {
                        const childIsActive = activePath === child.href;
                        return (
                          <Link
                            key={child.href}
                            href={localizedPath(child.href)}
                            onClick={closeMenu}
                            className={`block py-2 pl-4 text-[15px] transition-colors ${childIsActive
                              ? "text-orange"
                              : "text-body-muted hover:text-orange"
                              }`}
                          >
                            {t(`nav.${child.key}`)}
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="mt-auto flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <AccountButton />
              <Suspense fallback={<LanguageSwitcherFallback />}>
                <LanguageSwitcher />
              </Suspense>
            </div>
            <Link
              href={localizedPath("/track")}
              onClick={closeMenu}
              className="btn btn-outline btn-md"
            >
              <LuPackageSearch size={18} strokeWidth={1.5} />
              {t("nav.trackOrder")}
            </Link>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                toggleSidebar();
              }}
              aria-label={t("nav.cart")}
              title={t("nav.cart")}
              className="btn btn-outline btn-md relative"
            >
              <LuShoppingBag size={20} strokeWidth={1.5} />
              {t("nav.cart")}
              {count > 0 && (
                <span
                  className={`absolute top-0 right-5 flex h-5 w-5 items-center justify-center rounded-full bg-orange font-mono text-[11px] text-white ${
                    cartBump ? "animate-cart-bump" : ""
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
            <Link
              href={localizedPath("/coffee")}
              onClick={closeMenu}
              className="btn btn-primary btn-md"
            >
              {t("nav.shopBtn")}
            </Link>
          </div>
        </div>
      </div>

      <SiteSearchDialog
        open={isSearchOpen}
        onOpen={openSearch}
        onClose={() => setIsSearchOpen(false)}
      />
    </>
  );
}
