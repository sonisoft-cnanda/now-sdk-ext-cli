# Authoring flows with nex

`nex flow create`, `update`, `export`, `publish`, `health`, `why`, `runs`, `report`, `test-record`, `settings`,
`copy-verified`, `unlock`, `delete` and `nex flow action-type …` author and manage Flow Designer flows,
subflows and custom actions. They call the same endpoints Workflow Studio uses while you edit, and core
(`@sonisoft/now-sdk-ext-core`, from 6.20.0) reads back the writes it can prove (see below for which; custom-action
activation is the exception). The manifest format, the
data pills and what has been verified on a live instance are described in core's guide, `docs/FlowAuthoring.md`.

These commands write to the instance. Use a developer instance and a scratch update set.

## Before you start: the update set

Flow Designer captures a save in your **current** update set, some seconds after the save. So:

1. Create or pick an In progress update set that is not a Default set, and make it current:
   `nex update-set create …`, then `nex update-set use <sys_id>`.
2. Keep it current until the command has reported the capture.

nex never switches the update set inside these commands. Pass `--update-set <sys_id>` (to `create`, `update`,
`publish`, `copy-verified`, `delete` or an `action-type` write) to have a write refused when your current set is
not that one. `create`, `update` and `publish --flow` save a version and print one capture line:

```text
Update set: captured in STORY-42 P1 incident flow (…) as sys_hub_flow_<id>, version <id>, after 3 poll(s)
```

or a warning such as `WARNING: update-set capture stale: …`. For these a warning does not change the exit code:
the save itself succeeded. `publish --no-verify-capture` skips the check. The other writes differ:

| Command | Read back | Capture |
| --- | --- | --- |
| `copy-verified` | yes, versioned | verified; a copy that is not captured **fails** (exit 1) |
| `action-type create`, `action-type update` | yes | capture line; a warning when not captured |
| `publish --action` | no: the instance's answer per action is printed | no capture line |
| `settings --write` | yes (exit 1 when not verified) | not claimed |
| `delete`, `action-type delete` | read back as gone | the DELETE row is not verified |
| `unlock --confirm` | the lease is read before and after | none (nothing is captured) |

`delete` and `unlock` only preview without `--confirm <sys_id>`. `action-type delete` has no preview: it
requires `--confirm <sys_id>`.

## Create, edit, publish, verify

`flow.json`:

```json
{
  "name": "P1 incident note",
  "scope": "global",
  "trigger": { "type": "record_create", "table": "incident", "condition": "priority=1" },
  "actions": [
    { "order": 1, "type": "Log", "inputs": { "log_level": "info", "log_message": "P1 opened: {{Created_1.current.number}}" } }
  ]
}
```

```bash
# 1. Plan it, then create the draft
nex flow create --file flow.json --dry-run --auth dev
nex flow create --file flow.json --auth dev
#   Created draft flow "P1 incident note" (<sys_id>)
#   Version: Autosave <sys_id>
#   Edit lease: released
#   Update set: captured in …

# 2. Edit it with a partial manifest; preview first
echo '{"trigger":{"condition":"priority=2"}}' > changes.json
nex flow update --flow "P1 incident note" --file changes.json --preview --auth dev
#   trigger.condition: "priority=1" -> "priority=2"
#   Preview only; nothing written.
nex flow update --flow "P1 incident note" --file changes.json --auth dev

# 3. Or edit an export and feed it back: only what you changed is written
nex flow export --flow "P1 incident note" --out flow-export.json --auth dev
nex flow update --flow "P1 incident note" --file flow-export.json --auth dev

# 4. Publish it, and check it can run
nex flow publish --flow "P1 incident note" --auth dev
nex flow health --flow "P1 incident note" --auth dev

# 5. Verify it on a record: why would it run, test it for real, and read the run
nex flow why --flow "P1 incident note" --record incident:INC0010001 --auth dev
nex flow test-record --flow "P1 incident note" --record <incident sys_id> --wait --auth dev
nex flow runs --flow "P1 incident note" --auth dev
nex flow report --context-id <context sys_id> --auth dev
```

An export writes a value as `[redacted]` when its field is of a password type, has a credential-like name or
has no known type, and lists them on stderr (`masked` in `--json`). `flow create` and `flow update` refuse a file
that still has one: put the real value there, or remove the entry (an update keeps what the file leaves out). A
value that is just a data pill is kept. Text inside other values (scripts, URLs, comments) is not searched, so
treat exports, and `action-type show --json`, as sensitive.

A published flow is edited only with `--allow-published`: the edit changes its working copy, the published
version keeps running, and `nex flow publish` makes the edit live.

## Clean up

```bash
nex flow delete --flow <sys_id> --auth dev                      # preview: what it owns
nex flow delete --flow <sys_id> --confirm <sys_id> --auth dev   # delete (add --allow-active for an active flow)
```

If `nex flow update` reports that an edit session exists and it is your own (a closed Flow Designer tab, an
interrupted command), release it with `nex flow unlock --flow <sys_id> --confirm <sys_id>`.

## Scripts and agents

Every command takes `--json` and prints one JSON document: core's result, with large payloads (definitions,
raw responses, patch documents) left out unless `--full`.

`flow update` always omits these payloads and raw plan internals, even with `--full`. Both preview and save
show `[redacted]` for **both** sides of any change marked sensitive by core (for example, a password input
or a field whose saved type is unknown). This applies to text and to `changes` and `plan.changes` in JSON.
Ordinary changes remain visible. The manifest sent to the updater is not modified. Sensitive updates withhold
free-form warning details; update errors report status metadata rather than provider messages or read-back values.

Exit code 1 means: the flow was not created, a health
check is not ok, a test run did not pass (with `--wait`: was not seen to pass, including a timeout or an
unreadable run context, even when the dispatch answer reported a pass), an activation entry failed, or a
settings write was not verified. `test-record` does not return or print the `--inputs` it sent; because the
instance can echo them back, an output equal to a supplied input value, and any supplied input string that
appears verbatim (or JSON-escaped) in an output, an output name or error text, is shown as
`[hidden: --inputs value]` (a hidden output name is numbered when it would repeat one). Input strings shorter
than 4 characters are hidden only where a whole text equals one, and empty values never match. A value the
instance re-encodes, truncates or splits is not recognised. Outputs of a password type, with a credential-like
name or not declared by the flow are shown as `[redacted]`. `action-type test` follows the same rules. A flag error when `--inputs` was given
is reported without the original parser message or argv. `settings` without a level returns `{target, setting}`, with
`setting` null when the target has no settings row.
Errors carry a `code` (for example `flow_published`, `lock_refused`, `update_set_mismatch`,
`confirmation_mismatch`) and suggestions.

## Policy

`--read-only` refuses every write and allows `export`, `health`, `why`, `runs`, `report`, `update --preview`,
`settings` without `--write`, and the previews of `delete` and `unlock`. `--deny-execute` refuses `publish`,
`test-record`, and saving or testing a custom action, while still allowing draft authoring.
