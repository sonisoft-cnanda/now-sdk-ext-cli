#!/usr/bin/env bash
# Creates the wrapper for one probe run and prints its path.
#   scripts/agent-eval/new-run.sh <condition> <run-id> <path to bin/run.js under test> [out-dir]
# The wrapper is <out>/<condition>/<run-id>/nex and its trace is <out>/<condition>/trace-<run-id>.jsonl
set -euo pipefail
condition="${1:?usage: new-run.sh <condition> <run-id> <bin> [out-dir]}"; run="${2:?}"; bin="${3:?}"
here="$(cd "$(dirname "$0")" && pwd)"
out="${4:-${NEX_EVAL_OUT:-$here/../../.agent-eval}}/$condition"
umask 077
mkdir -p "$out"
out="$(cd "$out" && pwd)"
bin="$(cd "$(dirname "$bin")" && pwd)/$(basename "$bin")"
# Never merge trials, even when neither made a call.
for existing in "$out/$run".{prompt,final,status} "$out/trace-$run.jsonl"; do
  if [[ -e "$existing" ]]; then echo 'Trial already exists' >&2; exit 1; fi
done
mkdir "$out/$run"
(set -C; : > "$out/trace-$run.jsonl")
{
  echo '#!/usr/bin/env bash'
  printf 'NEX_EVAL_BIN=%q NEX_EVAL_TRACE=%q exec %q "$@"\n' "$bin" "$out/trace-$run.jsonl" "$here/sandbox.sh"
} > "$out/$run/nex"
chmod +x "$out/$run/nex"
echo "$out/$run/nex"
