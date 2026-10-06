/**
 * Customer-entered shipping note, shared by the COD and SePay checkout routes.
 *
 * The note is stored on the WooCommerce order as the native `customer_note`
 * (visible to staff in wp-admin and in customer emails) and later copied into
 * the ViettelPost shipment's `ORDER_NOTE` by the epic-viettelpost-shipping
 * plugin. ViettelPost's published Swagger does not state a limit for
 * `ORDER_NOTE` (the live docs return 403) and a waybill note is short
 * free-text, so 250 characters is a deliberately conservative cap applied at
 * every boundary (checkout, plugin).
 */

/** Matches the cap applied in the epic-viettelpost-shipping booking flow. */
export const SHIPPING_NOTE_MAX_LENGTH = 250;

/**
 * Normalizes an untrusted shipping note: string-only, strips control
 * characters, collapses runs of whitespace (including newlines from the
 * checkout textarea) into single spaces, trims, and caps the length.
 * Returns "" for anything that isn't a non-empty string.
 */
export function sanitizeShippingNote(value: unknown): string {
  if (typeof value !== "string") return "";
  const collapsed = value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!collapsed) return "";
  return collapsed.length > SHIPPING_NOTE_MAX_LENGTH
    ? collapsed.slice(0, SHIPPING_NOTE_MAX_LENGTH).trimEnd()
    : collapsed;
}
