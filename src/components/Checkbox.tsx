import type { ComponentProps, ReactNode } from "react";

type CheckboxProps = Omit<ComponentProps<"input">, "type" | "children"> & {
  children: ReactNode;
};

/** A labeled native checkbox with a larger, keyboard-accessible visual control. */
export function Checkbox({ children, className, ...inputProps }: CheckboxProps) {
  return (
    <label className={`flex min-h-11 cursor-pointer items-center gap-3 ${className ?? ""}`}>
      <input {...inputProps} type="checkbox" className="peer sr-only" />
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-transparent text-transparent peer-checked:bg-ink peer-checked:text-kraft peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange forced-colors:peer-checked:text-[CanvasText]"
      >
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12 4 4L19 6" />
        </svg>
      </span>
      <span className="text-[14px] leading-relaxed text-ink">{children}</span>
    </label>
  );
}
