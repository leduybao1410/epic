"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCart } from "@/components/CartContext";
import { useI18n } from "@/i18n/use-locale";
import { useLocalizedPath } from "@/hooks/useLocalizedPath";
import { formatVnd } from "@/lib/currency";

type GhnProvince = { ProvinceID: number; ProvinceName: string };
type GhnDistrict = { DistrictID: number; ProvinceID: number; DistrictName: string };
type GhnWard = { WardCode: string; DistrictID: number; WardName: string };

type FeeState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; subtotal: number; shippingFee: number; total: number }
  | { status: "error"; message: string };

export default function CheckoutPage() {
  const { items } = useCart();
  const { t } = useI18n();
  const localizedPath = useLocalizedPath();
  const router = useRouter();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [streetAddress, setStreetAddress] = useState("");

  const [provinceId, setProvinceId] = useState<number | "">("");
  const [provinceName, setProvinceName] = useState("");
  const [districtId, setDistrictId] = useState<number | "">("");
  const [districtName, setDistrictName] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [wardName, setWardName] = useState("");

  const [fee, setFee] = useState<FeeState>({ status: "idle" });
  const [paymentMethod, setPaymentMethod] = useState<"cod" | "sepay">("cod");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const cartLines = useMemo(
    () => items.map((i) => ({ slug: i.bean.slug, quantity: i.quantity })),
    [items],
  );
  const cartKey = useMemo(() => JSON.stringify(cartLines), [cartLines]);

  function handleProvinceChange(id: number | "", province: string) {
    setProvinceId(id);
    setProvinceName(province);
    setDistrictId("");
    setDistrictName("");
    setWardCode("");
    setWardName("");
    setFee({ status: "idle" });
  }

  function handleDistrictChange(id: number | "", district: string) {
    setDistrictId(id);
    setDistrictName(district);
    setWardCode("");
    setWardName("");
    setFee({ status: "idle" });
  }

  function handleWardChange(code: string, ward: string) {
    setWardCode(code);
    setWardName(ward);
  }

  // Live shipping fee — only runs once a full address + non-empty cart are
  // in place; resetting to "idle" when the address is incomplete happens in
  // the onChange handlers above (user interaction), not here.
  useEffect(() => {
    if (districtId === "" || !wardCode || cartLines.length === 0) return;

    let cancelled = false;
    // Standard fetch-in-effect loading indicator: this is the "notify React
    // a request has started" half of synchronizing with an external system
    // (the GHN fee API); the result is applied asynchronously below.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFee({ status: "loading" });
    fetch("/api/shipping/fee", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toDistrictId: districtId, toWardCode: wardCode, items: cartLines }),
    })
      .then(async (r) => {
        const data = await r.json();
        if (cancelled) return;
        if (!r.ok) {
          setFee({ status: "error", message: data?.error ?? t("checkout.errorAddress") });
          return;
        }
        setFee({
          status: "ready",
          subtotal: data.subtotal,
          shippingFee: data.shippingFee,
          total: data.total,
        });
      })
      .catch(() => {
        if (!cancelled) setFee({ status: "error", message: t("checkout.errorAddress") });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId, wardCode, cartKey]);

  const canSubmit =
    items.length > 0 &&
    name.trim() &&
    phone.trim() &&
    streetAddress.trim() &&
    provinceId !== "" &&
    districtId !== "" &&
    wardCode &&
    fee.status === "ready" &&
    !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);

    const endpoint = paymentMethod === "sepay" ? "/api/sepay/checkout" : "/api/checkout";

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: { name, phone, email: email || undefined },
          address: {
            provinceId,
            provinceName,
            districtId,
            districtName,
            wardCode,
            wardName,
            streetAddress,
          },
          items: cartLines,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data?.error ?? t("checkout.errorGeneric"));
        setSubmitting(false);
        return;
      }

      if (paymentMethod === "sepay") {
        // Nothing has been placed yet — the cart isn't cleared and no order
        // exists until the SePay webhook confirms the transfer. Stash the
        // QR for the waiting page to render; it's re-fetchable by returning
        // here and restarting checkout if the tab is closed/lost.
        sessionStorage.setItem(
          `sepay:${data.orderId}`,
          JSON.stringify({
            qrImage: data.qrImage,
            bankCode: data.bankCode,
            bankAccount: data.bankAccount,
            accountName: data.accountName,
            transferMessage: data.transferMessage,
            subtotal: data.subtotal,
            shippingFee: data.shippingFee,
            total: data.total,
            expiresInSeconds: data.expiresInSeconds,
            createdAt: Date.now(),
          }),
        );
        router.push(`${localizedPath("/checkout/sepay")}?orderId=${encodeURIComponent(data.orderId)}`);
        return;
      }

      const params = new URLSearchParams({
        order: data.orderNumber ?? "",
        tracking: data.trackingCode ?? "",
        eta: data.eta ?? "",
        total: String(data.total ?? 0),
      });
      if (data.warning) params.set("warning", "1");
      router.push(`${localizedPath("/checkout/success")}?${params.toString()}`);
    } catch {
      setSubmitError(t("checkout.errorGeneric"));
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="px-14 pt-[76px] pb-24">
        <h1 className="mb-6 font-display text-[52px] leading-[1.02] font-normal">
          {t("checkout.title")}
        </h1>
        <p className="text-[15px] text-body-muted">{t("checkout.emptyCart")}</p>
        <Link
          href={localizedPath("/coffee")}
          className="mt-4 inline-block text-[13px] tracking-[0.08em] text-orange uppercase hover:text-ink"
        >
          {t("cart.browse")}
        </Link>
      </div>
    );
  }

  return (
    <div className="px-14 pt-[76px] pb-24">
      <h1 className="mb-10 font-display text-[52px] leading-[1.02] font-normal">
        {t("checkout.title")}
      </h1>

      <form onSubmit={handleSubmit} className="grid max-w-[960px] grid-cols-1 gap-12 md:grid-cols-2">
        <div className="space-y-8">
          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.contact")}
            </legend>
            <Field label={t("checkout.name")}>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
            <Field label={t("checkout.phone")}>
              <input
                required
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
            <Field label={t("checkout.email")}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-1 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.address")}
            </legend>

            <Field label={t("checkout.province")}>
              <ProvinceSelect
                value={provinceId}
                onChange={handleProvinceChange}
                placeholder={t("checkout.selectProvince")}
              />
            </Field>

            <Field label={t("checkout.district")}>
              {provinceId === "" ? (
                <DisabledSelect placeholder={t("checkout.selectDistrictFirst")} />
              ) : (
                <DistrictSelect
                  key={provinceId}
                  provinceId={provinceId}
                  value={districtId}
                  onChange={handleDistrictChange}
                  placeholder={t("checkout.selectDistrict")}
                />
              )}
            </Field>

            <Field label={t("checkout.ward")}>
              {districtId === "" ? (
                <DisabledSelect placeholder={t("checkout.selectWardFirst")} />
              ) : (
                <WardSelect
                  key={districtId}
                  districtId={districtId}
                  value={wardCode}
                  onChange={handleWardChange}
                  placeholder={t("checkout.selectWard")}
                />
              )}
            </Field>

            <Field label={t("checkout.street")}>
              <input
                required
                value={streetAddress}
                onChange={(e) => setStreetAddress(e.target.value)}
                placeholder={t("checkout.streetPlaceholder")}
                className="w-full border border-border-strong bg-transparent px-3 py-[10px] text-[14px]"
              />
            </Field>
          </fieldset>
        </div>

        <div>
          <div className="border border-border p-6">
            <h2 className="mb-4 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
              {t("checkout.orderSummary")}
            </h2>

            <ul className="mb-4 space-y-1 text-[13px] text-body-muted">
              {items.map((i) => (
                <li key={i.bean.slug} className="flex justify-between">
                  <span>
                    {i.bean.name} × {i.quantity}
                  </span>
                </li>
              ))}
            </ul>

            <div className="space-y-2 border-t border-border pt-4 font-mono text-[14px]">
              {fee.status === "ready" ? (
                <>
                  <Row label={t("checkout.subtotal")} value={formatVnd(fee.subtotal)} />
                  <Row label={t("checkout.shippingFee")} value={formatVnd(fee.shippingFee)} />
                  <div className="flex justify-between border-t border-border pt-2 text-[18px]">
                    <span>{t("checkout.total")}</span>
                    <span>{formatVnd(fee.total)}</span>
                  </div>
                </>
              ) : fee.status === "loading" ? (
                <p className="text-body-muted">{t("checkout.calculatingFee")}</p>
              ) : fee.status === "error" ? (
                <p className="text-orange-dark">{fee.message}</p>
              ) : (
                <p className="text-body-muted">{t("checkout.selectAddressForFee")}</p>
              )}
            </div>

            <fieldset className="mt-6 space-y-2 border-t border-border pt-4">
              <legend className="mb-2 font-mono text-[12px] tracking-[0.1em] text-orange-dark uppercase">
                {t("checkout.paymentMethod.label")}
              </legend>
              <label className="flex cursor-pointer items-start gap-2 text-[13px]">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="cod"
                  checked={paymentMethod === "cod"}
                  onChange={() => setPaymentMethod("cod")}
                  className="mt-[3px]"
                />
                <span>{t("checkout.paymentMethod.cod")}</span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 text-[13px]">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="sepay"
                  checked={paymentMethod === "sepay"}
                  onChange={() => setPaymentMethod("sepay")}
                  className="mt-[3px]"
                />
                <span>{t("checkout.paymentMethod.sepay")}</span>
              </label>
            </fieldset>

            <p className="mt-4 text-[12px] leading-[1.5] text-body-muted">
              {paymentMethod === "sepay" ? t("checkout.sepayNotice") : t("checkout.codNotice")}
            </p>

            {submitError && (
              <p className="mt-4 text-[13px] text-orange-dark">{submitError}</p>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="mt-6 w-full cursor-pointer border-[1.5px] border-ink bg-ink px-[26px] py-[13px] text-center text-[13px] tracking-[0.08em] text-kraft uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting
                ? t("checkout.placingOrder")
                : paymentMethod === "sepay"
                  ? t("checkout.generateQr")
                  : t("checkout.placeOrder")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-body-muted">{label}</span>
      {children}
    </label>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-body-muted">{label}</span>
      <span>{value}</span>
    </div>
  );
}

const selectClassName =
  "w-full border border-border-strong bg-transparent px-3 py-[10px] text-[14px] disabled:opacity-40";

function DisabledSelect({ placeholder }: { placeholder: string }) {
  return (
    <select disabled value="" className={selectClassName}>
      <option value="">{placeholder}</option>
    </select>
  );
}

/**
 * Each cascading select owns its own fetched list. The parent renders a
 * fresh instance (via `key`) whenever the value it depends on changes, so
 * there's no need to imperatively reset list state in an effect — a new
 * mount already starts empty.
 */
function ProvinceSelect({
  value,
  onChange,
  placeholder,
}: {
  value: number | "";
  onChange: (id: number | "", name: string) => void;
  placeholder: string;
}) {
  const [provinces, setProvinces] = useState<GhnProvince[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ghn/provinces")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setProvinces(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setProvinces([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : "";
        const p = provinces.find((x) => x.ProvinceID === id);
        onChange(id, p?.ProvinceName ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {provinces.map((p) => (
        <option key={p.ProvinceID} value={p.ProvinceID}>
          {p.ProvinceName}
        </option>
      ))}
    </select>
  );
}

function DistrictSelect({
  provinceId,
  value,
  onChange,
  placeholder,
}: {
  provinceId: number;
  value: number | "";
  onChange: (id: number | "", name: string) => void;
  placeholder: string;
}) {
  const [districts, setDistricts] = useState<GhnDistrict[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/ghn/districts?provinceId=${provinceId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setDistricts(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setDistricts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [provinceId]);

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : "";
        const d = districts.find((x) => x.DistrictID === id);
        onChange(id, d?.DistrictName ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {districts.map((d) => (
        <option key={d.DistrictID} value={d.DistrictID}>
          {d.DistrictName}
        </option>
      ))}
    </select>
  );
}

function WardSelect({
  districtId,
  value,
  onChange,
  placeholder,
}: {
  districtId: number;
  value: string;
  onChange: (code: string, name: string) => void;
  placeholder: string;
}) {
  const [wards, setWards] = useState<GhnWard[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/ghn/wards?districtId=${districtId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setWards(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setWards([]);
      });
    return () => {
      cancelled = true;
    };
  }, [districtId]);

  return (
    <select
      required
      value={value}
      onChange={(e) => {
        const code = e.target.value;
        const w = wards.find((x) => x.WardCode === code);
        onChange(code, w?.WardName ?? "");
      }}
      className={selectClassName}
    >
      <option value="">{placeholder}</option>
      {wards.map((w) => (
        <option key={w.WardCode} value={w.WardCode}>
          {w.WardName}
        </option>
      ))}
    </select>
  );
}
