#!/usr/bin/env bash
# Creates the wrapper for one probe run and prints its path.
#   scripts/agent-eval/new-run.sh <condition> <run-id> <path to bin/run.js under test> [out-dir]
# The wrapper is <out>/<condition>/<run-id>/nex and its trace is <out>/<condition>/trace-<run-id>.jsonl
set -euo pipefail
condition="${1:?usage: new-run.sh <condition> <run-id> <bin> [out-dir]}"; run="${2:?}"; bin="${3:?}"
here="$(cd "$(dirname "$0")" && pwd)"
out="${4:-${NEX_EVAL_OUT:-$here/../../.agent-eval}}/$condition"
mkdir -p "$out/$run"
cat > "$out/$run/nex" <<WRAP
#!/usr/bin/env bash
NEX_EVAL_BIN="$bin" NEX_EVAL_TRACE="$out/trace-$run.jsonl" exec "$here/sandbox.sh" "\$@"
WRAP
chmod +x "$out/$run/nex"
echo "$out/$run/nex"
