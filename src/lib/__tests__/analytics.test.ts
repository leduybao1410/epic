import { afterEach, describe, expect, it } from "vitest";

describe("trackEvent", () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
    delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  });

  it("reports whether an event was accepted into the GA queue", async () => {
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = "G-TEST123";
    let consent = "denied";
    const browserWindow = {
      localStorage: { getItem: () => consent },
      dataLayer: [] as unknown[],
      gtag: undefined as ((...args: unknown[]) => void) | undefined,
    };
    Object.defineProperty(globalThis, "window", { configurable: true, value: browserWindow });

    const { trackEvent } = await import("../analytics");
    expect(trackEvent("view_item")).toBe(false);

    consent = "granted";
    expect(trackEvent("view_item", { item_id: "coffee" })).toBe(true);
    expect(browserWindow.dataLayer).toHaveLength(4);
  });
});
