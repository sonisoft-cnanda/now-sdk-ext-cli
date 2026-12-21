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

export const INTRO = 'work with a ServiceNow instance from the terminal: read and change records, inspect tables, run scripts, flows and tests, manage update sets and applications.'

export const NOTES = [
  'Commands that talk to an instance take --auth <alias>; the default alias is used when it is left out.',
  'Add --read-only to any of them to guarantee that it cannot change the instance.',
  '--json prints one JSON document on stdout.',
  'Exit codes: 0 done, 1 failed, 2 fix the command line, 3 no usable credential, 4 refused by policy.',
]

export const TASK_MAP: MapSection[] = [
  {
    rows: [
      {ids: ['instance'], label: 'instance', text: 'Where am I? User and roles, current application and update set, what I may change.'},
      {ids: ['auth:list'], label: 'auth list', text: 'Which instances can I reach, and which alias is the default?'},
      {ids: ['health:check'], label: 'health check', text: 'Is the instance up? Version, cluster nodes, stuck jobs.'},
      {ids: ['policy:status'], label: 'policy status', text: 'What may this invocation change on the instance, and why?'},
    ],
    title: 'START HERE',
  },
  {
    rows: [
      {ids: ['table'], label: 'table', text: 'Start here. Everything on a table in one call: columns (inherited too), rules, policies, access controls, flows, form.'},
      {ids: ['schema'], label: 'schema', text: 'Only the columns (fields) of a table, inherited ones included, with their types.'},
      {ids: ['schema:field'], label: 'schema field', text: 'One column in depth, with its choice values. Works for an inherited column.'},
      {ids: ['query:columns'], label: 'query columns', text: 'The same columns as schema, filtered by --search.'},
      {ids: ['behavior'], label: 'behavior', text: 'What runs on a table, in depth: rules, client scripts, policies, flows, with their scripts on request.'},
      {ids: ['behavior:details'], label: 'behavior details', text: 'Scripts and definitions of the items behavior listed.'},
      {ids: ['acl:list', 'acl:show'], label: 'acl list|show', text: 'Access controls on a table or field, and the roles that pass them.'},
      {ids: ['metadata:choice:get'], label: 'metadata choice get', text: "A column's choice list in order, also for an inherited column (incident state)."},
      {ids: ['metadata:layout:get', 'metadata:list-layout:get'], label: 'metadata layout get, list-layout get', text: "A form's sections (--table) or one section's layout; a list view's columns."},
    ],
    tag: 'read-only',
    title: 'UNDERSTAND A TABLE',
  },
  {
    rows: [
      {ids: ['query'], label: 'query', text: 'Records from any table, filtered by an encoded query. The general-purpose reader.'},
      {ids: ['aggregate:*'], label: 'aggregate count|query|group', text: 'COUNT, AVG, MIN, MAX, SUM on the server, optionally grouped. Count with this, not with query.'},
      {ids: ['task:find'], label: 'task find', text: 'One task (incident, change, problem …) by its number, such as INC0010001.'},
      {ids: ['query:syslog'], label: 'query syslog', text: 'System log entries, once. (nex log tails live and does not return.)'},
      {ids: ['search'], label: 'search', text: 'Find text inside scripts (script includes, business rules …). Code search, not record search.'},
      {ids: ['search:groups', 'search:tables'], label: 'search groups|tables', text: 'The code search groups, and the tables each one covers.'},
      {ids: ['attachment:list', 'attachment:get'], label: 'attachment list|get', text: "Attachments on a record; one attachment's details."},
      {ids: ['xml:export'], label: 'xml export', text: 'One record as XML.'},
    ],
    tag: 'read-only',
    title: 'READ RECORDS',
  },
  {
    rows: [
      {ids: ['task:comment', 'task:assign', 'task:resolve', 'task:close', 'task:approve'], label: 'task comment|assign|resolve|close|approve', text: 'Work a task by its number.'},
      {ids: ['batch:*'], label: 'batch create|update', text: 'Create or update the records listed in a JSON file. Also how to create a single record.'},
      {ids: ['bulk:*'], label: 'bulk update|delete', text: 'Change every record that matches a query. A dry run unless --confirm.'},
      {ids: ['attachment:upload'], label: 'attachment upload', text: 'Attach a file to a record.'},
      {ids: ['xml:import'], label: 'xml import', text: 'Load records from an XML file.'},
    ],
    tag: 'writes',
    title: 'CHANGE RECORDS',
  },
  {
    rows: [
      {ids: ['update-set'], label: 'update-set', text: 'List update sets.'},
      {ids: ['update-set:create', 'update-set:use', 'update-set:current', 'update-set:restore'], label: 'update-set create|use|current|restore', text: 'Create a set; make one the working set; show it; put the previous back.'},
      {ids: ['update-set:inspect', 'update-set:export', 'update-set:complete', 'update-set:clone'], label: 'update-set inspect|export|complete|clone', text: 'See what a set holds; export it as XML; close it; copy it.'},
      {ids: ['update-set:move', 'update-set:move-capture'], label: 'update-set move|move-capture', text: 'Move captured changes between sets.'},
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
      {ids: ['flow:test'], label: 'flow test', text: 'Run a flow that need not be published, as the Test button does.'},
      {ids: ['flow:status', 'flow:details', 'flow:logs', 'flow:outputs', 'flow:error'], label: 'flow status|details|logs|outputs|error', text: 'Look at one run by its context id.'},
      {ids: ['flow:cancel', 'flow:message'], label: 'flow cancel|message', text: 'Stop a run; send a message to a waiting one.'},
      {ids: ['flow:definition'], label: 'flow definition', text: 'What a flow, subflow or action is made of. Nothing runs. Read-only.'},
      {ids: ['flow:copy'], label: 'flow copy', text: 'Copy a flow into another application.'},
      {ids: ['flow:debug:run'], label: 'flow debug run', text: "Run to a breakpoint, report each step's data, then end the run."},
      {ids: ['flow:debug', 'flow:debug:start', 'flow:debug:step', 'flow:debug:resume', 'flow:debug:skip-all', 'flow:debug:inspect', 'flow:debug:break', 'flow:debug:cancel', 'flow:debug:list'], label: 'flow debug start|step|resume|skip-all|inspect|break|cancel|list', text: 'Step through a run, one command at a time.'},
      {ids: ['workflow:list', 'workflow:show', 'workflow:outline', 'workflow:export', 'workflow:definitions', 'workflow:validate', 'workflow:convert'], label: 'workflow list|show|outline|export|definitions|validate|convert', text: 'Read legacy (Workflow Editor) workflows.'},
      {ids: ['workflow:new', 'workflow:create', 'workflow:checkout', 'workflow:discard', 'workflow:publish'], label: 'workflow new|create|checkout|discard|publish', text: 'Create, check out and publish legacy workflows.'},
      {ids: ['workflow:activity:*', 'workflow:condition:*', 'workflow:transition:*'], label: 'workflow activity|condition|transition add|update|remove', text: 'Edit a checked-out draft.'},
      {ids: ['atf'], label: 'atf', text: 'Run an ATF test or suite and report the result.'},
      {ids: ['schema:validate-catalog'], label: 'schema validate-catalog', text: 'Check a catalog item for configuration mistakes. Read-only.'},
      {ids: ['exec'], label: 'exec', text: 'Run a JavaScript file as Scripts - Background does. The escape hatch when nothing above fits.'},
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
      {ids: ['transaction:*'], label: 'transaction list|kill', text: 'Transactions running on the cluster nodes; stop one.'},
      {ids: ['log'], label: 'log', text: 'Tail the system log live, until interrupted.'},
      {ids: ['elevation'], label: 'elevation', text: 'Roles this user may elevate to. Add --elevate <role> to a command to use one for that run.'},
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
