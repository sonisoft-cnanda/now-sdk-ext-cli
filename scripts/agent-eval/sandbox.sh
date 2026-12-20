#!/usr/bin/env bash
# Runs one nex invocation for an agent probe, where it cannot reach a ServiceNow instance:
#   - the credential store is an empty, throwaway file store
#   - the ServiceNow SDK's own credential directory is an empty, throwaway one
#   - NEX_POLICY_DENY refuses writes and script execution
#   - the auth commands that read or create credentials are refused before nex starts
# and appends one JSON line per invocation (argv, exit code, byte counts) to a trace file.
#
# The last two were added after a probe agent, told nothing about credentials, ran `nex auth import --from now-sdk`.
# The throwaway store kept the bundled store safe, but the import READ the machine's real now-sdk credentials,
# printed their aliases, URLs and usernames to the agent, and copied them into the throwaway store. An agent that
# finds no credential goes looking for one; the sandbox has to make that impossible, not merely unrewarding.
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
SN_SDK_CREDENTIALS_DIR="$(mktemp -d)"; export SN_SDK_CREDENTIALS_DIR
unset SN_CRED_STORE_DISABLE NEX_LOG_FILE NEX_LOG_DIR SN_CRED_STORE_KEY SN_CRED_STORE_CLIENT_ID SN_CRED_STORE_CLIENT_SECRET_FILE SN_CRED_STORE_INSTANCE_URL

# Refused here, without starting nex: these read the OS keyring or the SDK store, sign in to an instance, or
# open a browser. Their --help is still served.
refused=""
if [ "${1:-}" = "auth" ]; then
  case "${2:-}" in add|import|use|delete|open|browser-session|backend) refused="nex auth ${2}" ;; esac
fi
for arg in "$@"; do case "$arg" in --help|-h) refused="" ;; esac; done
if [ -n "$refused" ]; then
  message=" ›   Error: ${refused} is not available in this sandbox: it has no credentials and none can be added."
  printf '%s\n' "$message" >&2
  NEX_T_LEN="${#message}" node -e '
const fs = require("node:fs")
fs.appendFileSync(process.env.NEX_EVAL_TRACE, JSON.stringify({ts: new Date().toISOString(), argv: process.argv.slice(1), exit: 1, outcome: "refused-by-sandbox", stdoutBytes: 0, stderrBytes: Number(process.env.NEX_T_LEN) + 1}) + "\n")' -- "$@"
  exit 1
fi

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
