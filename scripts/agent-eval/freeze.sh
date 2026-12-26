#!/usr/bin/env bash
# Freezes the current build so probes keep running against it while the source changes.
# Copies bin/, dist/ and package.json, links node_modules, and writes an oclif manifest
# so start-up matches a packed install.
#
#   scripts/agent-eval/freeze.sh <label> [out-dir]     (run `npm run build` first)
set -euo pipefail
label="${1:?usage: freeze.sh <label> [out-dir]}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
out="${2:-${NEX_EVAL_OUT:-$root/.agent-eval}}/builds/$label"
[ -f "$root/dist/index.js" ] || { echo "No dist/: run npm run build first." >&2; exit 1; }
[ -e "$out" ] && { echo "$out already exists; pick another label." >&2; exit 1; }
mkdir -p "$out"
cp -r "$root/bin" "$root/dist" "$root/package.json" "$out/"
ln -s "$(cd "$root/node_modules" && pwd -P)" "$out/node_modules"
(cd "$out" && node node_modules/oclif/bin/run.js manifest > /dev/null)
echo "$out/bin/run.js"
