"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { trackUxClick } from "@/lib/analytics";

export function TrackedLink({
  href,
  action,
  placement,
  className,
  children,
}: {
  href: string;
  action: "browse_coffee" | "view_details";
  placement: "home_hero" | "catalog" | "checkout";
  className: string;
  children: ReactNode;
}) {
  const path = useLocalizedPath();
  const { locale } = useI18n();
  return (
    <Link
      href={path(href)}
      onClick={() => trackUxClick(action, placement, locale)}
      className={className}
    >
      {children}
    </Link>
  );
}
