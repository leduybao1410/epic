/**
 * Vietnamese phone-number validation shared by the checkout page (client) and
 * the checkout routes (server).
 *
 * Rule: exactly 10 digits, starting with 0. Common formatting — spaces, dots,
 * dashes, parentheses — is ignored, so "090 123 4567", "090.123.4567" and
 * "0901234567" all validate.
 */
export function isValidVnPhone(value: string): boolean {
  const digits = value.replace(/[\s.\-()]/g, "");
  return /^0\d{9}$/.test(digits);
}
