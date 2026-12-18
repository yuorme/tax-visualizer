#!/usr/bin/env bash
# Run from the repository root with Node 26 and npm ci dependencies.
set -euo pipefail
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
for rev in 842e53eea4fc8937bccb61aa99083edf4d9c7922 HEAD; do
  git log -1 --format='%h %s' "$rev"
  dir="$scratch/$rev"
  mkdir "$dir"
  git archive "$rev" package.json src scripts data/us tests/us/{p414-south-central,p6a-sc,p8b} | tar -x -C "$dir"
  ln -s "$PWD/node_modules" "$dir/node_modules"
  mkdir "$dir/tests/us/p972"
  cp tests/us/p972/replay.test.ts "$dir/tests/us/p972/"
  (cd "$dir" && node --import tsx tests/us/p972/replay.test.ts --replay)
done
