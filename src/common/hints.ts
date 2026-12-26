/**
 * One-line guidance printed after a result, for the caller that did not read the help.
 *
 * An agent that knows ServiceNow goes to the Table API from habit, and an agent that asked for a table's columns
 * stops there, because the answer looks complete. Neither opens the help again. A line at the moment of the call
 * reaches both.
 *
 * Hints go to stderr, in text and --json mode, so stdout is unchanged and a pipe into jq still parses.
 * NEX_HINTS=0 turns them off.
 */
export function hintsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEX_HINTS !== '0'
}

/** Write the hints, one `hint:` line each. */
export function writeHints(lines: Array<string | undefined>, env: NodeJS.ProcessEnv = process.env): void {
  const text = lines.filter(Boolean)
  if (text.length === 0 || !hintsEnabled(env)) return
  process.stderr.write(`${text.map(line => `hint: ${line}`).join('\n')}\n`)
}

const NAME = /^[a-z][a-z0-9_]*$/
/** The value of `field=value` in an encoded query, when it is a plain table or column name. */
function equals(query: string, field: string): string | undefined {
  for (const term of query.split(/\^(?:OR|NQ)?/)) {
    const [name, value] = term.split('=')
    if (name === field && value !== undefined && NAME.test(value)) return value
  }

  return undefined
}

const BEHAVIOR_TABLES: Record<string, {field: string; what: string}> = {
  sys_data_policy2: {field: 'model_table', what: 'data policies'},
  sys_script: {field: 'collection', what: 'business rules'},
  sys_script_client: {field: 'table', what: 'client scripts'},
  sys_ui_action: {field: 'table', what: 'UI actions'},
  sys_ui_policy: {field: 'table', what: 'UI policies'},
}
const TASK_NUMBER = /(?:^|\^)number=([A-Z]{2,}\d+)(?:\^|$)/

/**
 * The purpose-built command for what `nex query --table <table>` is reading, if there is one. Says what that
 * command adds, so the hint is a reason and not only a redirect.
 */
export function queryHint(table: string, query: string | undefined, bin = 'nex'): string | undefined {
  const q = query ?? ''
  const behavior = BEHAVIOR_TABLES[table]
  if (behavior) {
    const target = equals(q, behavior.field) ?? '<table>'
    return `${bin} table ${target} lists the ${behavior.what} of a table, including the ones it inherits from parent tables, which a query on ${table} for one table misses; ${bin} behavior ${target} adds their scripts.`
  }

  switch (table) {
    case 'sys_app':
    case 'sys_store_app': {
      return `${bin} query app --search <text> finds applications by part of their name and reads both sys_app and sys_store_app.`
    }

    case 'sys_choice': {
      const target = equals(q, 'name') ?? '<table>'
      const column = equals(q, 'element') ?? '<column>'
      return `${bin} metadata choice get --table ${target} --column ${column} returns a column's choices in order, in one language, also for a column inherited from a parent table.`
    }

    case 'sys_dictionary': {
      return `${bin} table ${equals(q, 'name') ?? '<table>'} lists every column a table has, inherited ones included, with labels, types, defaults and choices.`
    }

    case 'sys_hub_flow': {
      return `${bin} flow definition --sys-id <sys_id> returns a flow's triggers, steps and inputs; ${bin} behavior <table> --category flows lists the flows that run on a table.`
    }

    case 'sys_security_acl': {
      return `${bin} table <table> --show acls returns a table's access controls with the roles each needs, including the ones inherited from parent tables.`
    }

    case 'sys_update_set': {
      return `${bin} update-set lists update sets; ${bin} update-set current shows the one in use.`
    }

    case 'sys_update_xml': {
      return `${bin} update-set inspect --sys-id <update set> shows what an update set holds, grouped by type.`
    }

    case 'syslog': {
      return `${bin} query syslog prints time, level, source and message, newest first, and takes the time window and the level as flags: ${bin} query syslog --since 15m --level error`
    }

    case 'wf_workflow':
    case 'wf_workflow_version': {
      return `${bin} workflow list --table <table> lists legacy workflows with their state; ${bin} workflow show prints one.`
    }

    default: {
      const number = TASK_NUMBER.exec(q)?.[1]
      return number ? `${bin} task find --number ${number} --table ${table} returns this one record whole, and fails if it does not exist.` : undefined
    }
  }
}

const SYS_ID = /^[0-9a-f]{32}$/

/**
 * The commands that follow a flow, subflow or action run, with the run's context id filled in. Nothing when the
 * result carries no usable id: a command with a placeholder where the id belongs is no better than the help.
 */
export function flowRunHints(contextId: unknown, bin = 'nex', options: {connection?: string; failed?: boolean} = {}): string[] {
  if (typeof contextId !== 'string' || !SYS_ID.test(contextId)) return []
  const id = `--context-id ${contextId}${options.connection ?? ''}`
  return [`this run is context ${contextId}. ${options.failed ? `Which step failed, and why: ${bin} flow report ${id} · ` : ''}State: ${bin} flow status ${id} · steps and timings: ${bin} flow details ${id} · its log: ${bin} flow logs ${id}`]
}

const RECORD_TRIGGERS = new Set(['record_create', 'record_create_or_update', 'record_update'])

/**
 * After a flow was created, changed or copied: it is saved, not live. How to test it, when nex can (a subflow, or a
 * flow with a record trigger), and how to publish it. `published`: a version is live and keeps running until then.
 * `connection` repeats --auth: these commands change an instance, and must not go to another one.
 */
export function flowDraftHints(flowSysId: unknown, options: {connection?: string; published?: boolean; triggerType?: string; type?: string} = {}): string[] {
  if (typeof flowSysId !== 'string' || !SYS_ID.test(flowSysId)) return []
  const {connection = '', published, triggerType, type} = options
  const target = `--flow ${flowSysId}`
  let test = ''
  if (type === 'subflow') test = `Test it (runs it for real): nex flow test-record ${target} --inputs '<JSON object>' --wait${connection} · `
  else if (triggerType === undefined || RECORD_TRIGGERS.has(triggerType)) test = `Test it (runs it for real): nex flow test-record ${target} --record <sys_id of a record> --wait${connection}${type === undefined ? ' (a subflow takes --inputs instead)' : ''} · `
  return [`${published ? 'only the working copy changed; the published version keeps running.' : 'this is a draft; nothing triggers it yet.'} ${test}publish it: nex flow publish ${target}${connection}`]
}

/** After a custom action was created or changed: how to test and activate it. */
export function actionDraftHints(actionSysId: unknown, connection = ''): string[] {
  if (typeof actionSysId !== 'string' || !SYS_ID.test(actionSysId)) return []
  return [`saved, not activated. Test it (runs its steps for real): nex flow action-type test --sys-id ${actionSysId} --inputs '<JSON object>' --wait${connection} · activate it: nex flow publish --action ${actionSysId}${connection}`]
}

/** After deleted records were listed: how to restore the newest one that is not back. */
export function deletedRecordHints(records: Array<{back: boolean | null; deleteRecovery?: null | {recoverable: boolean}; sysId: string; table: string}>, connection = ''): string[] {
  const record = records.find(entry => entry.back === false && NAME.test(entry.table) && SYS_ID.test(entry.sysId))
  if (!record) return []
  return [`see what restoring the newest one still deleted would do: nex record undelete --table ${record.table} --sys-id ${record.sysId}${record.deleteRecovery?.recoverable ? ' --with-related' : ''}${connection} (it changes nothing without --yes)`]
}

/** What else exists for a table, after a command that returned one part of it: one command now returns it all. */
export function tableHints(part: 'acls' | 'behavior' | 'columns', table: string, options: {bin?: string} = {}): string[] {
  const bin = options.bin ?? 'nex'
  const rest = `${bin} table ${table}`
  switch (part) {
    case 'acls': {
      return [`access controls named for ${table} only. The ones it inherits from parent tables, and its columns, rules, policies and form: ${rest}`]
    }

    case 'behavior': {
      return [`rules and policies only. The table's columns, access controls and form as well: ${rest} · the script of one item: ${bin} behavior details --reference <kind:source_table:sys_id> --details scripts`]
    }

    case 'columns': {
      return [`columns only. The rules, policies, access controls and form of ${table} as well: ${rest}`]
    }
  }
}
