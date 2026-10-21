"use client";

import { ReliableImage } from "@/components/ReliableImage";

/**
 * Renders a CMS-hosted photo (WordPress post images resolved by
 * `src/lib/news.ts`) through `next/image` when the source is one we can
 * safely optimize — a local `/public` path or a photo on the shop's own
 * WordPress media host (already allowlisted in `next.config.ts`). Anything
 * else falls back to a plain `<img>` so an editor pasting an arbitrary
 * external URL into a post body can never hard-error the render.
 *
 * The plain `<img>` path is not just a safety valve for layout: React 19
 * auto-preloads *every* eager `<img>` it renders, so these CMS photos (which
 * sit well below the fold) must stay `loading="lazy"` — otherwise each one
 * competes with the page's real LCP element. See PAGESPEED_PLAN.md.
 */
const OPTIMIZED_HOSTS = new Set(["admin.epicroastery.coffee"]);

function isOptimizable(src: string): boolean {
  if (src.startsWith("/")) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

export function CmsImage({
  src,
  alt,
  sizes,
  className,
  loading = "lazy",
}: {
  src: string;
  alt: string;
  /** Required when `src` is optimizable and rendered with `fill`. */
  sizes: string;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  if (isOptimizable(src)) {
    return (
      <ReliableImage
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        loading={loading}
        className={className}
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- external, non-allowlisted CMS host: not safe to route through next/image
    <img src={src} alt={alt} loading={loading} decoding="async" className={className} />
  );
}
