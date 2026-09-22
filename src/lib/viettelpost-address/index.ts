import "server-only";
import newProvincesRaw from "./data/new-provinces.json";
import newWardsRaw from "./data/new-wards.json";
import { resolveProvinceIdByName } from "@/lib/viettelpost";

/**
 * Address handling for the storefront checkout, ViettelPost edition.
 *
 * Vietnam's post-2025-merger structure is 2-tier (province + ward, no
 * district). The storefront lets the customer pick a province + ward from
 * this bundled dataset (the government's own codes, served by
 * /api/viettelpost/new-provinces|new-wards), and the rest of the pipeline
 * quotes fees via ViettelPost's address-detail (NLP) API — which only needs
 * the receiver's province *name* plus the full address text, so no
 * district/ward code resolution is required.
 *
 * (The old GHN 3-tier province/district/ward conversion was removed when the
 * storefront migrated off GHN.)
 */

type NewProvince = { name: string; name_with_type: string };
type NewWard = { name: string; name_with_type: string; parent_code: string };

const newProvinces = newProvincesRaw as unknown as Record<string, NewProvince>;
const newWards = newWardsRaw as unknown as Record<string, NewWard>;

/** @returns code => { name } for every new-format province, ready for a <select>. */
export function newProvincesList(): { code: string; name: string }[] {
  return Object.entries(newProvinces).map(([code, row]) => ({
    code,
    name: row.name_with_type,
  }));
}

/** @returns code => { name } for every new-format ward under the given province. */
export function newWardsForProvince(provinceCode: string): { code: string; name: string }[] {
  return Object.entries(newWards)
    .filter(([, row]) => row.parent_code === provinceCode)
    .map(([code, row]) => ({ code, name: row.name_with_type }));
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export class InvalidAddressError extends Error {}
export class UnresolvableAddressError extends Error {}

/**
 * The normalized address every checkout route (COD and SePay alike) builds
 * orders from. The `vtpProvinceId` is what the fee quote needs; the names are
 * what the WooCommerce order and the internal note use.
 */
export type NormalizedCheckoutAddress = {
  streetAddress: string;
  provinceCode: string;
  provinceName: string;
  wardCode: string;
  wardName: string;
  /** ViettelPost new-format province ID, resolved from the province name. */
  vtpProvinceId: number;
};

export type CheckoutAddressInput = {
  streetAddress?: unknown;
  newProvinceCode?: unknown;
  newProvinceName?: unknown;
  newWardCode?: unknown;
  newWardName?: unknown;
};

/**
 * Validates the customer's 2-tier address and resolves the province against
 * ViettelPost's live master data (so the fee API has a real province ID).
 *
 * Throws `InvalidAddressError` for incomplete payloads and
 * `UnresolvableAddressError` when the province can't be matched.
 */
export async function normalizeCheckoutAddress(
  address: CheckoutAddressInput | undefined,
): Promise<NormalizedCheckoutAddress> {
  if (!address) throw new InvalidAddressError("Complete delivery address is required");

  const streetAddress = isNonEmptyString(address.streetAddress) ? address.streetAddress.trim() : "";
  const provinceCode = isNonEmptyString(address.newProvinceCode) ? address.newProvinceCode : "";
  const provinceName = isNonEmptyString(address.newProvinceName) ? address.newProvinceName : "";
  const wardCode = isNonEmptyString(address.newWardCode) ? address.newWardCode : "";
  const wardName = isNonEmptyString(address.newWardName) ? address.newWardName : "";

  if (!provinceCode || !provinceName || !wardCode || !streetAddress) {
    throw new InvalidAddressError("Complete delivery address is required");
  }

  const province = await resolveProvinceIdByName(provinceName);
  if (!province) {
    throw new UnresolvableAddressError(
      `ViettelPost doesn't recognize the province "${provinceName}".`,
    );
  }

  return {
    streetAddress,
    provinceCode,
    provinceName,
    wardCode,
    wardName,
    vtpProvinceId: province.PROVINCE_ID,
  };
}

/** Full one-line delivery address for the NLP fee/booking calls. */
export function formatDeliveryAddress(address: NormalizedCheckoutAddress): string {
  return [address.streetAddress, address.wardName, address.provinceName]
    .filter((part) => isNonEmptyString(part))
    .join(", ");
}
