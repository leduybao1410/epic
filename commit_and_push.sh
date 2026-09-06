#!/bin/bash
# Commits and pushes the "Roasting" selector feature.
# Run this from Terminal on your Mac:
#   cd /Volumes/data/Work/EPIC/website
#   chmod +x commit_and_push.sh
#   ./commit_and_push.sh

set -e
cd "$(dirname "$0")"

# Clear a stale .git/index.lock if one is left over (safe as long as no
# other git process is currently running against this repo).
if [ -f .git/index.lock ]; then
  echo "Removing stale .git/index.lock..."
  rm -f .git/index.lock
fi

git add \
  "src/app/[lang]/checkout/page.tsx" \
  "src/app/[lang]/checkout/success/page.tsx" \
  src/app/api/checkout/route.ts \
  src/app/api/sepay/checkout/route.ts \
  src/components/CartContext.tsx \
  src/components/CartSidebar.tsx \
  src/components/ProductPurchase.tsx \
  src/components/QuickViewModal.tsx \
  src/components/ReorderButton.tsx \
  src/lib/analytics.ts \
  src/lib/cart.ts \
  src/lib/data.ts \
  src/lib/orderReceipt.ts \
  src/lib/reorder.ts \
  src/locales/en.json \
  src/locales/vi.json

git commit -m "$(cat <<'EOF'
feat: add roasting profile selector alongside grind

Lets shoppers pick a roast profile (Phin / Cold Brew / Pour Over /
Espresso) in addition to grind, mirrored across the product page, quick
view modal, cart sidebar, checkout, and order confirmation. Threaded
through cart-line identity and sent to WooCommerce as order meta
("Kieu rang") so staff know which profile to pull for the order.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01BtMXKG7ucrE1sB6PJ2WCqM
EOF
)"

git push origin HEAD

echo "Done — committed and pushed."
