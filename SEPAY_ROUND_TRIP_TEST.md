# SePay round-trip test — run with Claude Code

Goal: exercise the full path the sandbox Test-mode simulation didn't touch —
`/api/sepay/checkout` (pending order + QR) → `/api/sepay/test-payment`
(dev-only, simulates the SePay webhook in-process) → `/api/sepay/webhook`
(real order creation + GHN sandbox shipment + `pendingOrders` claim) →
`/api/sepay/status` (polling) — plus two of the Phase 1 failure-path checks
(duplicate webhook, amount mismatch) since they're nearly free once the happy
path works.

**Read this whole file before running anything.** Two real-world
consequences below are unavoidable given no WooCommerce staging site exists
yet: this creates a real order (or two) in the **production** WooCommerce
store (`admin.epicroastery.coffee`), which you'll want to delete/cancel
afterward (Step 8 has the cleanup command). GHN shipment creation hits the
**sandbox** gateway (`dev-online-gateway.ghn.vn`, per the current `.env`),
so there's no real shipping cost.

## Prerequisites

- `npm run dev` already running in `website/` (confirmed — the user has it
  up on `http://localhost:3000`).
- `jq` installed (`brew install jq` if `which jq` comes back empty).
- Run everything below from the `website/` directory so `.env` loads
  correctly.

## The script

Save this as `website/scripts/sepay-round-trip-test.sh`, `chmod +x` it, and
run `./scripts/sepay-round-trip-test.sh` (optionally pass a different base
URL as `$1`, e.g. if testing against a tunnel instead of localhost).

Don't just run it blind — it's written to print `[OK]`/`[FAIL]` per step and
`jq`-pretty-print each response, specifically so you (or Claude Code) can
read what actually happened at each stage, not just the final exit code. If
any step's actual response shape doesn't match what the script expects
(e.g. a field name changed since this was written), stop and diff it against
the source files referenced in each step's comment rather than pushing
through.

```bash
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."   # repo root (website/), so .env resolves
set -a
source .env
set +a

BASE_URL="${1:-http://localhost:3000}"
echo "=== SePay round-trip test against $BASE_URL ==="
echo "WC_URL=$WC_URL  GHN_API_BASE=$GHN_API_BASE"
echo

pass() { echo "  [OK] $1"; }
fail() { echo "  [FAIL] $1"; exit 1; }

# --- 0) Sanity: dev server up, test-payment route enabled (dev-only, 404s in prod) ---
# Source: src/app/api/sepay/test-payment/route.ts — 404 in production, else
# validates body and normally 400s on a bogus payload like this.
PRECHECK=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL/api/sepay/test-payment" \
  -H "Content-Type: application/json" -d '{}')
if [ "$PRECHECK" = "404" ]; then
  fail "test-payment route 404'd — is this NODE_ENV=production? Must run via 'next dev'."
elif [ "$PRECHECK" != "400" ]; then
  fail "unexpected status $PRECHECK from test-payment precheck (expected 400)"
fi
pass "dev server up, test-payment route live (dev mode confirmed)"

# --- 1) Pick a real in-stock product straight from live WooCommerce ---
# Source: src/lib/cart.ts resolveCartLines() — client only ever sends
# {slug, quantity}; price/weight/stock always come from WooCommerce.
PRODUCTS=$(curl -s "$WC_URL/wp-json/wc/v3/products?consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET&per_page=5&stock_status=instock")
PRODUCT_SLUG=$(echo "$PRODUCTS" | jq -r '.[0].slug')
PRODUCT_NAME=$(echo "$PRODUCTS" | jq -r '.[0].name')
[ "$PRODUCT_SLUG" != "null" ] && [ -n "$PRODUCT_SLUG" ] || fail "no in-stock product found in WooCommerce"
pass "using product: $PRODUCT_NAME ($PRODUCT_SLUG)"

# --- 2) Find a valid GHN sandbox address (Ho Chi Minh City, first district/ward) ---
# Source: src/lib/ghn.ts getProvinces/getDistricts/getWards, proxied via
# src/app/api/ghn/{provinces,districts,wards}/route.ts. These hit
# GHN_API_BASE (the sandbox host from .env) via the LOCAL dev server, whose
# machine IP GHN already trusts — that's why this must run locally, not from
# a cloud sandbox (GHN 401s untrusted IPs).
PROVINCES=$(curl -s "$BASE_URL/api/ghn/provinces")
PROVINCE_ID=$(echo "$PROVINCES" | jq -r '[.[] | select(.ProvinceName | test("Ho Chi Minh|Hồ Chí Minh"; "i"))][0].ProvinceID')
PROVINCE_NAME=$(echo "$PROVINCES" | jq -r --arg id "$PROVINCE_ID" '[.[] | select(.ProvinceID == ($id|tonumber))][0].ProvinceName')
[ "$PROVINCE_ID" != "null" ] || fail "could not find Ho Chi Minh City in GHN sandbox province list"

DISTRICTS=$(curl -s "$BASE_URL/api/ghn/districts?provinceId=$PROVINCE_ID")
DISTRICT_ID=$(echo "$DISTRICTS" | jq -r '.[0].DistrictID')
DISTRICT_NAME=$(echo "$DISTRICTS" | jq -r '.[0].DistrictName')
[ "$DISTRICT_ID" != "null" ] || fail "no districts returned for province $PROVINCE_ID"

WARDS=$(curl -s "$BASE_URL/api/ghn/wards?districtId=$DISTRICT_ID")
WARD_CODE=$(echo "$WARDS" | jq -r '.[0].WardCode')
WARD_NAME=$(echo "$WARDS" | jq -r '.[0].WardName')
[ "$WARD_CODE" != "null" ] || fail "no wards returned for district $DISTRICT_ID"

pass "address: $WARD_NAME, $DISTRICT_NAME, $PROVINCE_NAME"

# --- 3) Create the pending SePay order (this is /checkout/sepay's QR step) ---
# Source: src/app/api/sepay/checkout/route.ts — computes GHN fee, generates
# orderId, stashes payload in the epic-payment-store plugin. Does NOT touch
# WooCommerce yet.
CHECKOUT_BODY=$(jq -n \
  --arg slug "$PRODUCT_SLUG" \
  --argjson provinceId "$PROVINCE_ID" --arg provinceName "$PROVINCE_NAME" \
  --argjson districtId "$DISTRICT_ID" --arg districtName "$DISTRICT_NAME" \
  --arg wardCode "$WARD_CODE" --arg wardName "$WARD_NAME" \
  '{
    customer: {name: "Test Buyer", phone: "0900000000", email: "test@example.com"},
    address: {
      provinceId: $provinceId, provinceName: $provinceName,
      districtId: $districtId, districtName: $districtName,
      wardCode: $wardCode, wardName: $wardName,
      streetAddress: "123 Test Street"
    },
    items: [{slug: $slug, quantity: 1}]
  }')

CHECKOUT_RES=$(curl -s -X POST "$BASE_URL/api/sepay/checkout" -H "Content-Type: application/json" -d "$CHECKOUT_BODY")
echo "$CHECKOUT_RES" | jq .
ORDER_ID=$(echo "$CHECKOUT_RES" | jq -r '.orderId')
TOTAL=$(echo "$CHECKOUT_RES" | jq -r '.total')
[ "$ORDER_ID" != "null" ] || fail "checkout did not return an orderId — see response above"
pass "pending order created: $ORDER_ID (total ₫$TOTAL)"

# --- 4) Trigger the dev-only test-payment (simulates the SePay webhook in-process) ---
# Source: src/app/api/sepay/test-payment/route.ts calls
# src/app/api/sepay/webhook/route.ts's POST handler directly — this is the
# ONLY place a WooCommerce order + GHN shipment get created.
TEST_PAY_RES=$(curl -s -X POST "$BASE_URL/api/sepay/test-payment" \
  -H "Content-Type: application/json" \
  -d "{\"orderId\": \"$ORDER_ID\", \"amount\": $TOTAL}")
echo "$TEST_PAY_RES" | jq .
[ "$(echo "$TEST_PAY_RES" | jq -r '.ok')" = "true" ] || fail "test-payment did not report ok:true"
pass "webhook processed successfully"

# --- 5) Poll status until paid (mirrors what /checkout/sepay's frontend does) ---
# Source: src/app/api/sepay/status/route.ts
STATUS="pending"
for i in $(seq 1 10); do
  STATUS_RES=$(curl -s "$BASE_URL/api/sepay/status?orderId=$ORDER_ID")
  STATUS=$(echo "$STATUS_RES" | jq -r '.status')
  [ "$STATUS" = "paid" ] && break
  sleep 1
done
echo "$STATUS_RES" | jq .
[ "$STATUS" = "paid" ] || fail "status never reached 'paid' (got '$STATUS') — check dev server logs for the actual error"
ORDER_NUMBER=$(echo "$STATUS_RES" | jq -r '.orderNumber')
TRACKING=$(echo "$STATUS_RES" | jq -r '.trackingCode')
WARNING=$(echo "$STATUS_RES" | jq -r '.warning // empty')
pass "paid — WooCommerce order #$ORDER_NUMBER, GHN tracking ${TRACKING:-<none>}"
[ -n "$WARNING" ] && echo "  [NOTE] warning present: $WARNING (this means GHN shipment creation failed but the order was still created — check the order's notes in wp-admin)"

# --- 6) Verify the real order in WooCommerce directly (don't just trust step 5) ---
RECENT_ORDERS=$(curl -s "$WC_URL/wp-json/wc/v3/orders?consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET&per_page=20&orderby=date&order=desc")
WC_ORDER=$(echo "$RECENT_ORDERS" | jq --arg oid "$ORDER_ID" '[.[] | select(any(.meta_data[]?; .key == "_sepay_order_id" and .value == $oid))][0]')
[ "$(echo "$WC_ORDER" | jq -r '.id // empty')" != "" ] || fail "could not find a WooCommerce order tagged with _sepay_order_id=$ORDER_ID"
echo "$WC_ORDER" | jq '{id, number, status, date_paid, payment_method, payment_method_title, total, meta_data: [.meta_data[] | select(.key | startswith("_sepay") or startswith("_ghn"))]}'
WC_ORDER_ID=$(echo "$WC_ORDER" | jq -r '.id')
WC_STATUS=$(echo "$WC_ORDER" | jq -r '.status')
DATE_PAID=$(echo "$WC_ORDER" | jq -r '.date_paid')
[ "$DATE_PAID" != "null" ] || fail "order exists but date_paid is null — set_paid may not have worked"
pass "confirmed in WooCommerce: order #$WC_ORDER_ID, status '$WC_STATUS', date_paid set"

# --- 7) Idempotency: replay the SAME webhook, confirm it's a silent no-op ---
# Source: src/lib/pendingOrders.ts claimPendingOrder() — atomic claim means a
# second delivery for the same orderId finds nothing and no 2nd order is made.
echo
echo "--- Duplicate webhook delivery test ---"
DUPLICATE_RES=$(curl -s -X POST "$BASE_URL/api/sepay/test-payment" \
  -H "Content-Type: application/json" \
  -d "{\"orderId\": \"$ORDER_ID\", \"amount\": $TOTAL}")
echo "$DUPLICATE_RES" | jq .
RECENT_ORDERS_2=$(curl -s "$WC_URL/wp-json/wc/v3/orders?consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET&per_page=20&orderby=date&order=desc")
MATCH_COUNT=$(echo "$RECENT_ORDERS_2" | jq --arg oid "$ORDER_ID" '[.[] | select(any(.meta_data[]?; .key == "_sepay_order_id" and .value == $oid))] | length')
[ "$MATCH_COUNT" = "1" ] && pass "duplicate webhook delivery created NO second order (still 1 order for $ORDER_ID)" \
  || fail "expected exactly 1 order for $ORDER_ID after replay, found $MATCH_COUNT"

# --- 8) Amount mismatch: fresh pending order, wrong transferred amount ---
# Source: src/app/api/sepay/webhook/route.ts — expects a non-success response
# and putCompletedOrder(status:"failed"), and crucially NO WooCommerce order.
echo
echo "--- Amount mismatch test ---"
CHECKOUT_RES2=$(curl -s -X POST "$BASE_URL/api/sepay/checkout" -H "Content-Type: application/json" -d "$CHECKOUT_BODY")
ORDER_ID2=$(echo "$CHECKOUT_RES2" | jq -r '.orderId')
TOTAL2=$(echo "$CHECKOUT_RES2" | jq -r '.total')
[ "$ORDER_ID2" != "null" ] || fail "second checkout (for mismatch test) did not return an orderId"
WRONG_AMOUNT=$((TOTAL2 + 50000))

MISMATCH_HTTP=$(curl -s -o /tmp/sepay_mismatch_res.json -w "%{http_code}" -X POST "$BASE_URL/api/sepay/test-payment" \
  -H "Content-Type: application/json" \
  -d "{\"orderId\": \"$ORDER_ID2\", \"amount\": $WRONG_AMOUNT}")
echo "HTTP $MISMATCH_HTTP:"; jq . /tmp/sepay_mismatch_res.json
[ "$MISMATCH_HTTP" = "502" ] || echo "  [NOTE] expected HTTP 502 from test-payment on mismatch, got $MISMATCH_HTTP — check the error message above"

STATUS2=$(curl -s "$BASE_URL/api/sepay/status?orderId=$ORDER_ID2" | jq -r '.status')
[ "$STATUS2" = "failed" ] || fail "expected status='failed' for the mismatched order, got '$STATUS2'"
RECENT_ORDERS_3=$(curl -s "$WC_URL/wp-json/wc/v3/orders?consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET&per_page=20&orderby=date&order=desc")
MATCH_COUNT_2=$(echo "$RECENT_ORDERS_3" | jq --arg oid "$ORDER_ID2" '[.[] | select(any(.meta_data[]?; .key == "_sepay_order_id" and .value == $oid))] | length')
[ "$MATCH_COUNT_2" = "0" ] && pass "amount mismatch correctly rejected — no WooCommerce order created for $ORDER_ID2" \
  || fail "expected 0 orders for mismatched $ORDER_ID2, found $MATCH_COUNT_2"

echo
echo "=== SUMMARY ==="
echo "Real order created in production WooCommerce: #$WC_ORDER_ID (order number $ORDER_NUMBER)."
echo "GHN tracking (sandbox, no real cost): ${TRACKING:-<none>}"
echo
echo "Cleanup — delete the test order from production WooCommerce when you're satisfied:"
echo "  curl -X DELETE \"\$WC_URL/wp-json/wc/v3/orders/$WC_ORDER_ID?force=true&consumer_key=\$WC_CONSUMER_KEY&consumer_secret=\$WC_CONSUMER_SECRET\""
echo "(the amount-mismatch test made no order, so there's nothing to clean up for $ORDER_ID2)"
```

## After running it

1. Read the `[OK]`/`[FAIL]` lines top to bottom — if anything fails, the
   script stops there (`set -e`), so whatever printed last is where it broke.
2. Spot-check the order in wp-admin too, not just via the API:
   `$WC_URL/wp-admin/edit.php?post_type=shop_order` (or the newer
   Orders screen under WooCommerce) — confirm the line item, shipping
   address, and the `_ghn_order_code` / GHN tracking note look right.
3. Run the cleanup `curl -X DELETE ...` command the script prints, or delete
   the order manually in wp-admin.
4. If everything passes, update `website/SEPAY_NEXT_STEPS.md` — check off
   step 1 in Phase 1, and note that it also covered two of step 3's
   failure-path cases (duplicate webhook, amount mismatch). Step 3 still has
   two more worth doing separately: expired pending order (needs the ~15 min
   TTL, or temporarily shortening `PENDING_ORDER_TTL_SECONDS` in
   `src/lib/pendingOrders.ts`), and GHN shipment failure after successful
   payment (e.g. temporarily pass a bad `toWardCode` to trigger `GhnApiError`
   and confirm the order still gets created with the "needs manual shipping"
   warning instead of being lost).
</content>
