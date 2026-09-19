#!/usr/bin/env bash
#
# Smoke-tests the public bot API (read endpoints, validation, CORS, honeypot,
# MCP handshake, robots) and probes the rate limiter.
#
# Usage:
#   ./scripts/verify-public-api.sh                       # http://localhost:3000
#   ./scripts/verify-public-api.sh https://www.epicroastery.coffee
#   ./scripts/verify-public-api.sh https://staging.example.com
#
# Safe: uses no real customer data. The honeypot probe persists nothing; the
# rate-limit probe uses order-code lookups (reads), never writes.

set -uo pipefail

BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
API="$BASE/api/public/v1"

pass=0
fail=0

check() { # name expected actual
  if [ "$2" = "$3" ]; then
    printf 'PASS  %s\n' "$1"
    pass=$((pass + 1))
  else
    printf 'FAIL  %s (expected %s, got %s)\n' "$1" "$2" "$3"
    fail=$((fail + 1))
  fi
}

# Like check(), but accepts any of several codes (e.g. 400 normally, 429 when
# the runner's IP has already exhausted its write budget from prior testing).
check_in() { # name "400|429" actual
  if printf '%s\n' "$2" | tr '|' '\n' | grep -qx "$3"; then
    printf 'PASS  %s\n' "$1"
    pass=$((pass + 1))
  else
    printf 'FAIL  %s (expected %s, got %s)\n' "$1" "$2" "$3"
    fail=$((fail + 1))
  fi
}

code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

echo "Verifying $BASE"
echo

check "index 200"               200 "$(code "$API")"
check "openapi.json 200"        200 "$(code "$API/openapi.json")"
check "coffee 200"              200 "$(code "$API/coffee?limit=1")"
check "coffee detail 404"       404 "$(code "$API/coffee/definitely-not-a-real-slug")"
check "search 200"              200 "$(code "$API/search?q=robusta&limit=1")"
check "search missing q -> 400" 400 "$(code "$API/search")"
check "store 200"               200 "$(code "$API/store")"
check "services 200"            200 "$(code "$API/services")"
check "menu 200"                200 "$(code "$API/menu")"
check "faqs 200"                200 "$(code "$API/faqs")"
check "news 200"                200 "$(code "$API/news?limit=1")"
check "news detail 404"         404 "$(code "$API/news/definitely-not-a-real-slug")"
check "samples/options 200"     200 "$(code "$API/samples/options")"
check "quotes/options 200"      200 "$(code "$API/quotes/options")"
check "orders bad code -> 400"  400 "$(code "$API/orders/NOPE")"
check_in "sample invalid -> 400/429" "400|429" "$(code -X POST "$API/sample-requests" -H 'content-type: application/json' -d '{}')"
check_in "newsletter invalid -> 400/429" "400|429" "$(code -X POST "$API/newsletter-subscriptions" -H 'content-type: application/json' -d '{"email":"nope"}')"
check "CORS preflight -> 204"   204 "$(code -X OPTIONS "$API/coffee")"
check "honeypot -> 201 (no-op)" 201 "$(code -X POST "$API/sample-requests" -H 'content-type: application/json' -d '{"name":"probe","phone":"0900000000","province":"a","ward":"b","street":"c","_hp":"bot"}')"
check "MCP initialize 200"      200 "$(code -X POST "$BASE/api/mcp" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}')"
check "MCP tools/list 200"      200 "$(code -X POST "$BASE/api/mcp" -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')"

if curl -s "$BASE/robots.txt" | grep -q 'Allow: /api/public/'; then
  printf 'PASS  robots allows /api/public/\n'; pass=$((pass + 1))
else
  printf 'FAIL  robots does NOT allow /api/public/\n'; fail=$((fail + 1))
fi

echo
echo "Rate-limit probe via the site (order lookups; no data created)..."
last=""
saw_429=0
for _ in $(seq 1 16); do
  last="$(code "$API/orders/EPIC-PROBE0001")"
  [ "$last" = "429" ] && saw_429=1
done
if [ "$saw_429" = "1" ]; then
  echo "PASS  guard is active (saw HTTP 429 within 16 order lookups)"
else
  echo "NOTE  no 429 via the site (last: $last). This can mean the guard is not"
  echo "      configured on both sides, OR the machine running this script has a"
  echo "      rotating egress IP so each request is a different rate-limit key."
  echo "      The direct WordPress check below is the authoritative test."
fi

# Deterministic check: hit the WordPress guard directly with a FIXED IP using
# the shared secret from .env. This is independent of the runner's egress IP.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WC_URL="$(grep -E '^WC_URL=' "$ROOT/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')"
SECRET="$(grep -E '^EPIC_AGENT_SHARED_SECRET=' "$ROOT/.env" 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"')"
echo
if [ -n "$WC_URL" ] && [ -n "$SECRET" ]; then
  echo "Direct WordPress guard check (fixed test IP)..."
  flipped=0
  for _ in $(seq 1 12); do
    body="$(curl -s -X POST "$WC_URL/wp-json/epic-agent/v1/guard" \
      -H 'Content-Type: application/json' -H "X-Epic-Secret: $SECRET" \
      -d '{"route":"GET /orders/{code}","clientIp":"203.0.113.250","userAgent":"verify-public-api.sh"}')"
    echo "$body" | grep -q '"allow":false' && flipped=1
  done
  if [ "$flipped" = "1" ]; then
    printf 'PASS  WordPress guard denies after the limit (secret + module OK)\n'
    pass=$((pass + 1))
  else
    printf 'FAIL  WordPress guard never denied — check the secret/module\n'
    fail=$((fail + 1))
  fi
else
  echo "NOTE  no WC_URL / EPIC_AGENT_SHARED_SECRET in .env — skipping direct guard check."
fi

echo
echo "MCP tools exposed:"
curl -s -X POST "$BASE/api/mcp" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/list"}' \
  | grep -o '"name":"[a-z_]*"' | sed 's/"name":/  - /;s/"//g'

echo
echo "----------------------------------------"
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
