#!/usr/bin/env bash
#
# Generates (or rotates) the EPIC_AGENT_SHARED_SECRET shared between the
# website's public bot API and the epic-agent-api WordPress module, writes it
# to .env (gitignored), and prints exactly where to paste it.
#
# Usage:
#   ./scripts/setup-agent-api.sh            # create if missing
#   ./scripts/setup-agent-api.sh --rotate   # replace an existing value
#
# The guard fails OPEN: until the same secret is set on BOTH the website env
# and WooCommerce -> Agent API, the public API works but is NOT rate-limited.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT/.env"
KEY="EPIC_AGENT_SHARED_SECRET"

ROTATE=0
for arg in "$@"; do
  case "$arg" in
    --rotate) ROTATE=1 ;;
    -h|--help) echo "usage: $0 [--rotate]"; exit 0 ;;
    *) echo "unknown argument: $arg" >&2; exit 2 ;;
  esac
done

if [ ! -f "$ENV_FILE" ]; then
  echo "No .env found — creating it from .env.example."
  cp "$ROOT/.env.example" "$ENV_FILE"
fi

if grep -q "^${KEY}=" "$ENV_FILE" && [ "$ROTATE" -ne 1 ]; then
  echo "A ${KEY} already exists in .env. Re-run with --rotate to replace it."
  exit 0
fi

SECRET="$(openssl rand -hex 32)"

if grep -q "^${KEY}=" "$ENV_FILE"; then
  tmp="$(mktemp)"
  sed "s|^${KEY}=.*|${KEY}=${SECRET}|" "$ENV_FILE" > "$tmp"
  mv "$tmp" "$ENV_FILE"
  ACTION="rotated"
else
  printf '\n%s=%s\n' "$KEY" "$SECRET" >> "$ENV_FILE"
  ACTION="generated"
fi

cat <<EOF

${ACTION} ${KEY} and wrote it to:
  ${ENV_FILE}

NEXT STEPS — paste the same value in BOTH places, then restart:

1) WordPress
   wp-admin -> WooCommerce -> Agent API -> Shared secret
   value: ${SECRET}

2) Website host (Vercel)
   Settings -> Environment Variables -> add/replace:
   EPIC_AGENT_SHARED_SECRET=${SECRET}
   ...or via CLI:
   printf '%s' '${SECRET}' | vercel env add EPIC_AGENT_SHARED_SECRET production
   Then redeploy.

Treat this value as a secret. Re-run with --rotate to change it.
EOF
