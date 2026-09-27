"use client";

import { useState } from "react";
import Image from "next/image";

/**
 * Main product photo + thumbnail strip for the product detail page. Purely
 * a client-side selected-index switcher — all image URLs come from
 * WooCommerce (already resolved server-side), this component just decides
 * which one is large right now.
 */
export function ProductGallery({
  images,
  name,
  badge,
  outOfStockLabel,
  dimmed,
}: {
  images: string[];
  name: string;
  badge: string;
  outOfStockLabel: string | null;
  /** True when the product is out of stock — dims the photo, same as the shop grid. */
  dimmed: boolean;
}) {
  const [selected, setSelected] = useState(0);
  const activeSrc = images[selected] ?? null;

  return (
    <div>
      <div
        className="relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-black font-mono text-[13px] text-muted"
        style={{ opacity: dimmed ? 0.5 : 1 }}
      >
        {activeSrc ? (
          // Above-the-fold on the product page (often the LCP element).
          // Next 16 deprecated `priority`; `loading="eager"` +
          // `fetchPriority="high"` is the documented replacement and makes
          // React 19 emit the `<link rel="preload" as="image">` hint.
          <Image
            src={activeSrc}
            alt={name}
            fill
            loading="eager"
            fetchPriority="high"
            sizes="(max-width: 768px) 100vw, 35vw"
            className="object-contain"
          />
        ) : (
          <span>[ bag — {name} ]</span>
        )}
        <span className="absolute top-4 left-4 rounded-full border border-kraft/60 bg-kraft/90 px-[10px] py-1 text-[10px] tracking-[0.1em] text-ink uppercase backdrop-blur-sm">
          {badge}
        </span>
        {outOfStockLabel && (
          <span className="absolute top-4 right-4 rounded-full bg-ink px-[10px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">
            {outOfStockLabel}
          </span>
        )}
      </div>

      {images.length > 1 && (
        <div className="mt-4 grid grid-cols-4 gap-3">
          {images.map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => setSelected(i)}
              aria-label={`${name} — photo ${i + 1}`}
              aria-pressed={i === selected}
              className={`relative aspect-square cursor-pointer overflow-hidden rounded-lg border transition-colors ${
                i === selected ? "border-ink" : "border-border hover:border-border-strong"
              }`}
            >
              <Image src={src} alt="" fill sizes="25vw" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
