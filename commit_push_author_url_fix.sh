#!/bin/bash
# Commits and pushes the author.url / byline-link fix.
# Run this from Terminal on your Mac:
#   cd /Volumes/data/Work/EPIC/website
#   chmod +x commit_push_author_url_fix.sh
#   ./commit_push_author_url_fix.sh

set -e
cd "$(dirname "$0")"

# Clear a stale .git/index.lock if one is left over (safe as long as no
# other git process is currently running against this repo).
if [ -f .git/index.lock ]; then
  echo "Removing stale .git/index.lock..."
  rm -f .git/index.lock
fi

git add \
  "src/app/[lang]/news/[slug]/page.tsx" \
  src/components/AuthorByline.tsx \
  src/lib/author.ts

git commit -m "$(cat <<'EOF2'
fix: point author.url and byline links at /roastery, not the homepage

Google's Article structured-data guidance wants author.url to be "a
link to a page that uniquely identifies the author" — it was pointing
at the bare homepage, identical to publisher.url, so it told Google
nothing about who actually wrote the post. /roastery already carries
the real "since 2014, single-origin sourcing" story that is this
author's background, so both the JSON-LD author.url and the visible
byline name (compact + full bio card) now link there instead.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01PwLEGZCs48UvNXkqNsxEkc
EOF2
)"

git push origin HEAD

echo "Done — committed and pushed."
