/**
 * nex aggregate count | group | query: the fields of --query and of the field flags are checked against the
 * columns of the table before the Stats API is asked (NSE-6), and an answer without a count or statistics is a
 * failure (NSE-32). Run in process with core replaced: nothing contacts an instance or reads a credential. The
 * results are core's shapes (AggregateModels.d.ts) and the schemas its EffectiveSchemaResult.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { AggregateQueryOptions, AggregateResult, CountQueryOptions, EffectiveColumn, EffectiveSchemaResult, GroupedAggregateResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const count = jest.fn<(options: CountQueryOptions) => Promise<number>>()
const aggregate = jest.fn<(options: AggregateQueryOptions) => Promise<AggregateResult>>()
const groupBy = jest.fn<(options: AggregateQueryOptions) => Promise<GroupedAggregateResult>>()
const schemaRead = jest.fn<(table: string) => Promise<EffectiveSchemaResult>>()

// Core's own field parser and check run for real; only the schema they read is the test's.
const realCore = await import('@sonisoft/now-sdk-ext-core')
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  checkFields: realCore.checkFields,
  conditions: realCore.conditions,
  fieldList: realCore.fieldList,
  nearestColumn: realCore.nearestColumn,
  queryFieldReader: () => (table: string) => schemaRead(table, {includeInactive: true, inlineChoices: 0}),
  queryFields: realCore.queryFields,
  AggregateQuery: jest.fn().mockImplementation(() => ({ aggregate, count, groupBy })),
  EffectiveSchema: jest.fn().mockImplementation(() => ({ read: schemaRead })),
  isPolicyRefusal: () => false,
}))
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
      await this.positionalsToFlags()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({ args: ctor.args, enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<unknown> { return undefined }
  },
}))
const { AggregateCount } = await import('../../../src/commands/aggregate/count.js')
const { AggregateGroup } = await import('../../../src/commands/aggregate/group.js')
const { AggregateQueryCmd } = await import('../../../src/commands/aggregate/query.js')

function schemaOf(table: string, names: string[]): EffectiveSchemaResult {
  const columns: EffectiveColumn[] = names.map(name => ({ active: true, definedOn: table, inherited: false, label: name, mandatory: false, name, readOnly: false, system: name.startsWith('sys_'), type: 'string' }))
  return {
    ancestors: [], columns,
    counts: { byTable: [{ count: columns.length, inherited: false, table }], mandatory: 0, reference: 0, system: 0, total: columns.length, withChoices: 0 },
    status: 'complete', table: { label: table, name: table, sysId: 'f'.repeat(32) }, warnings: [],
  }
}

type Failure = Error & { code?: string; oclif?: { exit?: number } }
type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]
let stderr: string

async function run(command: Runnable, argv: string[]): Promise<{ error?: Failure; exit?: number; stdout: string }> {
  written = []
  const captured = await captureOutput(async () => command.run(argv))
  const { error } = captured
  stderr += captured.stderr
  return { error: error as Failure | undefined, exit: (error as Failure | undefined)?.oclif?.exit, stdout: written.join('\n') }
}

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  stderr = ''
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  jest.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => { stderr += String(chunk); return true })
  schemaRead.mockImplementation(async table => schemaOf(table, ['active', 'assignment_group', 'priority', 'reassignment_count', 'state', 'sys_id']))
  count.mockResolvedValue(12)
  aggregate.mockResolvedValue({ stats: { avg: { reassignment_count: '1.5' }, count: '12' } })
  groupBy.mockResolvedValue({ groups: [{ groupby_fields: [{ field: 'priority', value: '1' }], stats: { count: '3' } }] })
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex aggregate: unknown fields', () => {
  it('count refuses an unknown field of --query with exit 1, before the count', async () => {
    const { error, exit } = await run(AggregateCount, ['incident', '--query', 'activ=true'])
    expect(error?.message).toBe("unknown field 'activ' on incident (did you mean active?)")
    expect(exit).toBe(1)
    expect(count).not.toHaveBeenCalled()
  })

  it('count reads no schema without --query', async () => {
    const { error, stdout } = await run(AggregateCount, ['incident'])
    expect(error).toBeUndefined()
    expect(schemaRead).not.toHaveBeenCalled()
    expect(stdout).toContain('12')
  })

  it('group checks --group-by and the statistic fields, with one schema read', async () => {
    const bad = await run(AggregateGroup, ['incident', '--group-by', 'priority', '--group-by', 'asignment_group', '--count'])
    expect(bad.error?.message).toBe("unknown field 'asignment_group' on incident (did you mean assignment_group?)")
    expect(groupBy).not.toHaveBeenCalled()
    const sum = await run(AggregateGroup, ['incident', '--group-by', 'priority', '--sum', 'reassignment_count,nope_count'])
    expect(sum.error?.message).toMatch(/^unknown field 'nope_count' on incident/)

    schemaRead.mockClear()
    const good = await run(AggregateGroup, ['incident', '--query', 'active=true', '--group-by', 'priority', '--avg', 'reassignment_count', '--count'])
    expect(good.error).toBeUndefined()
    expect(schemaRead).toHaveBeenCalledTimes(1)
    expect(groupBy).toHaveBeenCalledTimes(1)
  })

  it('query checks --avg, --min, --max and --sum', async () => {
    const { error, exit } = await run(AggregateQueryCmd, ['incident', '--avg', 'reasignment_count'])
    expect(error?.message).toBe("unknown field 'reasignment_count' on incident (did you mean reassignment_count?)")
    expect(exit).toBe(1)
    expect(aggregate).not.toHaveBeenCalled()
  })

  it('--no-validate skips the check', async () => {
    const { error } = await run(AggregateCount, ['incident', '--query', 'activ=true', '--no-validate'])
    expect(error).toBeUndefined()
    expect(schemaRead).not.toHaveBeenCalled()
    expect(count).toHaveBeenCalledWith({ query: 'activ=true', table: 'incident' })
  })

  it('counts anyway when the columns cannot be read, and says so on stderr', async () => {
    schemaRead.mockRejectedValue(new Error('Reading sys_dictionary failed (HTTP 403).'))
    const { error } = await run(AggregateCount, ['incident', '--query', 'active=true', '--json'])
    expect(error).toBeUndefined()
    expect(stderr).toContain('Fields not checked: the columns of incident could not be read')
    expect(JSON.parse(written.join('\n')).count).toBe(12)
  })
})

describe('nex aggregate: an answer without a count or statistics', () => {
  it('count exits 1 when core could not read a number', async () => {
    count.mockResolvedValue(Number.NaN)
    const { error, exit } = await run(AggregateCount, ['incident'])
    expect(error?.message).toBe('Counting incident returned no count: the Stats API answered without a whole number in stats.count.')
    expect(exit).toBe(1)
  })

  it('query exits 1 when the statistics are missing', async () => {
    aggregate.mockResolvedValue({} as AggregateResult)
    const { error, exit } = await run(AggregateQueryCmd, ['incident', '--count'])
    expect(error?.message).toBe('The aggregate of incident returned no statistics: stats is missing.')
    expect(exit).toBe(1)
  })

  it('query fails when the statistics asked for are not there', async () => {
    aggregate.mockResolvedValue({ stats: {} } as AggregateResult)
    const { error, exit } = await run(AggregateQueryCmd, ['incident', '--count'])
    expect(exit).toBe(1)
    expect(error?.message ?? '').toContain('came back without the count that was asked for')
  })
})
