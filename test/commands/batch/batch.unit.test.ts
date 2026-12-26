/**
 * The exit code of nex batch create and nex batch update. A result with entries in errors[] used to be printed
 * with exit code 0. Run in process with core replaced: nothing here contacts an instance or reads a credential.
 * The results are core's shapes (BatchModels.d.ts): BatchCreateResult and BatchUpdateResult.
 *
 * stdout is what the commands wrote through console.log, which is where oclif's this.log ends up and where these
 * commands print their JSON document themselves.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { BatchCreateOptions, BatchCreateResult, BatchUpdateOptions, BatchUpdateResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

const batchCreate = jest.fn<(options: BatchCreateOptions) => Promise<BatchCreateResult>>()
const batchUpdate = jest.fn<(options: BatchUpdateOptions) => Promise<BatchUpdateResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  BatchOperations: jest.fn().mockImplementation(() => ({ batchCreate, batchUpdate })),
  isPolicyRefusal: () => false,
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
const { Create } = await import('../../../src/commands/batch/create.js')
const { Update } = await import('../../../src/commands/batch/update.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; exit?: number; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, exit: (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit, stdout: written.join('\n') }
}

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const operations = [{ data: { short_description: 'Parent' }, saveAs: 'parent', table: 'incident' }, { data: { parent: '${parent}' }, table: 'incident_task' }]
const updates = [{ data: { priority: '2' }, sysId: A, table: 'incident' }, { data: { priority: '3' }, sysId: B, table: 'incident' }]
const created: BatchCreateResult = { createdCount: 2, errors: [], executionTimeMs: 120, success: true, sysIds: { parent: A } }
const createFailed: BatchCreateResult = {
  createdCount: 1, errors: [{ error: "Failed to create record in 'incident_task'. Status: 403", operationIndex: 1, table: 'incident_task' }],
  executionTimeMs: 90, success: false, sysIds: { parent: A },
}
const updated: BatchUpdateResult = { errors: [], executionTimeMs: 80, success: true, updatedCount: 2 }
const updateFailed: BatchUpdateResult = {
  errors: [{ error: 'Update failed with status: 404', sysId: B, table: 'incident', updateIndex: 1 }], executionTimeMs: 70, success: false, updatedCount: 1,
}
let work: string
let createFile: string
let updateFile: string

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'nex-batch-unit-'))
  createFile = path.join(work, 'records.json')
  updateFile = path.join(work, 'updates.json')
  fs.writeFileSync(createFile, JSON.stringify(operations))
  fs.writeFileSync(updateFile, JSON.stringify({ updates }))
  batchCreate.mockResolvedValue(created)
  batchUpdate.mockResolvedValue(updated)
})

afterEach(() => {
  jest.restoreAllMocks()
  fs.rmSync(work, { force: true, recursive: true })
  process.exitCode = undefined
})

describe('nex batch create', () => {
  it('exits 0 when every operation was created', async () => {
    const { error } = await run(Create, ['--file', createFile])
    expect(error).toBeUndefined()
    expect(batchCreate).toHaveBeenCalledWith(expect.objectContaining({ operations, transaction: true }))
  })

  it('exits 1 when an operation failed, with the result still printed; it used to exit 0', async () => {
    batchCreate.mockResolvedValue(createFailed)
    const { exit, stdout } = await run(Create, ['--file', createFile])
    expect(exit).toBe(1)
    expect(stdout).toContain('  Created:         1')
    expect(stdout).toContain('  Errors (1):')
    expect(stdout).toContain("Failed to create record in 'incident_task'. Status: 403")
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result', async () => {
    batchCreate.mockResolvedValue(createFailed)
    const { exit, stdout } = await run(Create, ['--file', createFile, '--no-transaction', '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual(createFailed)
  })

  it('exits 1 when errors[] has an entry even if success says true', async () => {
    batchCreate.mockResolvedValue({ ...createFailed, success: true })
    expect((await run(Create, ['--file', createFile])).exit).toBe(1)
  })
})

describe('nex batch update', () => {
  it('exits 0 when every update was applied', async () => {
    const { error } = await run(Update, ['--file', updateFile])
    expect(error).toBeUndefined()
    expect(batchUpdate).toHaveBeenCalledWith(expect.objectContaining({ stopOnError: false, updates }))
  })

  it('exits 1 when an update failed, with the result still printed; it used to exit 0', async () => {
    batchUpdate.mockResolvedValue(updateFailed)
    const { exit, stdout } = await run(Update, ['--file', updateFile])
    expect(exit).toBe(1)
    expect(stdout).toContain('  Updated:         1')
    expect(stdout).toContain('Update failed with status: 404')
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result', async () => {
    batchUpdate.mockResolvedValue(updateFailed)
    const { exit, stdout } = await run(Update, ['--file', updateFile, '--stop-on-error', '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual(updateFailed)
  })

  it('exits 1 when errors[] has an entry even if success says true', async () => {
    batchUpdate.mockResolvedValue({ ...updateFailed, success: true })
    expect((await run(Update, ['--file', updateFile])).exit).toBe(1)
  })
})
