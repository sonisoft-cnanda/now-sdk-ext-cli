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
import type { QueryDeleteOptions, QueryDeleteResult, QueryUpdateOptions, QueryUpdateResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const queryUpdate = jest.fn<(options: QueryUpdateOptions) => Promise<QueryUpdateResult>>()
const queryDelete = jest.fn<(options: QueryDeleteOptions) => Promise<QueryDeleteResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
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

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  queryUpdate.mockResolvedValue(updated)
  queryDelete.mockResolvedValue(deleted)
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
