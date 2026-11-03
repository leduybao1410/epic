#!/usr/bin/env bash
# Convert the 10 coffee products (currently simple) into variable products with
# three pack sizes (250g / 500g / 1kg), priced from the master price list, and
# store the 1kg wholesale tier rates (>=5kg, >=10kg per-kg VND) as product meta
# so the frontend cart resolver can read them (no deploy to edit).
#
# Runs against LIVE WooCommerce (admin.epicroastery.coffee). Default is a
# dry-run that only prints what it would do; pass `--apply` to make changes.
#
# Usage:
#   scripts/convert-pack-sizes.sh          # dry-run
#   scripts/convert-pack-sizes.sh --apply  # real changes
set -euo pipefail
cd "$(dirname "$0")/.."   # repo root (Product/website/), so .env resolves
set -a
source .env
set +a

APPLY="${1:-}"   # "" (dry-run) or "--apply"

pass() { echo "  [OK] $1"; }
info() { echo "  [..] $1"; }
fail() { echo "  [FAIL] $1"; exit 1; }
do_request() {
  local method="$1" url="$2" body="${3:-}"
  local out code
  if [ "$APPLY" = "--apply" ]; then
    if [ -n "${body:-}" ]; then
      out=$(curl -s -u "$WC_CONSUMER_KEY:$WC_CONSUMER_SECRET" -X "$method" \
        "$WC_URL/$url" -H "Content-Type: application/json" -d "$body")
    else
      out=$(curl -s -u "$WC_CONSUMER_KEY:$WC_CONSUMER_SECRET" -X "$method" "$WC_URL/$url")
    fi
    code=$(echo "$out" | jq -r 'if type=="object" and .code then .code else "" end')
    if [ -n "$code" ] && [ "$code" != "" ]; then
      echo "$out" | jq . >&2
      fail "$method $url -> WooCommerce error '$code'"
    fi
    echo "$out"
  else
    echo '{}'
  fi
}

# --- master price list (from the price-list image; row = _epic_source_row) ---
# id | 250g | 1kg | wholesale-per-kg >=5kg | wholesale-per-kg >=10kg
PRICES="
13 96000   350000 320000 280000
14 128000  480000 450000 410000
15 120000  460000 430000 400000
16 157600  595000 565000 535000
17 160000  610000 580000 550000
18 200000  750000 720000 690000
19 124000  470000 440000 410000
20 148000  560000 530000 500000
21 152000  580000 550000 520000
22 159200  600000 570000 540000
"
ATTR_NAME="Trọng lượng"
SIZES=(250g 500g 1kg)

echo "=== Convert 10 coffee products to variable (pack sizes) ==="
echo "WC_URL=$WC_URL  MODE=${APPLY:-dry-run}"
echo

echo "$PRICES" | grep -E '^[0-9]+' | while read -r row; do
  id=$(echo "$row" | awk '{print $1}')
  p250=$(echo "$row" | awk '{print $2}')
  p1kg=$(echo "$row" | awk '{print $3}')
  wh5=$(echo "$row" | awk '{print $4}')
  wh10=$(echo "$row" | awk '{print $5}')
  p500=$((p250 * 2))

  echo "--- product $id ---"
  echo "  250g=$p250 500g=$p500 1kg=$p1kg  wholesale5=$wh5/kg wholesale10=$wh10/kg"

  # 0) Fetch current product (preserve existing attributes/categories/tags/meta).
  product=$(curl -s -u "$WC_CONSUMER_KEY:$WC_CONSUMER_SECRET" \
    "$WC_URL/wp-json/wc/v3/products/$id?consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET")
  name=$(echo "$product" | jq -r '.name')
  sku=$(echo "$product" | jq -r '.sku')
  [ "$id" != "null" ] && [ -n "$name" ] || fail "could not fetch product $id"
  echo "  $name (sku=$sku, type=$(echo "$product" | jq -r '.type'))"

  # 1) Update parent: type=variable + add the "Trọng lượng" variation attribute,
  #    while keeping existing attributes/categories/tags and wholesale meta.
  attrs_json=$(echo "$product" | jq --arg n "$ATTR_NAME" \
    '[.attributes[] | {id, name, slug, visible, variation: (.variation // false), options}] 
     + [{name: $n, position: 99, visible: true, variation: true, options: ["250g","500g","1kg"]}]')
  cat_json=$(echo "$product" | jq '[.categories[] | {id}]')
  tag_json=$(echo "$product" | jq '[.tags[] | {id}]')
  cur_meta=$(echo "$product" | jq '[.meta_data[] | select(.key | startswith("_epic_")) | {key, value}]')
  meta_json=$(echo "$cur_meta" | jq --argjson t5 "$wh5" --argjson t10 "$wh10" \
    '. + [{key: "_epic_wholesale_5kg", value: ($t5|tostring)}, {key: "_epic_wholesale_10kg", value: ($t10|tostring)}]')

  body=$(jq -n --argjson attrs "$attrs_json" --argjson cats "$cat_json" --argjson tags "$tag_json" --argjson meta "$meta_json" \
    '{type: "variable", attributes: $attrs, categories: $cats, tags: $tags, meta_data: $meta}')
  updated=$(do_request "PUT" "wp-json/wc/v3/products/$id" "$body")
  if [ "$APPLY" = "--apply" ]; then
    ntype=$(echo "$updated" | jq -r '.type')
    [ "$ntype" = "variable" ] || fail "product $id did not become variable (type=$ntype)"
    pass "parent -> variable + \"$ATTR_NAME\" attribute (prices: 250g=$p250 500g=$p500 1kg=$p1kg; wholesale5=$wh5 wholesale10=$wh10)"
  else
    info "would PUT parent type=variable with \"$ATTR_NAME\" attribute"
  fi

  # 2) Remove any existing variations (clean slate for a fresh set).
  existing=$(curl -s -u "$WC_CONSUMER_KEY:$WC_CONSUMER_SECRET" \
    "$WC_URL/wp-json/wc/v3/products/$id/variations?per_page=100&consumer_key=$WC_CONSUMER_KEY&consumer_secret=$WC_CONSUMER_SECRET")
  n_existing=$(echo "$existing" | jq 'length')
  if [ "$n_existing" != "0" ]; then
    echo "$existing" | jq -r '.[].id' | while read -r vid; do
      do_request "DELETE" "wp-json/wc/v3/products/$id/variations/$vid?force=true" >/dev/null
    done
    pass "removed $n_existing existing variation(s)"
  fi

  # 3) Create the 3 variations: 250g, 500g (=2x250g), 1kg.
  #    Prices: 250g=column, 500g=2x250g, 1kg=1kg column. Weights in kg.
  for size in 250g 500g 1kg; do
    case "$size" in
      250g) price="$p250"; weight="0.25" ;;
      500g) price="$p500"; weight="0.5" ;;
      1kg)  price="$p1kg"; weight="1" ;;
    esac
    vbody=$(jq -n --arg n "$ATTR_NAME" --arg o "$size" \
      --argjson p "$price" --arg w "$weight" --arg sku "${sku}-$size" \
      '{regular_price: ($p|tostring), price: ($p|tostring), weight: $w, sku: $sku, stock_status: "instock", attributes: [{name: $n, option: $o}]}')
    vres=$(do_request "POST" "wp-json/wc/v3/products/$id/variations" "$vbody")
    if [ "$APPLY" = "--apply" ]; then
      vid=$(echo "$vres" | jq -r '.id')
      vp=$(echo "$vres" | jq -r '.price')
      [ "$vid" != "null" ] || fail "variation $size for product $id not created"
      pass "variation size=$size price=$vp (id=$vid sku=${sku}-$size)"
    else
      info "would POST variation size=$size price=$price weight=$weight sku=${sku}-$size"
    fi
  done
done

echo
if [ "$APPLY" = "--apply" ]; then
  echo "=== DONE — all 10 products converted. ==="
else
  echo "=== DRY RUN — nothing written. Re-run with --apply to make these changes. ==="
fi
