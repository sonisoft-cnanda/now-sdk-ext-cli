/**
 * The root help: every command, grouped by what the caller wants to do.
 *
 * oclif's default root help is an alphabetical list of topics, which names 11 of 136 commands and leaves the rest
 * behind a topic the reader has to guess. An agent reads this page first and usually opens one more, so the
 * routing has to happen here: the purpose-built commands first, the general ones (`query`, `exec`) described as
 * what they are, and the lines an agent would otherwise get wrong said outright (`log` does not return; `bulk`
 * is a dry run).
 *
 * Hand-written on purpose. A row's text is routing advice across several commands, which no single command's
 * metadata can supply. Two things keep it honest:
 *   - a command that no row covers is still listed, under MORE COMMANDS, so nothing is ever unreachable;
 *   - the help-contract test fails when that section is not empty, or when a row names a command that is gone.
 *
 * Keep rows short. The whole page is budgeted (see the test) to stay well inside what agent harnesses keep of a
 * command's output.
 */

export interface MapRow {
  /**
   * The command ids this row covers, in oclif's colon form. `aggregate:*` covers the direct children of a topic;
   * `workflow:activity:*` works at any depth. A bare id covers that command only.
   */
  ids: string[]
  /** What the reader types after `nex`: `aggregate count|query|group`. */
  label: string
  text: string
}

export interface MapSection {
  rows: MapRow[]
  /** After the title: `read-only`, `writes`. */
  tag?: string
  title: string
}

export const INTRO = 'work with a ServiceNow instance: inspect tables, change records, diagnose access and run scripts.'

export const NOTES = [
  'Commands that talk to an instance take --auth <alias>; the default alias is used when it is left out.',
  '--read-only prevents instance changes. --json prints one JSON document on stdout.',
  'Exit codes: 0 done, 1 failed, 2 fix the command line, 3 no usable credential, 4 refused by policy.',
]

export const TASK_MAP: MapSection[] = [
  {
    rows: [
      {ids: ['instance'], label: 'instance', text: 'Where am I? User and roles, current application and update set, what I may change.'},
      {ids: ['auth:list'], label: 'auth list', text: 'Which instances can I reach, and which alias is the default?'},
      {ids: ['health:check'], label: 'health check', text: 'Is the instance up? Version, cluster nodes, stuck jobs.'},
      {ids: ['policy:status'], label: 'policy status', text: 'What may this invocation change on the instance, and why?'},
      {ids: ['commands'], label: 'commands', text: 'Every command on one line with its effect. Try --search columns.'},
      {ids: ['skills'], label: 'skills', text: 'Field rules? nex skills diagnose-field. Proposed data? nex skills preflight-payload.'},
    ],
    title: 'START HERE',
  },
  {
    rows: [
      {ids: ['table'], label: 'table', text: 'Start here. Everything on a table in one call. --search finds a table by its label.'},
      {ids: ['schema'], label: 'schema', text: 'The columns (fields) of a table, inherited ones included; --search finds one by name.'},
      {ids: ['schema:field'], label: 'schema field', text: 'One column in depth, with its choice values. Works for an inherited column.'},
      {ids: ['behavior', 'behavior:details'], label: 'behavior, behavior details', text: 'Rules, client scripts, policies and flows on a table; details shows their scripts.'},
      {ids: ['behavior:field', 'behavior:check-fields'], label: 'behavior field|check-fields', text: 'Why a field is read-only or hidden; check field names before writing.'},
      {ids: ['acl:list', 'acl:show', 'acl:for'], label: 'acl list|show|for', text: 'Access controls on a table or field, and the roles that pass them.'},
      {ids: ['metadata:choice:get'], label: 'metadata choice get', text: "A column's choice list in order, also for an inherited column (incident state)."},
      {ids: ['metadata:layout:get', 'metadata:list-layout:get'], label: 'metadata layout get, list-layout get', text: "A form's sections (--table) or one section's layout; a list view's columns."},
    ],
    tag: 'read-only',
    title: 'UNDERSTAND A TABLE',
  },
  {
    rows: [
      {ids: ['query'], label: 'query', text: 'Records from any table, filtered by an encoded query. The general-purpose reader.'},
      {ids: ['aggregate:*'], label: 'aggregate count|query|group', text: 'COUNT, AVG, MIN, MAX, SUM on the server, or by group. Count with this, not with query.'},
      {ids: ['task:find'], label: 'task find', text: 'One task (incident, change, problem …) by its number, such as INC0010001.'},
      {ids: ['query:syslog'], label: 'query syslog', text: 'System log entries, once. (nex log tails live and does not return.)'},
      {ids: ['search', 'search:groups', 'search:tables'], label: 'search, search groups|tables', text: 'Find text in scripts; list code search groups and tables.'},
      {ids: ['record:history', 'record:journal', 'record:versions'], label: 'record history|journal|versions', text: 'Who changed what on a record; comments and work notes; versions of a customization.'},
      {ids: ['record:references'], label: 'record references', text: 'What refers to a record. Look before you delete it.'},
      {ids: ['record:deleted'], label: 'record deleted', text: 'Deleted records: who, when, and whether each can be restored.'},
      {ids: ['attachment:list', 'attachment:get'], label: 'attachment list|get', text: "Attachments on a record; one attachment's details."},
      {ids: ['xml:export'], label: 'xml export', text: 'One record as XML.'},
      {ids: ['import-set:*'], label: 'import-set maps|runs|show|check', text: 'Date formats, run errors, row status, CSV headers.'},
    ],
    tag: 'read-only',
    title: 'READ RECORDS',
  },
  {
    rows: [
      {ids: ['task:comment', 'task:assign', 'task:resolve', 'task:close', 'task:approve'], label: 'task comment|assign|resolve|close|approve', text: 'Work a task by its number.'},
      {ids: ['batch:*'], label: 'batch create|update', text: 'Create or update the records listed in a JSON file. Also how to create a single record.'},
      {ids: ['bulk:*'], label: 'bulk update|delete', text: 'Change every record that matches a query. A dry run unless --confirm.'},
      {ids: ['record:undelete', 'record:revert', 'exec:rollback'], label: 'record undelete|revert, exec rollback', text: 'Undo a delete, an edit to a customization, or a recorded script run.'},
      {ids: ['attachment:upload'], label: 'attachment upload', text: 'Attach a file to a record.'},
      {ids: ['xml:import'], label: 'xml import', text: 'Load records from an XML file.'},
    ],
    tag: 'writes',
    title: 'CHANGE RECORDS',
  },
  {
    rows: [
      {ids: ['update-set', 'update-set:create', 'update-set:use', 'update-set:current', 'update-set:restore'], label: 'update-set, update-set create|use|current|restore', text: 'Create with --description (ticket, what and why); use to select.'},
      {ids: ['update-set:inspect', 'update-set:export', 'update-set:complete', 'update-set:clone'], label: 'update-set inspect|export|complete|clone', text: 'See what a set holds; export it as XML; close it; copy it.'},
      {ids: ['update-set:move', 'update-set:move-capture', 'update-set:recapture'], label: 'update-set move|move-capture|recapture', text: 'Move captures between sets; capture a record anew.'},
      {ids: ['update-set:sources', 'update-set:retrieve', 'update-set:load', 'update-set:retrieved', 'update-set:preview', 'update-set:problems', 'update-set:decide', 'update-set:commit', 'update-set:compare'], label: 'update-set retrieve|load|preview|commit', text: 'Move a finished set to another instance.'},
      {ids: ['upgrade:customizations', 'upgrade:skipped', 'upgrade:retain', 'upgrade:revert'], label: 'upgrade customizations|skipped', text: 'What was customized; what an upgrade skipped because of it.'},
      {ids: ['scope', 'scope:set'], label: 'scope, scope set', text: 'Show or switch the current application scope.'},
      {ids: ['metadata:insert', 'metadata:update', 'metadata:delete'], label: 'metadata insert|update|delete', text: 'Any application file (script include, business rule, UI action …), via its form.'},
      {ids: ['metadata:column:*', 'metadata:choice:set', 'metadata:choice:remove'], label: 'metadata column add|remove, choice set|remove', text: 'Table columns and choice values.'},
      {ids: ['metadata:layout:set', 'metadata:list-layout:set'], label: 'metadata layout|list-layout set', text: 'Form section layout; list view columns.'},
      {ids: ['acl:create', 'acl:update', 'acl:delete', 'acl:add-role', 'acl:remove-role'], label: 'acl create|update|delete|add-role|remove-role', text: 'Access controls. Elevates to security_admin for the run.'},
      {ids: ['script-sync:*'], label: 'script-sync pull|push|sync', text: 'Keep script records in step with local files.'},
      {ids: ['search:add-table'], label: 'search add-table', text: 'Add a table to a code search group.'},
    ],
    tag: 'writes, captured in update sets',
    title: 'BUILD AND CONFIGURE',
  },
  {
    rows: [
      {ids: ['flow:run', 'flow:subflow', 'flow:action'], label: 'flow run|subflow|action', text: 'Run a published flow, subflow or action.'},
      {ids: ['flow:test-record', 'flow:test'], label: 'flow test-record|test', text: 'Try a flow, published or not. test-record takes a record and says pass or fail.'},
      {ids: ['flow:runs', 'flow:why'], label: 'flow runs|why', text: 'Find runs; why a flow did or did not run for a record. Read-only.'},
      {ids: ['flow:report', 'flow:status', 'flow:details', 'flow:logs', 'flow:outputs', 'flow:error'], label: 'flow report|status|details|logs|outputs|error', text: 'One run by its context id. report: which step failed.'},
      {ids: ['flow:cancel', 'flow:message'], label: 'flow cancel|message', text: 'Stop a run; send a message to a waiting one.'},
      {ids: ['flow:definition', 'flow:export'], label: 'flow definition|export', text: 'What a flow is made of; a flow as a JSON file to edit. Read-only.'},
      {ids: ['flow:create', 'flow:update', 'flow:copy', 'flow:copy-verified', 'flow:publish', 'flow:delete'], label: 'flow create|update|copy|copy-verified|publish|delete', text: 'Build, change or copy a flow (a draft); make it live.'},
      {ids: ['flow:health', 'flow:settings', 'flow:unlock'], label: 'flow health|settings|unlock', text: 'Can a flow run? What its runs record; release your stale edit lock.'},
      {ids: ['flow:action-type:*'], label: 'flow action-type show|create|update|test|delete|list-step-types', text: 'Define a custom action.'},
      {ids: ['flow:debug:run'], label: 'flow debug run', text: "Run to a breakpoint, report each step's data, then end the run."},
      {ids: ['flow:debug', 'flow:debug:start', 'flow:debug:step', 'flow:debug:resume', 'flow:debug:skip-all', 'flow:debug:inspect', 'flow:debug:break', 'flow:debug:cancel', 'flow:debug:list'], label: 'flow debug start|step|resume|skip-all|inspect|break|cancel|list', text: 'Step through a run, one command at a time.'},
      {ids: ['workflow:list', 'workflow:show', 'workflow:outline', 'workflow:export', 'workflow:definitions', 'workflow:validate', 'workflow:convert'], label: 'workflow list|show|outline|export|definitions|validate|convert', text: 'Read legacy (Workflow Editor) workflows.'},
      {ids: ['workflow:new', 'workflow:create', 'workflow:checkout', 'workflow:discard', 'workflow:publish'], label: 'workflow new|create|checkout|discard|publish', text: 'Create, check out and publish legacy workflows.'},
      {ids: ['workflow:activity:*', 'workflow:condition:*', 'workflow:transition:*'], label: 'workflow activity|condition|transition add|update|remove', text: 'Edit a checked-out draft.'},
      {ids: ['atf'], label: 'atf', text: 'Run an ATF test or suite and report the result.'},
      {ids: ['schema:validate-catalog'], label: 'schema validate-catalog', text: 'Check a catalog item for configuration mistakes. Read-only.'},
      {ids: ['exec:fix-script'], label: 'exec fix-script', text: 'Run a fix script stored on the instance. A preview unless --yes.'},
      {ids: ['exec'], label: 'exec', text: 'Run a JavaScript file as Scripts - Background does, when nothing above fits.'},
    ],
    tag: 'runs code on the instance unless marked read-only',
    title: 'AUTOMATE AND TEST',
  },
  {
    rows: [
      {ids: ['query:app'], label: 'query app', text: 'Find an installed application or plugin by name. Read-only.'},
      {ids: ['store:search'], label: 'store search', text: 'Search the ServiceNow Store. Read-only.'},
      {ids: ['store:install', 'store:update', 'store:repair'], label: 'store install|update|repair', text: 'Install, update or repair a Store application.'},
      {ids: ['app:repo-list', 'app:repo-install'], label: 'app repo-list|repo-install', text: 'List and install applications from your company repository.'},
      {ids: ['app:install', 'store:validate'], label: 'app install, store validate', text: 'Install several applications from a batch file; check that file first.'},
      {ids: ['app:uninstall', 'app'], label: 'app uninstall', text: 'Remove an application. (nex app alone does the same.)'},
    ],
    title: 'APPLICATIONS',
  },
  {
    rows: [
      {ids: ['access:*'], label: 'access check|rules|sees|read-as', text: 'Explain a denial or visibility; read as another user. See access --help for more.'},
      {ids: ['access:roles', 'access:holders', 'access:grant', 'access:revoke', 'access:sign-in', 'access:unlock'], label: 'access roles|holders|grant|revoke', text: 'Trace or change roles. access sign-in diagnoses login; access unlock restores it.'},
      {ids: ['transaction:*', 'log'], label: 'transaction list|kill, log', text: 'List or stop transactions; log tails the system log until interrupted.'},
      {ids: ['elevation'], label: 'elevation', text: 'Roles this user may elevate to; --elevate <role> on a command uses one for that run.'},
    ],
    title: 'OPERATE',
  },
  {
    rows: [
      {ids: ['auth:add', 'auth:use', 'auth:delete'], label: 'auth add|use|delete', text: 'Sign in to an instance and save it; choose the default; remove one.'},
      {ids: ['auth:doctor', 'auth:backend', 'auth:import'], label: 'auth doctor|backend|import', text: 'Diagnose credential storage; show or change the store; import from the ServiceNow SDK.'},
      {ids: ['auth:open', 'auth:browser-session'], label: 'auth open|browser-session', text: 'Open a signed-in browser; write a Playwright session file.'},
    ],
    tag: 'this machine only',
    title: 'CREDENTIALS',
  },
]

/** Whether a row's id pattern covers a command id. */
export function covers(pattern: string, id: string): boolean {
  if (!pattern.endsWith(':*')) return pattern === id
  const prefix = pattern.slice(0, -1)
  return id.startsWith(prefix) && !id.slice(prefix.length).includes(':')
}

/** Command ids that no row covers. They are listed under MORE COMMANDS, and the help-contract test fails on them. */
export function unmapped(ids: Iterable<string>, map: MapSection[] = TASK_MAP): string[] {
  const patterns = map.flatMap(section => section.rows.flatMap(row => row.ids))
  return [...ids].filter(id => !patterns.some(pattern => covers(pattern, id))).sort()
}

/** Row patterns that match no command: a row left behind by a command that was removed or renamed. */
export function stale(ids: Iterable<string>, map: MapSection[] = TASK_MAP): string[] {
  const known = [...ids]
  return map.flatMap(section => section.rows.flatMap(row => row.ids)).filter(pattern => !known.some(id => covers(pattern, id)))
}
