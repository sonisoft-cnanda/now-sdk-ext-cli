# NEX CLI — AI Agent Guidance

> This file provides AI coding assistants (Claude Code, Cursor, Windsurf, etc.) with comprehensive guidance on using the `nex` CLI to automate ServiceNow platform operations. Copy this file to your project root or include it in your agent's context.

---

## Overview

`nex` (`@sonisoft/now-sdk-ext-cli`) is a CLI tool that extends the ServiceNow SDK with commands across 22 topics. It enables programmatic interaction with ServiceNow instances for querying data, executing scripts, managing flows, running tests, deploying applications, and more.

**Every command requires authentication** via the `--auth <alias>` flag, which specifies the target ServiceNow instance using a pre-configured credential alias.

## Authentication

```bash
# All commands require --auth (or -a) to specify the target instance
nex query -t incident --auth dev
nex flow test -f <id> -o '{}' --auth prod

# Auth aliases are configured with nex itself:
nex auth add dev12345 --alias dev --type oauth

# Or import the aliases you already use with now-sdk (4.14 or later):
nex auth import --from now-sdk
```

### Credential store and headless sessions

`nex` reads credentials from its bundled store (`@sonisoft/sn-credstore`) by
default. It needs no extra flag, separate install or unlocked desktop keyring, so
SSH sessions, systemd units, CI and autonomous agents work the same way as a
terminal. Many concurrent agents can share the store, and expired OAuth tokens
are renewed without a browser.

Adding an OAuth alias prints a sign-in URL and asks for the code that ServiceNow shows
afterwards. It needs a terminal, so have the user do it once.
Import from a session that can read the SDK store. For SDK 4.13 or earlier, use
`nex auth import --from keyring`.

**An alias that worked before an upgrade and is now not found** is probably still
in the ServiceNow SDK store, which `nex` no longer reads by default. Import it, or
set `SN_CRED_STORE_DISABLE=1` to keep using the SDK store for connections. The SDK
store may need a desktop session to unlock the OS keyring.

Diagnose which store you are on before assuming credentials are missing:

```bash
nex auth doctor    # selected store, backend, and what is stored
nex auth list      # aliases in the bundled store
nex auth open -a <alias>   # dedicated Edge window, already logged in
```

`STORE_DECRYPT_FAILED` with "not a systemd-creds envelope" means the existing
store is an unencrypted file. Select that backend with
`nex auth backend --set file` or `SN_CRED_STORE=file`.

`--cred-store` and `SN_CRED_STORE_ENABLE=1` are still accepted and select the
bundled store, which is already the default. `SN_CRED_STORE_DISABLE=1` takes
precedence over both.

## Global Flags

These flags are available on every command:

| Flag | Short | Type | Description |
|------|-------|------|-------------|
| `--auth` | `-a` | string | Auth alias for the target ServiceNow instance (required) |
| `--log-level` | | string | Logging verbosity: `debug`, `info`, `warn`, `error`, `trace` (default: `info`) |
| `--json` | `-j` | boolean | Output results as structured JSON instead of formatted text |
| `--cred-store` | | boolean | Select the bundled credential store. Already the default, so it is not needed — see Authentication above. |
| `--elevate` | | string (repeatable) | Elevate this run's sessions to an elevated privilege role, e.g. `security_admin`. Lasts for this run only. Not refused by `--read-only` (it changes no data); what the session then changes is. |

## Output Patterns

- **Text mode** (default): Human-readable formatted output with Unicode icons and alignment
- **JSON mode** (`--json`): Machine-parseable JSON, suitable for piping to `jq` or programmatic parsing
- Example chaining: `nex flow test -f <id> -o '{}' --json --auth dev | jq '.contextId'`

## Shell Quoting

JSON arguments must be shell-quoted. Use single quotes around JSON values:

```bash
# Correct
nex flow test -f <id> -o '{"record":"INC001"}' --auth dev
nex bulk update -t incident -q "active=true" -d '{"priority":"4"}' --auth dev

# For nested quotes, use escaped doubles inside singles
nex exec global script.js -p '{"table":"incident","query":"active=true"}' --auth dev
```

---

## Quick Reference

Every command at a glance:

| Command | Description |
|---------|-------------|
| **Start here** | |
| `nex instance` | Where you are: instance, user and roles, current application and update set, what this run may change |
| `nex table` | Everything configured on a table in one call: columns (inherited too), rules, policies, access controls, flows, form |
| **ACL** (see [docs/acl.md](../acl.md)) | |
| `nex acl list` | List ACLs with their roles (by table, name or scope) |
| `nex acl show` | One ACL with its roles; `--json` includes the script |
| `nex acl create` | Create an ACL with roles in an app and update set (elevates to security_admin; stages it inactive until the roles are right) |
| `nex acl update` | Change an ACL's fields (elevates) |
| `nex acl add-role` / `remove-role` | Change an ACL's roles (elevates) |
| `nex acl delete` | Delete an ACL, `--confirm <sys_id>` (elevates) |
| `nex elevation` | Roles this user may elevate to; with `--elevate`, proof it holds |
| **Aggregate** | |
| `nex aggregate count` | Count records in a table |
| `nex aggregate group` | Grouped aggregate statistics (COUNT, AVG, MIN, MAX, SUM) |
| `nex aggregate query` | Run aggregate statistics on a table |
| **App** | |
| `nex app install` | Batch install apps from a definition file |
| `nex app repo-install` | Install an app from the company repository |
| `nex app repo-list` | List apps in the company repository |
| `nex app uninstall` | Uninstall a ServiceNow application by ID and scope |
| **ATF** | |
| `nex atf` | Execute ATF tests or test suites |
| **Auth** | |
| `nex auth list` | List credentials in the headless-safe credential store |
| `nex auth use` | Set the default credential alias |
| `nex auth delete` | Remove a credential from the store |
| `nex auth doctor` | Diagnose credential storage |
| `nex auth open` | Open a verified UI session in a dedicated Edge window |
| `nex auth browser-session` | Write a Playwright storage-state file from the same alias |
| **Attachment** | |
| `nex attachment get` | Get metadata for a specific attachment |
| `nex attachment list` | List attachments on a record |
| `nex attachment upload` | Upload a file as an attachment |
| **Batch** | |
| `nex batch create` | Batch create records from a JSON file |
| `nex batch update` | Batch update records from a JSON file |
| **Bulk** | |
| `nex bulk delete` | Bulk delete records matching a query (dry-run by default; `--preview-cascade` shows what else goes) |
| `nex record deleted` / `undelete` | List deleted records / restore one, optionally with what its delete took with it |
| `nex record references` | What refers to a record, before you delete or retire it |
| `nex record versions` / `revert` | A customization's versions and what changed / go back to one |
| `nex record history` / `journal` | A record's field changes / its comments and work notes |
| `nex bulk update` | Bulk update records matching a query (dry-run by default) |
| **Exec** | |
| `nex exec` | Execute JavaScript on an instance (file or REPL mode); `--rollback` records it so it can be undone, `--timeout` cancels it on the instance |
| `nex exec rollback` | Preview, or with `--yes` undo, a recorded run |
| `nex exec fix-script` | Preview, or with `--yes` run, a stored fix script |
| **Flow** | |
| `nex flow run` | Execute a published flow by scoped name |
| `nex flow subflow` | Execute a published subflow by scoped name |
| `nex flow action` | Execute a flow action by scoped name |
| `nex flow test` | Test a flow without requiring it to be published |
| `nex flow copy` | Copy a flow into a target scoped application |
| `nex flow definition` | Read the design-time definition of a flow, subflow, or action |
| `nex flow debug run` | Debug a flow/subflow to a breakpoint, report each step's runtime data, cancel the run |
| `nex flow debug start` / `step` / `resume` / `skip-all` / `inspect` / `break` / `cancel` / `list` | Step a debug run (Workflow Studio Test > Debug) one command at a time |
| `nex flow status` | Get the status of a flow execution context |
| `nex flow details` | Get rich per-action execution details for a flow context |
| `nex flow logs` | Get execution log entries for a flow context |
| `nex flow outputs` | Get outputs from a completed flow execution |
| `nex flow error` | Get error details from a failed flow execution |
| `nex flow cancel` | Cancel a running or paused flow execution |
| `nex flow message` | Send a message to a paused flow execution |
| `nex flow create` | Create a draft flow or subflow from a JSON manifest (`--dry-run` writes nothing) |
| `nex flow update` | Change a flow from a partial manifest or edited export (`--preview`, `--allow-published`) |
| `nex flow export` | Export a flow as a replayable JSON manifest (read-only) |
| `nex flow publish` | Publish a flow or subflow; `--action` activates custom actions |
| `nex flow health` | Can this flow run? (`--instance`: can this instance publish?) Exit 1 when not ok |
| `nex flow why` | Why a flow did or did not run for one record (read-only) |
| `nex flow runs` / `nex flow report` | List flow runs; report one run with its failed steps (read-only) |
| `nex flow test-record` | Test-run a flow against a record, or a subflow with inputs (runs it for real) |
| `nex flow settings` | Read or set reporting/logging levels (preview unless `--write`) |
| `nex flow copy-verified` | Copy a flow and prove the copy is saved, versioned and captured |
| `nex flow unlock` | Release your own stale edit lease (`--confirm <sys_id>`) |
| `nex flow delete` | Delete a flow (preview without `--confirm <sys_id>`; `--allow-active`) |
| `nex flow action-type list-step-types` / `show` / `create` / `update` / `test` / `delete` | Author custom actions |
| **Health** | |
| `nex health check` | Run a consolidated instance health check |
| **Log** | |
| `nex log` | Tail and monitor system logs in real-time |
| **Query** | |
| `nex query` | Query any ServiceNow table |
| `nex query app` | Search for applications by name |
| `nex query syslog` | Query system logs (one-shot) |
| **Schema** | |
| `nex schema` | List a table's columns, inherited ones included; `--search` finds one by name or label |
| `nex schema field` | Explain a specific field on a table |
| `nex schema validate-catalog` | Validate a catalog item configuration |
| **Scope** | |
| `nex scope` | Get current scope or list available applications |
| `nex scope set` | Set the current application scope |
| **Script-Sync** | |
| `nex script-sync pull` | Pull a script from instance to local file |
| `nex script-sync push` | Push a local script file to instance |
| `nex script-sync sync` | Synchronize all scripts in a directory |
| **Search** | |
| `nex search` | Search platform code across an instance |
| `nex search groups` | List code search groups |
| `nex search tables` | List tables in a search group |
| `nex search add-table` | Add a table to a search group |
| **Store** | |
| `nex store search` | Search the ServiceNow Store |
| `nex store install` | Install a store application |
| `nex store update` | Update a store application |
| `nex store repair` | Repair an installed store or company app: reinstall its installed version from the repository |
| `nex store validate` | Validate a batch install definition file |
| **Task** | |
| `nex task find` | Find a task by its number |
| `nex task assign` | Assign a task to a user or group |
| `nex task comment` | Add a comment or work note to a task |
| `nex task resolve` | Resolve an incident |
| `nex task close` | Close an incident |
| `nex task approve` | Approve a change request |
| **Transaction** | |
| `nex transaction list` | List active transactions from all responding cluster nodes |
| `nex transaction kill` | Submit a kill request for one selected transaction (requires `--confirm`) |
| **Update-Set** | |
| `nex update-set` | List update sets |
| `nex update-set create` | Create a new update set |
| `nex update-set current` | Get or set the current update set |
| `nex update-set inspect` | Inspect update set components |
| `nex update-set clone` | Clone an update set and its records |
| `nex update-set move` | Move records between update sets |
| `nex update-set load` / `retrieve` | Bring a set onto a target instance, from its XML file or from a source instance |
| `nex update-set preview` / `problems` / `decide` / `commit` | Preview it, decide each problem, commit it |
| `nex update-set retrieved` / `compare` | Retrieved sets and what they hold / whether sets arrived on another instance |
| `nex update-set recapture` | Capture a record anew, in full, into the current set |
| `nex upgrade skipped` / `retain` / `revert` | Customized files that upgrades skipped, and the decision about each |
| `nex upgrade customizations` | Every customized file of an instance |
| **Access** | |
| `nex access check` | What a user may do with a table, record or field, and which rules stop them |
| `nex access read-as` | Read records exactly as another user gets them |
| `nex access rules` | Every access control rule that could guard a field, and which ones are used |
| `nex access roles` / `holders` / `sign-in` | How a user comes by each role / who has a role / what blocks a sign-in |
| `nex access sees` | Whether a user sees a catalog item, article or knowledge base |
| `nex access grant` / `revoke` / `unlock` | Change roles of users, groups or other roles / unlock a user |
| `nex behavior field` / `check-fields` | Why a field is mandatory, read-only or hidden on a record / names a write would drop |
| **Workflow** (legacy Workflow Editor workflows) | |
| `nex workflow list` / `show` | Find workflows; show a version's activities, exits, variables and transitions |
| `nex workflow definitions` | Activity types as the instance defines them (`--script`, `--usage`) |
| `nex workflow export` | One complete JSON definition of a version (read-only) |
| `nex workflow outline` | Outline, node list, analysis or Mermaid graph of a workflow or an export file (read-only) |
| `nex workflow convert` | Plan the move to Flow Designer and write a Fluent skeleton (read-only) |
| `nex workflow new` / `checkout` / `discard` | Create a workflow; check out a draft; throw a draft away |
| `nex workflow activity add\|update\|remove` | Edit activities (variables via the activity form) on your draft |
| `nex workflow transition add\|remove`, `nex workflow condition add\|update\|remove` | Wire transitions and exits on your draft |
| `nex workflow validate` / `publish` | Validate without publishing; publish your draft |
| `nex workflow create` | Create a workflow from a JSON specification (direct inserts) |
| **XML** | |
| `nex xml export` | Export a record as XML |
| `nex xml import` | Import XML records into an instance |

---

## Command Reference

### ACL

Access controls need the elevated `security_admin` role. Elevation is per session and every nex run logs in afresh,
so it is per run: the `nex acl` write commands elevate on their own; any other command takes `--elevate security_admin`.
Never write an ACL with `nex metadata` (it refuses) or a raw Table API call: `nex acl` removes the `snc_internal` role
the platform adds to a role-less ACL, which otherwise lets every internal user pass. Give every write `--scope` and an
`--update-set` of that app. On `partially_applied`, run `nex acl show <sys_id>` before anything else. Full guide:
[docs/acl.md](../acl.md).

```bash
nex acl list --table incident --json --auth dev
nex acl create --scope x_app --update-set <set> --operation write --table x_app_req --role x_app.admin --json --auth dev
nex acl add-role <acl sys_id> itil --scope x_app --update-set <set> --auth dev
nex acl delete <acl sys_id> --confirm <acl sys_id> --scope x_app --update-set <set> --auth dev
```

### Aggregate

Run aggregate statistics (COUNT, AVG, MIN, MAX, SUM) on ServiceNow tables. Uses the Stats API for efficient server-side computation.

#### `nex aggregate count`

Count records in a ServiceNow table. Much faster than querying all records.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name to count records in |
| `--query` | `-q` | string | no | — | Encoded query string to filter records |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex aggregate count -t incident -q "active=true^priority=1" --auth dev
```

#### `nex aggregate query`

Run aggregate functions (AVG, MIN, MAX, SUM) on a table with optional record count.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name to aggregate |
| `--query` | `-q` | string | no | — | Encoded query to filter records |
| `--count` | `-c` | boolean | no | `false` | Include record count |
| `--avg` | | string[] | no | — | Fields to compute AVG on |
| `--min` | | string[] | no | — | Fields to compute MIN on |
| `--max` | | string[] | no | — | Fields to compute MAX on |
| `--sum` | | string[] | no | — | Fields to compute SUM on |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex aggregate query -t incident -q "active=true" --count --avg reassignment_count --auth dev
```

#### `nex aggregate group`

Run grouped aggregate queries — ideal for breakdowns and dashboards.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name to aggregate |
| `--group-by` | `-g` | string[] | yes | — | Field name(s) to group by |
| `--query` | `-q` | string | no | — | Encoded query to filter before grouping |
| `--count` | `-c` | boolean | no | `false` | Include record count per group |
| `--avg` | | string[] | no | — | Fields to compute AVG per group |
| `--min` | | string[] | no | — | Fields to compute MIN per group |
| `--max` | | string[] | no | — | Fields to compute MAX per group |
| `--sum` | | string[] | no | — | Fields to compute SUM per group |
| `--having` | | string | no | — | HAVING clause to filter groups (e.g., `"count>10"`) |
| `--display-value` | `-d` | boolean | no | `false` | Return display values for group-by fields |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex aggregate group -t incident -g priority --count -q "active=true" --auth dev
nex aggregate group -t incident -g priority,state --count --having "count>5" --auth dev
```

---

### App

Manage ServiceNow applications: install, uninstall, list company repository apps.

#### `nex app`

Uninstall a ServiceNow application (index command).

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--uninstall` | `-u` | boolean | no | — | Uninstall the app |
| `--applicationId` | `-i` | string | no | — | Application sys_id |
| `--scope` | `-s` | string | no | — | Scope of application |

#### `nex app install`

Install or upgrade multiple applications from a batch definition file. The definition file is a JSON array of applications to install.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--batch` | `-b` | boolean | no | — | Enable batch installation mode |
| `--definitionPath` | `-d` | string | no | — | Path to JSON batch definition file |

```bash
nex app install -b -d ./apps-to-install.json --auth dev
```

#### `nex app repo-install`

Install an application from your company's ServiceNow application repository. Long-running operation that polls until complete.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--scope` | `-s` | string | yes | — | Application scope (e.g., `x_my_custom_app`) |
| `--version` | `-v` | string | no | latest | Specific version to install |
| `--no-wait` | `-w` | boolean | no | `false` | Don't wait for completion |
| `--poll-interval` | | integer | no | `5000` | Polling interval in ms |
| `--timeout` | `-t` | integer | no | `1800000` | Timeout in ms (30 min) |

```bash
nex app repo-install -s x_acme_my_app -v 1.2.0 --auth dev
```

#### `nex app repo-list`

List applications available in your company's application repository.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--installed` | `-i` | boolean | no | `false` | Show only installed apps |
| `--installable` | `-n` | boolean | no | `false` | Show only installable apps (note: `-n` is the short flag, not `--name`) |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex app repo-list --installed --auth dev
```

#### `nex app uninstall`

Uninstall a ServiceNow application from your instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--applicationId` | `-i` | string | yes | — | Application sys_id |
| `--scope` | `-s` | string | yes | — | Application scope |

```bash
nex app uninstall -i abc123def456789 -s x_acme_my_app --auth dev
```

---

### ATF

Execute ATF (Automated Test Framework) tests or test suites on a ServiceNow instance. Returns test results with pass/fail status, run time, and output.

#### `nex atf`

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--test-id` | `-t` | string | exclusive | — | Test sys_id to execute |
| `--suite-id` | `-s` | string | exclusive | — | Test Suite sys_id to execute |
| `--suite-name` | `-n` | string | exclusive | — | Test Suite name to execute |
| `--wait` | `-w` | boolean | no | `true` | Wait for suite execution to complete |
| `--poll-interval` | `-p` | integer | no | `5000` | Polling interval in ms |
| `--browser` | `-b` | string | no | — | Browser for UI tests (e.g., `chrome`) |
| `--browser-version` | | string | no | — | Browser version |
| `--os-name` | | string | no | — | OS name for test execution |
| `--os-version` | | string | no | — | OS version |
| `--performance` | | boolean | no | `false` | Run as performance test |
| `--cloud` | | boolean | no | `false` | Run in cloud |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

Provide exactly one of `--test-id`, `--suite-id`, or `--suite-name`.

```bash
# Run a single test
nex atf -t abc123def456789 --auth dev

# Run a test suite by name
nex atf -n "Incident Management Tests" --auth dev

# Run a test suite by sys_id with JSON output
nex atf -s def456abc789012 --json --auth dev
```

---

### Auth

Manage the headless-safe credential store. These commands read the store
directly, so they work even when credentials are otherwise unreadable — which is
what makes `nex auth doctor` useful for diagnosing the failure rather than a
casualty of it.

`--cred-store` is accepted on these commands and ignored: they always use the
store.

#### `nex auth list`

List credentials in the store. Secrets are never printed.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex auth list
nex auth list --json
```

#### `nex auth doctor`

Diagnose credential storage: whether connections use the bundled or the SDK
store, which backend is in use, and what is stored. **Run this first when a command reports missing
credentials** — it distinguishes "no credentials" from "credentials unreadable",
which every other error conflates.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex auth doctor
nex auth doctor --json
```

#### `nex auth use`

Set the default credential alias. Commands run without `--auth` use it.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `<alias>` | | arg | yes | — | Alias to make the default |

```bash
nex auth use dev
```

#### `nex auth open`

Open a verified UI session in a dedicated desktop browser (default Edge). Use
this for interactive login. Use `nex auth browser-session --output` for
Playwright. Never print or commit cookie files. See `docs/AUTH_OPEN.md` for
platform setup.

```bash
nex auth open -a <alias>
nex auth open -a <alias> --browser chrome
nex auth open -a <alias> --cdp http://127.0.0.1:9222
```

#### `nex auth browser-session`

Write an owner-only Playwright storage-state file from the stored alias. JSON
output is metadata/path only.

```bash
nex auth browser-session -a <alias> --output playwright/.auth/session.json --json
```

#### `nex auth delete`

Remove a credential from the store. Does not touch the OS keyring, so a copy kept
there before migrating remains.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `<alias>` | | arg | no | — | Alias to remove |
| `--all` | | boolean | no | `false` | Remove every stored credential |

```bash
nex auth delete old-alias
nex auth delete --all
```

---

### Attachment

Manage file attachments on ServiceNow records.

#### `nex attachment list`

List attachments on a ServiceNow record.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--record-id` | `-r` | string | yes | — | Record sys_id |
| `--limit` | | integer | no | `20` | Max attachments to return |

```bash
nex attachment list -t incident -r abc123def456789 --auth dev
```

#### `nex attachment get`

Get metadata for a specific attachment by sys_id.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--sys-id` | `-s` | string | yes | — | Attachment sys_id |

```bash
nex attachment get -s att123def456789 --auth dev
```

#### `nex attachment upload`

Upload a file as an attachment to a ServiceNow record.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Target table name |
| `--record-id` | `-r` | string | yes | — | Target record sys_id |
| `--file` | `-f` | string | yes | — | Path to the file to upload |
| `--content-type` | | string | no | — | MIME content type |

```bash
nex attachment upload -t incident -r abc123 -f ./screenshot.png --auth dev
```

---

### Batch

Perform batch create and update operations using JSON definition files.

#### `nex batch create`

Batch create records from a JSON file. Supports variable references between operations using `saveAs`/`${name}` syntax.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--file` | `-f` | string | yes | — | Path to JSON file with create operations |
| `--transaction` | | boolean | no | `true` | Stop on first error (transactional) |

```bash
nex batch create -f ./create-ops.json --auth dev
```

#### `nex batch update`

Batch update records from a JSON file.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--file` | `-f` | string | yes | — | Path to JSON file with update operations |
| `--stop-on-error` | | boolean | no | `false` | Stop on first error |

```bash
nex batch update -f ./update-ops.json --auth dev
```

---

### Bulk

Bulk update or delete records matching an encoded query. **Dry-run by default** — you must pass `--confirm` to execute changes.

> **Safety**: Always run without `--confirm` first to preview how many records will be affected.

#### `nex bulk update`

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--query` | `-q` | string | yes | — | Encoded query to match records |
| `--data` | `-d` | string | yes | — | JSON field=value pairs (e.g., `'{"priority":"4"}'`) |
| `--confirm` | | boolean | no | `false` | Execute the update (without = dry run) |
| `--limit` | `-l` | integer | no | `200` | Max records to update (max 10000) |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Preview (dry run)
nex bulk update -t incident -q "active=true^priority=5" -d '{"priority":"4"}' --auth dev

# Execute
nex bulk update -t incident -q "active=true^priority=5" -d '{"priority":"4"}' --confirm --auth dev
```

#### `nex bulk delete`

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--query` | `-q` | string | yes | — | Encoded query to match records |
| `--confirm` | | boolean | no | `false` | Execute the delete (without = dry run) |
| `--limit` | `-l` | integer | no | `200` | Max records to delete (max 10000) |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Preview (dry run)
nex bulk delete -t temp_table -q "sys_created_on<2024-01-01" --auth dev

# Execute
nex bulk delete -t temp_table -q "sys_created_on<2024-01-01" --confirm --auth dev
```

---

### Exec

Execute JavaScript on a ServiceNow instance using Scripts - Background. Full GlideSystem API access (`GlideRecord`, `GlideAggregate`, `gs.print()`, etc.). Scripts execute with the authenticated user's permissions.

> **Warning**: This executes code directly on the instance. Prefer read-only operations unless modification is explicitly intended.

#### `nex exec`

| Arg | Type | Required | Description |
|-----|------|----------|-------------|
| `scope` | string | yes | `global`, the scope of an application developed on the instance (a `sys_app`, e.g. `x_acme_myapp`), or a scope sys_id. Installed store apps (`sys_store_app`) cannot be used |
| `file` | string | no | Script file path. If omitted, starts interactive REPL mode |

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--params` | `-p` | string | no | — | JSON object for parameter substitution in script file |
| `--rollback` | | boolean | no | `false` | Record the run so `nex exec rollback` can undo it |
| `--timeout` | | integer | no | none | Cancel the script on the instance after this many seconds (1-14400) |
| `--quota-managed` | | boolean | no | `false` | Run under the managed transaction quota |
| `--sandbox` / `--scriptlet` | | boolean | no | `false` | The form's options of the same name |

```bash
# Execute a script file
nex exec global ./scripts/count-incidents.js --auth dev

# Execute with parameter substitution
nex exec global ./scripts/query.js -p '{"table":"incident","query":"active=true"}' --auth dev

# Start interactive REPL
nex exec global --auth dev
```

**A script that changes records**: record it, and undo it if it was wrong.

```bash
nex exec global ./fix.js --rollback --timeout 60 --auth dev   # stderr: Execution: <id>, Undo: nex exec rollback <id> ...
nex exec rollback <id> --auth dev                             # what would be reverted; changes nothing
nex exec rollback <id> --yes --auth dev                       # inserts deleted, updates restored, deletes brought back
nex exec fix-script "Backfill groups" --auth dev              # shows the stored script; --yes runs it
```

- stdout has the script's output as plain lines; the execution id and hints go to stderr. Exit code 1 when the script
  fails, does not compile or is stopped.
- Put flags after the subcommand: `nex exec rollback <id> --auth dev`.
- Ctrl-C (file mode) and `--timeout` cancel the script on the instance. If the message says it may still be running, do not run it
  again: look for it with `nex transaction list`.
- If a rollback's outcome is unknown, check the record it names. Do not start it again to find out.

**Scope rules.** Scripts - Background only runs in `global` or in an application developed on the instance (`sys_app`). An unusable scope fails *before* the script is sent, with exit code 2, a message saying what the scope is (e.g. an installed store app) and suggestions:

```text
Error: Scope 'x_acme_util' (Acme Utilities) is an installed store/repository application (sys_store_app). Scripts - Background can only run in "global" or in an application developed on this instance (sys_app). Run the script in "global" and call the application's API fully qualified (e.g. x_acme_util.MyScriptInclude), or use an application developed on this instance.
```

To use a store app's API, run in `global` and call it fully qualified (`x_acme_util.MyScriptInclude`). To list the scopes you can run in: `nex query -t sys_app -f scope,name --auth dev`.

---

### Flow

Execute and manage Flow Designer flows, subflows, and actions. This is the most comprehensive topic, covering the full flow development lifecycle, including step-by-step debugging (`nex flow debug`).

#### `nex flow run`

Execute a **published** flow by scoped name. In foreground mode (default), blocks until completion. In background mode, returns a context ID for polling.

> Flows with approval/wait steps **must** use background mode.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Scoped name (e.g., `global.my_flow`) |
| `--inputs` | `-i` | string | no | — | JSON input name-value pairs |
| `--mode` | `-m` | option | no | `foreground` | `foreground` or `background` |
| `--scope` | | string | no | — | Scope context for execution |
| `--quick` | | boolean | no | `false` | Skip execution detail records |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow run -n global.my_flow -i '{"record":"INC001"}' --auth dev
nex flow run -n global.approval_flow -m background --auth dev
```

#### `nex flow subflow`

Execute a published subflow by scoped name. Subflows are the reusable building blocks in Flow Designer.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Scoped name (e.g., `global.my_subflow`) |
| `--inputs` | `-i` | string | no | — | JSON input name-value pairs |
| `--mode` | `-m` | option | no | `foreground` | `foreground` or `background` |
| `--scope` | | string | no | — | Scope context for execution |
| `--quick` | | boolean | no | `false` | Skip execution detail records |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow subflow -n x_myapp.create_incident_subflow -i '{"urgency":"1"}' --auth dev
```

#### `nex flow action`

Execute a flow action by scoped name. Actions are the lowest-level building blocks (lookup record, create task, etc.).

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Scoped name (e.g., `global.create_record`) |
| `--inputs` | `-i` | string | no | — | JSON input name-value pairs |
| `--mode` | `-m` | option | no | `foreground` | `foreground` or `background` |
| `--scope` | | string | no | — | Scope context for execution |
| `--quick` | | boolean | no | `false` | Skip execution detail records |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow action -n global.create_record -i '{"table":"incident","fields":{"short_description":"Test"}}' --auth dev
```

#### `nex flow test`

Test a flow **without requiring it to be published**. Uses the ProcessFlow REST API, exactly as the "Test" button in Flow Designer does. This is the primary command for iterating on flow development.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--flow-id` | `-f` | string | yes | — | Flow sys_id or scoped name (e.g., `x_myapp.my_flow`) |
| `--output-map` | `-o` | string | yes | — | JSON mapping of trigger output variable names to test values |
| `--scope` | | string | no | auto | Scope sys_id (auto-resolved from flow definition if omitted) |
| `--synchronous` | | boolean | no | `true` | Run test synchronously (use `--no-synchronous` for async) |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Test a flow with trigger outputs
nex flow test -f a1b2c3d4e5f60718293a4b5c6d7e8f90 -o '{"record":"INC001"}' --auth dev

# Test by scoped name
nex flow test -f x_myapp.my_flow -o '{"record":"CHG001"}' --auth dev

# Get JSON output for programmatic use
nex flow test -f <id> -o '{}' --json --auth dev | jq '.contextId'
```

#### `nex flow copy`

Copy an existing flow into a target scoped application. Creates a new editable copy that can be modified and tested independently.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--source-flow-id` | `-s` | string | yes | — | Source flow sys_id or scoped name |
| `--name` | `-n` | string | yes | — | Display name for the new flow |
| `--target-scope` | `-t` | string | yes | — | Target application scope sys_id |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow copy -s global.change__standard -n "My Custom Change Flow" -t <scope-id> --auth dev
```

#### `nex flow definition`

Read the **design-time** definition of a flow, subflow, or action — what the artifact *is*, not what a run of it did. Nothing is executed or modified, and no flow context is created or needed. This is the design-time counterpart to `nex flow details`, which reports on one past execution.

The type is never inferred from the sys_id: `--type` selects what is asked for, and a sys_id of a different type fails with `type_mismatch` rather than being relabelled.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--sys-id` | `-i` | string | yes | — | sys_id of the flow, subflow, or action |
| `--type` | `-t` | option | no | `flow` | `flow`, `subflow`, or `action` |
| `--scope` | | string | no | — | Scope sys_id or name for the transaction scope |
| `--json` | `-j` | boolean | no | `false` | Output the complete typed result as JSON |

With `--json`, stdout is exactly one JSON document — the typed result plus the untouched ServiceNow payload — so it pipes and redirects cleanly. Without it, a short summary is printed; definition bodies, step scripts and input values are never printed or logged.

```bash
nex flow definition -i 887dda5583237210fdb8f7b6feaad32c --auth dev
nex flow definition -i 887dda5583237210fdb8f7b6feaad32c --type subflow --auth dev
nex flow definition -i 887dda5583237210fdb8f7b6feaad32c --type action --json --auth dev | jq '.summary.steps'
nex flow definition -i 887dda5583237210fdb8f7b6feaad32c --json --auth dev > flow.json
```

Failures are classified rather than described: `invalid_identifier`, `type_mismatch`, `not_found`, `permission_denied`, `api_error`, `malformed_response`, `request_failed`. Each exits non-zero.

#### `nex flow status`

Get the current status of a flow execution context. Use to poll background executions.

Possible states: `QUEUED`, `IN_PROGRESS`, `WAITING`, `COMPLETE`, `CANCELLED`, `ERROR`.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--scope` | | string | no | — | Scope context |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow status -c a1b2c3d4e5f60718293a4b5c6d7e8f90 --auth dev
```

#### `nex flow details`

Get **rich per-action execution details** for a flow context. This is the **primary diagnostic command** after `flow test` or `flow run` — use it to understand what each action did, identify which step failed, inspect inputs and outputs, and iterate on the flow definition.

Shows: flow metadata (name, state, runtime, who ran it), per-action results sorted by execution order (state, runtime, simplified inputs/outputs), flow-level outputs, and report availability notes.

> **Note**: Requires flow operations logging to be enabled on the instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id from `flow test`, `flow run`, `flow subflow`, or `flow action` |
| `--scope` | | string | no | — | Scope sys_id for ProcessFlow API transaction scope |
| `--include-definition` | `-d` | boolean | no | `false` | Include full flow definition snapshot in response |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Get detailed execution breakdown
nex flow details -c a1b2c3d4e5f60718293a4b5c6d7e8f90 --auth dev

# Get JSON for programmatic analysis
nex flow details -c <ctx> --json --auth dev | jq '.flowReport.actionOperationsReports'
```

#### `nex flow logs`

Retrieve flow execution **log entries** from `sys_flow_log`. Shows error messages, step-level debug output, and cancellation reasons. Use alongside `flow details` to get the full picture of what happened during an execution.

Log levels: ERROR (-1), WARN (1), INFO (2), DEBUG (3).

> **Note**: Log entries may be empty for simple successful executions, or if the flow's reporting level is set to NONE. Errors and warnings are always logged regardless of the reporting level.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--limit` | `-l` | integer | no | `100` | Max log entries to return |
| `--order` | `-o` | option | no | `asc` | `asc` (oldest first) or `desc` (newest first) |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Get all logs (oldest first)
nex flow logs -c a1b2c3d4e5f60718293a4b5c6d7e8f90 --auth dev

# Get latest 10 entries for quick diagnosis
nex flow logs -c <ctx> --limit 10 --order desc --auth dev

# Filter errors from JSON output
nex flow logs -c <ctx> --json --auth dev | jq '.entries[] | select(.level == "-1")'
```

#### `nex flow outputs`

Retrieve outputs from a completed flow execution.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--scope` | | string | no | — | Scope context |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow outputs -c <ctx> --auth dev
```

#### `nex flow error`

Retrieve error details from a failed flow execution.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--scope` | | string | no | — | Scope context |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow error -c <ctx> --auth dev
```

#### `nex flow cancel`

Cancel a running or paused flow execution.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--reason` | `-r` | string | no | — | Cancellation reason |
| `--scope` | | string | no | — | Scope context |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow cancel -c <ctx> -r "Cancelling for testing" --auth dev
```

#### `nex flow message`

Send a message to a paused flow execution (e.g., to resume a flow waiting for user input).

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--context-id` | `-c` | string | yes | — | Flow context sys_id |
| `--message` | `-m` | string | yes | — | Message to send |
| `--payload` | `-p` | string | no | — | JSON payload to include |
| `--scope` | | string | no | — | Scope context |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex flow message -c <ctx> -m "approved" -p '{"notes":"Looks good"}' --auth dev
```

#### `nex flow debug run` (and the `nex flow debug` subcommands)

Debug a flow or subflow the way Workflow Studio's **Test > Debug** does: run to a breakpoint, read each step's
runtime inputs and outputs, and end the run. **It executes the flow for real**: debug a copy (`nex flow copy`) in
a scratch app. `--deny-execute` / `--read-only` refuse it; `cancel` still works under `--deny-execute`.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--flow` | `-f` | string | yes | — | Flow or subflow sys_id, or `scope.internal_name` |
| `--inputs` | `-i` | string | no | — | JSON object or `@file`: subflow inputs, or a flow's trigger outputs (`current`, `table_name`) |
| `--input` | | string | no | — | `name=value`, repeatable |
| `--break` | `-b` | string | yes | — | Step numbers as Workflow Studio shows them: `3` or `2,3` |
| `--after` | | option | no | `cancel` | `cancel`, `resume` (run on to the end, ignoring later breakpoints; still running at `--timeout` = left running), or `stay` (leave it paused) |
| `--timeout` | | integer | no | `60` | Seconds to wait for a pause or the end |
| `--full` | | boolean | no | `false` | Whole values, and internal `__*` outputs |
| `--json` | | boolean | no | `false` | The whole result: `session`, `snapshot` (steps with inputs/outputs), `cancel` |

```bash
nex flow debug run -f x_myapp.create_task_copy -i '{"table":"incident"}' -b 3 --json --auth dev | jq '.snapshot.steps[] | {n: .step.number, state, outputs}'
```

Stepping one command at a time (each takes the **root** `--context` that `start` printed, also after step into
a subflow):

```bash
CTX=$(nex flow debug start -f x_myapp.create_task_copy -i @inputs.json --json --auth dev | jq -r .contextId)
nex flow debug break   -c "$CTX" --steps 3 --auth dev
nex flow debug resume  -c "$CTX" --json --auth dev
nex flow debug step    -c "$CTX" --into --json --auth dev
nex flow debug inspect -c "$CTX" --step 1 --json --auth dev
nex flow debug cancel  -c "$CTX" --auth dev          # always end the run
nex flow debug list --auth dev                       # open runs left behind
```

Refusals carry `code`, `detail` and `remediation` (`unknown_input`, `missing_input`, `unknown_breakpoint` with
`detail.validSteps`, `not_paused`, `not_a_debug_session`, …). See [docs/flow-debug.md](../flow-debug.md).

---

### Health

Run consolidated health checks and diagnostics on a ServiceNow instance.

#### `nex health check`

Checks instance version, cluster nodes, stuck jobs, semaphores, and operational record counts.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--include-version` | | boolean | no | `true` | Include version info (use `--no-include-version` to skip) |
| `--include-cluster` | | boolean | no | `true` | Include cluster node status |
| `--include-stuck-jobs` | | boolean | no | `true` | Include stuck job detection |
| `--include-semaphores` | | boolean | no | `true` | Include semaphore count |
| `--include-operational-counts` | | boolean | no | `true` | Include open incident/change/problem counts |
| `--stuck-job-threshold` | | integer | no | `30` | Minutes threshold for stuck job detection |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex health check --auth dev
nex health check --no-include-cluster --json --auth dev
```

---

### Log

Tail and monitor ServiceNow system logs in real-time. Continuously polls for new entries and displays them with formatting.

#### `nex log`

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--output` | `-o` | string | no | — | File path to save logs |
| `--interval` | `-i` | integer | no | `1000` | Polling interval in ms |
| `--no-color` | | boolean | no | `false` | Disable colored output |
| `--filter` | `-f` | string[] | no | — | Filter by field=value |

```bash
# Tail logs in real-time
nex log --auth dev

# Save to file with 2-second polling
nex log -o ./logs.txt -i 2000 --auth dev
```

---

### Query

Query ServiceNow tables, search applications, list columns, and read syslog.

#### `nex query`

Query any ServiceNow table using the Table API. Supports encoded queries, field selection, and display value resolution.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name (e.g., `incident`, `sys_user`) |
| `--query` | `-q` | string | no | `''` | Encoded query string (e.g., `"active=true^priority=1"`) |
| `--fields` | `-f` | string | no | all | Comma-separated field names to return |
| `--display-value` | `-d` | boolean | no | `false` | Return display values instead of internal values |
| `--limit` | `-l` | integer | no | `20` | Max records to return |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex query -t incident -q "active=true^priority=1" -f "sys_id,number,short_description" -l 10 --auth dev
nex query -t sys_user -q "user_name=admin" --display-value --auth dev
```

#### `nex query app`

Search for applications by name across scoped apps and plugins.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--search` | `-s` | string | yes | — | Application name search term |
| `--active` | | boolean | no | `false` | Only show active applications |
| `--limit` | `-l` | integer | no | `20` | Max results |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex query app -s "vulnerability" --active --auth dev
```

#### `nex query columns`

List and search columns (fields) on a ServiceNow table.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--search` | `-s` | string | no | — | Filter columns by name or label |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex query columns -t incident --auth dev
nex query columns -t incident -s "caller" --auth dev
```

#### `nex query syslog`

Query system logs (one-shot, non-tailing). For real-time tailing, use `nex log`.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--query` | `-q` | string | no | — | Encoded query for filtering |
| `--limit` | `-l` | integer | no | `100` | Max records |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex query syslog -q "level=error" -l 20 --auth dev
```

---

### Record

Look before you delete, and get back what was lost. The `nex record` commands take `-t <table> -s <sys_id>` and `--json`, and change nothing without `--yes`. `--preview-cascade` creates and removes a preview job, so it needs write permission.

```bash
nex bulk delete -t incident -q "active=false" --preview-cascade --auth dev   # dry run, with what the delete takes with it
nex record references -t sys_user_group -s <id> --auth dev                    # what points at it; --where configuration [--scripts]
nex record deleted -t incident --since 2h --auth dev                          # deletions, newest first
nex record undelete -t incident -s <id> [--with-related] --yes --auth dev     # restore; without --yes a preview
nex record versions -t sys_script -s <id> [--diff 2] --auth dev               # who changed it, and what changed since version 2
nex record revert -t sys_script -s <id> --to 2 --yes --auth dev               # without --yes a preview
nex record history -t incident -s <id> --field state --since 7d --auth dev    # audit log, also for a deleted record
nex record journal -t incident -s <id> --field work_notes --auth dev
```

- Show the user the preview, and pass `--yes` only when they agree.
- `PARTIAL` from `references` means that something was not searched. "None found" then does not mean none.
- An empty `deleted` or `history` proves nothing; the output says why. Pass the record's own class (`incident`, not `task`).
- `undelete --with-related` works only when the delete recorded its cascade. A delete by a script, form or list does; one
  through the REST API does not.
- `revert` is captured in the current update set: select the right one first. `nex exec rollback <id>` undoes it.
- If an outcome is unknown, look at the record. Do not run the command again to find out.

### Schema

Discover and inspect ServiceNow table schemas and field definitions.

#### `nex schema`

Discover a table's full schema including fields, types, references, and optionally choices, relationships, UI policies, and business rules.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name to discover |
| `--include-choices` | | boolean | no | `false` | Include choice values for fields |
| `--include-relationships` | | boolean | no | `false` | Include table relationships |
| `--include-ui-policies` | | boolean | no | `false` | Include UI policies |
| `--include-business-rules` | | boolean | no | `false` | Include business rules |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex schema -t incident --include-choices --include-relationships --auth dev
```

#### `nex schema field`

Get detailed info about a specific field: type, constraints, help text, choice values.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--field` | `-f` | string | yes | — | Field element name |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex schema field -t incident -f state --auth dev
```

#### `nex schema validate-catalog`

Validate a catalog item for common configuration issues (duplicate variables, inactive mandatory fields, UI policy conflicts).

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--sys-id` | `-s` | string | yes | — | Catalog item sys_id |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex schema validate-catalog -s abc123def456789 --auth dev
```

---

### Scope

Manage ServiceNow application scopes.

#### `nex scope`

Get the current application scope or list available applications.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--list` | `-l` | boolean | no | `false` | List all available applications |

```bash
nex scope --auth dev         # Get current scope
nex scope --list --auth dev  # List all scoped apps
```

#### `nex scope set`

Set the current application scope. All subsequent operations run in this scope.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--app-id` | | string | yes | — | 32-char sys_id of the application |

```bash
nex scope set --app-id abc123def456789012345678abcdef01 --auth dev
```

---

### Script-Sync

Synchronize scripts between local files and ServiceNow instances.

Supported script types: `sys_script_include`, `sys_script`, `sys_ui_script`, `sys_ui_action`, `sys_script_client`

#### `nex script-sync pull`

Pull a script from instance to a local file.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Script record name |
| `--type` | `-t` | option | yes | — | Script type (see supported types above) |
| `--output` | `-o` | string | no | auto | Output file path |

```bash
nex script-sync pull -n IncidentUtils -t sys_script_include -o ./scripts/IncidentUtils.js --auth dev
```

#### `nex script-sync push`

Push a local script file to the instance. The record must already exist.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Script record name |
| `--type` | `-t` | option | yes | — | Script type |
| `--file` | `-f` | string | yes | — | Local file path |

```bash
nex script-sync push -n IncidentUtils -t sys_script_include -f ./scripts/IncidentUtils.js --auth dev
```

#### `nex script-sync sync`

Synchronize all scripts in a directory with the instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--directory` | `-d` | string | yes | — | Directory containing script files |
| `--types` | `-t` | string[] | no | all | Script types to synchronize |

```bash
nex script-sync sync -d ./scripts --auth dev
```

---

### Search

Search platform code across ServiceNow instances using the Code Search API.

#### `nex search`

Search for code patterns across script fields on the instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--term` | `-t` | string | yes | — | Search term |
| `--limit` | `-l` | integer | no | — | Max results |
| `--scope` | `-s` | string | no | — | Application scope to search within |
| `--search-group` | `-g` | string | no | — | Search group to use |
| `--table` | | string | no | — | Specific table (requires `--search-group`) |

```bash
nex search -t "GlideRecord" --auth dev
nex search -t "addQuery" -g "Default Code Search Group" --table sys_script_include --auth dev
```

#### `nex search groups`

List all code search groups on the instance.

```bash
nex search groups --auth dev
```

#### `nex search tables`

List tables configured for a specific search group.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--search-group` | `-g` | string | yes | — | Search group name |

```bash
nex search tables -g "Default Code Search Group" --auth dev
```

#### `nex search add-table`

Add a table to a code search group.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name to add |
| `--search-fields` | `-f` | string | yes | — | Comma-separated fields to index |
| `--search-group` | `-g` | string | yes | — | Search group sys_id |

```bash
nex search add-table -t sys_ui_action -f "script,condition" -g <group-sys-id> --auth dev
```

---

### Store

Search, install, and update applications from the ServiceNow Store.

#### `nex store search`

Search or browse store applications.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--term` | `-t` | string | no | — | Search keyword |
| `--tab` | | option | no | `available_for_you` | `available_for_you`, `installed`, or `updates` |
| `--limit` | | integer | no | `20` | Max results |

```bash
nex store search -t "vulnerability" --auth dev
nex store search --tab updates --auth dev
```

#### `nex store install`

Install a store application. Long-running operation.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--app-id` | | string | yes | — | Store app sys_id |
| `--version` | `-v` | string | yes | — | Version to install |
| `--demo-data` | | boolean | no | `false` | Load demo data |
| `--no-wait` | | boolean | no | `false` | Don't wait for completion |
| `--poll-interval` | | integer | no | `5000` | Polling interval in ms |
| `--timeout` | | integer | no | `1800000` | Timeout in ms |

```bash
nex store install --app-id abc123 -v 4.2.0 --auth dev
```

#### `nex store update`

Update an installed store application to a new version.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--app-id` | | string | yes | — | Store app sys_id |
| `--version` | `-v` | string | yes | — | Target version |
| `--no-wait` | | boolean | no | `false` | Don't wait for completion |
| `--poll-interval` | | integer | no | `5000` | Polling interval in ms |
| `--timeout` | | integer | no | `1800000` | Timeout in ms |

```bash
nex store update --app-id abc123 -v 16.0.0 --auth dev
```

#### `nex store repair`

Repair an installed store or company application: the **Repair Application** link on its
`sys_store_app` record. The App Client reinstalls the **installed** version from the
application repository, without uninstalling the app. Use it when an installed app is broken,
or an install or update skipped files it should have applied. Long-running: a queued repair
can wait minutes before it runs.

| Argument / flag | Type | Required | Default | Description |
|------|------|----------|---------|-------------|
| `APP` | string | yes | — | The installed app's scope, or its `sys_store_app` sys_id |
| `--demo-data` | boolean | no | `false` | Also load demo data (refused if the app has none) |
| `--no-wait` | boolean | no | `false` | Return the tracker id without waiting |
| `--poll-interval` | integer | no | `5000` | Polling interval in ms |
| `--timeout` | integer | no | `1800000` | Timeout in ms |

```bash
nex store repair x_acme_app --json --auth dev | jq '{repaired, warnings, counts: .history.counts, notApplied: .history.skippedFiles}'
```

- `repaired: true` only when the tracker succeeded **and** a new, finished `sys_upgrade_history`
  row was written. The App Client also reports success when it decided nothing needed
  reinstalling, so do not read success alone.
- Anything else exits 1, with the result (or, for `wait_failed`, the started repair) under
  `error.storeAppRepair`. The codes:
  - `not_confirmed`: success, but no finished history.
  - `repair_failed`: the tracker failed.
  - `timed_out`: still running when `--timeout` ended.
  - `wait_failed`: progress reads failed after the start.
- After `timed_out` or `wait_failed` the repair may still be running. **Do not start another**;
  follow `trackerId` with `nex query -t sys_execution_tracker -q sys_id=<trackerId>`.
- `history.skippedFiles` lists up to 50 files that were not applied (skipped because customized,
  errors, manual merge, table not found, fatal error, not loaded, apply-once), problem files first.
- Refused before anything is sent, with `error.code`: `invalid_app`, `app_not_found`,
  `not_a_store_app` (developed on this instance, no repository copy), `app_inactive`,
  `contains_plugins` (repair those from the UI), `no_demo_data`.
- `start_failed` means the request **was** sent, but the App Client did not confirm a start.
  Check `sys_execution_tracker` before retrying.
- A repair is a write: `--read-only` and `--deny-write` refuse it. Never repair on an instance you
  may not change; it rewrites the app's files.

#### `nex store validate`

Validate a batch installation definition file.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--file` | `-f` | string | yes | — | Path to batch definition JSON file |

```bash
nex store validate -f ./apps-to-install.json --auth dev
```

---

### Task

Perform operations on ServiceNow tasks, incidents, and change requests.

#### `nex task find`

Find a task record by its number (e.g., `INC0010001`, `CHG0030002`). Returns the full record.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Task number |
| `--table` | | string | no | `task` | Table name |

```bash
nex task find -n INC0010042 --auth dev
nex task find -n CHG0030002 --table change_request --auth dev
```

#### `nex task assign`

Assign a task to a user and optionally an assignment group.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Task number |
| `--user` | `-u` | string | yes | — | User to assign to |
| `--group` | `-g` | string | no | — | Assignment group |
| `--table` | | string | no | `task` | Table name |

```bash
nex task assign -n INC0010042 -u admin -g "Network Team" --auth dev
```

#### `nex task comment`

Add a comment or work note to a task.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Task number |
| `--comment` | `-c` | string | yes | — | Comment text |
| `--table` | | string | no | `task` | Table name |
| `--work-note` | | boolean | no | `false` | Add as internal work note instead of comment |

```bash
nex task comment -n INC0010042 -c "Investigating the issue" --auth dev
nex task comment -n INC0010042 -c "Internal note" --work-note --auth dev
```

#### `nex task resolve`

Resolve an incident with resolution notes.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Incident number |
| `--notes` | | string | yes | — | Resolution notes |
| `--close-code` | | string | no | — | Close code (e.g., `"Solved (Permanently)"`) |

```bash
nex task resolve -n INC0010042 --notes "Restarted application server. Service restored." --auth dev
```

#### `nex task close`

Close an incident (should typically be in Resolved state first).

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Incident number |
| `--notes` | | string | yes | — | Close notes |
| `--close-code` | | string | no | — | Close code |

```bash
nex task close -n INC0010042 --notes "Confirmed resolution with caller." --auth dev
```

#### `nex task approve`

Approve a change request.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--number` | `-n` | string | yes | — | Change request number |
| `--comments` | `-c` | string | no | — | Approval comments |

```bash
nex task approve -n CHG0030002 -c "Reviewed and approved. Low risk." --auth dev
```

---

### Transaction

Discover active transactions across every responding cluster node and submit a kill request for one deliberately selected transaction.

> **Warning**: `nex transaction kill` aborts real work belonging to a real user. Only pass an identifier that came from a `nex transaction list` you just ran for this task, and only with explicit human intent. Never guess an identifier.

#### `nex transaction list`

One-shot collection from all responding nodes. Read-only, so it runs unchanged under `--read-only` / `--deny-write`.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--limit` | `-l` | integer | no | `1000` | Max transactions to return |
| `--query` | `-q` | string | no | — | Encoded query to filter transactions |
| `--poll-interval-ms` | | integer | no | `1000` | Interval between collection status polls |
| `--timeout-ms` | | integer | no | `60000` | Collection timeout in ms |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

Defaults come from core: omit a flag and core's own default applies.

```bash
nex transaction list --auth dev

# Complete, untruncated records for programmatic selection
nex transaction list --json --auth dev | jq '.transactions[] | select(.user == "admin")'
```

#### `nex transaction kill`

Submits a kill request for exactly one transaction. **Acceptance is not removal** — the platform clears the transaction asynchronously, so verify with a separate later list.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--transaction-id` | `-t` | string | yes | — | Exact 32-character hex sys_id from `nex transaction list` |
| `--confirm` | | boolean | no | `false` | Required. Without it the command refuses and makes no request |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
# Refuses without --confirm; makes no request
nex transaction kill -t 8f9a1234567890abcdef1234567890c1 --auth dev

# Submit the request for one deliberately selected transaction
nex transaction kill -t 8f9a1234567890abcdef1234567890c1 --confirm --auth dev

# Verify separately — acceptance does not mean it has cleared yet
nex transaction list --json --auth dev | jq '.transactions[].sys_id'
```

---

### Update-Set

Manage ServiceNow update sets for change tracking and deployment.

#### Moving a set to another instance

`--auth` is always the instance that is changed: the target.

```bash
nex update-set export <set> --output sprint.xml --auth dev        # a Complete set
nex update-set load sprint.xml --dry-run                          # what the file holds; needs no instance
nex update-set load sprint.xml --auth test                        # or: nex update-set retrieve <set> --source Dev --auth test
nex update-set preview "Sprint 12" --auth test                    # lists the problems
nex update-set decide "Sprint 12" <problem> --skip --auth test    # shows the effect; --yes records it; or --accept
nex update-set commit "Sprint 12" --auth test                     # shows what it applies; --yes commits
nex update-set compare --source dev --auth test --since 14d       # did everything arrive? exit 1 when not
```

- **A commit applies everything the set holds**, scripts included, and overwrites what the target has. Show the user the
  plan and the name of the instance, and pass `--yes` only when they agree.
- Each problem is the user's decision. `--accept` applies the update in spite of the problem; `--skip` leaves it out. Never
  decide problems just to get a set committed. Previewing again discards decisions and needs `--discard-decisions`.
- Several sets need `--ordered` and are committed in the given order.
- Error code `outcome_unknown`: it may have been applied or still be running. Look with `nex update-set retrieved <set>`.
  Do not run it again to find out.
- `compare` says `UNKNOWN` when something could not be read; that is neither missing nor fine.

#### `nex update-set`

List update sets on the instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--query` | `-q` | string | no | — | Encoded query filter |
| `--limit` | | integer | no | `20` | Max results |

```bash
nex update-set -q "state=in progress" --auth dev
```

#### `nex update-set create`

Create a new update set.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--name` | `-n` | string | yes | — | Update set name |
| `--description` | `-d` | string | no | — | Description |
| `--application` | | string | no | — | Application scope sys_id |

```bash
nex update-set create -n "FEAT-1234 New Catalog Item" -d "Changes for new hardware catalog" --auth dev
```

#### `nex update-set current`

Get or set the current update set.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--set` | `-s` | string | no | — | sys_id of update set to make current |

```bash
nex update-set current --auth dev           # Get current
nex update-set current -s <sys-id> --auth dev  # Set current
```

#### `nex update-set inspect`

Inspect components (records) in an update set, grouped by type.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--sys-id` | `-s` | string | yes | — | Update set sys_id |

```bash
nex update-set inspect -s abc123def456789 --auth dev
```

#### `nex update-set clone`

Clone an update set and its records.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--source` | `-s` | string | yes | — | Source update set sys_id |
| `--name` | `-n` | string | yes | — | Name for the clone |

```bash
nex update-set clone -s abc123 -n "My Feature v2 - Copy" --auth dev
```

#### `nex update-set move`

Move records between update sets.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--target` | | string | yes | — | Target update set sys_id |
| `--source` | | string | no | — | Source update set sys_id |
| `--records` | | string | no | — | Comma-separated record sys_ids to move |

```bash
nex update-set move --target <target-id> --source <source-id> --auth dev
```

---

### Upgrade

```bash
nex upgrade customizations --kind modified --auth dev      # every changed installed file; --application, --since, --baseline
nex upgrade skipped --auth dev                             # what upgrades skipped and nobody reviewed
nex upgrade skipped <finding> --auth dev                   # what going back to the installed version would change
nex upgrade retain <finding> --yes --auth dev              # keep the customization; only marks the finding
nex upgrade revert <finding> --yes --auth dev              # overwrite it; captured in the current update set
```

The decision is the user's. `revert` can be undone with the `nex exec rollback` command it prints.

### Access

```bash
nex access check abel.tuter incident -s <sys_id> --auth dev            # which rules have to pass, and a real read as the user
nex access check abel.tuter incident -s <sys_id> --with-role itil --auth dev
nex access read-as abel.tuter incident -q active=true --auth dev       # read-only; the session is ended afterwards
nex access rules incident state --used --auth dev
nex access roles abel.tuter --role itil --auth dev                     # every way the user comes by it
nex access sees abel.tuter --item "Standard Laptop" --auth dev
nex access grant itil --group "Service Desk" --auth dev                # the plan; add --yes to grant
nex behavior field hold_reason --table incident -s <sys_id> --auth dev
```

Always name a record for a definite answer: without one the answer is at best "depends on the record". Granting and revoking
roles is the user's decision: show the plan, with how many users it reaches, before adding `--yes`. `check` needs the Access
Analyzer application on the instance.

### Workflow

Legacy workflows (the Workflow Editor's `wf_*` records, not Flow Designer). Edits happen on a
**draft** checked out to you, through the same server paths as the Workflow Editor; publish
writes to your current update set. Activity types differ per instance: read them with
`nex workflow definitions <type>` before adding one. The servicenow-skills `legacy-workflow`
skill covers the details.

```bash
nex workflow export "Laptop Request" -o laptop.json --auth dev        # read-only
nex workflow outline --file laptop.json [--analysis|--nodes|--mermaid] [--flow-hints]
nex workflow convert --file laptop.json --plan laptop.plan.json --fluent ./my-app

nex workflow checkout "Laptop Request" --auth dev
nex workflow definitions Timer --auth dev
nex workflow activity add -w "Laptop Request" -t Timer -n "Wait a day" --insert-after "Manager approval" \
    --var timer_type= --var duration="1 00:00:00" --auth dev
nex workflow validate "Laptop Request" --auth dev
nex workflow publish -w "Laptop Request" --auth dev
```

`outline` and `convert` take a workflow (exported from the instance) or `--file` with a saved
export, which needs no credentials. `convert --fluent <app>` writes
`src/fluent/flows/<name>.now.ts` (refusing to overwrite without `--force`); it builds as
generated, with `TODO(convert)` comments where design work remains.

#### `nex workflow create`

Create a complete workflow from a JSON specification file including activities and transitions.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--spec` | `-s` | string | yes | — | Path to workflow JSON spec file |

```bash
nex workflow create -s ./workflow-spec.json --auth dev
```

#### `nex workflow publish`

Validate and publish a workflow version: your checked-out draft of `--workflow`, or `--version-id`.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--workflow` | `-w` | string | one of these | — | Workflow name or sys_id; publishes your draft |
| `--version-id` | `-v` | string | one of these | — | Workflow version sys_id |
| `--start-activity` | `-s` | string | no | — | Start activity sys_id (sets it first; needs `--version-id`) |
| `--allow-warnings` | | boolean | no | false | Publish even when validation reports warnings |

```bash
nex workflow publish -w "Laptop Request" --auth dev
nex workflow publish -v <version-id> -s <start-activity-id> --auth dev
```

---

### XML

Export and import ServiceNow records as XML.

#### `nex xml export`

Export a single record as XML.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--table` | `-t` | string | yes | — | Table name |
| `--sys-id` | `-s` | string | yes | — | Record sys_id |
| `--output` | `-o` | string | no | stdout | File path for output |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex xml export -t sys_script_include -s abc123 -o ./export.xml --auth dev
```

#### `nex xml import`

Import XML records into an instance.

| Flag | Short | Type | Required | Default | Description |
|------|-------|------|----------|---------|-------------|
| `--file` | `-f` | string | yes | — | Path to XML file |
| `--table` | `-t` | string | yes | — | Target table |
| `--json` | `-j` | boolean | no | `false` | Output as JSON |

```bash
nex xml import -f ./records.xml -t sys_script_include --auth dev
```

---

## Workflow Guides

### 1. Flow Development Lifecycle

The complete develop-test-diagnose-iterate cycle:

```bash
# Step 1: Copy an existing flow to customize
nex flow copy -s global.change__standard -n "My Custom Flow" -t <scope-id> --auth dev
# Returns: newFlowSysId

# Step 2: Pull the flow source locally
now-sdk transform --flow <new-flow-sys-id>

# Step 3: Modify the pulled source in your project

# Step 4: Push changes back to the instance

# Step 5: Test the flow (doesn't require publishing)
nex flow test -f <flow-id> -o '{"record":"INC001"}' --auth dev
# Returns: contextId

# Step 6: Inspect what each action did
nex flow details -c <context-id> --auth dev

# Step 7: Check execution logs for errors/debug info
nex flow logs -c <context-id> --auth dev

# Step 8: If issues found, go back to Step 3 and iterate

# Step 9: Publish when ready for production
```

### 2. Flow Diagnostics Decision Tree

After executing a flow (`flow test`, `flow run`, `flow subflow`, or `flow action`), use this guide to diagnose:

| I need to know... | Command | What it shows |
|-------------------|---------|---------------|
| Did it succeed or fail? | `nex flow status -c <ctx>` | Quick state: COMPLETE, ERROR, IN_PROGRESS, etc. |
| What did each action do? | `nex flow details -c <ctx>` | Per-action breakdown: inputs, outputs, timing, state |
| Why did it fail? | `nex flow details -c <ctx>` then `nex flow logs -c <ctx>` | Details: which action failed. Logs: error messages |
| What were the outputs? | `nex flow outputs -c <ctx>` | Just the flow-level output values |
| What error message? | `nex flow error -c <ctx>` | Quick error lookup |
| Step-by-step debug trail | `nex flow logs -c <ctx> --order asc` | Chronological log entries |
| Most recent error only | `nex flow logs -c <ctx> --limit 5 --order desc` | Latest entries first |
| Full diagnostics (JSON) | `nex flow details -c <ctx> --json` | Complete structured data for analysis |

**Typical diagnostic sequence:**
```bash
# 1. Quick check
nex flow status -c <ctx> --auth dev
# If ERROR:
nex flow details -c <ctx> --auth dev   # See which action failed
nex flow logs -c <ctx> --auth dev      # See error details
# If COMPLETE:
nex flow details -c <ctx> --auth dev   # Verify all actions succeeded
nex flow outputs -c <ctx> --auth dev   # Check output values
```

### 3. Query & Investigate

Explore a table's structure and data:

```bash
# Step 1: Discover table schema
nex schema -t incident --include-choices --auth dev

# Step 2: Find specific columns
nex query columns -t incident -s "caller" --auth dev

# Step 3: Query records
nex query -t incident -q "active=true^priority=1" -f "number,short_description,state" -l 10 --auth dev

# Step 4: Count records matching criteria
nex aggregate count -t incident -q "active=true^priority=1" --auth dev

# Step 5: Group by field for breakdown
nex aggregate group -t incident -g priority --count -q "active=true" --auth dev
```

### 4. Testing

#### ATF Tests
```bash
# Run a single test by sys_id
nex atf -t <test-sys-id> --auth dev

# Run a test suite by name
nex atf -n "Incident Management Tests" --auth dev

# Run a test suite with JSON output for CI/CD
nex atf -s <suite-sys-id> --json --auth dev
```

#### Flow Testing
```bash
# Test → diagnose → iterate loop
nex flow test -f <flow-id> -o '{"record":"INC001"}' --auth dev
nex flow details -c <ctx> --auth dev
nex flow logs -c <ctx> --auth dev
```

### 5. Deployment

#### Update Sets
```bash
# Create a new update set for your changes
nex update-set create -n "FEAT-1234 My Feature" --auth dev

# Set it as current (all changes captured here)
nex update-set current -s <new-us-id> --auth dev

# Make changes...

# Inspect what's in the update set
nex update-set inspect -s <us-id> --auth dev

# Clone for backup before deploying
nex update-set clone -s <us-id> -n "FEAT-1234 Backup" --auth dev
```

#### Store Apps
```bash
# Search for available apps
nex store search -t "vulnerability" --auth dev

# Check for updates
nex store search --tab updates --auth dev

# Install an app
nex store install --app-id <app-id> -v 4.2.0 --auth dev

# Update an installed app
nex store update --app-id <app-id> -v 16.0.0 --auth dev
```

#### Company App Repository
```bash
# List available company apps
nex app repo-list --auth dev

# Install from company repo
nex app repo-install -s x_acme_my_app -v 1.2.0 --auth dev
```

### 6. Script Development

```bash
# Step 1: Pull a script from the instance
nex script-sync pull -n IncidentUtils -t sys_script_include -o ./scripts/IncidentUtils.js --auth dev

# Step 2: Edit locally with your IDE

# Step 3: Push back to instance
nex script-sync push -n IncidentUtils -t sys_script_include -f ./scripts/IncidentUtils.js --auth dev

# Step 4: Test with exec
nex exec global ./test-script.js --auth dev

# Or use REPL for quick testing
nex exec global --auth dev
```

### 7. Diagnostics

```bash
# Full health check
nex health check --auth dev

# Tail logs in real-time
nex log --auth dev

# Query syslog for recent errors
nex query syslog -q "level=error" -l 20 --auth dev

# Search code for patterns
nex search -t "getRowCount" --auth dev
```

### 8. Task Management

```bash
# Find a task
nex task find -n INC0010042 --auth dev

# Assign it
nex task assign -n INC0010042 -u admin -g "Network Team" --auth dev

# Add a comment
nex task comment -n INC0010042 -c "Investigating the reported issue" --auth dev

# Add a work note (internal only)
nex task comment -n INC0010042 -c "Root cause: DNS misconfiguration" --work-note --auth dev

# Resolve
nex task resolve -n INC0010042 --notes "Fixed DNS configuration. Service restored." --auth dev

# Close
nex task close -n INC0010042 --notes "Confirmed with caller. No recurrence." --auth dev

# Approve a change
nex task approve -n CHG0030002 -c "Reviewed and approved." --auth dev
```

---

## Decision Guide

### "I want to..."

| Goal | Command | Key Flags |
|------|---------|-----------|
| Query any table | `nex query -t <table>` | `-q` query, `-f` fields, `-l` limit, `--display-value` |
| Count records | `nex aggregate count -t <table>` | `-q` to filter |
| Get statistics (AVG, SUM, etc.) | `nex aggregate query -t <table>` | `--avg`, `--sum`, `--min`, `--max`, `--count` |
| Group records by field | `nex aggregate group -t <table> -g <field>` | `--count`, `--having` |
| Discover table structure | `nex schema -t <table>` | `--include-choices`, `--include-relationships` |
| Explain a field | `nex schema field -t <table> -f <field>` | |
| Find an application | `nex query app -s <name>` | `--active` |
| Run a script | `nex exec <scope> <file>` | `-p` for params |
| Start a REPL | `nex exec <scope>` | (no file arg) |
| Test a flow (draft) | `nex flow test -f <id> -o '{...}'` | `--scope`, `--json` |
| Run a published flow | `nex flow run -n <name>` | `-i` inputs, `-m` mode |
| Check flow result | `nex flow details -c <ctx>` | `--json` for programmatic parsing |
| See flow errors | `nex flow error -c <ctx>` or `nex flow logs -c <ctx>` | `--limit`, `--order` |
| Copy a flow | `nex flow copy -s <src> -n <name> -t <scope>` | |
| Run ATF tests | `nex atf -t <test-id>` or `-n <suite-name>` | `--json` for CI/CD |
| Search code | `nex search -t <term>` | `-s` scope, `-g` group |
| Install a store app | `nex store install --app-id <id> -v <ver>` | `--demo-data` |
| Install from company repo | `nex app repo-install -s <scope>` | `-v` version |
| Bulk update safely | `nex bulk update -t <tbl> -q <q> -d '{...}'` | `--confirm` to execute |
| Bulk delete safely | `nex bulk delete -t <tbl> -q <q>` | `--confirm` to execute |
| Create update set | `nex update-set create -n <name>` | `-d` description |
| Export a record | `nex xml export -t <tbl> -s <id>` | `-o` file output |
| Pull a script | `nex script-sync pull -n <name> -t <type>` | `-o` output path |
| Push a script | `nex script-sync push -n <name> -t <type> -f <file>` | |
| Check instance health | `nex health check` | `--json` |
| See active cluster transactions | `nex transaction list` | `-q` query, `-l` limit, `--timeout-ms`, `--json` |
| Kill one selected transaction | `nex transaction kill -t <sys-id>` | `--confirm` required; verify with a later list |
| Tail live logs | `nex log` | `-f` filter, `-i` interval |
| Add a task comment | `nex task comment -n <number> -c <text>` | `--work-note` |
| Resolve an incident | `nex task resolve -n <number> --notes <text>` | `--close-code` |
| Approve a change | `nex task approve -n <number>` | `-c` comments |

---

## CLI-Specific Patterns

### Shell Quoting for JSON Arguments

```bash
# Single quotes around JSON values
nex flow test -f <id> -o '{"record":"INC001"}' --auth dev

# Escaped inner quotes if needed
nex bulk update -t incident -q "active=true" -d '{"short_description":"Updated via CLI"}' --auth dev

# For complex JSON inputs, write to a temp file first
echo '[{"table":"incident","data":{"short_description":"Test","priority":"3"}}]' > /tmp/batch.json
nex batch create -f /tmp/batch.json --auth dev
```

### Chaining Commands with JSON Output

```bash
# Get a context ID from flow test and use it with flow details
CTX=$(nex flow test -f <id> -o '{}' --json --auth dev | jq -r '.contextId')
nex flow details -c "$CTX" --auth dev

# Count then query if count is small
COUNT=$(nex aggregate count -t incident -q "priority=1" --json --auth dev | jq -r '.count')
echo "Found $COUNT P1 incidents"
nex query -t incident -q "priority=1" -l "$COUNT" --auth dev
```

### Dry-Run Safety Pattern

Bulk operations (`bulk update`, `bulk delete`) are **dry-run by default**:

```bash
# Step 1: Preview (dry run — no changes made)
nex bulk update -t incident -q "active=true^priority=5" -d '{"priority":"4"}' --auth dev
# Output: "Records that would be updated: 23"

# Step 2: Execute (only if preview looks correct)
nex bulk update -t incident -q "active=true^priority=5" -d '{"priority":"4"}' --confirm --auth dev
```

### Polling Flags for Long-Running Operations

Some commands (`store install`, `store update`, `app repo-install`, `atf`) are long-running:

```bash
# Wait for completion (default)
nex store install --app-id <id> -v 4.2.0 --auth dev

# Custom polling and timeout
nex store install --app-id <id> -v 4.2.0 --poll-interval 10000 --timeout 3600000 --auth dev

# Don't wait (fire and forget)
nex store install --app-id <id> -v 4.2.0 --no-wait --auth dev
```

### Common Errors and Resolution

| Error | Cause | Resolution |
|-------|-------|------------|
| `Missing required flag: --auth` | No auth alias provided | Add `--auth <alias>` to the command |
| `Auth alias "xxx" not found` | Alias not configured | Run `nex auth doctor`, then `nex auth add <instance> --alias xxx` or `nex auth import --from now-sdk` |
| `Invalid context ID format` | Context ID not 32-char hex | Use the full 32-character sys_id from the execution result |
| `ECONNREFUSED` | Instance unreachable | Check instance URL and network connectivity |
| `401 Unauthorized` | Invalid credentials | Sign in again: `nex auth add <instance> --alias <alias>` |
| `ACL restriction` | Insufficient permissions | Ensure the authenticated user has required roles |

### REPL Mode

`nex exec <scope>` without a file argument starts an interactive REPL:

```bash
nex exec global --auth dev
# > gs.print(gs.now())
# 2026-03-10 12:00:00
# > var ga = new GlideAggregate('incident'); ga.addAggregate('COUNT'); ga.query(); ga.next(); gs.print(ga.getAggregate('COUNT'));
# 156
```
