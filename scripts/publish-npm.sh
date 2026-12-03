#!/usr/bin/env bash
# Publish the npm packages in npm-dist/ (built by scripts/build-npm.mjs) from this computer.
# Platform packages go first, `notvid` last. Versions already on npm are skipped,
# so you can run it again after a failure.
#
# npm asks you to confirm each publish in the browser (two-factor authentication):
# press Enter when it says so, then approve in the browser within a few minutes.
set -euo pipefail
cd "$(dirname "$0")/.."

for dir in ./npm-dist/notvid-*/ ./npm-dist/notvid/; do
  name=$(node -p "require('$dir/package.json').name")
  version=$(node -p "require('$dir/package.json').version")
  if npm view "$name@$version" version > /dev/null 2>&1; then
    echo "✓ $name@$version is already on npm"
    continue
  fi
  echo "→ publishing $name@$version"
  # npm must talk to the terminal directly (no pipe), or it can't ask you to sign in.
  if ! npm publish "$dir" --access public; then
    # Just published, and npm is still processing it ("staged"): that counts as done.
    # npm writes each run's errors to a debug log; the newest one is this run's.
    npm_log=$(ls -t "$HOME"/.npm/_logs/*-debug-0.log 2> /dev/null | head -1)
    if [ -n "$npm_log" ] && grep -q "previously staged version" "$npm_log"; then
      echo "✓ $name@$version is published (npm is still processing it)"
      continue
    fi
    exit 1
  fi
done

echo "Done: npx notvid@$version"
