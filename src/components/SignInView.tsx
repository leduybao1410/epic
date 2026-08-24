"use client";

import { SignInButton } from "@/components/SignInButton";
import { useI18n } from "@/i18n/use-locale";

/** The /account/signin page body — server component reads the session and
 *  decides the redirect; this renders the copy + Google button + any error
 *  code the callback returned via ?error=. */
export function SignInView({ errorCode }: { errorCode: string | null }) {
  const { t } = useI18n();
  const errorMessage = errorCode ? errorMessages(t, errorCode) : null;

  return (
    <div className="px-5 pt-[76px] pb-24 md:px-14">
      <div className="mx-auto max-w-[720px]">
        <header>
          <p className="font-mono text-[13px] tracking-[0.16em] text-orange-dark uppercase">
            {t("account.eyebrow")}
          </p>
          <h1 className="mt-3 font-display text-[42px] leading-[1.05] font-normal md:text-[48px]">
            {t("account.signInTitle")}
          </h1>
          <p className="mt-3 max-w-[540px] text-[15px] leading-[1.7] text-body-muted">
            {t("account.signInBody")}
          </p>
        </header>

        <div className="mt-10">
          <SignInButton />
          {errorMessage && (
            <p className="mt-5 max-w-[460px] text-[13px] leading-[1.6] text-orange-dark">
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function errorMessages(t: (k: string, fallback?: string) => string, code: string): string {
  switch (code) {
    case "cancelled":
      return t("account.error.cancelled");
    case "token":
      return t("account.error.token");
    case "invalid":
      return t("account.error.invalid");
    default:
      return t("account.error.generic");
  }
}
