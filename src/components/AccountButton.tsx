"use client";

import Link from "next/link";
import { LuUser } from "react-icons/lu";
import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";

/**
 * NavBar entry point for the account area. While the session is still being
 * fetched it renders an inert placeholder so the bar doesn't flicker between
 * "sign in" and the avatar on every page load.
 */
export function AccountButton() {
  const { session, loading } = useAuth();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();

  if (loading) {
    return (
      <span
        aria-hidden="true"
        className="flex h-[34px] w-[34px] items-center justify-center rounded-full border border-border"
      />
    );
  }

  if (session) {
    const initial = (session.name || session.email).trim().charAt(0).toUpperCase() || "?";
    return (
      <Link
        href={localizedPath("/account")}
        title={session.email}
        aria-label={t("nav.account")}
        className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-ink text-[13px] text-ink transition-colors hover:border-orange hover:text-orange"
      >
        {session.picture ? (
          // Google avatar — the URL is user-provided but session-scoped and
          // verified at sign-in; sizing it via CSS avoids layout shift.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={session.picture} alt="" width={34} height={34} className="h-full w-full object-cover" />
        ) : (
          <span>{initial}</span>
        )}
      </Link>
    );
  }

  return (
    <Link
      href={localizedPath("/account/signin")}
      aria-label={t("nav.signIn")}
      title={t("nav.signIn")}
      className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink text-ink transition-colors hover:border-orange hover:text-orange"
    >
      <LuUser size={18} strokeWidth={1.5} />
    </Link>
  );
}
