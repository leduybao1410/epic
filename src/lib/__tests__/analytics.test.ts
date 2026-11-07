import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The analytics module is fail-closed: it must never send anything without
 * consent, and it must queue an early click until posthog-js has loaded
 * instead of dropping it. Those two rules are what keep campaign numbers
 * trustworthy, so they are the two things tested here.
 */

const posthogMock = {
  init: vi.fn(),
  capture: vi.fn(),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  reset: vi.fn(),
  get_distinct_id: vi.fn(() => "anon-id"),
  identify: vi.fn(),
};

vi.mock("posthog-js", () => ({ default: posthogMock }));

function installBrowser(consent: "granted" | "denied" | null) {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  if (consent) local.set("epic.analytics.consent", consent);
  const browserWindow = {
    localStorage: {
      getItem: (key: string) => local.get(key) ?? null,
      setItem: (key: string, value: string) => void local.set(key, value),
      removeItem: (key: string) => void local.delete(key),
    },
    sessionStorage: {
      getItem: (key: string) => session.get(key) ?? null,
      setItem: (key: string, value: string) => void session.set(key, value),
      removeItem: (key: string) => void session.delete(key),
    },
    location: { origin: "https://epicroastery.coffee", href: "https://epicroastery.coffee/vi", search: "" },
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: browserWindow });
  return { local, session };
}

beforeEach(() => {
  vi.resetModules();
  posthogMock.init.mockReset();
  // Mimic the real SDK: `loaded` fires once the remote config resolves.
  posthogMock.init.mockImplementation((_key: string, config: { loaded?: (ph: unknown) => void }) => {
    config.loaded?.(posthogMock);
  });
  posthogMock.capture.mockClear();
  posthogMock.opt_in_capturing.mockClear();
  posthogMock.opt_out_capturing.mockClear();
  posthogMock.reset.mockClear();
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_testkey123";
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
  delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
});

describe("analytics consent gate", () => {
  it("does nothing when the project key is missing", async () => {
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    installBrowser("granted");
    const { trackEvent, POSTHOG_KEY } = await import("../analytics");
    expect(POSTHOG_KEY).toBe("");
    expect(trackEvent("view_item", { item_id: "coffee" })).toBe(false);
    expect(posthogMock.init).not.toHaveBeenCalled();
  });

  it("drops events when the visitor rejected analytics", async () => {
    installBrowser("denied");
    const { trackEvent, hasAnalyticsConsent } = await import("../analytics");
    expect(hasAnalyticsConsent()).toBe(false);
    expect(trackEvent("view_item", { item_id: "coffee" })).toBe(false);
    expect(posthogMock.init).not.toHaveBeenCalled();
    expect(posthogMock.capture).not.toHaveBeenCalled();
  });

  it("queues an early event and flushes it once the SDK loads", async () => {
    installBrowser("granted");
    const { trackEvent } = await import("../analytics");
    expect(trackEvent("view_item", { item_id: "coffee" })).toBe(true);

    await vi.waitFor(() => {
      expect(posthogMock.init).toHaveBeenCalledTimes(1);
      expect(posthogMock.capture).toHaveBeenCalledWith("view_item", { item_id: "coffee" });
    });
  });

  it("stops capturing when consent is revoked", async () => {
    installBrowser("granted");
    const { trackEvent, applyAnalyticsConsent } = await import("../analytics");
    trackEvent("view_item", { item_id: "coffee" });
    await vi.waitFor(() => expect(posthogMock.init).toHaveBeenCalled());

    applyAnalyticsConsent(false);
    expect(posthogMock.opt_out_capturing).toHaveBeenCalled();
    expect(posthogMock.reset).toHaveBeenCalled();
  });

  it("never sends a promotion id without consent", async () => {
    installBrowser(null);
    const { trackPromotionView } = await import("../analytics");
    const sent = trackPromotionView({
      id: "flash_sale_kenya_12g",
      name: "Flash sale",
      creative: "kenya-flash-sale-2026-11",
      slot: "home_top_strip",
    });
    expect(sent).toBe(false);
    expect(posthogMock.capture).not.toHaveBeenCalled();
  });
});
