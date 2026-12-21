import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { ServiceNowInstance, TableProfileOptions, TableProfileResult, TableSearchResult } from '@sonisoft/now-sdk-ext-core'

import { incidentProfile } from '../../fixtures/table-profile.js'

const describeTable = jest.fn<(table: string, options: TableProfileOptions) => Promise<TableProfileResult>>()
const searchTables = jest.fn<(term: string, options?: {limit?: number}) => Promise<TableSearchResult>>()
const notFound = Object.assign(new Error('Table nope was not found, or this user cannot read its definition.'), {
  name: 'TableReadError', warning: {code: 'not_found', message: 'Table nope was not found, or this user cannot read its definition.', sourceTable: 'sys_db_object'},
})
// The reader is replaced; the renderer is core's own, so the text is what a user sees.
const actual = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  PLAIN_WORDING: actual.PLAIN_WORDING,
  TABLE_PROFILE_TEXT_BYTES: actual.TABLE_PROFILE_TEXT_BYTES,
  TableProfileText: actual.TableProfileText,
  isPolicyRefusal: () => false,
  isTableReadError: (value: unknown) => (value as {name?: string} | undefined)?.name === 'TableReadError',
  TableHierarchy: jest.fn().mockImplementation(() => ({ search: searchTables })),
  TableProfile: jest.fn().mockImplementation(() => ({ describe: describeTable })),
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    args: Record<string, unknown> = {}
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      const parsed = await this.parse({args: ctor.args, enableJsonFlag: true, flags: ctor.flags, strict: true})
      this.flags = parsed.flags
      this.args = parsed.args
      // As NexCommand does: the table given as the first argument becomes the flag, then the input is checked.
      if (this.args.table !== undefined && this.flags.table === undefined) this.flags.table = this.args.table
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { default: Table, TABLE_PARTS } = await import('../../../src/commands/table/index.js')

let printed: string[]
/** Under jest the binary is called oclif; the lines are compared as a user sees them. */
const nexed = (line: string): string => line.replaceAll('oclif ', 'nex ')
/** Run the command; `text` is what it printed through this.log, `result` what it returned (the --json document). */
async function run(argv: string[]): Promise<{error?: Error; result?: TableProfileResult & {next: Array<{command: string; what: string}>}; text: string}> {
  const { error, result } = await captureOutput(async () => Table.run(argv))
  return { error, result: result as never, text: printed.join('\n') }
}

beforeEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  printed = []
  // Under jest, oclif's log goes through console.log, which jest decorates. Collect the lines instead.
  jest.spyOn(Table.prototype, 'log').mockImplementation((line?: string) => { printed.push(line ?? '') })
  jest.spyOn(Table.prototype, 'logJson').mockImplementation(() => {})
  describeTable.mockResolvedValue(incidentProfile())
})

describe('nex table', () => {
  it('prints the brief: the index first, the lists, then MORE', async () => {
    const { text: stdout, error } = await run(['--table', 'incident'])
    expect(error).toBeUndefined()
    expect(stdout).toMatch(/^incident — Incident\n/)
    expect(stdout.indexOf('WHAT EXISTS')).toBeLessThan(stdout.indexOf('\nCOLUMNS'))
    expect(stdout.indexOf('\nBUSINESS RULES')).toBeLessThan(stdout.indexOf('\nMORE'))
    expect(describeTable).toHaveBeenCalledWith('incident', {includeInactive: false})
  })

  it('returns the profile and the next commands as one JSON document', async () => {
    const { result, error, text } = await run(['--table', 'incident', '--json'])
    expect(error).toBeUndefined()
    const document = result!
    expect(document.table.name).toBe('incident')
    expect(document.facets.map(facet => facet.id)).toEqual(expect.arrayContaining(['columns', 'business_rules', 'acls', 'form']))
    expect(document.next[0]).toEqual({command: expect.stringMatching(/ behavior incident --category business_rules --details scripts$/), what: expect.any(String)})
    // Nothing but the document: no text lines.
    expect(text).toBe('')
    expect(Table.prototype.logJson).toHaveBeenCalledTimes(1)
  })

  it('reads only the parts named with --show, comma-separated or repeated, in any spelling', async () => {
    await captureOutput(async () => Table.run(['--table', 'incident', '--show', 'business-rules, ACLS', '--show', 'form']))
    expect(describeTable).toHaveBeenCalledWith('incident', {facets: ['business_rules', 'acls', 'form'], includeInactive: false})
  })

  it('--show all asks for every part in full', async () => {
    const { text: stdout } = await run(['--table', 'incident', '--show', 'all', '--max-bytes', '2000'])
    expect(describeTable).toHaveBeenCalledWith('incident', {facets: TABLE_PARTS, includeInactive: false})
    expect(stdout).not.toContain('NOT LISTED')
    expect(stdout).toContain('\nFORM SECTIONS')
  })

  it('refuses a part that does not exist, before any request, and lists the parts', async () => {
    const { error } = await captureOutput(async () => Table.run(['--table', 'incident', '--show', 'rules']))
    expect(error?.message).toBe('"rules" is not a part of a table.')
    expect((error as unknown as {suggestions: string[]}).suggestions[0]).toBe(`Parts: ${TABLE_PARTS.join(', ')}`)
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(2)
    expect(describeTable).not.toHaveBeenCalled()
  })

  it('passes the view and --include-inactive through', async () => {
    await captureOutput(async () => Table.run(['--table', 'incident', '--view', 'ess', '--include-inactive']))
    expect(describeTable).toHaveBeenCalledWith('incident', {includeInactive: true, view: 'ess'})
  })

  it('lists what is on global only with --include-global', async () => {
    await run(['--table', 'incident', '--include-global'])
    expect(describeTable).toHaveBeenCalledWith('incident', {includeGlobal: true, includeInactive: false})
  })

  it('--brief prints the counts and no lists', async () => {
    const { text: stdout } = await run(['--table', 'incident', '--brief'])
    expect(stdout).toContain('WHAT EXISTS')
    expect(stdout).not.toContain('\nCOLUMNS')
  })

  it('applies --max-bytes to the brief', async () => {
    const { text: stdout } = await run(['--table', 'incident', '--max-bytes', '2000'])
    expect(stdout).toContain('NOT LISTED (the output limit is 2000 bytes')
  })

  it('says how to find a table when the name is not one', async () => {
    describeTable.mockRejectedValue(notFound)
    const { error } = await captureOutput(async () => Table.run(['--table', 'nope']))
    expect(error?.message).toBe('Table nope was not found, or this user cannot read its definition.')
    // Nothing mocked for the search here, so it finds nothing: the advice is the search itself.
    expect((error as unknown as {suggestions: string[]}).suggestions[0]).toContain(' table --search "<text>"')
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(1)
  })

  it('lets any other failure through untouched', async () => {
    const boom = new Error('socket hang up')
    describeTable.mockRejectedValue(boom)
    const { error } = await captureOutput(async () => Table.run(['--table', 'incident']))
    expect(error).toBe(boom)
  })
})

describe('nex table --search', () => {
  const A = 'a'.repeat(32)
  const found: TableSearchResult = {
    tables: [
      {extends: {label: 'Base Configuration Item', name: 'cmdb'}, label: 'Configuration Item', matched: 'label', name: 'cmdb_ci', scope: 'global', sysId: A},
      {extends: {label: 'Configuration Item', name: 'cmdb_ci'}, label: 'Configuration Item Service', matched: 'label', name: 'cmdb_ci_service', sysId: 'b'.repeat(32)},
      {label: 'Configuration Item Relationship', matched: 'label', name: 'cmdb_rel_ci', sysId: 'c'.repeat(32)},
    ],
    term: 'Configuration Item', total: 3, truncated: false,
  }
  beforeEach(() => { searchTables.mockResolvedValue(found) })

  it('lists each match with the name to use, its label and the table it extends', async () => {
    const { error, text } = await run(['--search', 'Configuration Item'])
    const stdout = nexed(text)
    expect(error).toBeUndefined()
    expect(searchTables).toHaveBeenCalledWith('Configuration Item', {limit: 25})
    expect(describeTable).not.toHaveBeenCalled()
    expect(stdout).toBe([
      'Tables with "Configuration Item" in the name or label: 3',
      '  cmdb_ci          Configuration Item               extends cmdb',
      '  cmdb_ci_service  Configuration Item Service       extends cmdb_ci',
      '  cmdb_rel_ci      Configuration Item Relationship  extends nothing',
      '',
      'Everything configured on one of them: nex table cmdb_ci',
      'Only its columns: nex schema cmdb_ci',
    ].join('\n'))
  })

  it('returns the matches and the next commands as the --json document', async () => {
    const { result } = await run(['--search', 'Configuration Item', '--json'])
    expect(JSON.parse(nexed(JSON.stringify(result)))).toEqual({
      next: [{command: 'nex table cmdb_ci', what: 'Everything configured on one of them'}, {command: 'nex schema cmdb_ci', what: 'Only its columns'}],
      search: 'Configuration Item', tables: found.tables, total: 3, truncated: false,
    })
  })

  it('says how many there are when not all are shown', async () => {
    searchTables.mockResolvedValue({...found, tables: found.tables.slice(0, 1), total: 40})
    expect((await run(['--search', 'ci'])).text).toContain('in the name or label: 40, the 1 nearest shown')
    searchTables.mockResolvedValue({...found, total: 500, truncated: true})
    expect((await run(['--search', 'ci'])).text).toContain('in the name or label: more than 500, the 3 nearest shown')
  })

  it('reports no match as a result, with exit 0', async () => {
    searchTables.mockResolvedValue({tables: [], term: 'zzz', total: 0, truncated: false})
    const { error, result, text: stdout } = await run(['--search', 'zzz'])
    expect(error).toBeUndefined()
    expect(stdout).toContain('No table has "zzz" in its name or label.')
    expect(result).toEqual({next: [], search: 'zzz', tables: [], total: 0, truncated: false})
  })

  it.each([
    [['--search', 'x', '--table', 'incident'], '--search finds tables, so it is given without a table name.'],
    [['incident', '--search', 'x'], '--search finds tables, so it is given without a table name.'],
    [['--search', ' '], '--search was given an empty value.'],
    [[], 'Name a table, or search for one.'],
  ])('refuses %j as a usage error before the instance is asked', async (argv, message) => {
    const { error } = await run(argv)
    expect(error?.message).toBe(message)
    expect((error as {oclif?: {exit?: number}}).oclif?.exit ?? (error as {nexUsage?: boolean}).nexUsage).toBeTruthy()
    expect((error as {nexUsage?: boolean}).nexUsage).toBe(true)
    expect(searchTables).not.toHaveBeenCalled()
    expect(describeTable).not.toHaveBeenCalled()
  })
})

describe('nex table with a name that is not a table', () => {
  beforeEach(() => { describeTable.mockRejectedValue(notFound) })

  it('suggests the tables whose name or label contains what was typed', async () => {
    // A label typed where a name belongs is the common case.
    searchTables.mockResolvedValue({
      tables: [{label: 'Configuration Item', matched: 'label', name: 'cmdb_ci', sysId: 'a'.repeat(32)}, {label: 'Configuration Item Service', matched: 'label', name: 'cmdb_ci_service', sysId: 'b'.repeat(32)}],
      term: 'Configuration Item', total: 7, truncated: false,
    })
    const { error } = await run(['Configuration Item'])
    expect(searchTables).toHaveBeenCalledWith('Configuration Item', {limit: 5})
    expect(((error as {suggestions?: string[]}).suggestions ?? []).map(line => nexed(line))).toEqual([
      'nex table cmdb_ci   (Configuration Item)',
      'nex table cmdb_ci_service   (Configuration Item Service)',
      'All 7 matches: nex table --search "Configuration Item"',
    ])
    expect((error as {oclif?: {exit?: number}}).oclif?.exit).toBe(1)
  })

  it('points at --search when nothing matches or the search itself fails', async () => {
    searchTables.mockResolvedValue({tables: [], term: 'nope', total: 0, truncated: false})
    expect((((await run(['nope'])).error as {suggestions?: string[]}).suggestions ?? []).map(line => nexed(line))).toEqual(['Find a table by its label or part of its name: nex table --search "<text>"'])
    searchTables.mockRejectedValue(new Error('boom'))
    expect((((await run(['nope'])).error as {suggestions?: string[]}).suggestions ?? []).map(line => nexed(line))).toEqual(['Find a table by its label or part of its name: nex table --search "<text>"'])
  })
})

