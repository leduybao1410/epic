import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PostHog's ingest calls include paths that would otherwise get a trailing
  // slash redirect, which breaks the proxy.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // Same-origin proxy for PostHog ingest (see src/lib/analytics.ts). Ad
      // blockers that drop *.posthog.com still let these through, so campaign
      // impressions and purchases are not silently halved.
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/:lang/menu",
        destination: "/:lang/shop",
        permanent: true,
      },
    ];
  },
  images: {
    // WebP keeps the cold transform lighter than AVIF while still producing
    // substantially smaller product images than the original media files.
    formats: ["image/webp"],
    // WooCommerce product photos are served straight from the shop's own
    // WordPress media library — the host is fixed by WC_URL in production
    // (see .env), so it's safe to allowlist here even though the value
    // itself isn't read from the env var at config time.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "admin.epicroastery.coffee",
        pathname: "/wp-content/uploads/**",
      },
      {
        // Poster frame for the homepage's click-to-play YouTube facade — the
        // iframe itself only mounts on click (see HomeBrewVideo.tsx).
        protocol: "https",
        hostname: "i.ytimg.com",
        pathname: "/vi/**",
      },
    ],
    // A remote WooCommerce photo is optimized on demand — Vercel has to
    // fetch the (currently ~370KB, being trimmed separately via the
    // epic-image-optimize WP plugin) original and transform it the first
    // time any given width is requested, measured at 3-5s on a cold miss.
    // Next's default deviceSizes/imageSizes (8 entries each) mean nearby
    // viewport widths each mint their own cold variant instead of sharing
    // one; trimming to fewer, more spread-out breakpoints means far fewer
    // distinct transforms are ever needed, so the whole set reaches "warm"
    // (and stays there) for far more visitors, far sooner. Fixed-pixel
    // uses in this app top out at 200px (QuickViewModal) — the smallest
    // few imageSizes entries cover that; the largest few (384) were unused
    // here, so they're dropped along with the closely-spaced deviceSizes
    // entries (750 next to 640/828, 3840 next to 1920/2048).
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],
    // Keep each transformed variant cached far longer than the 60s
    // default — these photos don't change often, and WordPress gives a
    // re-uploaded photo a new filename anyway, so a long TTL doesn't risk
    // serving a stale image under its old URL.
    minimumCacheTTL: 60 * 60 * 24 * 7,
  },
  async headers() {
    return [
      {
        // Static brand/photography assets in /public/assets are versioned
        // by git deploys, never edited at runtime, so it's safe to tell
        // browsers and Vercel's edge to cache them for a year.
        source: "/assets/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        // Baseline hardening headers, site-wide. Deliberately NOT including
        // a Content-Security-Policy or Cross-Origin-Opener-Policy here: the
        // site talks to Google OAuth (popup-based sign-in), Cloudflare
        // Turnstile, SePay, and the ViettelPost shipping gateway from the client,
        // and a wrong CSP/COOP value can silently break a payment or login
        // flow rather than fail loudly — that needs its own careful,
        // staging-tested pass, not a blind addition here.
        source: "/:path*",
        headers: [
          // Vercel already sends a base HSTS header; this widens it to
          // subdomains, which is what PSI's "strong HSTS policy" audit
          // checks for.
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          // Clickjacking protection — this site is never meant to be
          // framed by another origin.
          { key: "X-Frame-Options", value: "DENY" },
          // Stops browsers from MIME-sniffing responses away from their
          // declared Content-Type.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Sends full referrer only same-origin; cross-origin gets origin
          // only. Safe default, doesn't affect GA/GTM's own client-side
          // tracking.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
