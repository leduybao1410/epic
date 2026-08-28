import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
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
    ],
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
        // Turnstile, SePay, and the GHN shipping gateway from the client,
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
