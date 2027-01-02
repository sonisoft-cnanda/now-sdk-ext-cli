/**
 * nex commands, run through its class against this checkout's real command metadata: oclif's Config loaded from
 * the repository, which in a development tree reads every command in src/commands, guide included. No core mock
 * is needed: the command takes no credential and contacts no instance.
 */
import {beforeAll, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {Config, ux} from '@oclif/core'

import Commands from '../../src/commands/commands.js'
import {buildCatalogue, type CatalogueResult, EFFECTS} from '../../src/help/catalogue.js'
import NexHelp from '../../src/help/index.js'
import {stale, unmapped} from '../../src/help/task-map.js'

let config: Config
let stdout: string[]

/** Under jest the binary is called oclif; lines are compared as a user sees them. */
const nexed = (text: string): string => text.replaceAll(/\boclif /g, 'nex ')

async function run(argv: string[]): Promise<{error?: Error & {oclif?: {exit?: number}}; result?: CatalogueResult; text: string}> {
  stdout = []
  try {
    const result = await Commands.run(argv, config) as CatalogueResult
    return {result, text: nexed(stdout.join('\n'))}
  } catch (error) {
    return {error: error as Error, text: nexed(stdout.join('\n'))}
  }
}

beforeAll(async () => {
  config = await Config.load(process.cwd())
}, 120_000)

beforeEach(() => {
  jest.restoreAllMocks()
  stdout = []
  jest.spyOn(ux, 'stdout').mockImplementation(((...args: unknown[]) => { stdout.push(args.flat().join(' ')) }) as never)
})

const own = (): typeof config.commands => config.commands.filter(command => command.pluginName === config.name)
const visibleIds = (): string[] => own().filter(command => !command.hidden && command.state !== 'deprecated').map(command => command.id.replaceAll(':', ' ')).sort()
const listed = (text: string): string[] => text.split('\n').filter(line => line.startsWith('  ')).map(line => line.trim().split(/\s{2,}/)[0])

describe('nex commands', () => {
  it('lists every visible command, one line each, in a line each and little else', async () => {
    const {error, result, text} = await run([])
    expect(error).toBeUndefined()
    const lines = text.split('\n')
    // 166 commands since the flow authoring, record and exec commands joined; one line each is the point of the list.
    expect(lines.length).toBeLessThan(visibleIds().length + 20)
    expect(listed(text).sort()).toEqual(visibleIds())
    expect(result!.count).toBe(visibleIds().length)
    // The name, the effect, the summary.
    expect(lines).toContainEqual(expect.stringMatching(/^ {2}schema field +read +Show one column/))
    expect(lines).toContainEqual(expect.stringMatching(/^ {2}exec +execute +/))
    expect(lines.at(-1)).toMatch(/^Also, from plugins: nex autocomplete, nex help, nex plugins\.$/)
  })

  it('leaves out hidden and deprecated commands unless --all, which marks them', async () => {
    const plain = await run([])
    expect(listed(plain.text)).not.toContain('query columns')
    const all = await run(['--all'])
    const line = all.text.split('\n').find(candidate => candidate.startsWith('  query columns '))
    expect(line).toMatch(/\[hidden; deprecated, use nex schema --search\]/)
    expect(all.result!.commands.find(entry => entry.id === 'query columns')).toMatchObject({deprecated: {to: 'schema --search'}, hidden: true})
  })

  it('--search columns returns schema first', async () => {
    const {result, text} = await run(['--search', 'columns'])
    expect(result!.commands[0].id).toBe('schema')
    expect(listed(text)[0]).toBe('schema')
    expect(text.split('\n')[0]).toMatch(/commands match "columns", best first\.$/)
  })

  // Held-out task wording, not command names or verbatim guide keywords. Search the full
  // catalogue (including writes) so a tempting but unsafe first result fails the test.
  it.each([
    ['who changed this field', 'record history'],
    ['audit old value', 'record history'],
    ['why flow not firing', 'flow why'],
    ['explain trigger condition', 'flow why'],
    ['scripts calling a function', 'search'],
    ['search application code', 'search'],
    ['business rules on table', 'behavior'],
    ['before business rules', 'behavior'],
  ])('routes "%s" to %s first', async (phrase, id) => {
    const {result, text} = await run(['--search', phrase])
    expect(result!.commands[0]).toMatchObject({effect: 'read', id})
    expect(listed(text)[0]).toBe(id)
  })

  it('ranks an id match first, then a keyword, then the rest', async () => {
    const {result} = await run(['--search', 'schema'])
    const ids = result!.commands.map(entry => entry.id)
    // In the id: schema itself, then its subcommands.
    expect(ids.slice(0, 3)).toEqual(['schema', 'schema field', 'schema validate-catalog'])
    // `table` lists schema as a keyword: after every id match.
    expect(ids.indexOf('table')).toBeGreaterThan(2)
    // Case and hyphens do not matter.
    expect((await run(['--search', 'Update Set'])).result!.commands[0].id).toBe('update-set')
  })

  it('a search that matches nothing exits 0, says so and names the closest ids', async () => {
    const {error, result, text} = await run(['--search', 'qurey'])
    expect(error).toBeUndefined()
    expect(result!.count).toBe(0)
    expect(result!.closest).toContain('query')
    expect(text).toMatch(/^No command matches "qurey"\.\nClosest: nex query/)
  })

  it('--effect keeps the commands with that effect, and combines with --search', async () => {
    const {result} = await run(['--effect', 'read'])
    expect(result!.commands.length).toBeGreaterThan(10)
    expect(new Set(result!.commands.map(entry => entry.effect))).toEqual(new Set(['read']))
    const both = await run(['--effect', 'read', '--effect', 'local', '--search', 'update set'])
    expect(both.result!.commands.map(entry => entry.id)).not.toContain('update-set use')
    expect(both.result!.commands.map(entry => entry.id)).toContain('update-set current')
  })

  it('an unknown --effect is a usage error (exit 2) that lists the values', async () => {
    expect(EFFECTS).toEqual(['execute', 'local', 'mixed', 'read', 'write'])
    const {error} = await run(['--effect', 'readonly'])
    expect(error?.oclif?.exit).toBe(2)
    for (const value of EFFECTS) expect(error?.message).toContain(value)
  })

  it('--json prints one JSON document and nothing else', async () => {
    const {result} = await run(['--json'])
    expect(stdout).toHaveLength(1)
    const document = JSON.parse(stdout[0])
    expect(document).toEqual(JSON.parse(JSON.stringify(result)))
    const schema = document.commands.find((entry: {id: string}) => entry.id === 'schema')
    expect(schema).toMatchObject({effect: 'read', group: 'UNDERSTAND A TABLE', id: 'schema'})
    expect(schema.usage).toBe('nex schema <table> [flags]'.replace('nex', config.bin))
    expect(schema.arguments).toEqual([expect.objectContaining({name: 'table', required: true})])
    expect(schema.flags.map((flag: {name: string}) => flag.name)).toContain('search')
    // Shared flags are named on each command and described once.
    expect(schema.flags.map((flag: {name: string}) => flag.name)).not.toContain('auth')
    expect(schema.sharedFlags).toContain('auth')
    expect(document.sharedFlags.map((flag: {name: string}) => flag.name)).toEqual(expect.arrayContaining(['auth', 'read-only', 'deny-write']))
    expect(schema.examples[0].command).toMatch(new RegExp(`^${config.bin} schema `))
    for (const entry of document.commands) for (const key of ['id', 'summary', 'effect', 'group', 'useFor', 'useInstead', 'flags', 'arguments', 'examples']) expect(entry).toHaveProperty(key)
  })

  it('explains execution and scope assignment on the update-set create --application flag', async () => {
    const {result} = await run(['--json'])
    const create = result!.commands.find(entry => entry.id === 'update-set create')!
    const description = create.flags.find(flag => flag.name === 'application')!.description
    expect(description).toMatch(/background script/i)
    expect(description).toMatch(/--deny-execute refuses/i)
    expect(description).toMatch(/omit.*instance assign.*scope/i)
  })

  it('every listed command has an effect and a task-map group', async () => {
    const {result} = await run([])
    expect(result!.commands.filter(entry => !entry.effect || !entry.group).map(entry => entry.id)).toEqual([])
  })

  it('ids use spaces, also after help has been rendered in the same process', async () => {
    // oclif's help rewrites command.id to the spaced form in place as it renders a page or a list of subcommands.
    const help = new NexHelp(config)
    jest.spyOn(help as never, 'log').mockImplementation(() => {})
    await help.showHelp(['update-set'])
    await help.showHelp(['schema'])
    await help.showHelp(['flow', 'debug'])
    await help.showHelp([])
    expect(config.commands.some(command => command.id === 'update-set use')).toBe(true)
    const {result} = await run(['--json'])
    const ids = result!.commands.map(entry => entry.id)
    expect(ids.filter(id => id.includes(':'))).toEqual([])
    expect(ids).toEqual(expect.arrayContaining(['update-set use', 'schema field', 'flow debug run']))
    expect(result!.commands.find(entry => entry.id === 'update-set use')!.group).toBe('BUILD AND CONFIGURE')
    expect((await run([])).text.split('\n').filter(line => /^ {2}\S+:\S/.test(line))).toEqual([])
  })

  it('reads only config.commands: no command module is loaded', async () => {
    const loads = own().map(command => jest.spyOn(command, 'load').mockRejectedValue(new Error(`loaded ${command.id}`)))
    const started = performance.now()
    const {error, result} = await run(['--json'])
    const ms = performance.now() - started
    expect(error).toBeUndefined()
    expect(result!.count).toBeGreaterThan(100)
    expect(loads.filter(spy => spy.mock.calls.length > 0)).toHaveLength(0)
    // The catalogue itself is cheap; the 300 ms budget with a manifest is mostly oclif's start-up.
    expect(ms).toBeLessThan(300)
  })

  it('is listed in the root help task map, which still covers every command', () => {
    const ids = own().filter(command => !command.hidden).map(command => command.id.replaceAll(' ', ':'))
    expect(ids).toContain('commands')
    expect(unmapped(ids)).toEqual([])
    expect(stale(ids)).toEqual([])
  })

  it('builds the catalogue from cached entries alone, as a manifest supplies them', () => {
    const manifestLike = own().map(command => JSON.parse(JSON.stringify(command)))
    const catalogue = buildCatalogue(manifestLike, {bin: 'nex', own: config.name})
    expect(catalogue.entries.find(entry => entry.id === 'schema')!.keywords).toContain('columns')
  })
})
