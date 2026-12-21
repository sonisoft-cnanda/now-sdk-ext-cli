import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { ServiceNowInstance, SyncAllResult, SyncResult, SyncScriptOptions } from '@sonisoft/now-sdk-ext-core'

const pushScript = jest.fn<(options: SyncScriptOptions) => Promise<SyncResult>>()
const pullScript = jest.fn<(options: SyncScriptOptions) => Promise<SyncResult>>()
const syncAllScripts = jest.fn<(options: {directory: string}) => Promise<SyncAllResult>>()
const ScriptSync = Object.assign(jest.fn().mockImplementation(() => ({ pullScript, pushScript, syncAllScripts })), {
  generateFileName: (name: string, type: string) => `${name}.${type}.js`,
})
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  isPolicyRefusal: () => false,
  SCRIPT_TYPES: {},
  ScriptSync,
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    _logger = { error: jest.fn() }
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({enableJsonFlag: true, flags: ctor.flags, strict: true})).flags
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { Push } = await import('../../../src/commands/script-sync/push.js')
const { Pull } = await import('../../../src/commands/script-sync/pull.js')
const { Sync } = await import('../../../src/commands/script-sync/sync.js')

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const done: SyncResult = { direction: 'push', filePath: 'rule.js', message: 'Successfully pushed', scriptName: 'Set priority', scriptType: 'sys_script', success: true, sysId: A, timestamp: 't' }
const ambiguous: SyncResult = {
  ...done, error: 'Ambiguous name', matches: [{ scope: 'global', sysId: A, table: 'incident' }, { active: false, sysId: B, table: 'change_request' }],
  message: `2 records in sys_script are named 'Set priority'. Nothing was read or written.`, success: false, sysId: undefined,
}
const PUSH = ['--name', 'Set priority', '--type', 'sys_script', '--file', 'rule.js']
const PULL = ['--name', 'Set priority', '--type', 'sys_script']
let printed: string[]
const exitOf = (error: Error | undefined): number | undefined => (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit

beforeEach(() => {
  jest.clearAllMocks()
  printed = []
  for (const command of [Push, Pull, Sync]) jest.spyOn(command.prototype, 'log').mockImplementation((line?: string) => { printed.push(line ?? '') })
  pushScript.mockResolvedValue(done)
  pullScript.mockResolvedValue({ ...done, direction: 'pull' })
  syncAllScripts.mockResolvedValue({ directory: '.', failed: 0, scripts: [], scriptTypes: [], synced: 2, timestamp: 't', totalFiles: 2 })
})

describe('nex script-sync push', () => {
  it('exits 0 when the record was updated', async () => {
    const { error } = await captureOutput(async () => Push.run(PUSH))
    expect(error).toBeUndefined()
    expect(pushScript).toHaveBeenCalledWith({ filePath: 'rule.js', scriptName: 'Set priority', scriptType: 'sys_script' })
  })

  it('exits 1 and lists the candidates when the name matches more than one record', async () => {
    pushScript.mockResolvedValue(ambiguous)
    const { error } = await captureOutput(async () => Push.run(PUSH))
    expect(exitOf(error)).toBe(1)
    const output = printed.join('\n')
    expect(output).toContain('Nothing was read or written')
    expect(output).toContain(`${A}   on incident · scope global`)
    expect(output).toContain(`${B}   on change_request · inactive`)
    expect(output).toContain('Run again with --sys-id <one of these>.')
  })

  it('passes --sys-id to core, which then finds the record by it', async () => {
    await captureOutput(async () => Push.run([...PUSH, '--sys-id', B]))
    expect(pushScript).toHaveBeenCalledWith(expect.objectContaining({ sysId: B }))
  })

  it('exits 1 when the script is not found or the update is rejected', async () => {
    pushScript.mockResolvedValue({ ...done, error: 'Script not found', message: `Script 'Set priority' not found in sys_script`, success: false })
    expect(exitOf((await captureOutput(async () => Push.run(PUSH))).error)).toBe(1)
  })
})

describe('nex script-sync pull', () => {
  it('exits 0 when the file was written, and 1 when it was not', async () => {
    expect((await captureOutput(async () => Pull.run(PULL))).error).toBeUndefined()
    pullScript.mockResolvedValue({ ...ambiguous, direction: 'pull' })
    expect(exitOf((await captureOutput(async () => Pull.run(PULL))).error)).toBe(1)
  })

  it('passes --sys-id to core', async () => {
    await captureOutput(async () => Pull.run([...PULL, '--sys-id', A]))
    expect(pullScript).toHaveBeenCalledWith(expect.objectContaining({ sysId: A }))
  })
})

describe('nex script-sync sync', () => {
  it('exits 0 when every file was pushed, and 1 when one was not', async () => {
    expect((await captureOutput(async () => Sync.run(['--directory', '.']))).error).toBeUndefined()
    syncAllScripts.mockResolvedValue({ directory: '.', failed: 1, scripts: [], scriptTypes: [], synced: 1, timestamp: 't', totalFiles: 2 })
    expect(exitOf((await captureOutput(async () => Sync.run(['--directory', '.']))).error)).toBe(1)
  })

  it('refuses a directory that is not there as a usage error, before the instance is asked', async () => {
    const { error } = await captureOutput(async () => Sync.run(['--directory', './no-such-directory-for-this-test']))
    expect(error?.message).toContain('is not a directory')
    expect(exitOf(error)).toBe(2)
    expect(syncAllScripts).not.toHaveBeenCalled()
  })
})
