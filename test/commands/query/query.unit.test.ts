/**
 * nex query --sys-id, and nex query syslog --since / --level / --limit.
 *
 * Run in process, with core replaced and on the real NexCommand, so a refused command line leaves with the exit
 * code nex gives it. Nothing here contacts an instance or reads a credential: `credential` stands where the real
 * AuthenticatedCommand.init() looks one up, after checkInput().
 *
 * The rows are the Table API's shapes with sysparm_display_value=false: a reference is {link, value}. The syslog
 * rows are core's SyslogRecord (SyslogRecord.d.ts) with the level as the instance stores it.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { EffectiveColumn, EffectiveSchemaResult, IHttpResponse, ServiceNowInstance, SyslogRecord } from '@sonisoft/now-sdk-ext-core'

type Row = Record<string, unknown>
const get = jest.fn<(table: string, query: Record<string, unknown>) => Promise<IHttpResponse<{result: Row[]}>>>()
const querySyslog = jest.fn<(encodedQuery?: string, limit?: number) => Promise<SyslogRecord[]>>()
const credential = jest.fn()
const schemaRead = jest.fn<(table: string) => Promise<EffectiveSchemaResult>>()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
// Core's own field parser and check run for real; only the schema they read is the test's.
const realCore = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  checkFields: realCore.checkFields,
  checkRecordFile: realCore.checkRecordFile,
  describeRecordFileFormat: realCore.describeRecordFileFormat,
  inStableOrder: realCore.inStableOrder,
  pageOf: realCore.pageOf,
  recordWindowCoverage: realCore.recordWindowCoverage,
  RECORD_FILE_FORMATS: realCore.RECORD_FILE_FORMATS,
  RecordFile: realCore.RecordFile,
  RecordFileError: realCore.RecordFileError,
  recordFileFormat: realCore.recordFileFormat,
  // Core's own paging, over the HTTP layer of this test.
  RecordPages: class {
    read(options: Parameters<InstanceType<typeof realCore.RecordPages>['read']>[0]) {
      const pages = new realCore.RecordPages({} as ServiceNowInstance)
      ;(pages as unknown as {_api: {get: typeof get}})._api = { get }
      return pages.read(options)
    }
  },
  conditions: realCore.conditions,
  fieldList: realCore.fieldList,
  nearestColumn: realCore.nearestColumn,
  queryFieldReader: () => (table: string) => schemaRead(table, {includeInactive: true, inlineChoices: 0}),
  queryFields: realCore.queryFields,
  EffectiveSchema: jest.fn().mockImplementation(() => ({ read: schemaRead })),
  isPolicyRefusal: () => false,
  SyslogReader: jest.fn().mockImplementation(() => ({ querySyslog })),
  TableAPIRequest: jest.fn().mockImplementation(() => ({ get })),
}))
// The real base of every command; only the credential and the instance are left out.
const { NexCommand } = await import('../../../src/common/nex-command.js')
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn() }
    args: Record<string, unknown> = {}
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      // As the real init() does: the table given as the first argument becomes --table, then the parse, then the
      // checks of the command line, and only then the credential.
      await this.positionalsToFlags()
      const ctor = this.constructor as typeof NexCommand
      const parsed = await this.parse({ args: ctor.args, enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: ctor.strict })
      this.flags = parsed.flags
      this.args = parsed.args
      this.checkInput()
      credential()
    }

    async run(): Promise<void> {}
  },
}))
const { Query } = await import('../../../src/commands/query/index.js')
const { QuerySyslog } = await import('../../../src/commands/query/syslog.js')
const { QueryApp } = await import('../../../src/commands/query/app.js')
const { queryHint } = await import('../../../src/common/hints.js')

const A = '9c573169c611228700193229fff72400'
const B = 'b'.repeat(32)
const incident: Row = {
  active: 'true',
  caller_id: { link: 'https://dev.service-now.com/api/now/table/sys_user/5137153cc611227c000bbd1bd8cd2005', value: '5137153cc611227c000bbd1bd8cd2005' },
  description: `User cannot reach the mail server.\n${'x'.repeat(200)}`,
  number: 'INC0010001',
  short_description: 'Cannot read email',
  state: '2',
  sys_id: A,
}
const other: Row = { active: 'true', caller_id: '', description: '', number: 'INC0010002', short_description: 'Printer is out of toner', state: '1', sys_id: B }

/** The instance: a row for `sys_id=<id>` when it has one, cut to sysparm_limit and to sysparm_fields. */
function instanceRows(rows: Row[]): void {
  get.mockImplementation(async (_table, query) => {
    const id = /^sys_id=(.*)$/.exec(String(query.sysparm_query ?? ''))?.[1]
    const fields = typeof query.sysparm_fields === 'string' ? query.sysparm_fields.split(',') : undefined
    const result = rows
      // Without regard to case, as the instance's database compares text.
      .filter(row => id === undefined || String(row.sys_id).toLowerCase() === id.toLowerCase())
      .slice(0, Number(query.sysparm_limit))
      .map(row => (fields ? Object.fromEntries(fields.filter(field => field in row).map(field => [field, row[field]])) : row))
    return { bodyObject: { result }, config: {}, data: { result }, headers: {}, status: 200, statusText: 'OK' }
  })
}

/** Core's EffectiveSchemaResult for a table with these columns; `name>table` is a reference to that table. */
function schemaOf(table: string, names: string[]): EffectiveSchemaResult {
  const columns: EffectiveColumn[] = names.map(spec => {
    const [name, reference] = spec.split('>')
    return { active: true, definedOn: table, inherited: false, label: name, mandatory: false, name, readOnly: false, ...(reference ? { reference } : {}), system: name.startsWith('sys_'), type: reference ? 'reference' : 'string' }
  })
  return {
    ancestors: [], columns,
    counts: { byTable: [{ count: columns.length, inherited: false, table }], mandatory: 0, reference: 0, system: 0, total: columns.length, withChoices: 0 },
    status: 'complete', table: { label: table, name: table, sysId: 'f'.repeat(32) }, warnings: [],
  }
}

const SCHEMAS: Record<string, string[]> = {
  incident: ['active', 'caller_id>sys_user', 'description', 'number', 'priority', 'short_description', 'state', 'sys_created_on', 'sys_id'],
  sys_db_object: ['label', 'name', 'super_class>sys_db_object', 'sys_id'],
  sys_decision_question: ['decision_table>sys_decision', 'sys_id'],
  sys_scope: ['active', 'name', 'scope', 'sys_id', 'version'],
  sys_user: ['email', 'name', 'sys_id'],
  syslog: ['level', 'message', 'source', 'sys_created_by', 'sys_created_on', 'sys_id'],
}

function instanceSchemas(schemas: Record<string, string[]>): void {
  schemaRead.mockImplementation(async table => {
    if (!schemas[table]) throw new Error(`Table ${table} was not found, or this user cannot read its definition.`)
    return schemaOf(table, schemas[table])
  })
}

const entry = (minute: number, level: string, message: string): SyslogRecord => ({
  level, message, source: 'IncidentUtils', sys_created_by: 'system', sys_created_on: `2026-12-21 02:${String(minute).padStart(2, '0')}:00`, sys_id: String(minute).padStart(32, '0'),
})
const entries = [entry(59, '2', 'Cannot read property of undefined'), entry(58, '2', 'Record not found'), entry(50, '2', 'Timed out')]

type Failure = Error & { code?: string; nexUsage?: boolean; oclif?: { exit?: number }; suggestions?: string[] }
type Runnable = { run(argv: string[]): Promise<unknown> }
let stdout: string[]
let hints: string

async function run(command: Runnable, argv: string[]): Promise<{ error?: Failure; exit?: number; stderr: string; text: string }> {
  stdout = []
  const { error, stderr } = await captureOutput(async () => command.run(argv))
  return { error: error as Failure | undefined, exit: (error as Failure | undefined)?.oclif?.exit, stderr: stderr + hints, text: stdout.join('\n') }
}

/** Under jest the binary is called oclif; the lines are compared as a user sees them. */
const nexed = (lines: string[] | undefined): string => (lines ?? []).join('\n').replaceAll('oclif ', 'nex ')

beforeEach(() => {
  jest.clearAllMocks()
  stdout = []
  hints = ''
  // oclif's this.log() ends in console.log, and the commands print their JSON document through it themselves.
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.map(String).join(' ')) })
  jest.spyOn(console, 'error').mockImplementation(() => {})
  jest.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => { hints += String(chunk); return true })
  // 2026-12-21 03:00:00 UTC, which is the evening of the 20th in Chicago: the window must not use the local date.
  jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 21, 3, 0, 0))
  instanceRows([incident, other])
  instanceSchemas(SCHEMAS)
  querySyslog.mockResolvedValue(entries)
})

afterEach(() => {
  jest.restoreAllMocks()
  // oclif sets process.exitCode on error; a leftover value would fail the jest run.
  process.exitCode = undefined
})

describe('nex query --sys-id', () => {
  it('reads the one record with that sys_id, by a query on sys_id', async () => {
    const { error, text } = await run(Query, ['--table', 'incident', '--sys-id', A])
    expect(error).toBeUndefined()
    expect(get).toHaveBeenCalledTimes(1)
    expect(get).toHaveBeenCalledWith('incident', { sysparm_display_value: 'false', sysparm_limit: 1, sysparm_query: `sys_id=${A}` })
    expect(text).toContain(`Reading incident record ${A}`)
    expect(text).toContain(`Record: incident ${A} (7 columns)`)
    // A line for each column, by name; a reference prints what it holds.
    expect(text).toMatch(/^ {2}caller_id {10}5137153cc611227c000bbd1bd8cd2005$/m)
    expect(text).toMatch(/^ {2}number {13}INC0010001$/m)
    expect(text).toMatch(new RegExp(`^ {2}sys_id {13}${A}$`, 'm'))
    expect(text.indexOf('  active')).toBeLessThan(text.indexOf('  caller_id'))
    expect(text).not.toContain('[object Object]')
    // A long value is cut, on one line, and the output says so.
    expect(text).toContain('User cannot reach the mail server. xxx')
    expect(text).toContain('Values ending in ... are cut to fit. --json returns them whole.')
    expect(text).not.toContain('INC0010002')
  })

  it('takes the table as the first argument', async () => {
    const { error } = await run(Query, ['incident', '--sys-id', A])
    expect(error).toBeUndefined()
    expect(get).toHaveBeenCalledWith('incident', expect.objectContaining({ sysparm_query: `sys_id=${A}` }))
  })

  it('--json is one document, the one a query returns, holding that record whole', async () => {
    const { error, text } = await run(Query, ['incident', '--sys-id', A, '--json'])
    expect(error).toBeUndefined()
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(text)).toEqual({ count: 1, records: [incident], table: 'incident' })
  })

  it('asks for the sys_id beside the columns named with --fields, and prints only the ones named', async () => {
    const { text } = await run(Query, ['incident', '--sys-id', A, '--fields', 'number, short_description', '--json'])
    expect(get).toHaveBeenCalledWith('incident', expect.objectContaining({ sysparm_fields: 'number,short_description,sys_id' }))
    expect(JSON.parse(text)).toEqual({ count: 1, records: [{ number: 'INC0010001', short_description: 'Cannot read email' }], table: 'incident' })

    const listed = await run(Query, ['incident', '--sys-id', A, '--fields', 'short_description,number'])
    expect(listed.text).toContain(`Record: incident ${A} (2 columns)`)
    expect(listed.text.indexOf('  short_description')).toBeLessThan(listed.text.indexOf('  number'))
    expect(listed.text).not.toMatch(/^ {2}sys_id/m)
  })

  it('sends --fields as given when it names the sys_id, and passes --display-value on', async () => {
    const { text } = await run(Query, ['incident', '--sys-id', A, '--fields', 'sys_id,number', '--display-value', '--json'])
    expect(get).toHaveBeenCalledWith('incident', { sysparm_display_value: 'true', sysparm_fields: 'sys_id,number', sysparm_limit: 1, sysparm_query: `sys_id=${A}` })
    expect(JSON.parse(text).records).toEqual([{ number: 'INC0010001', sys_id: A }])
  })

  it('exits 1 when the table has no such record, and names the table and the sys_id', async () => {
    const missing = 'c'.repeat(32)
    const { error, exit, text } = await run(Query, ['incident', '--sys-id', missing])
    expect(error?.message).toBe(`No record with sys_id ${missing} in table incident.`)
    expect(exit).toBe(1)
    expect(error?.nexUsage).toBeUndefined()
    expect(error?.code).toBe('not_found')
    expect(nexed(error?.suggestions)).toContain('nex query incident --query "<column>=<value>"')
    expect(text).not.toContain('Record:')
  })

  it('exits 1 with --json too, and stdout is one JSON document: the error', async () => {
    const missing = 'c'.repeat(32)
    const logJson = jest.spyOn(Query.prototype, 'logJson').mockImplementation(() => {})
    const { text } = await run(Query, ['incident', '--sys-id', missing, '--json'])
    expect(process.exitCode).toBe(1)
    expect(text).toBe('')
    expect(logJson).toHaveBeenCalledTimes(1)
    expect(logJson.mock.calls[0][0]).toMatchObject({ error: { code: 'not_found', message: `No record with sys_id ${missing} in table incident.`, oclif: { exit: 1 } } })
  })

  it('does not print a row that has another sys_id: the Table API returns one when it ignores the condition', async () => {
    // What an instance does with a condition it cannot read: the condition is dropped and the first row comes back.
    get.mockResolvedValue({ bodyObject: { result: [other] }, config: {}, data: { result: [other] }, headers: {}, status: 200, statusText: 'OK' })
    const { error, exit, text } = await run(Query, ['incident', '--sys-id', A])
    expect(error?.message).toBe(`No record with sys_id ${A} in table incident.`)
    expect(exit).toBe(1)
    expect(text).not.toContain('INC0010002')
  })

  it('refuses --sys-id with --query as a usage error, before a credential is looked for', async () => {
    const { error, exit } = await run(Query, ['--table', 'incident', '--sys-id', A, '--query', 'active=true'])
    expect(error?.message).toBe('--sys-id reads one record by its sys_id, so it cannot be combined with --query.')
    expect(exit).toBe(2)
    expect(error?.nexUsage).toBe(true)
    expect(nexed(error?.suggestions)).toContain('One record: nex query incident --sys-id <sys_id>')
    expect(credential).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()
  })

  it('refuses it with exit code 2 under --json too, with the table as an argument and the flags in either order', async () => {
    const logJson = jest.spyOn(Query.prototype, 'logJson').mockImplementation(() => {})
    const { text } = await run(Query, ['incident', '--query', 'active=true', '--sys-id', A, '--json'])
    expect(process.exitCode).toBe(2)
    expect(text).toBe('')
    expect(logJson).toHaveBeenCalledTimes(1)
    expect(logJson.mock.calls[0][0]).toMatchObject({ error: { message: '--sys-id reads one record by its sys_id, so it cannot be combined with --query.', oclif: { exit: 2 } } })
    expect(credential).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()
  })

  it.each([
    ['a number', 'INC0010001^active=true'],
    ['a condition', 'sys_id=abc'],
    ['a value with a space', 'abc def'],
    ['a value with a hyphen', '9c573169-c611-2287-0019-3229fff72400'],
    ['33 characters', 'a'.repeat(33)],
    ['an empty value', ''],
  ])('refuses %s as a usage error, before any request', async (_what, value) => {
    const { error, exit } = await run(Query, ['incident', '--sys-id', value])
    expect(error?.message).toBe(`"${value}" is not a sys_id.`)
    expect(exit).toBe(2)
    expect(error?.nexUsage).toBe(true)
    expect(nexed(error?.suggestions)).toContain('normally 32 hexadecimal characters')
    expect(credential).not.toHaveBeenCalled()
    expect(get).not.toHaveBeenCalled()
  })

  it.each(['global', 'sysverb_query', A.toUpperCase(), '0'])('accepts %s, an id a platform record can have', async value => {
    // The record's own sys_id is in lower case when it is hexadecimal.
    instanceRows([{ name: 'Global', sys_id: value === A.toUpperCase() ? A : value }])
    const { error, text } = await run(Query, ['sys_scope', '--sys-id', value, '--json'])
    expect(error).toBeUndefined()
    expect(get).toHaveBeenCalledWith('sys_scope', expect.objectContaining({ sysparm_query: `sys_id=${value}` }))
    expect(JSON.parse(text).count).toBe(1)
  })

  it('without --sys-id reads as before: the query, the limit, and the table of results', async () => {
    const { error, text } = await run(Query, ['incident', '--query', 'active=true', '--fields', 'number,state'])
    expect(error).toBeUndefined()
    // Sorted by sys_id when the query has no order of its own, so that pages do not overlap.
    expect(get).toHaveBeenCalledWith('incident', { sysparm_display_value: 'false', sysparm_fields: 'number,state', sysparm_limit: 20, sysparm_offset: 0, sysparm_query: 'active=true^ORDERBYsys_id' })
    expect(text).toContain('Query Results: incident (2 records)')
    expect(text).toContain('INC0010002')
  })

  it('says in its help what --sys-id accepts and that it excludes --query', () => {
    expect(Query.flags['sys-id'].description).toContain('32 hexadecimal characters')
    expect(Query.flags['sys-id'].description).toContain('Not with --query')
    expect(Query.description).toContain('--sys-id cannot be combined with --query')
    expect(Query.description).toContain('exit code 1')
    expect(Query.summary.length).toBeLessThanOrEqual(90)
  })
})

describe('nex query syslog', () => {
  it('--since and --level become a timestamp and a stored level, newest first', async () => {
    const { error, text } = await run(QuerySyslog, ['--since', '15m', '--level', 'error'])
    expect(error).toBeUndefined()
    expect(querySyslog).toHaveBeenCalledTimes(1)
    // Fifteen minutes before 03:00:00 UTC, as plain data: no script for the instance to evaluate.
    expect(querySyslog).toHaveBeenCalledWith('sys_created_on>=2026-12-21 02:45:00^level=2^ORDERBYDESCsys_created_on', 100)
    expect(text).toContain('Syslog Records (3 records)')
    expect(text).toContain('Cannot read property of undefined')
  })

  it.each([
    ['90s', '2026-12-21 02:58:30'],
    ['2h', '2026-12-21 01:00:00'],
    ['1d', '2026-12-20 03:00:00'],
  ])('--since %s starts the window at %s UTC', async (since, start) => {
    await run(QuerySyslog, ['--since', since])
    expect(querySyslog).toHaveBeenCalledWith(`sys_created_on>=${start}^ORDERBYDESCsys_created_on`, 100)
  })

  it.each([
    ['error', '2'], ['warning', '1'], ['info', '0'], ['debug', '-1'], ['ERROR', '2'], ['Warn', '1'], ['Information', '0'],
  ])('--level %s filters on the stored value %s', async (level, stored) => {
    await run(QuerySyslog, ['--level', level])
    expect(querySyslog).toHaveBeenCalledWith(`level=${stored}^ORDERBYDESCsys_created_on`, 100)
  })

  it('--since and --level combine with --query: every condition applies', async () => {
    await run(QuerySyslog, ['--since', '2h', '--level', 'warning', '--query', 'sourceLIKEincident', '--limit', '500'])
    expect(querySyslog).toHaveBeenLastCalledWith('sys_created_on>=2026-12-21 01:00:00^level=1^sourceLIKEincident^ORDERBYDESCsys_created_on', 500)
    await run(QuerySyslog, ['--since', '2h', '--query', 'source=a^NQsource=b^ORDERBYsource'])
    expect(querySyslog).toHaveBeenLastCalledWith('sys_created_on>=2026-12-21 01:00:00^source=a^NQsys_created_on>=2026-12-21 01:00:00^source=b^ORDERBYsource', 100)
  })

  it('with no flag reads the newest 100 entries', async () => {
    await run(QuerySyslog, [])
    expect(querySyslog).toHaveBeenCalledWith('ORDERBYDESCsys_created_on', 100)
  })

  it.each(['15', '15min', '1.5h', '0m', '15M', 'yesterday', ''])('refuses --since %j as a usage error that lists the accepted forms', async since => {
    const { error, exit } = await run(QuerySyslog, ['--since', since, '--level', 'error'])
    expect(error?.message).toBe(`"${since}" is not a duration that --since accepts.`)
    expect(exit).toBe(2)
    expect(error?.nexUsage).toBe(true)
    const suggestions = nexed(error?.suggestions)
    expect(suggestions).toContain('s (seconds), m (minutes), h (hours) or d (days): 90s, 15m, 2h, 1d')
    expect(suggestions).toContain('Example: nex query syslog --since 15m')
    expect(credential).not.toHaveBeenCalled()
    expect(querySyslog).not.toHaveBeenCalled()
  })

  it.each(['fatal', 'errors', '2', ''])('refuses --level %j as a usage error that lists the levels and what each stores', async level => {
    const { error, exit } = await run(QuerySyslog, ['--level', level])
    expect(error?.message).toBe(`"${level}" is not a level that --level accepts.`)
    expect(exit).toBe(2)
    expect(error?.nexUsage).toBe(true)
    expect(nexed(error?.suggestions)).toContain('Levels: error (stored as 2), warning (1), info (0), debug (-1), trace (-2).')
    expect(credential).not.toHaveBeenCalled()
    expect(querySyslog).not.toHaveBeenCalled()
  })

  it.each([
    ['0', 'Expected an integer greater than or equal to 1 but received: 0'],
    ['10001', 'Expected an integer less than or equal to 10000 but received: 10001'],
    ['many', 'Expected an integer but received: many'],
  ])('refuses --limit %s with exit code 2 and the reason', async (limit, reason) => {
    const { error, exit } = await run(QuerySyslog, ['--limit', limit])
    expect(error?.message).toBe(`The value of --limit was not accepted. ${reason}`)
    expect(exit).toBe(2)
    expect(credential).not.toHaveBeenCalled()
    expect(querySyslog).not.toHaveBeenCalled()
  })

  it('accepts the largest --limit', async () => {
    const { error } = await run(QuerySyslog, ['--limit', '10000'])
    expect(error).toBeUndefined()
    expect(querySyslog).toHaveBeenCalledWith('ORDERBYDESCsys_created_on', 10_000)
  })

  it('says when the limit was reached, and not when it was not', async () => {
    const at = await run(QuerySyslog, ['--since', '15m', '--limit', '3'])
    expect(at.text).toContain('Stopped at --limit 3; more entries may match. Raise --limit, or narrow the read with --since, --level or --query.')
    const under = await run(QuerySyslog, ['--since', '15m', '--limit', '4'])
    expect(under.text).not.toContain('Stopped at')
  })

  it('--json is one document with the entries, the query that was sent and whether the limit was reached', async () => {
    const at = await run(QuerySyslog, ['--since', '15m', '--level', 'error', '--limit', '3', '--json'])
    expect(at.error).toBeUndefined()
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(at.text)).toEqual({
      count: 3, limit: 3, limitReached: true, more: true, query: 'sys_created_on>=2026-12-21 02:45:00^level=2^ORDERBYDESCsys_created_on', records: entries,
    })
    const under = await run(QuerySyslog, ['--limit', '50', '-j'])
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(under.text)).toMatchObject({ count: 3, limit: 50, limitReached: false })
  })

  it('states the levels, the sort order, the limit and the clock in its help', () => {
    const { description } = QuerySyslog
    expect(description).toContain('100 by default, 10000 at most')
    expect(description).toContain('newest first')
    expect(description).toContain('error (stored as 2), warning (1), info (0), debug (-1), trace (-2)')
    expect(description).toContain("this machine's clock")
    expect(QuerySyslog.flags.level.description).toContain('error (stored as 2), warning (1), info (0), debug (-1), trace (-2)')
    expect(QuerySyslog.flags.limit.description).toContain('from 1 to 10000')
    expect(QuerySyslog.flags.since.description).toContain("this machine's clock")
    // No sentence left that describes the command without these flags.
    expect(description).not.toContain('No ordering is applied')
    expect(description).not.toContain('There is no time-window flag')
    expect(QuerySyslog.summary.length).toBeLessThanOrEqual(90)
  })
})

describe('help examples and hints', () => {
  /** An example line as argv: the words after the command, with quotes removed. */
  const argvOf = (command: string): string[] => (command.replace(/^<%= config.bin %> <%= command.id %>\s*/, '').match(/"[^"]*"|\S+/g) ?? []).map(word => word.replaceAll('"', ''))

  it.each([
    ['query', Query],
    ['query syslog', QuerySyslog],
  ] as Array<[string, Runnable & { examples: Array<{ command: string; description: string }> }]>)('every example of nex %s is accepted and runs', async (_name, command) => {
    expect(command.examples.length).toBeGreaterThanOrEqual(2)
    expect(command.examples.length).toBeLessThanOrEqual(4)
    // A normal counted response for the --all example. Missing totals are tested separately.
    get.mockResolvedValue({ bodyObject: { result: [incident] }, config: {}, data: { result: [incident] }, headers: { 'x-total-count': '1' }, status: 200, statusText: 'OK' })
    // In a directory of its own: an example with --output writes a file.
    const home = process.cwd()
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-query-examples-'))
    process.chdir(scratch)
    try {
      for (const example of command.examples) {
        const { error } = await run(command, argvOf(example.command))
        expect({ error: error?.message, example: example.command }).toEqual({ error: undefined, example: example.command })
      }
    } finally {
      process.chdir(home)
      fs.rmSync(scratch, { force: true, recursive: true })
    }
  })

  it('the examples of nex query syslog use the flags, not a hand-written relative date', () => {
    const lines = QuerySyslog.examples.map(example => example.command).join('\n')
    expect(lines).toContain('--since 15m --level error')
    expect(lines).not.toContain('RELATIVE')
    expect(lines).not.toContain('javascript:')
  })

  it('nex query on the syslog table points at the flags of nex query syslog', async () => {
    expect(queryHint('syslog', 'level=2')).toContain('nex query syslog --since 15m --level error')
    querySyslog.mockResolvedValue([])
    const { stderr } = await run(Query, ['syslog', '--limit', '1'])
    expect(stderr).toContain('hint: nex query syslog prints time, level, source and message, newest first')
  })

  it('prints no hint when the record was not found', async () => {
    const { stderr } = await run(Query, ['syslog', '--sys-id', 'c'.repeat(32)])
    expect(stderr).not.toContain('hint:')
  })
})

describe('nex query: the fields of the query are checked against the columns of the table (NSE-6)', () => {
  it('refuses a field the table does not have, with exit 1, before the read', async () => {
    const { error, exit } = await run(Query, ['-t', 'sys_decision_question', '-q', 'decision=abc'])
    expect(error?.message).toBe("unknown field 'decision' on sys_decision_question (did you mean decision_table?)")
    expect(exit).toBe(1)
    expect(error?.nexUsage).toBeUndefined()
    expect(error?.code).toBe('unknown_field')
    expect(nexed(error?.suggestions)).toContain('nex schema sys_decision_question')
    expect(get).not.toHaveBeenCalled()
  })

  it('under --json the refusal is the one error document, with exit 1', async () => {
    const logJson = jest.spyOn(Query.prototype, 'logJson').mockImplementation(() => {})
    const { text } = await run(Query, ['sys_decision_question', '-q', 'decision=abc', '--json'])
    expect(process.exitCode).toBe(1)
    expect(text).toBe('')
    expect(logJson.mock.calls[0][0]).toMatchObject({ error: { code: 'unknown_field', oclif: { exit: 1 } } })
  })

  it('checks --fields, dot-walks along the reference, and --sys-id with --fields', async () => {
    const walked = await run(Query, ['incident', '--fields', 'number,caller_id.emial'])
    expect(walked.error?.message).toBe("unknown field 'emial' on sys_user, in 'caller_id.emial' (did you mean email?)")
    expect(schemaRead.mock.calls.map(call => call[0])).toEqual(['incident', 'sys_user'])
    const one = await run(Query, ['incident', '--sys-id', A, '--fields', 'nmber'])
    expect(one.error?.message).toBe("unknown field 'nmber' on incident (did you mean number?)")
    expect(get).not.toHaveBeenCalled()
  })

  it('accepts what the table has, sort and sys_ columns included, with one schema read', async () => {
    const { error } = await run(Query, ['incident', '-q', 'active=true^ORpriority=1^NQcaller_id.email=a@b.c^ORDERBYDESCsys_created_on', '--fields', 'number,sys_id'])
    expect(error).toBeUndefined()
    expect(schemaRead.mock.calls.map(call => call[0])).toEqual(['incident', 'sys_user'])
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('reads no schema when no field is named', async () => {
    await run(Query, ['incident'])
    expect(schemaRead).not.toHaveBeenCalled()
  })

  it('--no-validate sends the query unchecked', async () => {
    const { error } = await run(Query, ['-t', 'sys_decision_question', '-q', 'decision=abc', '--no-validate'])
    expect(error).toBeUndefined()
    expect(schemaRead).not.toHaveBeenCalled()
    expect(get).toHaveBeenCalledWith('sys_decision_question', expect.objectContaining({ sysparm_query: 'decision=abc^ORDERBYsys_id' }))
  })

  it('runs the query when the columns cannot be read, and says on stderr that they were not checked', async () => {
    schemaRead.mockRejectedValue(new Error('Reading sys_dictionary failed (HTTP 403).'))
    const { error, stderr } = await run(Query, ['incident', '-q', 'active=true', '--json'])
    expect(error).toBeUndefined()
    expect(stderr).toContain('Fields not checked: the columns of incident could not be read (Reading sys_dictionary failed (HTTP 403)). The query was sent as given.')
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0]).count).toBe(2)
  })

  it('says which condition it could not read, and does not refuse it', async () => {
    const { error, stderr } = await run(Query, ['incident', '-q', '123TEXTQUERY321=email^active=true'])
    expect(error).toBeUndefined()
    expect(stderr).toContain("Not checked: condition '123TEXTQUERY321=email': its field could not be read from it.")
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('says in its help what is checked and how to skip it', () => {
    expect(Query.description).toContain('--no-validate')
    expect(Query.flags.validate.description).toContain('--no-validate')
    expect(QuerySyslog.flags.validate.description).toContain('--no-validate')
  })
})

describe('nex query syslog: the query that is sent is checked', () => {
  it('refuses an unknown field of --query, before the read', async () => {
    const { error, exit } = await run(QuerySyslog, ['--since', '15m', '--query', 'sorceLIKEincident'])
    expect(error?.message).toBe("unknown field 'sorce' on syslog (did you mean source?)")
    expect(exit).toBe(1)
    expect(querySyslog).not.toHaveBeenCalled()
  })

  it('checks only what the caller wrote: the window, the level and the order are its own columns', async () => {
    const { error } = await run(QuerySyslog, ['--since', '15m', '--level', 'error'])
    expect(error).toBeUndefined()
    expect(schemaRead).not.toHaveBeenCalled()
    const wrong = await run(QuerySyslog, ['--query', 'sorce=x'])
    expect(wrong.error?.message).toContain("unknown field 'sorce' on syslog")
  })

  it('sends the query when every field is a column, after one schema read', async () => {
    const { error } = await run(QuerySyslog, ['--since', '15m', '--level', 'error', '--query', 'sourceLIKEincident'])
    expect(error).toBeUndefined()
    expect(schemaRead).toHaveBeenCalledTimes(1)
    expect(schemaRead).toHaveBeenCalledWith('syslog', { includeInactive: true, inlineChoices: 0 })
  })
})

describe('a response without a list of records is a failure, not "no records" (NSE-32)', () => {
  const respond = (response: Partial<IHttpResponse<unknown>>): void => {
    get.mockResolvedValue({ config: {}, headers: {}, statusText: 'OK', ...response } as IHttpResponse<{ result: Row[] }>)
  }

  it.each([
    ['no result', { bodyObject: {}, data: {}, status: 200 }, 'Reading incident returned no list of records: HTTP 200 with result missing.'],
    ['a null result', { bodyObject: { result: null }, data: { result: null }, status: 200 }, 'Reading incident returned no list of records: HTTP 200 with result null.'],
    ['an object', { bodyObject: { result: { number: 'INC1' } }, data: { result: { number: 'INC1' } }, status: 200 }, 'Reading incident returned no list of records: HTTP 200 with result an object.'],
    ['a failed status', { bodyObject: { result: [] }, data: { result: [] }, status: 500 }, 'Reading incident failed: HTTP 500.'],
  ])('nex query exits 1 for %s, and does not say "No records found"', async (_what, response, message) => {
    respond(response as Partial<IHttpResponse<unknown>>)
    const { error, exit, text } = await run(Query, ['incident', '-q', 'active=true'])
    expect(error?.message).toBe(message)
    expect(exit).toBe(1)
    expect(text).not.toContain('No records found')
  })

  it('under --json the failure is the one error document', async () => {
    respond({ bodyObject: {}, data: {}, status: 200 })
    const logJson = jest.spyOn(Query.prototype, 'logJson').mockImplementation(() => {})
    const { text } = await run(Query, ['incident', '--json'])
    expect(process.exitCode).toBe(1)
    expect(text).toBe('')
    expect(logJson.mock.calls[0][0]).toMatchObject({ error: { code: 'malformed_response', oclif: { exit: 1 } } })
  })

  it('--sys-id fails the same way, not as "no record with that sys_id"', async () => {
    respond({ bodyObject: { result: null }, data: { result: null }, status: 200 })
    const { error, exit } = await run(Query, ['incident', '--sys-id', A])
    expect(error?.message).toBe('Reading incident returned no list of records: HTTP 200 with result null.')
    expect(exit).toBe(1)
  })

  it('an empty list with a zero total is still no records', async () => {
    respond({ bodyObject: { result: [] }, data: { result: [] }, headers: { 'x-total-count': '0' }, status: 200 })
    const { error, text } = await run(Query, ['incident'])
    expect(error).toBeUndefined()
    expect(text).toContain('No records found in table "incident".')
  })

  it('says "N of M" in text when the instance reports a total, and keeps the --json document', async () => {
    respond({ bodyObject: { result: [incident, other] }, data: { result: [incident, other] }, headers: { 'x-total-count': '57' }, status: 200 })
    const { text } = await run(Query, ['incident', '--limit', '2'])
    expect(text).toContain('Query Results: incident (records 1-2 of 57)')
    const json = await run(Query, ['incident', '--limit', '2', '--json'])
    // The three keys it always had, and where the page sits: more, next, offset, limit, total.
    expect(Object.keys(JSON.parse(json.text)).sort()).toEqual(['count', 'limit', 'more', 'next', 'offset', 'records', 'table', 'total'])
  })

  describe('pages (more records than one read returns)', () => {
    const rows = (n: number) => Array.from({ length: n }, (_unused, index) => ({ number: `INC${index}` }))
    const page = (n: number, total: string) => respond({ bodyObject: { result: rows(n) }, data: { result: rows(n) }, headers: { 'x-total-count': total }, status: 200 })

    it('says how many more match and gives the command for the next page, with --offset filled in', async () => {
      page(20, '59')
      const { text } = await run(Query, ['incident', '--query', 'active=true^short_descriptionSTARTSWITHB', '--fields', 'number'])
      expect(text).toContain('Query Results: incident (records 1-20 of 59)')
      expect(text.replaceAll('oclif ', 'nex ')).toContain("39 more of 59 matching records are not on this page. Next page: nex query incident --query 'active=true^short_descriptionSTARTSWITHB' --fields number --limit 20 --offset 20")
    })

    it('reads the page asked for, and says when it is the last one', async () => {
      page(19, '59')
      const { text } = await run(Query, ['incident', '--query', 'active=true', '--offset', '40'])
      expect(get).toHaveBeenCalledWith('incident', expect.objectContaining({ sysparm_offset: 40, sysparm_query: 'active=true^ORDERBYsys_id' }))
      expect(text).toContain('Query Results: incident (records 41-59 of 59)')
      expect(text).toContain('This is the last page: no records after 59 of 59.')
    })

    it('gives more, total and the next command as data under --json', async () => {
      page(20, '59')
      const document = JSON.parse((await run(Query, ['incident', '--query', 'active=true', '--json'])).text)
      expect(document).toMatchObject({ count: 20, limit: 20, more: true, offset: 0, total: 59 })
      expect(document.next.command.replaceAll('oclif ', 'nex ')).toBe('nex query incident --query active=true --limit 20 --offset 20 --json')
      expect(document.next.offset).toBe(20)
      page(19, '59')
      const last = JSON.parse((await run(Query, ['incident', '--query', 'active=true', '--offset', '40', '--json'])).text)
      expect(last).toMatchObject({ count: 19, more: false, offset: 40, total: 59 })
      expect(last).not.toHaveProperty('next')
    })

    it('goes by the total, not by a short page: rows the user may not read are left out after counting', async () => {
      page(15, '40')
      const document = JSON.parse((await run(Query, ['incident', '--json'])).text)
      expect(document).toMatchObject({ count: 15, more: true, total: 40 })
      // After the window of 20: offset 15 would read five of these again.
      expect(document.next.offset).toBe(20)
    })

    it('separates missing rows from later pages without inferring a cause', async () => {
      page(2, '3')
      const last = JSON.parse((await run(Query, ['incident', '--json'])).text)
      expect(last).toMatchObject({ count: 2, more: false, total: 3 })
      expect(last.coverage).toEqual({ state: 'partial', expectedInWindow: 3, returned: 2, unreturned: 1 })
      expect(last.next).toBeUndefined()
      page(0, '54')
      const middle = JSON.parse((await run(Query, ['incident', '--json', '--offset', '20'])).text)
      expect(middle).toMatchObject({ coverage: { unreturned: 20 }, more: true, next: { offset: 40 } })
      page(3, '3')
      expect(JSON.parse((await run(Query, ['incident', '--json'])).text)).not.toHaveProperty('coverage')
    })

    it('reports the gap and goes on after an empty page', async () => {
      page(15, '40')
      const { text } = await run(Query, ['incident'])
      expect(text).toContain('Query Results: incident (records 1-20 of 40)')
      expect(text).toContain('Partial page: 15 of 20 expected records returned in this window.')
      page(0, '54')
      const empty = await run(Query, ['incident'])
      expect(empty.text).toContain('Partial page: 0 of 20 expected')
      expect(empty.text).toContain('the query matches 54 in all')
      expect(empty.text).toContain('--offset 20')
    })

    it('keeps a sort order the query has, and says nothing about pages when everything fits', async () => {
      page(3, '3')
      const { text } = await run(Query, ['incident', '--query', 'active=true^ORDERBYDESCnumber'])
      expect(get).toHaveBeenCalledWith('incident', expect.objectContaining({ sysparm_query: 'active=true^ORDERBYDESCnumber' }))
      expect(text).toContain('Query Results: incident (3 of 3 records)')
      expect(text).not.toContain('Next page')
    })

    it('refuses a negative --offset as a usage error', async () => {
      const { exit } = await run(Query, ['incident', '--offset', '-1'])
      expect(exit).toBe(2)
    })
  })

  it('nex query app exits 1 for a response without a list, and says "N of M" with a total', async () => {
    respond({ bodyObject: {}, data: {}, status: 200 })
    const failed = await run(QueryApp, ['--search', 'IT'])
    expect(failed.error?.message).toBe('Reading sys_scope returned no list of records: HTTP 200 with result missing.')
    expect(failed.exit).toBe(1)
    respond({ bodyObject: { result: [{ name: 'ITSM' }] }, data: { result: [{ name: 'ITSM' }] }, headers: { 'x-total-count': '35' }, status: 200 })
    expect((await run(QueryApp, ['--search', 'IT'])).text).toContain('Application Search: "IT" (1 of 35 results)')
  })

  it('nex query syslog exits 1 when the entries are not a list', async () => {
    querySyslog.mockResolvedValue({ level: '2' } as unknown as SyslogRecord[])
    const { error, exit } = await run(QuerySyslog, ['--limit', '5'])
    expect(error?.message).toBe('Reading syslog returned no list of records: HTTP 200 with result an object.')
    expect(exit).toBe(1)
  })
})

describe('--all and --output: every page, to a file a page at a time', () => {
  // 45 matching rows, served a page at a time as the instance does: the total with every page.
  const id = (index: number): string => `${String(index).padStart(4, '0')}${'a'.repeat(28)}`
  const all = Array.from({ length: 45 }, (_unused, index) => ({ number: `INC${String(index).padStart(3, '0')}`, short_description: index === 3 ? 'has, a "comma"' : `row ${index}`, sys_id: id(index * 10) }))
  let dir: string
  // As the instance does: sorted by sys_id, sys_id>X honoured, and the total is what the query matches now.
  const serve = (rows: Array<Record<string, unknown>> = all, extra = 0, onRead?: () => void) => get.mockImplementation(async (_table, query) => {
    const after = /sys_id>(\w+)/.exec(String(query.sysparm_query))?.[1]
    const matched = rows.filter(row => after === undefined || String(row.sys_id) > after).sort((a, b) => String(a.sys_id).localeCompare(String(b.sys_id)))
    const offset = Number(query.sysparm_offset ?? 0)
    const fields = query.sysparm_fields ? String(query.sysparm_fields).split(',') : undefined
    const page = matched.slice(offset, offset + Number(query.sysparm_limit)).map(row => (fields ? Object.fromEntries(fields.map(field => [field, row[field]])) : row))
    onRead?.()
    return { bodyObject: { result: page }, data: { result: page }, headers: { 'x-total-count': String(matched.length + extra) }, status: 200 } as never
  })
  const strip = (row: Record<string, unknown>) => ({ number: row.number, short_description: row.short_description })
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-query-output-'))
    serve()
  })
  afterEach(() => fs.rmSync(dir, { force: true, recursive: true }))

  it.each([0, 1, 2])('without a total, %i rows do not prove the end on screen or in a file', async count => {
    get.mockResolvedValue({bodyObject: {result: all.slice(0, count)}, headers: {}, status: 200} as never)
    for (const output of [false, true]) {
      const argv = ['incident', '--limit', '2', '--offset', '2']
      const file = path.join(dir, 'page.jsonl')
      const {text} = await run(Query, [...argv, ...(output ? ['--output', file] : [])])
      expect(text).toContain('The instance returned no total. More records may match')
      expect(text).not.toMatch(/last page|Every matching record|No records found/)
      const result = await run(Query, [...argv, '--json', ...(output ? ['--output', `${file}.jsonl`] : [])])
      const document = JSON.parse(result.text)
      expect(document.more).toBeNull()
      expect(document[output ? 'written' : 'count']).toBe(count)
      if (count === 2) expect(document.next.command).toContain('--offset 4')
    }
  })

  it('--all propagates a missing total from core instead of reporting a complete export', async () => {
    const file = path.join(dir, 'missing.jsonl')
    const read = jest.spyOn(realCore.RecordPages.prototype, 'read').mockRejectedValueOnce(new Error('Missing X-Total-Count'))
    try {
      const {error, exit, text} = await run(Query, ['incident', '--all', '--output', file])
      expect(exit).toBe(1)
      expect(error?.message).toContain('Missing X-Total-Count')
      expect(text).not.toContain('Wrote')
      expect(fs.existsSync(file)).toBe(false)
    } finally {
      read.mockRestore()
    }
  })

  it('--all reads every page until the total says nothing follows, and prints them as one result', async () => {
    const { text } = await run(Query, ['incident', '--all', '--limit', '20', '--json'])
    // Each page asks for the records after the last sys_id read, not for an offset.
    expect(get.mock.calls.map(call => call[1].sysparm_query)).toEqual(['ORDERBYsys_id', `sys_id>${id(190)}^ORDERBYsys_id`, `sys_id>${id(390)}^ORDERBYsys_id`])
    const document = JSON.parse(text)
    expect(document).toMatchObject({ count: 45, more: false, total: 45 })
    expect(document.records).toHaveLength(45)
    expect(document.traversal).toEqual({windowsRead: 3, windowsWithGaps: 0, gapObserved: false, initialTotal: 45, returned: 45, differenceFromInitial: 0})
    expect(document).not.toHaveProperty('coverage')
  })

  it('keeps window observations separate from a net shortfall after --offset', async () => {
    const rows = [...all]
    serve(rows, 0, () => { if (rows.length === 45) rows.pop() })
    const argv = ['incident', '--all', '--limit', '20', '--offset', '1']
    const document = JSON.parse((await run(Query, [...argv, '--json'])).text)
    expect(document).toMatchObject({count: 43, total: 45, unreturned: 1, more: false, offset: 1})
    expect(document.traversal).toEqual({windowsRead: 3, windowsWithGaps: 0, gapObserved: false, initialTotal: 45, returned: 43, differenceFromInitial: -1})
  })

  it('does not sum overlapping short windows into a missing-record count', async () => {
    get.mockResolvedValueOnce({bodyObject: {result: all.slice(0, 1)}, headers: {'x-total-count': '3'}, status: 200} as never)
      .mockResolvedValueOnce({bodyObject: {result: all.slice(1, 2)}, headers: {'x-total-count': '2'}, status: 200} as never)
    const {text} = await run(Query, ['incident', '--all', '--limit', '2', '--json'])
    expect(JSON.parse(text)).toMatchObject({count: 2, unreturned: 1, traversal: {windowsWithGaps: 2, windowsRead: 2, gapObserved: true, differenceFromInitial: -1}})
  })

  it('preserves stopped and unknown evidence without turning null into zero', async () => {
    const traversal = {windowsRead: 2, windowsWithGaps: 0, gapObserved: null, initialTotal: 45, returned: 45, differenceFromInitial: null}
    const original = realCore.RecordPages.prototype.read
    const read = jest.spyOn(realCore.RecordPages.prototype, 'read').mockImplementation(async function (this: InstanceType<typeof realCore.RecordPages>, options) {
      return {...await original.call(this, options), more: true, traversal}
    })
    try {
      const argv = ['incident', '--all']
      const document = JSON.parse((await run(Query, [...argv, '--json'])).text)
      expect(document).toMatchObject({more: true, stopped: 'table_grew', traversal})
      expect(document).not.toHaveProperty('unreturned')
      const {text} = await run(Query, argv)
      expect(text).toContain('gap status unknown')
      expect(text).toContain('difference from initial count after offset: unknown')
      expect(text).toContain('reading stopped')
    } finally {
      read.mockRestore()
    }
  })

  it('reports a short window even when no rows were returned', async () => {
    serve([], 2)
    const {text} = await run(Query, ['incident', '--all'])
    expect(text).toContain('Traversal: gaps in 1 of 1 window')
    expect(text).toContain('difference from initial count after offset: -2')
    expect(JSON.parse((await run(Query, ['incident', '--all', '--json'])).text)).toMatchObject({
      count: 0, unreturned: 2, traversal: {windowsWithGaps: 1, gapObserved: true, returned: 0, differenceFromInitial: -2},
    })
  })

  it('requests traversal only on screen and never invents it for older core', async () => {
    const original = realCore.RecordPages.prototype.read
    const read = jest.spyOn(realCore.RecordPages.prototype, 'read').mockImplementation(function (this: InstanceType<typeof realCore.RecordPages>, options) {
      const legacy = {...options}
      Reflect.deleteProperty(legacy, 'includeTraversal')
      return original.call(this, legacy)
    })
    try {
      serve(all, 1)
      const argv = ['incident', '--all']
      const document = JSON.parse((await run(Query, [...argv, '--json'])).text)
      expect(read.mock.calls[0][0]).toHaveProperty('includeTraversal', true)
      expect(document).toMatchObject({unreturned: 1, more: false})
      expect(document).not.toHaveProperty('traversal')
      expect((await run(Query, argv)).text).not.toContain('Traversal:')
      const file = await run(Query, [...argv, '--json', '--output', path.join(dir, 'export.jsonl')])
      expect(read.mock.calls[2][0]).not.toHaveProperty('includeTraversal')
      expect(JSON.parse(file.text)).not.toHaveProperty('traversal')
      expect(JSON.parse((await run(Query, ['incident', '--json'])).text)).not.toHaveProperty('traversal')
    } finally {
      read.mockRestore()
    }
  })

  it('--all pages 1000 at a time when --limit is not given', async () => {
    await run(Query, ['incident', '--all', '--json'])
    expect(get.mock.calls.map(call => call[1].sysparm_limit)).toEqual([1000])
  })

  it('--output writes JSON Lines a page at a time, and prints where, how many and the first three', async () => {
    const file = path.join(dir, 'incidents.jsonl')
    const { text } = await run(Query, ['incident', '--all', '--limit', '20', '--fields', 'number,short_description', '--output', file])
    const lines = fs.readFileSync(file, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(45)
    // sys_id was asked for to page by it, and left out: --fields did not name it.
    expect(JSON.parse(lines[44])).toEqual(strip(all[44]))
    expect(text).toContain(`Wrote 45 records of 45 matching to ${file}`)
    expect(text).toContain('JSON Lines, 3 pages read; fields: number, short_description.')
    expect(text).toContain('Every matching record this user may read is in the file.')
    expect(text).not.toContain('INC010')
  })

  it('--output --json says the same as data, and gives the next page when --all was not given', async () => {
    const file = path.join(dir, 'page.jsonl')
    const document = JSON.parse((await run(Query, ['incident', '--limit', '20', '--output', file, '--json'])).text)
    expect(document).toMatchObject({ file, format: 'jsonl', more: true, pages: 1, total: 45, written: 20 })
    expect(document.preview).toHaveLength(3)
    expect(document.next.command.replaceAll('oclif ', 'nex ')).toBe(`nex query incident --limit 20 --offset 20 --output ${file} --append --json`)
  })

  it('--append adds the next page to the file; without it an existing file is refused before anything is read', async () => {
    const file = path.join(dir, 'page.jsonl')
    await run(Query, ['incident', '--limit', '20', '--output', file])
    get.mockClear()
    const refused = await run(Query, ['incident', '--limit', '20', '--offset', '20', '--output', file])
    expect(refused.exit).toBe(2)
    expect(refused.error?.message).toContain('already exists, and is not overwritten')
    expect(get).not.toHaveBeenCalled()
    await run(Query, ['incident', '--limit', '20', '--offset', '20', '--output', file, '--append'])
    expect(fs.readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(40)
  })

  it('writes CSV with one header, values quoted where they need it, and a JSON array', async () => {
    const csv = path.join(dir, 'incidents.csv')
    await run(Query, ['incident', '--all', '--limit', '20', '--fields', 'number,short_description', '--output', csv])
    const rows = fs.readFileSync(csv, 'utf8').trim().split('\n')
    expect(rows[0]).toBe('number,short_description')
    expect(rows).toHaveLength(46)
    expect(rows[4]).toBe(String.raw`INC003,"has, a ""comma"""`)
    const array = path.join(dir, 'incidents.json')
    await run(Query, ['incident', '--all', '--limit', '20', '--output', array])
    expect(JSON.parse(fs.readFileSync(array, 'utf8'))).toHaveLength(45)
  })

  it('says how many the instance counted and did not return: records this user may not read', async () => {
    serve(all.slice(0, 40), 5)
    const file = path.join(dir, 'acl.jsonl')
    const { text } = await run(Query, ['incident', '--all', '--output', file])
    expect(text).toContain('5 counted by the instance were not returned: records this user may not read.')
  })

  it('a record created while the pages are read is neither repeated nor lost', async () => {
    const rows = [...all]
    let reads = 0
    // After the first page, a record is created that sorts before the ones already read: offset pages would repeat one.
    serve(rows, 0, () => {
      reads++
      if (reads === 1) rows.push({ number: 'NEW', short_description: 'created meanwhile', sys_id: id(5) })
    })
    const file = path.join(dir, 'live.jsonl')
    await run(Query, ['incident', '--all', '--limit', '20', '--output', file])
    const numbers = fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line).number)
    // The 45 that matched at the start, once each. The new one sorts before the cursor, so it is not read.
    expect(numbers).toHaveLength(45)
    expect(new Set(numbers).size).toBe(45)
  })

  it('says so when more were written than matched at the start: records created during the read', async () => {
    const rows = [...all]
    let reads = 0
    serve(rows, 0, () => {
      reads++
      if (reads === 1) rows.push({ number: 'LATE', short_description: 'created meanwhile', sys_id: id(999) })
    })
    const { text } = await run(Query, ['incident', '--all', '--limit', '20', '--output', path.join(dir, 'grew.jsonl')])
    expect(text).toContain('Wrote 46 records (45 matched when the read began; the rest were created while it ran) to')
  })

  it('pages by offset under the caller\'s own sort, and writes a record read twice once', async () => {
    const rows = [...all]
    let reads = 0
    serve(rows, 0, () => {
      reads++
      if (reads === 1) rows.unshift({ number: 'NEW', short_description: 'created meanwhile', sys_id: id(5) })
    })
    const file = path.join(dir, 'sorted.jsonl')
    const { stderr } = await run(Query, ['incident', '--query', 'ORDERBYnumber', '--all', '--limit', '20', '--output', file])
    expect(get.mock.calls.map(call => call[1].sysparm_offset)).toEqual([0, 20, 40])
    expect(get.mock.calls.every(call => String(call[1].sysparm_query) === 'ORDERBYnumber')).toBe(true)
    const numbers = fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line).number)
    expect(new Set(numbers).size).toBe(numbers.length)
    expect(stderr).toContain('read twice while the pages were read (the table changed meanwhile) and given once')
  })

  it.each([
    [['--append'], '--append goes with --output'],
    [['--output-format', 'csv'], '--output-format goes with --output'],
    [['--sys-id', 'a'.repeat(32), '--all'], '--sys-id reads one record'],
    [['--output', '/no/such/dir/x.jsonl'], 'The directory of the output file does not exist'],
  ])('refuses %j as a usage error', async (argv, message) => {
    const { error, exit } = await run(Query, ['incident', ...argv])
    expect(exit).toBe(2)
    expect(error?.message).toContain(message)
    expect(get).not.toHaveBeenCalled()
  })

  it.each(['json', 'csv', 'JSONL'])('refuses --output %s, a format name taken for a file name, and says which flag sets the format', async name => {
    const { error, exit } = await run(Query, ['incident', '--output', name])
    expect(exit).toBe(2)
    expect(error?.message).toBe(`--output names the file to write, and "${name}" looks like a format.`)
    expect(error?.suggestions?.[1]).toBe(`The format of a file whose name does not say it: --output-format ${name.toLowerCase()}`)
    expect(fs.existsSync(name)).toBe(false)
  })

  it('the next page of a JSON array goes to a file of its own: an array cannot be added to', async () => {
    const file = path.join(dir, 'page.json')
    const { text } = await run(Query, ['incident', '--limit', '20', '--output', file])
    expect(text).toContain(`25 more of 45 matching records are not in the file. Next page, to a file of its own: `)
    expect(text).toContain(`--limit 20 --offset 20 --output ${path.join(dir, 'page-20.json')}`)
    expect(text).not.toContain('--append')
  })

  it('does not claim a file started at --offset holds every record', async () => {
    const { text } = await run(Query, ['incident', '--offset', '40', '--output', path.join(dir, 'tail.jsonl')])
    expect(text).toContain('This was the last page: every matching record from 41 on that this user may read was written.')
    expect(text).not.toContain('Every matching record this user may read is in the file.')
  })

  it('--all says how many of the matching records this user may not read', async () => {
    get.mockImplementation(async () => ({ status: 200, headers: { 'x-total-count': '45' }, bodyObject: { result: Array.from({ length: 40 }, (_, index) => ({ number: `INC${index}`, sys_id: String(index).padStart(32, '0') })) } }) as unknown as IHttpResponse<{ result: Row[] }>)
    const { text } = await run(Query, ['incident', '--all'])
    expect(text).toContain('5 of the 45 records counted when the read began were not returned: this user may not read them, or they changed since.')
    expect(JSON.parse((await run(Query, ['incident', '--all', '--json'])).text)).toMatchObject({ count: 40, more: false, total: 45, unreturned: 5 })
  })

  it('a --limit too large for a page is refused with the same query spelled out', async () => {
    const { error, exit } = await run(Query, ['incident', '--query', 'active=true^priority=1', '--fields', 'number', '--limit', '20000', '--all'])
    expect(exit).toBe(2)
    expect((error as Error & { suggestions?: string[] }).suggestions?.join(' ')).toContain("query incident --query 'active=true^priority=1' --fields number --all")
  })

  it('leaves no file behind when the first read fails', async () => {
    get.mockRejectedValue(new Error('Error during request. Status: 403 Body: {}'))
    const file = path.join(dir, 'none.jsonl')
    const { exit } = await run(Query, ['incident', '--all', '--output', file])
    expect(exit).toBe(1)
    expect(fs.existsSync(file)).toBe(false)
  })

  it('refuses --append to a JSON array', async () => {
    const { error, exit } = await run(Query, ['incident', '--output', path.join(dir, 'x.json'), '--append'])
    expect(exit).toBe(2)
    expect(error?.message).toContain('A JSON array cannot be added to')
  })
})
