#!/usr/bin/env bash
# Builds what is checked out and pushes it to the branch Laravel Cloud deploys from. The push is the update.
# Usage: blood/cloud/release.sh [remote]
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
remote=${1:-origin}
export BLOOD_CC=clang-19 BLOOD_WASM_LD=wasm-ld-19

if [[ -n "$(git status --porcelain .)" ]]; then
  echo "Commit your changes first, so the release can name the commit it came from." >&2
  exit 1
fi

blood pkg fetch
blood test rules
blood build client --target wasm32-unknown-unknown --emit cdylib -o web/abyssal.wasm
# Laravel Cloud's machines are ARM. This needs Debian's gcc-aarch64-linux-gnu to link. Given clang by its
# short name, Blood calls the linker itself, without the ARM libraries' folder.
BLOOD_CC=$(readlink -f "$(command -v clang-19)") blood build server.main -o build/server-arm64 --target aarch64-unknown-linux-gnu

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r cloud/package.json cloud/package-lock.json cloud/start.mjs web "$work"
install -m 755 build/server-arm64 "$work/server"

# The branch holds only the built game, so Cloud has nothing to compile.
export GIT_INDEX_FILE="$work.index"
git --work-tree="$work" add -Af "$work"
tree=$(git write-tree)
rm "$GIT_INDEX_FILE"
last=$(git ls-remote "$remote" refs/heads/playtest | cut -f1)
if [[ -n "$last" ]]; then
  git fetch -q "$remote" "$last"
fi
commit=$(git commit-tree "$tree" ${last:+-p "$last"} -m "release: $(git log -1 --format='%h %s')")
git push "$remote" "$commit:refs/heads/playtest"
