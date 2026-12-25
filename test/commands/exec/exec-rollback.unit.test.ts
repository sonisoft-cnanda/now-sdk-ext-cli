import {captureOutput} from '@oclif/test'
import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {
  BackgroundScriptExecutor, FixScriptRunner, RollbackOutcomeUnknownError, ScriptRollbackManager, ScriptStoppedError, ServiceNowInstance,
} from '@sonisoft/now-sdk-ext-core'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import ExecFixScript from '../../../src/commands/exec/fix-script.js'
import {Exec} from '../../../src/commands/exec/index.js'
import ExecRollback from '../../../src/commands/exec/rollback.js'
import {AuthenticatedCommand} from '../../../src/common/authenticated-command.js'

const RUN = 'a'.repeat(32), CONTEXT = 'b'.repeat(32), FIX = 'c'.repeat(32)
let dir: string, file: string
let execute: jest.SpiedFunction<BackgroundScriptExecutor['executeScript']>

/** Real oclif flag parsing and --json output; only login, logging and policy set-up are replaced. */
async function cli(Class: {run(argv: string[], opts: string): Promise<unknown>}, argv: string[]) {
  jest.spyOn(AuthenticatedCommand.prototype as never, 'init' as never).mockImplementation((async function (this: {
    _logger: unknown; args: unknown; ctor: typeof AuthenticatedCommand; flags: unknown; instance: ServiceNowInstance; parse(options: object): Promise<{args: unknown; flags: unknown}>
  }) {
    const {args, flags} = await this.parse({args: this.ctor.args, baseFlags: AuthenticatedCommand.baseFlags, enableJsonFlag: this.ctor.enableJsonFlag, flags: this.ctor.flags, strict: this.ctor.strict})
    Object.assign(this, {_logger: {debug() {}, error() {}, info() {}, warn() {}}, args, flags, instance: new ServiceNowInstance({alias: 'unit-test'})});
    (this as unknown as {checkInput(): void}).checkInput()
  }) as never)
  for (const [method, stream] of [['log', process.stdout], ['error', process.stderr], ['warn', process.stderr]] as const) {
    jest.spyOn(console, method).mockImplementation((...parts: unknown[]) => { stream.write(parts.map(String).join(' ') + '\n') })
  }

  return captureOutput(async () => Class.run(argv, process.cwd()), {stripAnsi: true})
}

const result = (extra: object = {}) => ({cancelledByPlatform: false, executionHistoryId: RUN, output: ['one', 'two'], platformError: null, rollbackRequested: false, ...extra}) as never
const plan = {executedBy: 'admin', executionId: RUN, operations: [{count: 2, operation: 'update', table: 'incident'}], rollbackContext: {number: 'BAK1', state: 'recorded', sysId: CONTEXT},
  script: 'x', started: '2026-12-24 10:00:00', total: 2}
const fix = {name: 'Backfill', recordForRollback: true, scope: 'global', script: 'gs.print(1);', sysId: FIX, unloadable: false, updatedOn: '2026-12-01 00:00:00'}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nex-exec-'))
  file = join(dir, 's.js')
  writeFileSync(file, 'gs.print(1);')
  process.exitCode = undefined
  execute = jest.spyOn(BackgroundScriptExecutor.prototype, 'executeScript').mockResolvedValue(result())
})
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
  rmSync(dir, {force: true, recursive: true})
})

describe('nex exec', () => {
  it('without the new flags asks core for nothing new but the interrupt signal', async () => {
    const {stderr, stdout} = await cli(Exec, ['global', file])
    expect(execute).toHaveBeenCalledWith('gs.print(1);', 'global', expect.anything(), {signal: expect.any(AbortSignal)})
    expect(stdout.trimEnd().split('\n').slice(-2)).toEqual(['one', 'two'])
    expect(stdout).not.toContain(RUN)
    expect(stderr).toContain(`Execution: ${RUN}`)
    expect(stderr).not.toContain('Undo:')
    expect(process.exitCode).toBeUndefined()
  })

  it('maps every flag, and prints how to undo a recorded run with the same connection', async () => {
    execute.mockResolvedValue(result({rollbackRequested: true}))
    const {stderr} = await cli(Exec, ['global', file, '--rollback', '--quota-managed', '--sandbox', '--scriptlet', '--timeout', '5', '--auth', 'dev', '--cred-store'])
    expect(execute.mock.calls[0][3]).toMatchObject({quotaManagedTransaction: true, recordForRollback: true, sandbox: true, scriptlet: true, timeoutMs: 5000})
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN} --auth dev --cred-store`)
  })

  it.each(['0', '14401', '1.5', 'x'])('--timeout %s fails before any request', async value => {
    const {error} = await cli(Exec, ['global', file, '--timeout', value])
    expect(error).toBeDefined()
    expect(execute).not.toHaveBeenCalled()
  })

  it.each([[{platformError: 'Script execution error: boom'}, /script failed/], [{cancelledByPlatform: true}, /ended the script/]])('exits 1 after printing the output for %j', async (extra, message) => {
    execute.mockResolvedValue(result(extra))
    const {stderr, stdout} = await cli(Exec, ['global', file])
    expect(stdout).toContain('two')
    expect(stderr).toMatch(message)
    expect(process.exitCode).toBe(1)
  })

  it.each([
    ['cancelled', /did not finish in 5 s\. The instance cancelled it/, false],
    ['not_confirmed', /may still be running/, true], ['failed', /cancel request failed \(502\)/, true],
  ] as const)('a stop that is %s says so', async (status, message, running) => {
    execute.mockRejectedValue(new ScriptStoppedError({cancel: {message: '502', status}, reason: 'timeout', timeoutMs: 5000}))
    const {error} = await cli(Exec, ['global', file, '--timeout', '5'])
    expect(error?.message).toMatch(message)
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(1)
    expect(JSON.stringify((error as unknown as {suggestions?: string[]}).suggestions ?? []).includes('nex transaction list')).toBe(running)
  })

  it.each([[{}, undefined], [{platformError: 'Script execution error: x'}, 1]])('a script that completed before the cancel is reported as a run, %j', async (extra, exitCode) => {
    execute.mockRejectedValue(new ScriptStoppedError({cancel: {message: 'ok', status: 'finished'}, reason: 'timeout', result: result({rollbackRequested: true, ...extra}), timeoutMs: 5000}))
    const {error, stderr, stdout} = await cli(Exec, ['global', file, '--timeout', '5'])
    expect(error).toBeUndefined()
    expect(stdout).toContain('two')
    expect(stderr).toContain('had already completed. Do not run it again.')
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN}`)
    expect(process.exitCode).toBe(exitCode)
  })

  it('with --json stdout is only the script output, and stderr still has the execution id', async () => {
    execute.mockResolvedValue(result({rollbackRequested: true}))
    const {stderr, stdout} = await cli(Exec, ['global', file, '--rollback', '--json'])
    expect(stdout.trim()).toBe('one\ntwo')
    expect(stderr).toContain(`Execution: ${RUN}`)
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN}`)
  })

  it.each(['rollback', 'fix-script'])('a flag before the subcommand, which oclif reads as the scope "%s", is explained and sends nothing', async name => {
    const {error} = await cli(Exec, ['--auth', 'dev', name, 'x'])
    expect(error?.message).toContain(`nex exec ${name} x --auth`)
    expect((error as unknown as {oclif: {exit: number}}).oclif.exit).toBe(2)
    expect(execute).not.toHaveBeenCalled()
  })

  it('Ctrl-C aborts the signal core was given, and nex keeps running to hear the outcome', async () => {
    execute.mockImplementation((_script, _scope, _instance, options) => new Promise((_resolve, reject) => {
      options!.signal!.addEventListener('abort', () => reject(new ScriptStoppedError({cancel: {message: 'ok', status: 'cancelled'}, reason: 'interrupt'})))
      setTimeout(() => process.emit('SIGINT', 'SIGINT'), 20)
    }))
    const before = process.listenerCount('SIGINT')
    const {error, stderr} = await cli(Exec, ['global', file])
    expect(stderr).toContain('cancelling the script on the instance')
    expect(error?.message).toContain('Interrupted. The instance cancelled it')
    expect(process.listenerCount('SIGINT')).toBe(before)
  })
})

describe('nex exec rollback', () => {
  let preview: jest.SpiedFunction<ScriptRollbackManager['previewRollback']>, run: jest.SpiedFunction<ScriptRollbackManager['runRollback']>
  beforeEach(() => {
    preview = jest.spyOn(ScriptRollbackManager.prototype, 'previewRollback').mockResolvedValue(plan)
    run = jest.spyOn(ScriptRollbackManager.prototype, 'runRollback').mockResolvedValue({...plan, progressId: FIX, rolledBack: true})
  })

  it('previews without --yes, as text and as one JSON document', async () => {
    const {stdout} = await cli(ExecRollback, [RUN])
    expect(stdout).toContain('incident: 2 update')
    expect(stdout).toContain('nothing was changed')
    expect(JSON.parse((await cli(ExecRollback, [RUN, '--json'])).stdout)).toEqual(plan)
    expect(run).not.toHaveBeenCalled()
  })

  it('--yes previews, then rolls back that plan', async () => {
    const {stdout} = await cli(ExecRollback, [RUN, '--yes', '--timeout', '30'])
    expect(preview).toHaveBeenCalledWith(RUN)
    expect(run).toHaveBeenCalledWith(plan, {timeoutMs: 30_000})
    expect(stdout).toContain('Rolled back 2 recorded operation(s)')
  })

  it('--timeout beyond what core follows fails when parsed', async () => {
    expect((await cli(ExecRollback, [RUN, '--yes', '--timeout', '3601'])).error).toBeDefined()
    expect(preview).not.toHaveBeenCalled()
  })

  it('refuses a malformed id before any request, and reports an unknown outcome as an error', async () => {
    expect((await cli(ExecRollback, ['nope', '--yes'])).error?.message).toContain('Nothing was changed')
    expect(preview).not.toHaveBeenCalled()
    run.mockRejectedValue(new RollbackOutcomeUnknownError({checkSysId: CONTEXT, checkTable: 'sys_rollback_context', problem: 'Lost.'}))
    const {error, stdout} = await cli(ExecRollback, [RUN, '--yes'])
    expect(error?.message).toMatch(/do not run it again/)
    expect(stdout).not.toContain('Rolled back')
  })
})

describe('nex exec fix-script', () => {
  let run: jest.SpiedFunction<FixScriptRunner['run']>
  const ran = {...fix, cancelledByPlatform: false, executionHistoryId: RUN, output: ['done'], platformError: null, warnings: []}
  beforeEach(() => {
    jest.spyOn(FixScriptRunner.prototype, 'plan').mockResolvedValue(fix)
    run = jest.spyOn(FixScriptRunner.prototype, 'run').mockResolvedValue(ran)
  })

  it('shows the script and runs nothing without --yes', async () => {
    const {stdout} = await cli(ExecFixScript, ['Backfill'])
    expect(stdout).toContain('gs.print(1);')
    expect(stdout).toContain('nothing ran')
    expect(run).not.toHaveBeenCalled()
  })

  it('--yes runs the plan; stdout is only its output', async () => {
    const {stderr, stdout} = await cli(ExecFixScript, ['Backfill', '--yes', '--auth', 'dev'])
    expect(run).toHaveBeenCalledWith(fix, {signal: expect.any(AbortSignal), timeoutMs: 240_000})
    expect(stdout.trim()).toBe('done')
    expect(stderr).toContain(`Undo: nex exec rollback ${RUN} --auth dev`)
  })

  it('exits 1 for a failed script, and names a stop', async () => {
    run.mockResolvedValue({...ran, platformError: 'Script execution error: x'})
    await cli(ExecFixScript, ['Backfill', '--yes'])
    expect(process.exitCode).toBe(1)
    run.mockRejectedValue(new ScriptStoppedError({cancel: {message: 'ok', status: 'cancelled'}, reason: 'timeout', timeoutMs: 240_000}))
    expect((await cli(ExecFixScript, ['Backfill', '--yes'])).error?.message).toContain('did not finish in 240 s')
    process.exitCode = undefined
    run.mockRejectedValue(new ScriptStoppedError({cancel: {message: 'ok', status: 'finished'}, reason: 'interrupt', result: result()}))
    const {error, stderr, stdout} = await cli(ExecFixScript, ['Backfill', '--yes'])
    expect([error, process.exitCode, stdout.trim()]).toEqual([undefined, undefined, 'one\ntwo'])
    expect(stderr).toContain('had already completed')
  })
})
