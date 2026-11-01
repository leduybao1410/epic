import type { Locale } from "@/i18n/types";
import { localizePath } from "@/i18n/paths";

/**
 * Where a site-search hit should take the visitor, as a locale-prefixed
 * relative path ("/vi/coffee/robusta-natural").
 *
 * Search results used to expose only an absolute `url` built on SITE_URL
 * (https://www.epicroastery.coffee). That's the right shape for bots, but the
 * header search navigates inside the app: sending the browser to the www host
 * would leave a full page reload, and double-prefixing an already localized
 * path would not survive a language switch. So every result now carries both
 * `url` (absolute, for API consumers) and `path` (relative, for the UI); this
 * module builds the one relative path both are derived from.
 */
export type SiteSearchPathType = "coffee" | "news" | "faq" | "store" | "service" | "menu";

function stringField(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function siteSearchPath(
  type: SiteSearchPathType,
  id: string,
  metadata: Record<string, unknown>,
  lang: Locale,
): string | null {
  switch (type) {
    case "coffee": {
      const slug = stringField(metadata.slug);
      return slug ? localizePath(`/coffee/${slug}`, lang) : null;
    }
    case "news": {
      const slug = stringField(metadata.slug);
      return slug ? localizePath(`/news/${slug}`, lang) : null;
    }
    case "faq": {
      // FAQ groups are anchors on the homepage rather than their own route.
      const group = stringField(metadata.group);
      return `${localizePath("/", lang)}${group ? `#faq-${group}` : ""}`;
    }
    case "store":
      return localizePath("/visit", lang);
    case "service": {
      const serviceId = stringField(metadata.serviceId);
      return `${localizePath("/wholesale", lang)}${serviceId ? `#${serviceId}` : ""}`;
    }
    case "menu": {
      // Menu items live as anchors on the cafe menu page; the document id is
      // "menu:<itemId>", which is also the anchor the page renders.
      const itemId = id.startsWith("menu:") ? stringField(id.slice("menu:".length)) : null;
      return `${localizePath("/shop", lang)}${itemId ? `#${itemId}` : ""}`;
    }
    default:
      return null;
  }
}
