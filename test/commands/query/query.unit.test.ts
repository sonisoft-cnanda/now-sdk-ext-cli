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
import type { IHttpResponse, ServiceNowInstance, SyslogRecord } from '@sonisoft/now-sdk-ext-core'

type Row = Record<string, unknown>
const get = jest.fn<(table: string, query: Record<string, unknown>) => Promise<IHttpResponse<{result: Row[]}>>>()
const querySyslog = jest.fn<(encodedQuery?: string, limit?: number) => Promise<SyslogRecord[]>>()
const credential = jest.fn()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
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
    expect(get).toHaveBeenCalledWith('incident', { sysparm_display_value: 'false', sysparm_fields: 'number,state', sysparm_limit: 20, sysparm_query: 'active=true' })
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
      count: 3, limit: 3, limitReached: true, query: 'sys_created_on>=2026-12-21 02:45:00^level=2^ORDERBYDESCsys_created_on', records: entries,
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
    for (const example of command.examples) {
      const { error } = await run(command, argvOf(example.command))
      expect({ error: error?.message, example: example.command }).toEqual({ error: undefined, example: example.command })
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
