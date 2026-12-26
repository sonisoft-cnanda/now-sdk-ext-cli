import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import type {
  AddCodeSearchTableOptions, CodeSearchGroup, CodeSearchGroupQueryOptions, CodeSearchOptions, CodeSearchResult, CodeSearchTableRecord,
  ServiceNowInstance,
} from '@sonisoft/now-sdk-ext-core'

const search = jest.fn<(options: CodeSearchOptions) => Promise<CodeSearchResult[]>>()
const searchInApp = jest.fn<() => Promise<CodeSearchResult[]>>()
const searchInTable = jest.fn<() => Promise<CodeSearchResult[]>>()
const getSearchGroups = jest.fn<(options?: CodeSearchGroupQueryOptions) => Promise<CodeSearchGroup[]>>()
const addTableToSearchGroup = jest.fn<(options: AddCodeSearchTableOptions) => Promise<CodeSearchTableRecord>>()

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  CodeSearch: jest.fn().mockImplementation(() => ({ addTableToSearchGroup, getSearchGroups, search, searchInApp, searchInTable })),
  isPolicyRefusal: () => false,
}))
// The real base of every command, so that an error leaves with the exit code nex gives it.
const { NexCommand } = await import('../../../src/common/nex-command.js')
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof NexCommand
      this.flags = (await this.parse({ enableJsonFlag: true, flags: ctor.flags, strict: true })).flags
      // As the real init() does: after the parse, and before a credential is looked for.
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { Search } = await import('../../../src/commands/search/index.js')
const { SearchAddTable } = await import('../../../src/commands/search/add-table.js')

// Core's CodeSearchResult, as CodeSearch.flattenResults() builds it.
const results: CodeSearchResult[] = [
  {
    field: 'script',
    fieldLabel: 'Script',
    firstMatchContext: '    var gr = new GlideRecord("incident");',
    firstMatchLine: 12,
    lineMatches: [
      { context: '    var gr = new GlideRecord("incident");', line: 12 },
      { context: '    var child = new GlideRecord("task");', line: 40 },
    ],
    matchCount: 2,
    name: 'IncidentUtils',
    table: 'sys_script_include',
    tableLabel: 'Script Include',
  },
]

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
// Core's CodeSearchGroup, as the Table API returns it with sysparm_display_value=false.
const defaultGroup: CodeSearchGroup = { description: 'The tables Studio searches', extended_matching: 'true', name: 'Default Code Search Group', sys_id: A }
const customGroup: CodeSearchGroup = { name: 'Custom Scripts', sys_id: B }
const twin: CodeSearchGroup = { description: 'A second group with the same name', name: 'Custom Scripts', sys_id: C }
// Core's CodeSearchTableRecord, as the Table API returns it from a POST: the group is a reference.
const created: CodeSearchTableRecord = {
  search_fields: 'script',
  search_group: { link: `https://dev.service-now.com/api/now/table/sn_codesearch_search_group/${B}`, value: B },
  sys_id: 'd'.repeat(32),
  table: 'u_custom_script',
}

let stdout: string[]
let stderr: string[]
type Failure = Error & { candidates?: Array<{ name: string; sys_id: string }>; nexUsage?: boolean; oclif?: { exit?: number }; suggestions?: string[] }
const failure = (error: Error | undefined): Failure => error as Failure
const exitOf = (error: Error | undefined): number | undefined => failure(error)?.oclif?.exit

/** The groups an encoded query of `sys_id=<v>^ORname=<v>` matches, as the instance would decide it. */
function instanceGroups(groups: CodeSearchGroup[]): void {
  getSearchGroups.mockImplementation(async (options?: CodeSearchGroupQueryOptions) => {
    const query = options?.encodedQuery
    if (!query) return groups
    const value = /^sys_id=(.*)\^ORname=\1$/s.exec(query)?.[1]
    if (value === undefined) throw new Error(`Unexpected query: ${query}`)
    const wanted = value.replaceAll('^^', '^')
    return groups.filter(group => group.sys_id === wanted || group.name === wanted)
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  stdout = []
  stderr = []
  // oclif's this.log() ends in console.log and this.logToStderr() in console.error; a command's own JSON goes
  // through console.log. These two are stdout and stderr.
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.map(String).join(' ')) })
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { stderr.push(args.map(String).join(' ')) })
  search.mockResolvedValue(results)
  instanceGroups([defaultGroup, customGroup])
  addTableToSearchGroup.mockResolvedValue(created)
})

afterEach(() => {
  jest.restoreAllMocks()
  // oclif sets process.exitCode on error; a leftover value would fail the jest run.
  process.exitCode = undefined
})

describe('nex search: every flag given reaches the search', () => {
  const cases: Array<[string, string[], CodeSearchOptions]> = [
    ['the term alone', [], { term: 'GlideRecord' }],
    ['--limit alone', ['--limit', '5'], { limit: 5, term: 'GlideRecord' }],
    ['--scope', ['--scope', 'x_my_app'], { current_app: 'x_my_app', search_all_scopes: false, term: 'GlideRecord' }],
    ['--scope with --limit', ['--scope', 'x_my_app', '--limit', '5'], { current_app: 'x_my_app', limit: 5, search_all_scopes: false, term: 'GlideRecord' }],
    ['--search-group alone', ['--search-group', 'Custom Scripts'], { search_group: 'Custom Scripts', term: 'GlideRecord' }],
    ['--table with --search-group', ['--table', 'sys_script', '--search-group', 'Custom Scripts'], { search_group: 'Custom Scripts', table: 'sys_script', term: 'GlideRecord' }],
    ['--table with --search-group and --limit', ['--table', 'sys_script', '--search-group', 'Custom Scripts', '--limit', '5'],
      { limit: 5, search_group: 'Custom Scripts', table: 'sys_script', term: 'GlideRecord' }],
    ['--table, --search-group and --scope together', ['--table', 'sys_script', '--search-group', 'Custom Scripts', '--scope', 'x_my_app'],
      { current_app: 'x_my_app', search_all_scopes: false, search_group: 'Custom Scripts', table: 'sys_script', term: 'GlideRecord' }],
  ]

  it.each(cases)('%s', async (_name, argv, expected) => {
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord', ...argv]))
    expect(error).toBeUndefined()
    expect(search).toHaveBeenCalledTimes(1)
    // Exactly these parameters: a flag that was not given sends nothing.
    expect(search.mock.calls[0][0]).toEqual(expected)
    // One call for every combination; the helpers that dropped --limit are not used.
    expect(searchInApp).not.toHaveBeenCalled()
    expect(searchInTable).not.toHaveBeenCalled()
  })
})

describe('nex search: a command line that cannot be honoured', () => {
  it('refuses --table without --search-group as a usage error that names both flags and what to pass', async () => {
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord', '--table', 'sys_script']))
    expect(error?.message).toContain('--table needs --search-group')
    expect(failure(error).nexUsage).toBe(true)
    expect(exitOf(error)).toBe(2)
    const suggestions = (failure(error).suggestions ?? []).join('\n')
    expect(suggestions).toMatch(/Pass both: \S+ search --term "GlideRecord" --table sys_script --search-group "<group name>"/)
    expect(suggestions).toMatch(/\S+ search groups lists the group names/)
    expect(search).not.toHaveBeenCalled()
  })

  it.each(['term', 'scope', 'search-group', 'table'])('refuses an empty value for --%s', async name => {
    const argv = name === 'term' ? ['--term', ''] : ['--term', 'GlideRecord', `--${name}`, '']
    const { error } = await captureOutput(async () => Search.run(argv))
    expect(error?.message).toBe(`--${name} was given an empty value.`)
    expect(failure(error).nexUsage).toBe(true)
    expect(exitOf(error)).toBe(2)
    expect(search).not.toHaveBeenCalled()
  })

  it('refuses a limit below 1', async () => {
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord', '--limit', '0']))
    expect(error?.message).toBe('--limit must be 1 or more; it was 0.')
    expect(failure(error).nexUsage).toBe(true)
    expect(exitOf(error)).toBe(2)
    expect(search).not.toHaveBeenCalled()
  })
})

describe('nex search: output', () => {
  it('prints the first matching line of each result in text mode', async () => {
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord', '--scope', 'x_my_app', '--limit', '5']))
    expect(error).toBeUndefined()
    const text = stdout.join('\n')
    expect(text).toContain('Searching for "GlideRecord" (scope "x_my_app", limit 5)...')
    expect(text).toContain('1. IncidentUtils')
    expect(text).toContain('Table:    sys_script_include (Script Include)')
    expect(text).toContain('Line 12:  var gr = new GlideRecord("incident");')
  })

  it('prints one JSON document and no progress line under --json', async () => {
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord', '--json']))
    expect(error).toBeUndefined()
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0])).toEqual(results)
    expect(stderr).toEqual([])
  })

  it('exits 1 when the search itself fails', async () => {
    search.mockRejectedValue(new Error('Code search failed. Status: 500'))
    const { error } = await captureOutput(async () => Search.run(['--term', 'GlideRecord']))
    expect(error?.message).toContain('Status: 500')
    expect(exitOf(error)).toBe(1)
  })
})

describe('nex search add-table: --search-group is a name or a sys_id', () => {
  const ARGV = ['--table', 'u_custom_script', '--search-fields', 'script']

  it('finds the group by name and writes its sys_id, not the name', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'Custom Scripts']))
    expect(error).toBeUndefined()
    expect(getSearchGroups).toHaveBeenCalledWith({ encodedQuery: 'sys_id=Custom Scripts^ORname=Custom Scripts' })
    expect(addTableToSearchGroup).toHaveBeenCalledWith({ search_fields: 'script', search_group: B, table: 'u_custom_script' })
    const text = stdout.join('\n')
    expect(text).toContain(`Adding table "u_custom_script" to search group "Custom Scripts" (${B})...`)
    expect(text).toContain(`Search Group:   Custom Scripts (${B})`)
    expect(text).not.toContain('[object Object]')
  })

  it('accepts the sys_id of the group and names the group in the output', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', A]))
    expect(error).toBeUndefined()
    expect(addTableToSearchGroup).toHaveBeenCalledWith({ search_fields: 'script', search_group: A, table: 'u_custom_script' })
    expect(stdout.join('\n')).toContain(`to search group "Default Code Search Group" (${A})`)
  })

  it('refuses a name no group has, lists the groups, and writes nothing', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'Script Includes']))
    expect(error?.message).toContain('No code search group has the name or sys_id "Script Includes". Nothing was written.')
    expect(error?.message).toContain(`${A}  Default Code Search Group - The tables Studio searches`)
    expect(error?.message).toContain(`${B}  Custom Scripts`)
    expect(failure(error).nexUsage).toBeUndefined()
    expect(exitOf(error)).toBe(1)
    expect(failure(error).candidates).toEqual([{ name: 'Default Code Search Group', sys_id: A }, { name: 'Custom Scripts', sys_id: B }])
    expect((failure(error).suggestions ?? []).join('\n')).toMatch(/\S+ search groups lists the groups/)
    expect(addTableToSearchGroup).not.toHaveBeenCalled()
  })

  it('refuses a sys_id no group has, and writes nothing', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'e'.repeat(32)]))
    expect(error?.message).toContain('No code search group has the name or sys_id')
    expect(exitOf(error)).toBe(1)
    expect(addTableToSearchGroup).not.toHaveBeenCalled()
  })

  it('refuses a name that two groups share, lists both with their sys_ids, and writes nothing', async () => {
    instanceGroups([defaultGroup, customGroup, twin])
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'Custom Scripts']))
    expect(error?.message).toContain('2 code search groups are named "Custom Scripts". Nothing was written.')
    expect(error?.message).toContain(`${B}  Custom Scripts`)
    expect(error?.message).toContain(`${C}  Custom Scripts - A second group with the same name`)
    expect(error?.message).not.toContain(A)
    expect(failure(error).nexUsage).toBeUndefined()
    expect(exitOf(error)).toBe(1)
    expect(failure(error).candidates).toEqual([{ name: 'Custom Scripts', sys_id: B }, { name: 'Custom Scripts', sys_id: C }])
    expect((failure(error).suggestions ?? []).join('\n')).toContain('Pass the sys_id of the one meant')
    expect(addTableToSearchGroup).not.toHaveBeenCalled()
  })

  it('takes the sys_id of one of two groups that share a name', async () => {
    instanceGroups([defaultGroup, customGroup, twin])
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', C]))
    expect(error).toBeUndefined()
    expect(addTableToSearchGroup).toHaveBeenCalledWith(expect.objectContaining({ search_group: C }))
  })

  it('does not take a group the instance matched loosely: only the exact name counts', async () => {
    // A name query on an instance is case-insensitive on most databases.
    getSearchGroups.mockImplementation(async options => (options?.encodedQuery ? [customGroup] : [defaultGroup, customGroup]))
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'custom scripts']))
    expect(error?.message).toContain('No code search group has the name or sys_id "custom scripts"')
    expect(addTableToSearchGroup).not.toHaveBeenCalled()
  })

  it('escapes a caret in the name, which would otherwise end the condition of the query', async () => {
    const caret: CodeSearchGroup = { name: 'A^B', sys_id: C }
    instanceGroups([caret])
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'A^B']))
    expect(error).toBeUndefined()
    expect(getSearchGroups).toHaveBeenCalledWith({ encodedQuery: 'sys_id=A^^B^ORname=A^^B' })
    expect(addTableToSearchGroup).toHaveBeenCalledWith(expect.objectContaining({ search_group: C }))
  })

  it('refuses an empty --search-group before the instance is asked', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', '']))
    expect(error?.message).toBe('--search-group was given an empty value.')
    expect(exitOf(error)).toBe(2)
    expect(getSearchGroups).not.toHaveBeenCalled()
    expect(addTableToSearchGroup).not.toHaveBeenCalled()
  })

  it('prints the created record as one JSON document under --json', async () => {
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'Custom Scripts', '--json']))
    expect(error).toBeUndefined()
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0])).toEqual(created)
    expect(stderr).toEqual([])
  })

  it('exits 1 when the instance rejects the write', async () => {
    addTableToSearchGroup.mockRejectedValue(new Error(`Failed to add table 'u_custom_script' to search group '${B}'. Status: 403`))
    const { error } = await captureOutput(async () => SearchAddTable.run([...ARGV, '--search-group', 'Custom Scripts']))
    expect(error?.message).toContain('Status: 403')
    expect(failure(error).nexUsage).toBeUndefined()
    expect(exitOf(error)).toBe(1)
  })
})
