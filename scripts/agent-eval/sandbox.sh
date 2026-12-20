#!/usr/bin/env bash
# Runs one nex invocation for an agent probe, where it cannot reach a ServiceNow instance:
#   - the credential store is an empty, throwaway file store
#   - NEX_POLICY_DENY refuses writes and script execution
# and appends one JSON line per invocation (argv, exit code, byte counts) to a trace file.
#
#   NEX_EVAL_BIN    path to the nex entry point under test (bin/run.js of a frozen build)
#   NEX_EVAL_TRACE  trace file to append to
set -u
: "${NEX_EVAL_BIN:?NEX_EVAL_BIN is not set}"
: "${NEX_EVAL_TRACE:?NEX_EVAL_TRACE is not set}"

export SN_CRED_STORE=file
XDG_CONFIG_HOME="$(mktemp -d)"; export XDG_CONFIG_HOME
export SN_CRED_STORE_PATH="$XDG_CONFIG_HOME/credentials.json"
export NEX_POLICY_DENY=write,execute
unset SN_CRED_STORE_DISABLE NEX_LOG_FILE NEX_LOG_DIR

out="$(mktemp)"; err="$(mktemp)"
node "$NEX_EVAL_BIN" "$@" > "$out" 2> "$err" < /dev/null
code=$?
cat "$out"; cat "$err" >&2

NEX_T_OUT="$out" NEX_T_ERR="$err" NEX_T_CODE="$code" node -e '
const fs = require("node:fs")
const exit = Number(process.env.NEX_T_CODE)
const text = fs.readFileSync(process.env.NEX_T_OUT, "utf8") + fs.readFileSync(process.env.NEX_T_ERR, "utf8")
// The sandbox has no credentials, so a command that parsed and reached the instance step fails with NEX_AUTH_*.
// Any other non-zero exit is the caller getting the command line wrong.
const outcome = exit === 0 ? "ok" : /NEX_AUTH_/.test(text) ? "reached-instance" : "usage-error"
const record = {
  ts: new Date().toISOString(),
  argv: process.argv.slice(1),
  exit,
  outcome,
  stdoutBytes: fs.statSync(process.env.NEX_T_OUT).size,
  stderrBytes: fs.statSync(process.env.NEX_T_ERR).size,
}
fs.appendFileSync(process.env.NEX_EVAL_TRACE, JSON.stringify(record) + "\n")' -- "$@"
rm -f "$out" "$err"
exit "$code"
