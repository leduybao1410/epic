export type GoogleCustomerReviewsPayload = {
  merchant_id: number;
  order_id: string;
  email: string;
  delivery_country: "VN";
  estimated_delivery_date: string;
};

const HANDLING_BUSINESS_DAYS = 3;
const TRANSIT_CALENDAR_DAYS = 5;

function vietnamDate(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Maximum published ETA: 3 weekdays handling plus 5 calendar days in transit. */
export function estimateGoogleCustomerReviewsDeliveryDate(confirmedAt: Date): string {
  if (!Number.isFinite(confirmedAt.getTime())) {
    throw new RangeError("confirmedAt must be a valid date");
  }

  const date = new Date(`${vietnamDate(confirmedAt)}T00:00:00Z`);
  let handlingDaysAdded = 0;
  while (handlingDaysAdded < HANDLING_BUSINESS_DAYS) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) handlingDaysAdded += 1;
  }
  date.setUTCDate(date.getUTCDate() + TRANSIT_CALENDAR_DAYS);
  return date.toISOString().slice(0, 10);
}

export function isGoogleCustomerReviewsEmail(value: unknown): value is string {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
