"use client";

import { useI18n } from "@/i18n/use-locale";
import { useLocale } from "@/context/LocaleContext";

/**
 * "Continue with Google" button. A plain anchor (NOT a Next <Link>) — the
 * target is a route handler that 307s to Google, and Next's client router
 * mis-handles <Link> to a redirecting non-page route (it tries to fetch an RSC
 * payload for it and "falls back" to browser navigation with an error). A
 * plain anchor gives the browser a normal top-level navigation straight into
 * the redirect chain, keeping the OAuth cookies that are set along the way.
 */
export function SignInButton() {
  const { t } = useI18n();
  const { locale } = useLocale();

  const href = `/api/auth/google?locale=${locale}&next=/${locale}/account`;

  return (
    <a
      href={href}
      className="inline-flex items-center justify-center gap-3 rounded-full border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-[13px] tracking-[0.08em] text-kraft uppercase transition-colors hover:bg-transparent hover:text-ink"
    >
      <GoogleG />
      {t("account.signIn")}
    </a>
  );
}

function GoogleG() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.35 11.1H12v3.73h5.57a5 5 0 0 1-2.2 3.24v2.74h3.55c2.08-1.92 3.28-4.75 3.28-8.1 0-.55-.04-1.1-.15-1.61Z"
        opacity="0.9"
      />
      <path
        fill="currentColor"
        d="M12 22c2.9 0 5.34-.96 7.12-2.6l-3.55-2.74c-.98.66-2.25 1.05-3.57 1.05-2.75 0-5.07-1.86-5.9-4.35H2.43v2.83A10 10 0 0 0 12 22Z"
        opacity="0.85"
      />
      <path
        fill="currentColor"
        d="M6.1 13.35a6 6 0 0 1 0-3.8V6.72H2.43a10 10 0 0 0 0 9.06L6.1 13.35Z"
        opacity="0.7"
      />
      <path
        fill="currentColor"
        d="M12 4.78c1.58 0 3 .54 4.1 1.6l3.1-3.1A10 10 0 0 0 2.43 6.72l3.67 2.83c.83-2.5 3.15-4.77 5.9-4.77Z"
        opacity="0.6"
      />
    </svg>
  );
}
