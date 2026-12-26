/**
 * The exit code of nex update-set move. A result with failed above zero used to be printed with exit code 0, and
 * its errors as [object Object]. Run in process with core replaced: nothing here contacts an instance or reads a
 * credential. The result is core's shape (UpdateSetModels.d.ts): MoveRecordsResult, which has no success flag.
 *
 * stdout is what the command wrote through console.log, which is where oclif's this.log ends up and where this
 * command prints its JSON document itself.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { MoveRecordsOptions, MoveRecordsResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const moveRecordsToUpdateSet = jest.fn<(target: string, options?: MoveRecordsOptions) => Promise<MoveRecordsResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  isPolicyRefusal: () => false,
  UpdateSetManager: jest.fn().mockImplementation(() => ({ moveRecordsToUpdateSet })),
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
const { Move } = await import('../../../src/commands/update-set/move.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; exit?: number; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, exit: (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit, stdout: written.join('\n') }
}

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const TARGET = 'c'.repeat(32)
const SOURCE = 'd'.repeat(32)
const moved: MoveRecordsResult = {
  errors: [], failed: 0, moved: 2,
  records: [{ name: 'sys_script_include_1', status: 'moved', sys_id: A, type: 'Script Include' }, { name: 'sys_script_2', status: 'moved', sys_id: B, type: 'Business Rule' }],
}
const partly: MoveRecordsResult = {
  errors: [{ error: 'Move not applied: the record is not in the target update set (a cross-scope move is aborted by the platform)', sys_id: B }],
  failed: 1, moved: 1,
  records: [{ name: 'sys_script_include_1', status: 'moved', sys_id: A, type: 'Script Include' }, { name: 'sys_script_2', status: 'failed', sys_id: B, type: 'Business Rule' }],
}

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  moveRecordsToUpdateSet.mockResolvedValue(moved)
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex update-set move', () => {
  it('exits 0 when every capture moved', async () => {
    const { error, stdout } = await run(Move, ['--target', TARGET, '--source', SOURCE])
    expect(error).toBeUndefined()
    expect(moveRecordsToUpdateSet).toHaveBeenCalledWith(TARGET, { recordSysIds: undefined, sourceUpdateSet: SOURCE })
    expect(stdout).toContain('  Moved:   2')
  })

  it('exits 1 when a capture failed, and prints the reason; it used to exit 0 and print [object Object]', async () => {
    moveRecordsToUpdateSet.mockResolvedValue(partly)
    const { exit, stdout } = await run(Move, ['--target', TARGET, '--records', `${A}, ${B}`])
    expect(exit).toBe(1)
    expect(moveRecordsToUpdateSet).toHaveBeenCalledWith(TARGET, { recordSysIds: [A, B], sourceUpdateSet: undefined })
    expect(stdout).toContain('  Moved:   1')
    expect(stdout).toContain('  Failed:  1')
    expect(stdout).toContain(`  - ${B}: Move not applied: the record is not in the target update set`)
    expect(stdout).not.toContain('[object Object]')
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result', async () => {
    moveRecordsToUpdateSet.mockResolvedValue(partly)
    const { exit, stdout } = await run(Move, ['--target', TARGET, '--source', SOURCE, '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual(partly)
  })
})
