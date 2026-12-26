import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { ServiceNowInstance, TableProfileOptions, TableProfileResult } from '@sonisoft/now-sdk-ext-core'

import { incidentProfile } from '../../fixtures/table-profile.js'

const describeTable = jest.fn<(table: string, options: TableProfileOptions) => Promise<TableProfileResult>>()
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
  TableProfile: jest.fn().mockImplementation(() => ({ describe: describeTable })),
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    args: Record<string, unknown> = {}
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      const parsed = await this.parse({args: ctor.args, enableJsonFlag: true, flags: ctor.flags, strict: true})
      this.flags = parsed.flags
      this.args = parsed.args
    }

    async run(): Promise<void> {}
  },
}))
const { default: Table, TABLE_PARTS } = await import('../../../src/commands/table/index.js')

let printed: string[]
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
    expect((error as unknown as {suggestions: string[]}).suggestions[0]).toContain(' query sys_db_object --query "labelLIKE<text>"')
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(1)
  })

  it('lets any other failure through untouched', async () => {
    const boom = new Error('socket hang up')
    describeTable.mockRejectedValue(boom)
    const { error } = await captureOutput(async () => Table.run(['--table', 'incident']))
    expect(error).toBe(boom)
  })
})
