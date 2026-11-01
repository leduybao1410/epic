import "server-only";
import { fetchWithRetry } from "@/lib/httpRetry";

/**
 * Server-only client for the ViettelPost Open API (partner.viettelpost.vn),
 * replacing the former GHN client (src/lib/ghn.ts).
 *
 * Credentials never reach the browser — every function here is called from
 * Next.js Route Handlers under `src/app/api/*`.
 *
 * ViettelPost's response envelope is `{status, error, message, data}` (NOT
 * GHN's `{code, message, data}`), and an error is signalled by `error: true`
 * — often on an HTTP 200 — so the envelope flag is authoritative.
 *
 * Fee quotes use the address-detail ("NLP") endpoint: it needs only the
 * receiver's province ID plus the full free-text address, so the storefront
 * doesn't have to resolve district/ward codes. This mirrors the
 * epic-viettelpost-shipping wp-admin plugin's booking flow.
 */

const VTP_API_BASE = process.env.VTP_API_BASE ?? "https://partner.viettelpost.vn";
const VTP_TOKEN = process.env.VTP_TOKEN;
/** The roastery's pickup address the courier collects from (NLP sender text). */
const VTP_SENDER_ADDRESS = process.env.VTP_SENDER_ADDRESS;

export class VtpConfigError extends Error {}
export class VtpApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function requireConfig() {
  if (!VTP_TOKEN) {
    throw new VtpConfigError("VTP_TOKEN must be set (see .env.example).");
  }
  if (!VTP_SENDER_ADDRESS) {
    throw new VtpConfigError("VTP_SENDER_ADDRESS must be set (see .env.example).");
  }
  return { token: VTP_TOKEN, senderAddress: VTP_SENDER_ADDRESS };
}

async function vtpFetch<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: unknown; revalidateSeconds?: number } = {},
): Promise<T> {
  const { token } = requireConfig();

  let res: Response;
  try {
    res = await fetchWithRetry(`${VTP_API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Token: token,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: options.revalidateSeconds ? undefined : "no-store",
      ...(options.revalidateSeconds
        ? { next: { revalidate: options.revalidateSeconds } }
        : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown network error";
    throw new VtpApiError(`Could not reach ViettelPost (${path}): ${message}`, undefined, err);
  }

  const json = (await res.json().catch(() => null)) as {
    status?: number;
    error?: boolean;
    message?: string;
    data?: T;
  } | null;

  if (!res.ok || !json || json.error) {
    const message =
      typeof json?.message === "string" && json.message
        ? json.message
        : `ViettelPost request to ${path} failed (HTTP ${res.status})`;
    throw new VtpApiError(message, json?.status, json);
  }

  return (json.data ?? json) as T;
}

export type VtpProvince = {
  PROVINCE_ID: number;
  PROVINCE_CODE: string;
  PROVINCE_NAME: string;
};

export type VtpWard = {
  WARDS_ID: number;
  WARDS_NAME: string;
  PROVINCE_ID: number;
};

/** Accent- and prefix-insensitive normalization, matching the wp-admin plugin. */
function normalizeName(value: string): string {
  let v = value.toLowerCase().trim();
  v = v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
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

/** New-format (post-merger) provinces, cached 12h (changes rarely). */
export function getProvincesNew() {
  return vtpFetch<VtpProvince[]>("/v3/categories/listProvinceNew", {
    revalidateSeconds: 12 * 60 * 60,
  });
}

/** New-format wards for a province. */
export function getWardsNew(provinceId: number) {
  return vtpFetch<VtpWard[]>(`/v3/categories/listWardsNew?provinceId=${provinceId}`, {
    revalidateSeconds: 12 * 60 * 60,
  });
}

/**
 * Resolves a province *name* (as the storefront collects it) to ViettelPost's
 * new-format province ID, which is all the NLP fee API needs.
 */
export async function resolveProvinceIdByName(name: string): Promise<VtpProvince | null> {
  const provinces = await getProvincesNew();
  const target = normalizeName(name);
  if (!target) return null;

  let fallback: VtpProvince | null = null;
  for (const province of provinces) {
    const candidate = normalizeName(province.PROVINCE_NAME);
    if (candidate === target) return province;
    if (
      !fallback &&
      candidate &&
      (candidate.startsWith(target) || candidate.includes(target) || target.includes(candidate))
    ) {
      fallback = province;
    }
  }
  return fallback;
}

export type FeeItem = {
  name: string;
  quantity: number;
  weightGrams: number;
};

export type CalculateFeeInput = {
  receiverProvinceName: string;
  receiverAddress: string;
  items: FeeItem[];
  /** Declared goods value, used as PRODUCT_PRICE / insurance basis. */
  insuranceValue: number;
  /** Cash to collect on delivery (PRODUCT_PRICE basis for the quote). */
  moneyCollection?: number;
};

export type CalculateFeeResult = {
  total: number;
  service: string;
  /**
   * Itemized ViettelPost fee. `total` already includes the fuel surcharge and
   * VAT — the components are for staff-facing cost reporting only; the
   * storefront shows just `total`.
   */
  breakdown?: { base: number; fuel: number; vat: number; total: number };
};

type VtpService = {
  MA_DV_CHINH?: string;
  TEN_DICHVU?: string;
  GIA_CUOC?: number;
};

/**
 * Quotes the cheapest available ViettelPost service for a route, via
 * POST /v2/order/getPriceAllNlp. Returns the fee + chosen service code.
 */
export async function calculateFee(input: CalculateFeeInput): Promise<CalculateFeeResult> {
  const { senderAddress } = requireConfig();

  const province = await resolveProvinceIdByName(input.receiverProvinceName);
  if (!province) {
    throw new VtpApiError(
      `ViettelPost doesn't recognize the province "${input.receiverProvinceName}".`,
    );
  }

  const totalWeight = input.items.reduce(
    (sum, item) => sum + item.weightGrams * item.quantity,
    0,
  );

  const data = await vtpFetch<{ RESULT?: VtpService[] } | VtpService[]>(
    "/v2/order/getPriceAllNlp",
    {
      method: "POST",
      body: {
        SENDER_ADDRESS: senderAddress,
        RECEIVER_ADDRESS: input.receiverAddress,
        RECEIVER_PROVINCE: province.PROVINCE_ID,
        PRODUCT_TYPE: "HH",
        PRODUCT_WEIGHT: Math.max(totalWeight, 1),
        PRODUCT_PRICE: Math.round(input.insuranceValue),
        MONEY_COLLECTION: String(Math.round(input.moneyCollection ?? 0)),
        PRODUCT_LENGTH: 20,
        PRODUCT_WIDTH: 15,
        PRODUCT_HEIGHT: 10,
        TYPE: 1,
      },
    },
  );

  const services: VtpService[] = Array.isArray(data) ? data : (data.RESULT ?? []);
  const bookable = services.filter((s) => s.MA_DV_CHINH && typeof s.GIA_CUOC === "number");
  if (bookable.length === 0) {
    throw new VtpApiError("ViettelPost returned no available service for this route.");
  }

  const cheapest = bookable.reduce((best, s) =>
    (s.GIA_CUOC as number) < (best.GIA_CUOC as number) ? s : best,
  );

  const service = String(cheapest.MA_DV_CHINH);
  const quote = Number(cheapest.GIA_CUOC);

  // getPriceAllNlp only reports one all-in GIA_CUOC per service. Ask
  // getPriceNlp for the chosen service to itemize the fee (main freight, fuel
  // surcharge, VAT). MONEY_TOTAL is authoritative for the total; a failure
  // here must never block checkout, so fall back to the all-in GIA_CUOC.
  try {
    const detail = await vtpFetch<{
      MONEY_TOTAL_FEE?: number;
      MONEY_TOTALFEE?: number;
      MONEY_FEE?: number;
      MONEY_VAT?: number;
      MONEY_TOTAL?: number;
    }>("/v2/order/getPriceNlp", {
      method: "POST",
      body: {
        SENDER_ADDRESS: senderAddress,
        RECEIVER_ADDRESS: input.receiverAddress,
        RECEIVER_PROVINCE: province.PROVINCE_ID,
        PRODUCT_TYPE: "HH",
        PRODUCT_WEIGHT: Math.max(totalWeight, 1),
        PRODUCT_PRICE: Math.round(input.insuranceValue),
        MONEY_COLLECTION: String(Math.round(input.moneyCollection ?? 0)),
        PRODUCT_LENGTH: 20,
        PRODUCT_WIDTH: 15,
        PRODUCT_HEIGHT: 10,
        ORDER_SERVICE: service,
        ORDER_SERVICE_ADD: "",
        NATIONAL_TYPE: 1,
      },
    });
    const base = Number(detail.MONEY_TOTAL_FEE ?? detail.MONEY_TOTALFEE ?? 0);
    const fuel = Number(detail.MONEY_FEE ?? 0);
    const vat = Number(detail.MONEY_VAT ?? 0);
    const total = Number(detail.MONEY_TOTAL ?? quote);
    if (Number.isFinite(total) && total > 0) {
      return { total, service, breakdown: { base, fuel, vat, total } };
    }
  } catch {
    // Fall through to the all-in quote below.
  }

  return { total: quote, service };
}
