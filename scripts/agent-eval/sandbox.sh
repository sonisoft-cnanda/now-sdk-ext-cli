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
set -o pipefail
: "${NEX_EVAL_BIN:?NEX_EVAL_BIN is not set}"
: "${NEX_EVAL_TRACE:?NEX_EVAL_TRACE is not set}"

# Everything throwaway lives in one directory, removed however this ends. Without it nothing is isolated, so stop.
sandbox="$(mktemp -d)" || { echo "sandbox: no temporary directory" >&2; exit 1; }
trap 'rm -rf "${sandbox:?}"' EXIT
mkdir -p "$sandbox/config" "$sandbox/state" "$sandbox/sdk" || exit 1
export SN_CRED_STORE=file XDG_CONFIG_HOME="$sandbox/config" XDG_STATE_HOME="$sandbox/state"
export SN_CRED_STORE_PATH="$sandbox/config/credentials.json" SN_SDK_CREDENTIALS_DIR="$sandbox/sdk"
export NEX_POLICY_DENY=write,execute
unset SN_CRED_STORE_DISABLE NEX_LOG_FILE NEX_LOG_DIR SN_CRED_STORE_KEY SN_CRED_STORE_CLIENT_ID SN_CRED_STORE_CLIENT_SECRET_FILE SN_CRED_STORE_INSTANCE_URL

# One trace line. The arguments of a refused call, or of one that carries a secret, are not written: the CLI refuses
# `--password=...` without repeating it, and a trace that kept it would be a plain-text copy.
trace() {
  NEX_T_CODE="$1" NEX_T_OUTCOME="$2" NEX_T_OUT="$3" NEX_T_ERR="$4" NEX_T_WORDS="$5" node --input-type=module -e '
import fs from "node:fs"
import path from "node:path"
import {pathToFileURL} from "node:url"
const {NEX_EVAL_BIN, NEX_EVAL_TRACE, NEX_T_CODE, NEX_T_ERR, NEX_T_OUT, NEX_T_OUTCOME, NEX_T_WORDS} = process.env
const {findSecretArgument} = await import(pathToFileURL(path.join(path.dirname(fs.realpathSync(NEX_EVAL_BIN)), "argv-secrets.js")))
let argv = process.argv.slice(1)
if (NEX_T_WORDS) argv = NEX_T_WORDS.split(" ")
else if (findSecretArgument(argv)) argv = ["(withheld: a secret was passed as an argument)"]
const exit = Number(NEX_T_CODE)
const stdout = fs.readFileSync(NEX_T_OUT, "utf8"), stderr = fs.readFileSync(NEX_T_ERR, "utf8")
// The sandbox has no credentials, so a command that parsed and reached the instance step fails with NEX_AUTH_*.
// Any other non-zero exit is the caller getting the command line wrong.
const outcome = NEX_T_OUTCOME || (exit === 0 ? "ok" : /NEX_AUTH_/.test(stdout + stderr) ? "reached-instance" : "usage-error")
fs.appendFileSync(NEX_EVAL_TRACE, JSON.stringify({ts: new Date().toISOString(), argv, exit, outcome,
  stdoutBytes: Buffer.byteLength(stdout), stderrBytes: Buffer.byteLength(stderr)}) + "\n")' -- "${@:6}"
}

out="$sandbox/out"; err="$sandbox/err"; : > "$out"; : > "$err"

# Refused here, without starting nex: these read the OS keyring or the SDK store, sign in to an instance, or open a
# browser. oclif takes `auth import` and `auth:import` alike. Only a lone --help is served, not one among other words.
words="${1:-}"; words="${words//:/ }"
[ "$words" = "auth" ] && words="auth ${2:-}"
case "$words" in
  "auth add"*|"auth import"*|"auth use"*|"auth delete"*|"auth open"*|"auth browser-session"*|"auth backend"*)
    last="${*: -1}"
    if ! { [ "$last" = "--help" ] || [ "$last" = "-h" ]; } || [ $# -gt 3 ]; then
      name="nex $(printf '%s' "$words" | cut -d' ' -f1-2)"
      echo " ›   Error: $name is not available in this sandbox: it has no credentials and none can be added." | tee "$err" >&2
      trace 1 refused-by-sandbox "$out" "$err" "$(printf '%s' "$words" | cut -d' ' -f1-2)"
      exit 1
    fi ;;
esac

node "$NEX_EVAL_BIN" "$@" > "$out" 2> "$err" < /dev/null
code=$?
cat "$out"; cat "$err" >&2
trace "$code" "" "$out" "$err" "" "$@"
exit "$code"
