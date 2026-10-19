const LOCALE_PREFIX = /^\/(?:en|vi|ru|hi|zh|ko|ja)(?=\/|$)/;

function withoutLocale(pathname: string) {
  const path = pathname.split(/[?#]/, 1)[0] || "/";
  return path.replace(LOCALE_PREFIX, "") || "/";
}

export type SupportSuggestionKey = "coffee" | "cafe" | "wholesale" | "tracking" | "general";

export function getSupportLauncherClearance(
  viewportHeight: number,
  viewportWidth: number,
  widgets: Array<{ top: number; right: number; width: number; height: number }>,
) {
  return widgets.reduce((clearance, widget) => {
    const isBottomCornerWidget = widget.width > 0 && widget.width <= viewportWidth + 1
      && widget.height > 0 && widget.height <= 280
      && widget.top < viewportHeight && viewportHeight - widget.top <= 320
      && widget.right >= viewportWidth - 320;
    return isBottomCornerWidget ? Math.max(clearance, viewportHeight - widget.top + 16) : clearance;
  }, 112);
}

type SupportRect = { left: number; top: number; right: number; bottom: number };

export function isCompactSupportControl(rect: { width: number; height: number }, viewportWidth: number) {
  return rect.width > 0 && rect.width <= Math.min(280, viewportWidth * 0.65)
    && rect.height > 0 && rect.height <= 120;
}

export function supportLauncherOverlapsControl(launcher: SupportRect, control: SupportRect, gap = 8) {
  return launcher.left < control.right + gap
    && launcher.right > control.left - gap
    && launcher.top < control.bottom + gap
    && launcher.bottom > control.top - gap;
}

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
