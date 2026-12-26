/**
 * nex bulk update and nex bulk delete: the exit code when a record failed, and --limit. A result with entries in
 * errors[] used to be printed with exit code 0, and a --limit above 10000 was lowered to 10000 by core without a
 * word. Run in process with core replaced: nothing here contacts an instance or reads a credential. The results
 * are core's shapes (QueryBatchModels.d.ts): QueryUpdateResult and QueryDeleteResult.
 *
 * stdout is what the commands wrote through console.log, which is where oclif's this.log ends up and where these
 * commands print their JSON document themselves.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { EffectiveColumn, EffectiveSchemaResult, QueryDeleteOptions, QueryDeleteResult, QueryUpdateOptions, QueryUpdateResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const queryUpdate = jest.fn<(options: QueryUpdateOptions) => Promise<QueryUpdateResult>>()
const queryDelete = jest.fn<(options: QueryDeleteOptions) => Promise<QueryDeleteResult>>()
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
  EffectiveSchema: jest.fn().mockImplementation(() => ({ read: schemaRead })),
  isPolicyRefusal: () => false,
  QueryBatchOperations: jest.fn().mockImplementation(() => ({ queryDelete, queryUpdate })),
}))
// The real base of every command; only the credential and the instance are left out.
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
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({ enableJsonFlag: ctor.enableJsonFlag, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<unknown> { return undefined }
  },
}))
const { BulkUpdate } = await import('../../../src/commands/bulk/update.js')
const { BulkDelete } = await import('../../../src/commands/bulk/delete.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; exit?: number; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, exit: (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit, stdout: written.join('\n') }
}

const A = 'a'.repeat(32)
const UPDATE = ['--table', 'incident', '--query', 'active=true^priority=5', '--data', '{"priority":"4"}']
const DELETE = ['--table', 'u_temp_import', '--query', 'sys_created_on<2024-01-01']
const updateDry: QueryUpdateResult = { dryRun: true, errors: [], executionTimeMs: 40, matchCount: 3, success: true, updatedCount: 0 }
const updated: QueryUpdateResult = { dryRun: false, errors: [], executionTimeMs: 300, matchCount: 3, success: true, updatedCount: 3 }
const updateFailed: QueryUpdateResult = {
  dryRun: false, errors: [{ error: 'Update failed with status: 403', sysId: A }], executionTimeMs: 280, matchCount: 3, success: false, updatedCount: 2,
}
const deleteDry: QueryDeleteResult = { deletedCount: 0, dryRun: true, errors: [], executionTimeMs: 40, matchCount: 3, success: true }
const deleted: QueryDeleteResult = { deletedCount: 3, dryRun: false, errors: [], executionTimeMs: 300, matchCount: 3, success: true }
const deleteFailed: QueryDeleteResult = {
  deletedCount: 2, dryRun: false, errors: [{ error: 'Delete failed with status: 403', sysId: A }], executionTimeMs: 280, matchCount: 3, success: false,
}

/** Core's EffectiveSchemaResult for a table with these columns. */
function schemaOf(table: string, names: string[]): EffectiveSchemaResult {
  const columns: EffectiveColumn[] = names.map(name => ({ active: true, definedOn: table, inherited: false, label: name, mandatory: false, name, readOnly: false, system: name.startsWith('sys_'), type: 'string' }))
  return {
    ancestors: [], columns,
    counts: { byTable: [{ count: columns.length, inherited: false, table }], mandatory: 0, reference: 0, system: 0, total: columns.length, withChoices: 0 },
    status: 'complete', table: { label: table, name: table, sysId: 'f'.repeat(32) }, warnings: [],
  }
}

const COLUMNS = ['active', 'priority', 'processed', 'state', 'sys_created_on', 'sys_id']

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  queryUpdate.mockResolvedValue(updated)
  queryDelete.mockResolvedValue(deleted)
  schemaRead.mockImplementation(async table => schemaOf(table, COLUMNS))
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex bulk update', () => {
  it('exits 0 for a dry run and for a run in which every record was updated', async () => {
    queryUpdate.mockResolvedValue(updateDry)
    expect((await run(BulkUpdate, UPDATE)).error).toBeUndefined()
    expect(queryUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ confirm: false, data: { priority: '4' }, limit: 200, query: 'active=true^priority=5', table: 'incident' }))
    queryUpdate.mockResolvedValue(updated)
    expect((await run(BulkUpdate, [...UPDATE, '--confirm'])).error).toBeUndefined()
  })

  it('exits 1 when a record failed, with the result still printed; it used to exit 0', async () => {
    queryUpdate.mockResolvedValue(updateFailed)
    const { exit, stdout } = await run(BulkUpdate, [...UPDATE, '--confirm'])
    expect(exit).toBe(1)
    expect(stdout).toContain('  Records updated:   2')
    expect(stdout).toContain(`    - ${A}: Update failed with status: 403`)
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result with the table', async () => {
    queryUpdate.mockResolvedValue(updateFailed)
    const { exit, stdout } = await run(BulkUpdate, [...UPDATE, '--confirm', '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual({ table: 'incident', ...updateFailed })
  })

  it('exits 1 when errors[] has an entry even if success says true', async () => {
    queryUpdate.mockResolvedValue({ ...updateFailed, success: true })
    expect((await run(BulkUpdate, [...UPDATE, '--confirm'])).exit).toBe(1)
  })

  it('passes a --limit of 10000 on, and refuses one above it as a usage error that states the maximum', async () => {
    await run(BulkUpdate, [...UPDATE, '--limit', '10000'])
    expect(queryUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 10_000 }))
    queryUpdate.mockClear()
    const { error, exit } = await run(BulkUpdate, [...UPDATE, '--limit', '10001', '--confirm'])
    expect(exit).toBe(2)
    expect(error?.message).toBe('--limit must be from 1 to 10000: 10001 was given.')
    expect(queryUpdate).not.toHaveBeenCalled()
  })

  it('refuses a --limit below 1', async () => {
    const { exit } = await run(BulkUpdate, [...UPDATE, '--limit', '0'])
    expect(exit).toBe(2)
    expect(queryUpdate).not.toHaveBeenCalled()
  })
})

describe('nex bulk delete', () => {
  it('exits 0 for a dry run and for a run in which every record was deleted', async () => {
    queryDelete.mockResolvedValue(deleteDry)
    expect((await run(BulkDelete, DELETE)).error).toBeUndefined()
    expect(queryDelete).toHaveBeenLastCalledWith(expect.objectContaining({ confirm: false, limit: 200, query: 'sys_created_on<2024-01-01', table: 'u_temp_import' }))
    queryDelete.mockResolvedValue(deleted)
    expect((await run(BulkDelete, [...DELETE, '--confirm'])).error).toBeUndefined()
  })

  it('exits 1 when a record failed, with the result still printed; it used to exit 0', async () => {
    queryDelete.mockResolvedValue(deleteFailed)
    const { exit, stdout } = await run(BulkDelete, [...DELETE, '--confirm'])
    expect(exit).toBe(1)
    expect(stdout).toContain('  Records deleted:   2')
    expect(stdout).toContain(`    - ${A}: Delete failed with status: 403`)
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result with the table', async () => {
    queryDelete.mockResolvedValue(deleteFailed)
    const { exit, stdout } = await run(BulkDelete, [...DELETE, '--confirm', '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual({ table: 'u_temp_import', ...deleteFailed })
  })

  it('exits 1 when errors[] has an entry even if success says true', async () => {
    queryDelete.mockResolvedValue({ ...deleteFailed, success: true })
    expect((await run(BulkDelete, [...DELETE, '--confirm'])).exit).toBe(1)
  })

  it('passes a --limit of 10000 on, and refuses one above it as a usage error that states the maximum', async () => {
    await run(BulkDelete, [...DELETE, '--limit', '10000'])
    expect(queryDelete).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 10_000 }))
    queryDelete.mockClear()
    const { error, exit } = await run(BulkDelete, [...DELETE, '--limit', '20000', '--confirm'])
    expect(exit).toBe(2)
    expect(error?.message).toBe('--limit must be from 1 to 10000: 20000 was given.')
    expect(queryDelete).not.toHaveBeenCalled()
  })

  it('refuses a --limit below 1', async () => {
    const { exit } = await run(BulkDelete, [...DELETE, '--limit', '-5'])
    expect(exit).toBe(2)
    expect(queryDelete).not.toHaveBeenCalled()
  })
})

describe('nex bulk: the fields are checked before any record is matched (NSE-6)', () => {
  it('update refuses an unknown field of --query with exit 1, and says why, before the dry run', async () => {
    const { error, exit } = await run(BulkUpdate, ['--table', 'incident', '--query', 'activ=true', '--data', '{"priority":"4"}'])
    expect(error?.message).toBe("unknown field 'activ' on incident (did you mean active?)")
    expect(exit).toBe(1)
    expect((error as Error & { suggestions?: string[] }).suggestions?.[0]).toBe('The instance ignores a condition on a field the table does not have, so bulk update would reach records the query was not meant to match.')
    expect(queryUpdate).not.toHaveBeenCalled()
  })

  it.each(['[{"state":"7"}]', '"state"', 'null', '{}', '{state:7}'])('update refuses --data %s as a usage error: it would be sent to every record that matches', async data => {
    const { error, exit } = await run(BulkUpdate, ['--table', 'incident', '--query', 'active=true', '--data', data, '--confirm'])
    expect(exit).toBe(2)
    expect(error?.message).toContain('--data')
    expect(schemaRead).not.toHaveBeenCalled()
    expect(queryUpdate).not.toHaveBeenCalled()
  })

  it('update checks the keys of --data as well', async () => {
    const { error, exit } = await run(BulkUpdate, ['--table', 'incident', '--query', 'active=true', '--data', '{"priorty":"4"}', '--confirm'])
    expect(error?.message).toBe("unknown field 'priorty' on incident (did you mean priority?)")
    expect(exit).toBe(1)
    expect(queryUpdate).not.toHaveBeenCalled()
  })

  it('delete refuses an unknown field, with one schema read', async () => {
    const { error, exit } = await run(BulkDelete, ['--table', 'incident', '--query', 'sys_created<2024-01-01', '--confirm'])
    expect(error?.message).toBe("unknown field 'sys_created' on incident (did you mean sys_created_on?)")
    expect(exit).toBe(1)
    expect(schemaRead).toHaveBeenCalledTimes(1)
    expect(queryDelete).not.toHaveBeenCalled()
  })

  it('stops when the columns cannot be read, or a condition cannot be read, and runs only with --no-validate', async () => {
    schemaRead.mockRejectedValue(new Error('Reading sys_dictionary failed (HTTP 403).'))
    const unread = await run(BulkDelete, [...DELETE, '--confirm'])
    expect(unread.exit).toBe(1)
    expect(unread.error?.message).toBe('The fields of --query were not all checked, so bulk delete was not started: the columns of u_temp_import could not be read (Reading sys_dictionary failed (HTTP 403)).')
    expect(queryDelete).not.toHaveBeenCalled()

    schemaRead.mockImplementation(async table => schemaOf(table, COLUMNS))
    const text = await run(BulkUpdate, ['--table', 'incident', '--query', '123TEXTQUERY321=x', '--data', '{"state":"6"}'])
    expect(text.exit).toBe(1)
    expect(text.error?.message).toContain("condition '123TEXTQUERY321=x': its field could not be read from it")
    expect(queryUpdate).not.toHaveBeenCalled()

    schemaRead.mockClear()
    expect((await run(BulkDelete, [...DELETE, '--confirm', '--no-validate'])).error).toBeUndefined()
    expect(schemaRead).not.toHaveBeenCalled()
    expect(queryDelete).toHaveBeenCalledTimes(1)
  })

  it('accepts what the table has and goes on as before', async () => {
    expect((await run(BulkUpdate, UPDATE)).error).toBeUndefined()
    expect(queryUpdate).toHaveBeenCalledTimes(1)
  })

  it('says in its help that the check stops a bulk change and how to skip it', () => {
    for (const command of [BulkUpdate, BulkDelete]) {
      expect(command.description).toContain('only --no-validate skips the check')
      expect(command.flags.validate.description).toContain('--no-validate')
    }
  })
})
