#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

git add src/components/QuickViewModal.tsx

git commit -m "$(cat <<'EOF'
Fix quick view modal image stretching to non-square

The image container had aspect-square, but the sm:flex-row layout's
default stretch alignment forced its height to match the taller text
column, breaking the 1:1 ratio on desktop. Add self-start so the image
div sizes itself instead of stretching.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_016UQU6nBZVYXyKmy26bUrVA
EOF
)"

git push
