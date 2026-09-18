#!/bin/bash
# Commits and pushes the blog author profile feature.
# Run this from Terminal on your Mac:
#   cd /Volumes/data/Work/EPIC/website
#   chmod +x commit_push_author_profile.sh
#   ./commit_push_author_profile.sh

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
  src/lib/author.ts \
  src/lib/news.ts \
  src/lib/news-shared.ts \
  src/locales/en.json \
  src/locales/vi.json \
  public/assets/author-avatar.png

git commit -m "$(cat <<'EOF2'
feat: add author byline + bio card to blog posts

Adds a brand-persona author identity ("Epic Coffee Roaster") to every
/news post: a compact byline under the title and a fuller "About the
author" card at the end of the article, both pulling from a single
config (src/lib/author.ts) so the name/avatar never drift between the
two.

Also tightens the Article JSON-LD to match Google's structured-data
guidance: `author` now carries the same image + sameAs (real Instagram
profile) as the visible card instead of a bare name/URL, and
`dateModified` now reflects WordPress's real last-edited timestamp
instead of always mirroring `datePublished`.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01PwLEGZCs48UvNXkqNsxEkc
EOF2
)"

git push origin HEAD

echo "Done — committed and pushed."
