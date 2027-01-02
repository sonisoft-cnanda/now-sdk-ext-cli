import type {Workflow} from './workflows.js'

export const engineeringWorkflows: Workflow[] = [
  {
    description: 'Trace field ACLs and inherited roles.',
    keywords: ['field access', 'permissions', 'denied', 'ACL precedence', 'inherited roles'],
    name: 'diagnose-access',
    steps: [
      {
        check: 'In operations[].rules, separate table from field rules, including parent and wildcard names. --used retains use="unclear" as well as "used". Compare decisionType, roles, hasCondition and hasScript. Check operations[].hidden, hiddenRoles on each rule and notes before interpreting gaps.',
        command: 'access rules',
        example: 'nex access rules incident.state --operation write --used --auth dev --read-only --json',
        when: 'Confirm the authorized alias instead of dev, the affected user, record class, field and operation. Use read for a missing value or write for an edit problem.',
      },
      {
        check: 'Confirm user.userName. Match roles[].role to the ACL role and trace paths[].group and paths[].roles through group grants and role containment. A matching role does not resolve a condition, script or deny-unless rule.',
        command: 'access roles',
        example: 'nex access roles abel.tuter --role itil --auth dev --read-only --json',
        when: 'If a candidate names a role and you have user_admin or admin, substitute the affected username and that role.',
      },
    ],
    stopWhen: [
      'Stop without authorization or if the target is ambiguous. Report candidates and unreadable evidence, not a user decision. A form restriction alone does not prove an ACL denial.',
      'For a record-specific verdict, request the sys_id and separate explicit authorization. Access check requires admin and execute permission; its default record read also switches users and requires write permission. Do not run it here.',
    ],
  },
  {
    description: 'Find rules and flows that may run on save.',
    keywords: ['automation', 'business rules', 'flow triggers', 'scripts', 'unexpected update'],
    name: 'investigate-automation',
    steps: [
      {
        check: 'Compare categories[].items[].configuration with the operation, timing and changed field. Keep inherited items; check table and scope. Active items are the default. Global business rules are omitted unless you add --include-global. Inspect visibility, warnings and category status. Continue nextCursor with --cursor, that one --category and the same filters.',
        command: 'behavior',
        example: 'nex behavior --table incident --category business_rules --category flows --auth dev --read-only --json',
        when: 'Confirm the authorized alias instead of dev, the record class and whether the change followed an insert or update.',
      },
      {
        check: 'Look for the field assignment and the conditions guarding it in items[].scriptFields. For a flow, use its reference and --details definitions instead. Check warnings and remainingReferences; retry omitted references in smaller batches or raise --max-bytes.',
        command: 'behavior details',
        example: 'nex behavior details --reference business_rules:sys_script:0123456789abcdef0123456789abcdef --details scripts --auth dev --read-only --json',
        when: 'For a plausible candidate, join its reference.kind, sourceTable and sysId with colons. Use the metadata ID, not the changed record ID.',
      },
    ],
    stopWhen: [
      'Without authorization, stop. If results are incomplete, identify the missing coverage rather than ruling out automation.',
      'Report the candidate reference and matching conditions. Configuration does not prove that a rule ran or a flow caused the change. Ask for runtime evidence before attributing cause.',
    ],
  },
  {
    description: 'Compare field changes with record notes.',
    keywords: ['audit trail', 'who changed', 'old value', 'work notes', 'comments'],
    name: 'investigate-history',
    steps: [
      {
        check: 'Check record.exists and notes. Read changes[] newest first: changedOn is UTC, user is the recorded actor and oldValue/newValue are stored values, not labels. If hasMore, raise --limit up to 200 or narrow with --since. Audit entries can survive deletion.',
        command: 'record history',
        example: 'nex record history --table incident --sys-id 0123456789abcdef0123456789abcdef --field state --auth dev --read-only --json',
        when: 'Confirm the authorized alias instead of dev, the record’s own class, sys_id and field. Reading sys_audit requires admin.',
      },
      {
        check: 'Compare entries[].createdOn (UTC) and createdBy with the change. Read element and value for context, not proof of cause. Check notes and hasMore. There is no --since filter here; compare times locally.',
        command: 'record journal',
        example: 'nex record journal --table incident --sys-id 0123456789abcdef0123456789abcdef --field work_notes --auth dev --read-only --json',
        when: 'Only if the record still exists and journal context is needed and authorized. Use the same sys_id and choose work_notes or comments.',
      },
    ],
    stopWhen: [
      'Stop without authorization or a confirmed record identity. Report the observed transition and time without exposing unrelated journal text.',
      'Empty history does not prove no change. Flag visibility and audit coverage gaps: unaudited fields, import sets, update sets, XML imports and upgrades can leave no audit rows.',
      'For a rule revision, use nex record versions with the customization’s table and sys_id, not the incident ID. Check versions[].state, not just the newest number. The version author is not necessarily the audit actor; a revision does not prove execution. Do not revert.',
    ],
  },
  {
    description: 'Review create ACLs without inserting.',
    keywords: ['create access', 'insert permission', 'table ACL', 'Access Analyzer'],
    name: 'verify-create-access',
    steps: [
      {
        check: 'In acls[], separate the exact table name from table.* and individual fields. Compare decisionType, roles[].role, condition, script and adminOverrides. This list excludes parent ACLs and does not cover all wildcards. A count of zero is not a grant or a denial.',
        command: 'acl list',
        example: 'nex acl list --table incident --type record --operation create --active --auth dev --read-only --json',
        when: 'Confirm the authorized alias instead of dev, the user who would create the record and the exact target table. Check create, not write.',
      },
      {
        check: 'Verify user.userName and compare roles[].role and paths[] with the visible requirements. Report direct and inherited matches separately from unresolved conditions and scripts. The caller’s own access is not evidence of the target user’s access.',
        command: 'access roles',
        example: 'nex access roles abel.tuter --auth dev --read-only --json',
        when: 'If roles matter and you have user_admin or admin, substitute the target username.',
      },
    ],
    stopWhen: [
      'Stop without authorization or a confirmed user and table. Read-only inspection cannot verify effective create access. Do not try an insert.',
      'For a user decision, request separate explicit authorization for access check (admin and execute permission required). Do not run it here. The scope is that user and table, operation create, without --sys-id.',
      'If given a report, inspect the create entry in operations[]. Treat depends_on_record, not_evaluated or a missing decision as unresolved. Exit 1 means incomplete, not denied. Even an allow does not validate a payload or guarantee insertion.',
    ],
  },
  {
    description: 'Check staging headers and visible maps.',
    keywords: ['staging table', 'import set', 'transform maps', 'headers'],
    name: 'preflight-import',
    steps: [
      {
        check: 'Check table, status and warnings. Follow superClass with the same command until sys_import_set_row is confirmed as an ancestor. Match headers to fields[].name first, then to unique labels. Flag unknown, ambiguous or duplicate mappings. Inherited system fields are not automatically valid import targets.',
        command: 'schema',
        example: 'nex schema --table u_asset_stage --auth dev --read-only --json',
        when: 'Confirm the authorized alias instead of dev and a staging table name. Use only sanitized headers; do not send sample rows.',
      },
      {
        check: 'Review mapping and active maps. Header matches do not validate values, references or write access.',
        command: 'import-set check',
        example: 'nex import-set check --table u_asset_stage --file assets.csv --auth dev --read-only --json',
        when: 'If given an authorized local CSV with 1–500 data rows, substitute its path and the verified staging table. Row values stay local.',
      },
      {
        check: 'Verify matchedBy is source_table. Compare active, target_table and order. Review entries for coalesce and date_format. Scripts may change outcomes.',
        command: 'import-set maps',
        example: 'nex import-set maps u_asset_stage --auth dev --read-only --json',
        when: 'After confirming ancestry, substitute the staging table name.',
      },
    ],
    stopWhen: [
      'Stop without authorization, confirmed ancestry, clear headers or a visible active map for the intended target. Missing rows do not rule out ACL-hidden maps.',
      'Do not load or transform. These reads cannot establish write access, date interpretation, matching existing rows or a successful import.',
    ],
  },
]
