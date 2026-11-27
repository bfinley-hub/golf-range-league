#!/usr/bin/env bash
# Build and publish dist/ to the gh-pages branch (no Actions needed).
set -euo pipefail
npm test
npm run build
touch dist/.nojekyll
cd dist
rm -rf .git
git init -q -b gh-pages
git add -A
git -c user.name="bfinley-hub" -c user.email="bfinley-hub@users.noreply.github.com" commit -qm "Deploy $(date -u +%Y-%m-%dT%H:%MZ)"
git -c credential.helper= -c credential.helper="!$(command -v gh) auth git-credential" push -f https://github.com/bfinley-hub/golf-range-league.git gh-pages
rm -rf .git
