# AGENTS.md

Operating rules for automated agents working in this repository.

For architecture, layout and build commands, read [`CLAUDE.md`](./CLAUDE.md).
This file is only about the things that will bite you *here* and not elsewhere.

---

## What this repository is

A CLI that developers point at real ServiceNow instances, authenticated with real
credentials. Commands here delete records, install applications, execute
arbitrary server-side script, and switch update sets.

The blast radius of a wrong instance is production, not a test fixture.

---

## Hard rules

### 1. Never run a mutating command against a real instance

`nex` resolves a credential and runs. There is no dry-run at the CLI level except
where a command explicitly offers `--confirm` (`bulk update`, `bulk delete`).

Anything under `app`, `store`, `update-set`, `scope`, `task`, `xml import`,
`batch`, `bulk`, `exec`, `flow` and `script-sync push` **writes**. Do not invoke
them to "check something works". Read the command source instead, or use
`--help`.

`nex exec` is the sharpest: it runs arbitrary server-side JavaScript with the
caller's rights.

### 2. Never mutate the real credential store

`nex auth add|import|use|delete` and `nex auth backend --set` manage the bundled
credential store and its configuration. Redirect first:

```bash
export SN_CRED_STORE=file
export XDG_CONFIG_HOME="$(mktemp -d)"
export SN_CRED_STORE_PATH="$XDG_CONFIG_HOME/credentials.json"
```

Then **verify the redirect took effect** rather than assuming it did — ask the
code where it actually resolved (`nex auth doctor --json` reports the path). The
sibling `sn-credstore` repo records an incident where a mock silently failed to
apply under jest ESM and a real store was wiped.

### 3. `bin/` runs before oclif and before `dist/` exists

Everything in `bin/` is plain JavaScript for that reason. It cannot be
TypeScript, cannot import from `dist/`, and cannot rely on anything oclif has
parsed — credential mode is selected before `AuthenticatedCommand.init()` resolves a
credential.

Preserve the import order in `run.js` / `dev.js`: argv guard first, credential
mode second, oclif last.

### 4. Never widen the argv secret check to match values

`bin/argv-secrets.js` matches on **flag name only**. That is deliberate and
load-bearing: `nex exec` takes arbitrary scripts, and `--query`, `--filter`,
`--data`, `--payload` and `--spec` all take arbitrary text that can contain
anything a secret-shaped regex would match.

A missed detection costs a warning nobody saw. A false positive blocks legitimate
work outright. Bias hard toward the former.

Note the guard cannot *prevent* the leak — by the time the process starts, the
value is in shell history and `ps`. Its job is to say so and tell the user to
rotate.

### 5. `eslint` only sees `src/`

`npm run lint` is `eslint src/`. `bin/` and `test/` are **not linted at all**, so
a clean lint run says nothing about them. Type-check separately with
`npx tsc --noEmit` if you touched anything typed.

### 6. Test placement decides whether a test runs

The unit/integration split is by path pattern, not directory intent:

- `test:unit` → `(services|common|\.unit\.test)`
- `test:integration` → `commands`, minus `\.unit\.test`

A test in `test/helpers/` or `test/util/` matches **neither** and runs in no CI
job. Put unit tests for `bin/` code under `test/common/`.

Only `test:unit` runs in CI. A **deterministic** test for a command must
therefore be named `*.unit.test.ts` (e.g.
`test/commands/flow/definition.unit.test.ts`) — the suffix, not the directory,
is what puts it behind the PR gate. Name it `*.integration.test.ts` and it
lands in the job nobody runs.

---

## Conventions that are easy to get wrong

- 2-space indent, single quotes, **no semicolons**. The sibling `sn-credstore`
  repo uses 4-space and semicolons — do not copy style across repos.
- Output belongs in a display service under `src/services/`, not inline in a
  command.
- Never log `credential` or `snSettings`. `--log-level debug` would write the
  password to the terminal and to CI logs; there is a comment at
  `src/common/authenticated-command.ts` saying exactly this.
- **Do not write files unless asked.** `nex` used to drop `./logs/*.log` into
  whatever directory it ran from, because core's logger had hard-coded relative
  paths (NEX-3). File logging is now opt-in via `--log-file` / `--log-dir`, and
  `test/common/logging-e2e.test.ts` spawns the real binary to prove it — a flag
  test alone would pass even if `configureLogging()` were never called.
- Errors from `sn-credstore` carry a `remediation` field. Surface it — that is
  the whole point of the taxonomy. Duck-type it (`(e as {remediation?: string})`)
  rather than `instanceof`, which is unreliable across its dual ESM/CJS build.

## Before you open a PR

```bash
npm run build
npm run lint          # src/ only
npm run test:unit
```

Integration tests need a real instance and are not run in CI. Do not run them
casually — see rule 1.

---

## Help text is the interface for agents

An agent that has never seen `nex` learns it from `--help`, from error messages and
from output, and nothing else: no skill or `AGENTS.md` is installed by default. Help
text is therefore held to a standard, and `test/common/help-contract.unit.test.ts`
enforces what it can.

Every command declares `static summary` and `static guide` (see
`src/common/command-guide.ts`):

- **`summary`** — one line, at most 90 characters, starting with a verb. Say what it
  returns or changes, in the words a user would use ("columns", not only "fields";
  "business rules", not only "behavior"). No adjectives about quality.
- **`guide.effect`** — `read`, `write`, `execute`, `mixed` or `local`. Documentation
  only; enforcement stays in core's policy gate.
- **`guide.useFor`** — two to four tasks this is the right command for, as short
  phrases in the user's words.
- **`guide.useInstead`** — the tasks people bring here by mistake, each with the
  command to use. Required on the generic commands (`query`, `exec`) and wherever two
  commands could be confused. Say what the other route misses, not only that it exists.
- **`guide.seeAlso`**, **`guide.keywords`**, **`guide.output`** — related commands,
  words not in the command's name, and the shape of the `--json` document.

The **description** does not repeat the summary. It says what the command returns or
changes, then anything surprising: defaults, limits, ordering, what the text output
leaves out, what is not included. No "Features:" list.

**Flags** state their default, maximum and valid values. A short letter means one
thing; do not reuse a letter a base flag has (`-a` is `--auth`).

**Examples** — two to four, copy-pasteable, long flags. No `--auth dev` unless the
example is about choosing an instance. Every example must parse; the test checks.

Never name a command, flag or behaviour in help that does not exist. Agents treat
anything help mentions as callable.

After editing a command's statics run `npx eslint <file> --fix`: the lint rules order
class members.

### Hints after a result

A command that answers one part of a larger question ends with a `hint:` line on
stderr naming the commands for the rest (`writeHints([...])`, `src/common/hints.ts`).
`nex schema incident` says that rules, policies and access controls exist and which
command lists them; `nex query` on a system table names the command built for it.
An agent that never opens the help still sees these.

- stderr only, in text and `--json` mode. Never add a hint to stdout.
- A hint names a real command with the real identifier filled in, or it is not printed.
- Never suggest the command that was just run.
- `NEX_HINTS=0` turns them off; do not add a second switch.

### A table as the first argument

Commands that read a table take it as `--table` and as the first argument
(`nex schema incident`). Declare the argument with `tableArg` and
`static positionalFlags = {table: true}`; `NexCommand.positionalsToFlags` turns the
argument into the flag before the parse, so the flag stays required and typed.

A command that reads one column takes it the same way, as the second argument: `nex schema field incident
state`, `nex metadata choice get incident state` (`fieldArg`, `columnArg`). The arguments are in command-line
order, table first, so `static args` there carries `eslint-disable-next-line perfectionist/sort-objects`. The
column flag answers to both spellings: `--field` and `--column`.

### Checks of the command line come before the credential

Override `checkInput()` for what the parser cannot check: flags that exclude each other, a value from a list.
Throw `usageError(...)` there. It runs after parsing and before a credential is resolved, so a caller with a
typo and no credential is told about the typo (exit 2, not 3). `test/common/input-e2e.test.ts` runs the binary
against an empty credential store: exit 3 means the command line was accepted.
