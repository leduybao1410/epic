"use client";

import { useAuth } from "@/context/AuthContext";
import { useI18n } from "@/i18n/use-locale";
import { useRouter } from "next/navigation";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";

/** Destroys the session and returns the visitor to the home page. */
export function SignOutButton() {
  const { signOut } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const localizedPath = useLocalizedPath();

  async function handleClick() {
    await signOut();
    router.push(localizedPath("/"));
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="rounded-full border-[1.5px] border-border px-[20px] py-[9px] text-[13px] tracking-[0.08em] text-body uppercase transition-colors hover:border-ink hover:text-ink"
    >
      {t("account.signOut")}
    </button>
  );
}
