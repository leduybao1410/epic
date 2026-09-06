"use client";

/**
 * Quantity stepper shared by the product detail page and the cart sidebar:
 * a pill of quick-step buttons (−10/−5/−1/…/+1/+5/+10) around a numeric
 * input, clamped to [1, 999] (raised from 99 to allow the >=100/200/500kg
 * wholesale tiers — a bulk order is entered as that many 1kg bags via the
 * numeric input, not by clicking +1/+5/+10 hundreds of times). Every child
 * is `shrink-0` and the pill itself is `w-fit shrink-0`: on a narrow mobile
 * screen a flex sibling (e.g. ProductPurchase's price readout, which can
 * get long for 3-digit quantities) must never be able to squeeze the
 * quantity digits down to invisible — that's what happened before this
 * fix. All edits funnel through a single `onChange` so callers control the
 * state (ProductPurchase's `quantity`, CartSidebar's `updateQuantity`).
 */
export function QuantityStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) {
  const clamp = (n: number) => Math.min(999, Math.max(1, Math.round(n)));

  return (
    <div className="flex h-11 w-fit shrink-0 items-center divide-x divide-border-strong overflow-hidden rounded-full border border-border-strong bg-kraft shadow-sm">
      <StepButton label="−10" onClick={() => onChange(clamp(value - 10))} aria="Decrease quantity by 10" />
      <StepButton label="−5" onClick={() => onChange(clamp(value - 5))} aria="Decrease quantity by 5" />
      <StepButton label="−1" onClick={() => onChange(clamp(value - 1))} aria="Decrease quantity" />
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "");
          const parsed = digits === "" ? NaN : Math.floor(Number(digits));
          onChange(Number.isFinite(parsed) ? clamp(parsed) : 1);
        }}
        aria-label="Quantity"
        className="h-full w-14 shrink-0 border-r border-border-strong bg-alt text-center font-mono text-[15px] font-semibold tabular-nums outline-none"
      />
      <StepButton label="+1" onClick={() => onChange(clamp(value + 1))} aria="Increase quantity" />
      <StepButton label="+5" onClick={() => onChange(clamp(value + 5))} aria="Increase quantity by 5" />
      <StepButton label="+10" onClick={() => onChange(clamp(value + 10))} aria="Increase quantity by 10" />
    </div>
  );
}

function StepButton({
  label,
  onClick,
  aria,
}: {
  label: string;
  onClick: () => void;
  aria: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={aria}
      className="flex h-full shrink-0 cursor-pointer items-center justify-center px-2 font-mono text-[12px] tracking-[0.02em] transition-colors hover:bg-alt active:scale-95"
    >
      {label}
    </button>
  );
}
