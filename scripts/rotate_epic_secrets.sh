#!/usr/bin/env bash
#
# Rotate the EPIC shared secrets (and the identity-signing secret) that gate
# every epic-*/v1 REST endpoint. Run during a maintenance window: the website
# env and the matching WordPress options MUST be updated together or the
# account/wholesale/coupon/etc. APIs will return 403 until they match.
#
# Usage:
#   ./rotate_epic_secrets.sh            # dry run: print new values + WP commands
#   ./rotate_epic_secrets.sh --apply    # rewrite Product/website/.env in place
#
# After applying, update the WordPress side using the printed wp-cli commands
# (or paste each value into the plugin's settings screen).

set -euo pipefail

ENV_FILE="${ENV_FILE:-$(cd "$(dirname "$0")/.." && pwd)/.env}"
APPLY=0
[[ "${1:-}" == "--apply" ]] && APPLY=1

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: env file not found: $ENV_FILE" >&2
  exit 1
fi

# EPIC key -> WordPress option name.
declare -a KEYS=(
  "EPIC_ACCOUNT_SHARED_SECRET:epic_account_linking_shared_secret"
  "EPIC_WHOLESALE_SHARED_SECRET:epic_wholesale_shared_secret"
  "EPIC_WHOLESALE_ORDERS_SHARED_SECRET:epic_wholesale_orders_shared_secret"
  "EPIC_COUPON_SHARED_SECRET:epic_coupon_shared_secret"
  "EPIC_NEWSLETTER_SHARED_SECRET:epic_newsletter_shared_secret"
  "EPIC_AGENT_SHARED_SECRET:epic_agent_shared_secret"
  "EPIC_ORDER_CODES_SHARED_SECRET:epic_order_codes_shared_secret"
  "EPIC_REVIEWS_SHARED_SECRET:epic_product_reviews_shared_secret"
  "EPIC_PAYMENT_SHARED_SECRET:epic_payment_shared_secret"
  "EPIC_SAMPLE_SHARED_SECRET:epic_sample_shared_secret"
  "EPIC_IDENTITY_SECRET:epic_identity_secret"
)

echo "# New EPIC secrets ($(date -u +%FT%TZ))"
echo "# env file: $ENV_FILE"
echo

for entry in "${KEYS[@]}"; do
  key="${entry%%:*}"
  option="${entry##*:}"
  value="$(openssl rand -hex 32)"
  echo "$key=$value"
  echo "  wp option update $option '$value'"
  echo
  if [[ "$APPLY" == "1" ]]; then
    if grep -q "^${key}=" "$ENV_FILE"; then
      # Use a temp file so a failure never truncates the env.
      awk -v k="$key" -v v="$value" 'BEGIN{FS=OFS="="} $1==k{sub(/=.*/,"="v)} {print}' "$ENV_FILE" > "$ENV_FILE.tmp"
      mv "$ENV_FILE.tmp" "$ENV_FILE"
    else
      printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
    fi
  fi
done

if [[ "$APPLY" == "1" ]]; then
  chmod 600 "$ENV_FILE"
  echo "# Applied. $ENV_FILE updated (mode 600). Update the WordPress options with the commands above."
else
  echo "# Dry run only. Re-run with --apply to write $ENV_FILE."
fi
echo
echo "# Rotate these at the provider (manual, not auto-generated):"
echo "#   SESSION_SECRET, GOOGLE_CLIENT_SECRET, SEPAY_SECRET_KEY, SEPAY_TEST_MODE_API_KEY,"
echo "#   SEPAY_WEBHOOK_API_KEY, VTP_TOKEN, TURNSTILE_SECRET_KEY,"
echo "#   WC_CONSUMER_KEY, WC_CONSUMER_SECRET, WP_PASSWORD, WEB_ADMIN_PASSWORD"
