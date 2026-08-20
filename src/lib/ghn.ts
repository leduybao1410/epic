import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the GHN (Giao Hàng Nhanh) shipping API.
 *
 * Credentials (GHN_TOKEN / GHN_SHOP_ID) never reach the browser — every
 * function here is called from Next.js Route Handlers under
 * `src/app/api/ghn/*` and `src/app/api/checkout`.
 *
 * Verified 2026-08-20 against api.ghn.vn/home/docs/detail (Calculate Fee,
 * Create Order, Get Province/District/Ward pages) — endpoint paths, header
 * names, and payload shapes below match GHN's own docs. Note:
 * `from_name`/`from_address`/etc. are omitted from createShipment's payload
 * on purpose — per GHN's docs, omitting them makes GHN default to the
 * shop's registered pickup address, which must be set under "Quản lý cửa
 * hàng" in the merchant dashboard before going live.
 *
 * GHN staging and production are separate accounts with separate
 * tokens/shop IDs (dev-online-gateway.ghn.vn vs online-gateway.ghn.vn), so
 * `IS_PRODUCTION` picks between the `_DEV`/`_PROD`-suffixed env vars rather
 * than one set of vars being hand-edited per deploy.
 */

const IS_PRODUCTION = process.env.IS_PRODUCTION === "true";
const GHN_API_BASE =
  (IS_PRODUCTION ? process.env.GHN_API_BASE_PROD : process.env.GHN_API_BASE_DEV) ??
  (IS_PRODUCTION
    ? "https://online-gateway.ghn.vn/shiip/public-api"
    : "https://dev-online-gateway.ghn.vn/shiip/public-api");
const GHN_TOKEN = IS_PRODUCTION ? process.env.GHN_TOKEN_PROD : process.env.GHN_TOKEN_DEV;
const GHN_SHOP_ID = IS_PRODUCTION ? process.env.GHN_SHOP_ID_PROD : process.env.GHN_SHOP_ID_DEV;

/** Standard (as opposed to express) delivery — GHN's default nationwide service. */
const STANDARD_SERVICE_TYPE_ID = 2;

export class GhnConfigError extends Error {}
export class GhnApiError extends Error {
  constructor(
    message: string,
    public readonly code?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!GHN_TOKEN || !GHN_SHOP_ID) {
    const suffix = IS_PRODUCTION ? "_PROD" : "_DEV";
    throw new GhnConfigError(
      `GHN_TOKEN${suffix} and GHN_SHOP_ID${suffix} must be set (see .env.example).`,
    );
  }
  return { token: GHN_TOKEN, shopId: GHN_SHOP_ID };
}

async function ghnFetch<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const { token, shopId } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${GHN_API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Token: token,
        ShopId: shopId,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new GhnApiError(`Could not reach GHN (${path}): ${message}`, undefined, err);
  }

  const json = (await res.json().catch(() => null)) as {
    code?: number;
    message?: string;
    data?: T;
  } | null;

  if (!res.ok || !json || json.code !== 200) {
    throw new GhnApiError(
      json?.message ?? `GHN request to ${path} failed (HTTP ${res.status})`,
      json?.code,
      json,
    );
  }

  return json.data as T;
}

export type GhnProvince = {
  ProvinceID: number;
  ProvinceName: string;
};

export type GhnDistrict = {
  DistrictID: number;
  ProvinceID: number;
  DistrictName: string;
};

export type GhnWard = {
  WardCode: string;
  DistrictID: number;
  WardName: string;
};

export function getProvinces() {
  return ghnFetch<GhnProvince[]>("/master-data/province");
}

export function getDistricts(provinceId: number) {
  return ghnFetch<GhnDistrict[]>("/master-data/district", {
    method: "POST",
    body: { province_id: provinceId },
  });
}

export function getWards(districtId: number) {
  return ghnFetch<GhnWard[]>("/master-data/ward", {
    method: "POST",
    body: { district_id: districtId },
  });
}

export type FeeItem = {
  name: string;
  quantity: number;
  weightGrams: number;
};

export type CalculateFeeInput = {
  toDistrictId: number;
  toWardCode: string;
  items: FeeItem[];
  /** Declared value for insurance purposes; also informs GHN's fee tiers. */
  insuranceValue: number;
};

export type CalculateFeeResult = {
  total: number;
  serviceFee: number;
  insuranceFee: number;
};

export function calculateFee(input: CalculateFeeInput) {
  const { shopId } = requireConfig();
  const totalWeight = input.items.reduce(
    (sum, item) => sum + item.weightGrams * item.quantity,
    0,
  );

  return ghnFetch<CalculateFeeResult>("/v2/shipping-order/fee", {
    method: "POST",
    body: {
      shop_id: Number(shopId),
      service_type_id: STANDARD_SERVICE_TYPE_ID,
      to_district_id: input.toDistrictId,
      to_ward_code: input.toWardCode,
      weight: Math.max(totalWeight, 1),
      insurance_value: input.insuranceValue,
    },
  });
}

/** GHN payment_type_id: who pays the shipper. 2 = recipient (COD). 1 = shop/seller (prepaid orders — nothing to collect on delivery). */
export type GhnPaymentTypeId = 1 | 2;

export type CreateShipmentInput = {
  toName: string;
  toPhone: string;
  toAddress: string;
  toDistrictId: number;
  toWardCode: string;
  /**
   * Cash the shipper collects on delivery. For COD this is the full order
   * total; for orders already paid (e.g. via SePay) this must be 0 — GHN
   * would otherwise double-collect money the customer already sent.
   */
  codAmount: number;
  insuranceValue: number;
  items: FeeItem[];
  /** Free-text note attached to the shipment, e.g. the WooCommerce order number. */
  note?: string;
  /** Defaults to 2 (COD) to match the site's original flow unchanged. */
  paymentTypeId?: GhnPaymentTypeId;
};

export type CreateShipmentResult = {
  order_code: string;
  total_fee: number;
  expected_delivery_time: string;
};

export function createShipment(input: CreateShipmentInput) {
  const totalWeight = input.items.reduce(
    (sum, item) => sum + item.weightGrams * item.quantity,
    0,
  );

  return ghnFetch<CreateShipmentResult>("/v2/shipping-order/create", {
    method: "POST",
    body: {
      payment_type_id: input.paymentTypeId ?? 2,
      service_type_id: STANDARD_SERVICE_TYPE_ID,
      required_note: "KHONGCHOXEMHANG", // customer cannot open the parcel before paying
      to_name: input.toName,
      to_phone: input.toPhone,
      to_address: input.toAddress,
      to_district_id: input.toDistrictId,
      to_ward_code: input.toWardCode,
      cod_amount: Math.round(input.codAmount),
      insurance_value: Math.round(input.insuranceValue),
      weight: Math.max(totalWeight, 1),
      length: 20,
      width: 15,
      height: 10,
      note: input.note,
      items: input.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
      })),
    },
  });
}
