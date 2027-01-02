/**
 * Structured help: `--help --json` and `nex help <command> --json` print one JSON document, made from the data the
 * text page is made from, and valid against schemas/help.schema.json. Run in process against this checkout's real
 * command metadata (oclif's Config loaded from the repository reads src/commands).
 */
import {beforeAll, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {Config, ux} from '@oclif/core'

import NexHelp from '../../src/help/index.js'
import {renderRoot, rootModel} from '../../src/help/root.js'
import {TASK_MAP} from '../../src/help/task-map.js'
import {validate} from './schema-check.js'

let config: Config
let stdout: string[]

beforeAll(async () => {
  config = await Config.load(process.cwd())
}, 120_000)

beforeEach(() => {
  jest.restoreAllMocks()
  stdout = []
  jest.spyOn(ux, 'stdout').mockImplementation(((...args: unknown[]) => { stdout.push(args.flat().join(' ')) }) as never)
})

/** What one help request printed. */
async function help(argv: string[]): Promise<string> {
  stdout = []
  await new NexHelp(config, {maxWidth: 120}).showHelp(argv)
  return stdout.join('\n')
}

async function document(argv: string[]): Promise<Record<string, any>> {
  const text = await help(argv)
  // One document, and nothing else on stdout.
  expect(stdout).toHaveLength(1)
  const parsed = JSON.parse(text)
  expect(validate(parsed)).toEqual([])
  return parsed
}

describe('help --json', () => {
  it('root: the task map, the usage lines and the top-level commands', async () => {
    const root = await document(['--json'])
    expect(root.kind).toBe('root')
    expect(root.sections.map((section: {title: string}) => section.title)).toEqual(TASK_MAP.map(section => section.title))
    expect(root.usage).toContainEqual({command: `${config.bin} commands`, text: expect.stringContaining('every command')})
    expect(root.catalogue).toBe(`${config.bin} commands --json`)
    expect(root.more).toEqual([])
    const start = root.sections[0].rows.map((row: {label: string}) => row.label)
    expect(start).toContain('commands')
    // Rows name real commands, as typed.
    const flow = root.sections.flatMap((section: {rows: Array<{commands: string[]}>}) => section.rows).flatMap((row: {commands: string[]}) => row.commands)
    expect(flow).toEqual(expect.arrayContaining(['flow debug run', 'aggregate count', 'update-set use']))
    expect(root.subcommands).toContainEqual(expect.objectContaining({id: 'schema', kind: 'command'}))
    expect(root.subcommands).toContainEqual(expect.objectContaining({id: 'flow', kind: 'topic'}))
  })

  it('a topic: its summary and the commands under it', async () => {
    const topic = await document(['aggregate', '--json'])
    expect(topic).toMatchObject({id: 'aggregate', kind: 'topic'})
    expect(topic.subcommands.map((child: {id: string}) => child.id)).toEqual(['aggregate count', 'aggregate group', 'aggregate query'])
    expect(topic.subcommands[0].effect).toBe('read')
  })

  it('a command: guide, usage, flags, arguments, examples and subcommands', async () => {
    const schema = await document(['schema', '--json'])
    expect(schema).toMatchObject({effect: 'read', id: 'schema', kind: 'command'})
    expect(schema.guide.effectLine).toBe('Read-only: does not change the instance.')
    expect(schema.guide.keywords).toContain('columns')
    expect(schema.arguments).toEqual([expect.objectContaining({name: 'table', required: true})])
    expect(schema.flags.find((flag: {name: string}) => flag.name === 'auth')).toMatchObject({char: 'a', shared: true})
    expect(schema.flags.find((flag: {name: string}) => flag.name === 'own')).toMatchObject({shared: false, type: 'boolean'})
    expect(schema.examples[0].command).toMatch(new RegExp(`^${config.bin} schema `))
    expect(schema.subcommands.map((child: {id: string}) => child.id)).toEqual(['schema field', 'schema validate-catalog'])
    expect(schema.usage[0]).toMatch(new RegExp(`^${config.bin} schema TABLE `))
    // The description as written, not wrapped at the page width.
    expect(schema.description).toContain('Lists every column a record of the table has: the ones the table defines and the ones it inherits')
  })

  it('distinguishes a create decision, a real flow test and an authorized insert', async () => {
    const check = await document(['access', 'check', '--json'])
    expect(check.effect).toBe('execute')
    expect(check.description).toContain('does not insert a record')
    expect(check.examples).toContainEqual(expect.objectContaining({command: expect.stringContaining('abel.tuter incident --operation create')}))
    const flow = await document(['flow', 'test-record', '--json'])
    expect(flow.effect).toBe('execute')
    expect(flow.description).toContain('runs the flow for real')
    expect(flow.description).toContain('existing record; it does not insert the trigger record')
    const batch = await document(['batch', 'create', '--json'])
    expect(batch.effect).toBe('write')
    expect(batch.description).toContain('writes as the authenticated account')
    expect(batch.description).toContain('explicit authorization')
  })

  it.each([
    {id: 'record history', flags: ['table', 'sys-id', 'field', 'since'], limit: 'No rows does not prove that nothing changed'},
    {id: 'flow why', flags: ['flow', 'record'], limit: 'evidence about now, not about the time of the event'},
    {id: 'search', flags: ['term', 'scope', 'search-group', 'table'], limit: '--table needs --search-group'},
    {id: 'behavior', flags: ['table', 'category', 'when', 'include-inherited'], limit: 'not a prediction of execution'},
  ])('$id help identifies inputs and limits of the evidence', async ({id, flags, limit}) => {
    const args = id.split(' ')
    const page = await document([...args, '--json'])
    expect(page).toMatchObject({effect: 'read', id})
    expect(page.flags.map((flag: {name: string}) => flag.name)).toEqual(expect.arrayContaining(flags))
    expect(page.description).toContain(limit)
    expect((await help(args)).replaceAll(/\s+/g, ' ')).toContain(limit)
  })

  it('a nested and a deprecated command', async () => {
    const nested = await document(['flow', 'debug', 'run', '--json'])
    expect(nested.id).toBe('flow debug run')
    const deprecated = await document(['query', 'columns', '--json'])
    expect(deprecated).toMatchObject({deprecated: {to: 'schema --search'}, hidden: true, id: 'query columns'})
  })

  it('-j is --json, and help flags --json is a document too', async () => {
    expect(await document(['schema', '-j'])).toEqual(await document(['schema', '--json']))
    const flags = await document(['flags', '--json'])
    expect(flags.kind).toBe('flags')
    expect(flags.exitCodes.map((code: {code: number}) => code.code)).toEqual([0, 1, 2, 3, 4])
    expect(flags.groups.flatMap((group: {flags: Array<{name: string}>}) => group.flags.map(flag => flag.name))).toEqual(expect.arrayContaining(['auth', 'read-only', 'json']))
  })

  it('nex help <command> --json goes through the help command to the same document', async () => {
    const direct = await document(['schema', '--json'])
    stdout = []
    await config.runCommand('help', ['schema', '--json'])
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0])).toEqual(direct)
  })

  it('the document and the text page carry the same data', async () => {
    const json = await document(['schema', '--json'])
    const text = await help(['schema'])
    expect(text.split('\n')[0]).toBe(json.summary)
    expect(text).toContain(json.guide.effectLine)
    for (const task of json.guide.useFor) expect(text).toContain(`- ${task}`)
    for (const entry of json.guide.useInstead) expect(text).toContain(`${config.bin} ${entry.command}`)
    for (const example of json.examples) expect(text).toContain(example.command)
    expect(text.replaceAll(/\s+/g, ' ')).toContain(json.usage[0])
    expect(text).toContain(json.guide.output)
  })

  it('text help is unchanged by --json support: no JSON without the flag', async () => {
    for (const argv of [[], ['schema'], ['aggregate'], ['flags']]) {
      const text = await help(argv)
      expect(() => JSON.parse(text)).toThrow()
    }
  })

  it('a JSON flag after -- is not a request for JSON', async () => {
    const text = await help(['schema', '--', '--json'])
    expect(() => JSON.parse(text)).toThrow()
  })
})

describe('root help text', () => {
  it('fits what an agent harness keeps, with every command of this checkout in the map', () => {
    // The same limits as help-contract.unit.test.ts sets for the built binary, held here without a build.
    // oclif's help rewrites ids to the spaced form in place, and pages were rendered above.
    const all = config.commands.map(command => ({hidden: command.hidden, id: command.id.replaceAll(' ', ':'), own: command.pluginName === config.name, summary: command.summary}))
    const text = renderRoot({bin: 'nex', extra: all.filter(command => !command.own), own: all.filter(command => command.own), version: config.version, width: 120})
    expect(text).not.toContain('MORE COMMANDS')
    expect(text.split('\n').length).toBeLessThanOrEqual(105)
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(8 * 1024)
    expect(text.split('\n').filter(line => line.length > 120)).toEqual([])
  })

  it('names nex commands in USAGE and in START HERE, from the same model as the document', () => {
    const options = {bin: 'nex', extra: [], own: [{id: 'commands', summary: 'List'}], version: '1.0.0'}
    const text = renderRoot({...options, width: 120})
    expect(text).toContain('  $ nex commands            every command on one line; --search finds one')
    expect(text).toMatch(/START HERE\n(.*\n)*? {2}commands {2,}Every command on one line/)
    const model = rootModel(options)
    for (const line of model.usage) expect(text).toContain(`$ ${line.command}`)
  })
})
