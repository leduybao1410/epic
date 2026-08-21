import "server-only";
import newProvincesRaw from "./data/new-provinces.json";
import newWardsRaw from "./data/new-wards.json";
import legacyWardMapRaw from "./data/legacy-ward-map.json";
import { getDistricts, getProvinces, getWards } from "@/lib/ghn";

/**
 * Bridges Vietnam's post-2025-merger administrative units (34 provinces,
 * 2-tier: province + ward, no district) back to the pre-merger structure
 * GHN's own API still speaks (63 provinces, 3-tier:
 * province/district/ward). This is the TypeScript mirror of the
 * `epic-ghn-shipping` WordPress plugin's `Epic_GHN_Legacy_Address`
 * (wordpress-plugins/epic-ghn-shipping/includes/class-legacy-address.php),
 * with the same bundled datasets trimmed from vietmap-company's
 * "Vietnam Administrative Data" (VietMap Administrative Data License):
 *   - new-provinces.json / new-wards.json: the new (post-merger) 34-province,
 *     2-tier structure, keyed by the government's own numeric code.
 *   - legacy-ward-map.json: the official old->new mapping, regenerated as
 *     new_ward_code => { candidates: [{p,d,w,n}], district_confident }.
 *     Old ward boundaries didn't nest cleanly inside new ones during the
 *     reform, so one new ward can trace back to several old
 *     province/district/ward combinations — candidates are sorted
 *     most-frequent-first, and `district_confident` says whether every
 *     candidate shares the same old province+district.
 *
 * GHN still requires its OLD numeric province/district/ward codes for fee
 * quotes and shipment creation, so a checkout that lets a customer type
 * their address in the NEW format must convert back to those old codes
 * before calling `calculateFee()` / `createShipment()`.
 *
 * @package checkout
 */

type NewProvince = { name: string; name_with_type: string };
type NewWard = { name: string; name_with_type: string; parent_code: string };
type LegacyCandidate = { p: string; d: string; w: string; n: number };
type LegacyMapEntry = { candidates: LegacyCandidate[]; district_confident: boolean };

// JSON imports arrive as concrete literal types; re-type them as indexable
// maps so the government's numeric codes can be looked up by string.
const newProvinces = newProvincesRaw as unknown as Record<string, NewProvince>;
const newWards = newWardsRaw as unknown as Record<string, NewWard>;
const legacyWardMap = legacyWardMapRaw as unknown as Record<string, LegacyMapEntry>;

/**
 * Accent-insensitive normalization for name matching — mirrors
 * `Epic_GHN_Legacy_Address::normalize()`: lowercase, strip diacritics, fold
 * đ/Đ, and drop the administrative-unit prefixes Vietnamese addresses
 * commonly include (or omit), so e.g. "Phường Điện Biên" and "Điện Biên"
 * compare equal.
 */
function normalize(value: string): string {
  let v = value.toLowerCase().trim();
  v = v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

  const prefixes = [
    "thanh pho ", "tp. ", "tp ",
    "tinh ",
    "quan ", "huyen ", "thi xa ",
    "phuong ", "xa ", "thi tran ",
  ];
  for (const prefix of prefixes) {
    if (v.startsWith(prefix)) {
      v = v.slice(prefix.length);
      break;
    }
  }

  return v.replace(/\s+/g, " ").trim();
}

/**
 * Exact match after normalization first; falls back to "needle is contained
 * in haystack" (either direction) so minor variations still resolve. Mirrors
 * `Epic_GHN_Legacy_Address::find_best_match()`.
 */
function findBestMatch(
  rows: unknown[],
  nameField: string,
  needle: string,
): Record<string, unknown> | null {
  const normalizedNeedle = normalize(needle);
  if (!normalizedNeedle) return null;

  for (const row of rows) {
    const raw = (row as Record<string, unknown>)[nameField];
    if (typeof raw === "string" && normalize(raw) === normalizedNeedle) {
      return row as Record<string, unknown>;
    }
  }

  for (const row of rows) {
    const raw = (row as Record<string, unknown>)[nameField];
    if (typeof raw !== "string") continue;
    const normalizedRow = normalize(raw);
    if (
      normalizedRow &&
      (normalizedRow.includes(normalizedNeedle) || normalizedNeedle.includes(normalizedRow))
    ) {
      return row as Record<string, unknown>;
    }
  }

  return null;
}

/** @returns code => { name } for every new-format province, ready for a <select>. */
export function newProvincesList(): { code: string; name: string }[] {
  return Object.entries(newProvinces).map(([code, row]) => ({
    code,
    name: row.name_with_type,
  }));
}

/** @returns code => { name } for every new-format ward under the given new-format province. */
export function newWardsForProvince(provinceCode: string): { code: string; name: string }[] {
  return Object.entries(newWards)
    .filter(([, row]) => row.parent_code === provinceCode)
    .map(([code, row]) => ({ code, name: row.name_with_type }));
}

export type NewAddressResolution =
  | {
      status: "resolved";
      provinceId: number;
      provinceName: string;
      districtId: number;
      districtName: string;
      wardCode: string;
      wardName: string;
    }
  | { status: "ambiguous"; choices: { index: number; label: string }[] }
  | { status: "error"; message: string };

/**
 * Converts a customer-picked new-format (post-merger) province + ward back
 * to GHN's still-old numeric province/district/ward codes, mirroring
 * `Epic_GHN_Ajax::convert_new_address()` in the wp-admin plugin.
 *
 * Two-step when the mapping is ambiguous (see `district_confident`): a call
 * without `candidateIndex` returns the distinct old areas to choose from;
 * the caller re-calls with the chosen candidate index to resolve it against
 * GHN's live master data.
 */
export async function resolveNewAddress(input: {
  newProvinceCode: string;
  newWardCode: string;
  candidateIndex?: number | null;
}): Promise<NewAddressResolution> {
  const mapped = legacyWardMap[input.newWardCode] ?? null;
  if (!mapped || mapped.candidates.length === 0) {
    return {
      status: "error",
      message:
        "This address can't be converted to a pre-merger address GHN recognizes — please use the old address format instead.",
    };
  }

  const candidates = mapped.candidates;
  const candidateIndex =
    input.candidateIndex == null ? null : Number(input.candidateIndex);

  if (candidateIndex == null && !mapped.district_confident) {
    const choices: { index: number; label: string }[] = [];
    const seen = new Set<string>();
    candidates.forEach((c, i) => {
      const key = `${c.p}|${c.d}`;
      if (seen.has(key)) return;
      seen.add(key);
      choices.push({ index: i, label: `${c.d}, ${c.p}` });
    });
    return { status: "ambiguous", choices };
  }

  const chosen =
    candidateIndex != null && candidates[candidateIndex]
      ? candidates[candidateIndex]
      : candidates[0];

  return resolveNamesToGhn(chosen.p, chosen.d, chosen.w);
}

/**
 * Resolves one old-format province/district/ward *name* triple against GHN's
 * live master data, exactly like `Epic_GHN_Address_Resolver::resolve_from_names()`.
 */
async function resolveNamesToGhn(
  provinceText: string,
  districtText: string,
  wardText: string,
): Promise<NewAddressResolution> {
  try {
    const provinces = await getProvinces();
    const province = findBestMatch(provinces, "ProvinceName", provinceText);
    if (!province) {
      return { status: "error", message: "This address can't be converted to a pre-merger province GHN recognizes." };
    }
    const provinceId = Number(province.ProvinceID);

    const districts = await getDistricts(provinceId);
    const district = findBestMatch(districts, "DistrictName", districtText);
    if (!district) {
      return { status: "error", message: "This address can't be converted to a pre-merger district GHN recognizes." };
    }
    const districtId = Number(district.DistrictID);

    const wards = await getWards(districtId);
    const ward = findBestMatch(wards, "WardName", wardText);
    if (!ward) {
      return { status: "error", message: "This address can't be converted to a pre-merger ward GHN recognizes." };
    }

    return {
      status: "resolved",
      provinceId,
      provinceName: String(province.ProvinceName),
      districtId,
      districtName: String(district.DistrictName),
      wardCode: String(ward.WardCode),
      wardName: String(ward.WardName),
    };
  } catch (err) {
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Could not resolve this address.",
    };
  }
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}

export class InvalidAddressError extends Error {}
export class UnresolvableAddressError extends Error {
  constructor(
    message: string,
    public readonly ambiguousChoices?: { index: number; label: string }[],
  ) {
    super(message);
  }
}

/**
 * The normalized, GHN-code-bearing address every checkout route (COD and
 * SePay alike) can build orders from, whichever structure the customer used
 * to enter it.
 */
export type NormalizedCheckoutAddress = {
  structure: "old" | "new";
  streetAddress: string;
  provinceId: number;
  provinceName: string;
  districtId: number;
  districtName: string;
  wardCode: string;
  wardName: string;
  /** Set when the customer used the new format — kept for the order note so staff see both. */
  newProvinceName?: string;
  newWardName?: string;
};

export type CheckoutAddressInput = {
  structure?: unknown;
  streetAddress?: unknown;
  provinceId?: unknown;
  provinceName?: unknown;
  districtId?: unknown;
  districtName?: unknown;
  wardCode?: unknown;
  wardName?: unknown;
  newProvinceCode?: unknown;
  newProvinceName?: unknown;
  newWardCode?: unknown;
  newWardName?: unknown;
  legacyCandidateIndex?: unknown;
};

/**
 * Accepts a checkout `address` payload in EITHER structure and normalizes it
 * to a single old-format GHN address the rest of the pipeline (fee quote,
 * WooCommerce order, shipment) already understands:
 *
 * - `structure: "old"` (default): province/district/ward, used as-is.
 * - `structure: "new"`: province/ward (post-merger 2-tier) — converted back
 *   to old GHN codes via `resolveNewAddress()`.
 *
 * Throws `InvalidAddressError` for incomplete/invalid payloads and
 * `UnresolvableAddressError` when a new-format address can't be confidently
 * converted (including ambiguity, exposed as `ambiguousChoices`).
 */
export async function normalizeCheckoutAddress(
  address: CheckoutAddressInput | undefined,
): Promise<NormalizedCheckoutAddress> {
  if (!address) throw new InvalidAddressError("Complete delivery address is required");

  const structure = address.structure === "new" ? "new" : "old";
  const streetAddress = isNonEmptyString(address.streetAddress) ? address.streetAddress.trim() : "";

  if (structure === "old") {
    if (
      !Number.isFinite(Number(address.provinceId)) ||
      !Number.isFinite(Number(address.districtId)) ||
      !isNonEmptyString(address.wardCode) ||
      !streetAddress
    ) {
      throw new InvalidAddressError("Complete delivery address is required");
    }
    return {
      structure,
      streetAddress,
      provinceId: Number(address.provinceId),
      provinceName: isNonEmptyString(address.provinceName) ? address.provinceName : "",
      districtId: Number(address.districtId),
      districtName: isNonEmptyString(address.districtName) ? address.districtName : "",
      wardCode: address.wardCode,
      wardName: isNonEmptyString(address.wardName) ? address.wardName : "",
    };
  }

  const newProvinceCode = isNonEmptyString(address.newProvinceCode) ? address.newProvinceCode : "";
  const newWardCode = isNonEmptyString(address.newWardCode) ? address.newWardCode : "";
  const candidateIndex =
    address.legacyCandidateIndex != null && address.legacyCandidateIndex !== ""
      ? Number(address.legacyCandidateIndex)
      : null;

  if (!newProvinceCode || !newWardCode || !streetAddress) {
    throw new InvalidAddressError("Complete delivery address is required");
  }

  const resolved = await resolveNewAddress({ newProvinceCode, newWardCode, candidateIndex });
  if (resolved.status === "ambiguous") {
    throw new UnresolvableAddressError("Please pick a district for shipping", resolved.choices);
  }
  if (resolved.status === "error") {
    throw new UnresolvableAddressError(resolved.message);
  }

  return {
    structure,
    streetAddress,
    provinceId: resolved.provinceId,
    provinceName: resolved.provinceName,
    districtId: resolved.districtId,
    districtName: resolved.districtName,
    wardCode: resolved.wardCode,
    wardName: resolved.wardName,
    newProvinceName: isNonEmptyString(address.newProvinceName) ? address.newProvinceName : undefined,
    newWardName: isNonEmptyString(address.newWardName) ? address.newWardName : undefined,
  };
}
