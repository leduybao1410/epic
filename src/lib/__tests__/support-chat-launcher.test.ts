import { describe, expect, it } from "vitest";
import { getSupportSuggestionKey, getSupportLauncherClearance, isCompactSupportControl, isSupportChatDistractionSensitivePath, supportLauncherOverlapsControl } from "../support-chat-launcher";

describe("support chat launcher suggestions", () => {
  it("reserves space above a visible lower-right fixed badge", () => {
    expect(getSupportLauncherClearance(726, 473, [
      { top: 580, right: 473, width: 64, height: 64 },
    ])).toBe(162);
  });

  it("keeps the normal launcher clearance when there is no bottom-corner widget", () => {
    expect(getSupportLauncherClearance(726, 473, [])).toBe(112);
  });

  it("yields when its tap target would cover another visible control", () => {
    expect(supportLauncherOverlapsControl(
      { left: 397, top: 540, right: 465, bottom: 614 },
      { left: 218, top: 562, right: 415, bottom: 616 },
    )).toBe(true);
  });

  it("stays visible when controls do not intersect its tap target", () => {
    expect(supportLauncherOverlapsControl(
      { left: 397, top: 540, right: 465, bottom: 614 },
      { left: 218, top: 630, right: 415, bottom: 682 },
    )).toBe(false);
  });

  it("does not treat a large linked product card as a compact tap target", () => {
    expect(isCompactSupportControl({ width: 433, height: 480 }, 473)).toBe(false);
    expect(isCompactSupportControl({ width: 197, height: 52 }, 473)).toBe(true);
  });

  it.each([
    ["/vi/coffee", "coffee"],
    ["/en/coffee/daily-muse", "coffee"],
    ["/ru/visit", "cafe"],
    ["/vi/contact", "cafe"],
    ["/en/wholesale", "wholesale"],
    ["/ja/roastery", "wholesale"],
    ["/hi/track", "tracking"],
    ["/zh/shipping", "tracking"],
    ["/ko/news/story", "general"],
    ["/en", "general"],
  ])("maps %s to the %s suggestion", (pathname, expected) => {
    expect(getSupportSuggestionKey(pathname)).toBe(expected);
  });

  it.each([
    "/vi/checkout",
    "/en/checkout/sepay",
    "/ja/payment",
    "/ko/account/orders",
  ])("suppresses automatic interaction on %s", (pathname) => {
    expect(isSupportChatDistractionSensitivePath(pathname)).toBe(true);
  });

  it("leaves regular browsing eligible for the mascot prompt", () => {
    expect(isSupportChatDistractionSensitivePath("/vi/coffee/daily-muse")).toBe(false);
  });
});
