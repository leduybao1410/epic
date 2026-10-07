import { describe, expect, it } from "vitest";
import {
  estimateGoogleCustomerReviewsDeliveryDate,
  isGoogleCustomerReviewsEmail,
} from "@/lib/google-customer-reviews";

describe("estimateGoogleCustomerReviewsDeliveryDate", () => {
  it("adds three weekdays of handling and five calendar days in Vietnam", () => {
    // 2026-10-10 00:00 in Vietnam is Saturday; three handling weekdays land
    // on Wednesday, then five calendar days land on Monday.
    expect(estimateGoogleCustomerReviewsDeliveryDate(new Date("2026-10-09T17:00:00Z")))
      .toBe("2026-10-19");
  });

  it("keeps the date stable when the same confirmation timestamp is reused", () => {
    const confirmedAt = new Date("2026-10-12T02:00:00Z");
    expect(estimateGoogleCustomerReviewsDeliveryDate(confirmedAt))
      .toBe(estimateGoogleCustomerReviewsDeliveryDate(confirmedAt));
  });

  it("offers surveys only for a valid email without making email a checkout requirement", () => {
    expect(isGoogleCustomerReviewsEmail(" buyer@example.com ")).toBe(true);
    expect(isGoogleCustomerReviewsEmail("not-an-email")).toBe(false);
    expect(isGoogleCustomerReviewsEmail(undefined)).toBe(false);
  });
});
