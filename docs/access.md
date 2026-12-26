# Access diagnostics

Use `--auth` to select the instance. Add `--json` for core results on stdout; warnings and remediation go to stderr.

```sh
nex access check --user abel.tuter --table incident --record "$id" --operations read,write --with-role itil --auth dev
nex access run --user abel.tuter --table incident --record "$id" --field state --auth dev
nex access analyses --offset 20 --limit 20 --auth dev
nex access analysis "$analysis_id" --auth dev
nex acl for incident.state --auth dev
nex access field-why incident.state --record "$id" --auth dev
nex access roles abel.tuter --why --auth dev
nex access role-holders itil --effective --auth dev
nex access sign-in abel.tuter --auth dev
nex access criteria abel.tuter --item 'Standard Laptop' --auth dev
nex access item-criteria 'Standard Laptop' --user abel.tuter --auth dev
nex access criteria abel.tuter --kb IT --auth dev
nex access criteria abel.tuter --article KB0010004 --auth dev
```

`check` also accepts `USER TABLE -s ID -o read -o write`. A refusal is an answer, not an error. Exit 1 means the report is incomplete (including an unevaluated operation for the user or comparison role, missing requested read or save, or truncated query rules), or the command failed. A table-level “depends on the record” is a conditional answer. Specify the record's own table for a definite verdict. If Access Analyzer is missing, the error includes App Manager and manual inspection commands. Those checks are not a substitute for a verdict.

`run` requires a record and defaults to no impersonated read. Both commands require execute permission; `--save` also writes analysis history. The list can page within the newest 200 analyses (`offset + limit <= 200`). `access rules TABLE FIELD`, `behavior field FIELD -t TABLE -s ID`, `access holders` and `access sees` remain available. The item check includes both Available for and Not available for criteria, evaluated for the named user.

## Read as a user

```sh
nex access read-as abel.tuter incident --query 'active=true^priority=1' --fields number,caller_id.name --limit 10 --auth dev
```

This dedicated command issues only a table GET. Use comma-separated field names and literal equality filters joined with `^`; scripts and arbitrary encoded expressions are not accepted. The instance logs impersonation. Core requires write permission for the session switch itself, so `--read-only` or `--deny-write` will block it. The separate read-only session ends after the read, including on failure. On Ctrl-C, wait for cleanup (exit 130). No global impersonation or impersonated writes are available. `check` also performs a real read for a record unless `--no-read` is given. Do not combine impersonation with `--elevate`.

## Reviewing changes

```sh
nex access grant-role itil --user abel.tuter --auth dev
nex access grant-group-role itil --group 'Service Desk' --auth dev
nex access contain-role catalog --in-role itil --update-set "$set_id" --auth dev
nex access revoke-role itil --user abel.tuter --auth dev
nex access unlock abel.tuter --auth dev
```

Preview first. Review the targets, skipped entries and reach before running the printed `--yes` command. The general `grant` and `revoke` commands support all three recipient types. For **every** revoke, `--yes` requires `--expect-count N` matching the current number of direct changes (`changes.length`), not skipped entries or users reached indirectly. A mismatch stops before apply. Re-preview if the plan changed; a count alone cannot identify recipients. Partial failures exit 1; inspect the result before retrying.

## Metadata fields

`metadata insert` and `metadata update` check supplied fields, including JSON file input. Unknown fields warn; if all fields are unknown or a condition uses display text instead of an encoded query, the write stops. If the dictionary is unavailable the command warns and continues; policy refusals still stop execution. To check separately, use `nex behavior check-fields sys_ui_policy --data '{"conditions":"active=true"}' --auth dev`.
