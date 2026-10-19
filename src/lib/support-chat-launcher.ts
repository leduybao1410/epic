const LOCALE_PREFIX = /^\/(?:en|vi|ru|hi|zh|ko|ja)(?=\/|$)/;

function withoutLocale(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0] || "/";
  return path.replace(LOCALE_PREFIX, "") || "/";
}

export type SupportSuggestionKey = "coffee" | "cafe" | "wholesale" | "tracking" | "general";

export function getSupportSuggestionKey(pathname: string): SupportSuggestionKey {
  const path = withoutLocale(pathname);
  if (/^\/(?:coffee|shop)(?:\/|$)/.test(path)) return "coffee";
  if (/^\/(?:visit|contact)(?:\/|$)/.test(path)) return "cafe";
  if (/^\/(?:wholesale|roastery)(?:\/|$)/.test(path)) return "wholesale";
  if (/^\/(?:track|shipping)(?:\/|$)/.test(path)) return "tracking";
  return "general";
}

export function isSupportChatDistractionSensitivePath(pathname: string) {
  return /^\/(?:checkout|payment|account)(?:\/|$)/.test(withoutLocale(pathname));
}
