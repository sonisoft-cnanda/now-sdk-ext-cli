/**
 * nex update-set use is the one way to set the working set (NSE p4-updateset).
 *
 * nex update-set current is a read. Its old --set still switches, exactly as before, and says on stderr which
 * command to run instead. The one thing --set did that use did not, switching to an application's Default set,
 * is reached from use with --default-set.
 *
 * The commands run as classes: the base class that resolves a credential is replaced, and core's managers are
 * spied on, so nothing reaches an instance.
 */

import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'
import {ServiceNowInstance, UpdateSetManager, type UseUpdateSetResult, WorkingSetError, WorkingSetManager} from '@sonisoft/now-sdk-ext-core'

import {NexCommand} from '../../../src/common/nex-command.js'

jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends NexCommand {
    static enableJsonFlag = true
    _logger = {error: jest.fn()}
    args: Record<string, unknown> = {}
    flags: Record<string, unknown> = {}
    instance = new ServiceNowInstance({alias: 'unit-test'})
    protected checkInput(): void {}
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof NexCommand
      const parsed = await this.parse({args: ctor.args, enableJsonFlag: true, flags: ctor.flags, strict: true})
      this.flags = parsed.flags
      this.args = parsed.args
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))

const {Current} = await import('../../../src/commands/update-set/current.js')
const {default: UpdateSetRestore} = await import('../../../src/commands/update-set/restore.js')
const {default: UpdateSetUse} = await import('../../../src/commands/update-set/use.js')
const {projectWorkingSetError, WorkingSetDisplayService} = await import('../../../src/services/working-set-display.service.js')

const SET = 'a'.repeat(32), APP = 'b'.repeat(32), OTHER = 'c'.repeat(32)
const summary = {application: APP, isDefault: false, name: 'STORY-1', state: 'in progress', sysId: SET}
const switched: UseUpdateSetResult = {current: {application: APP, updateSet: SET}, previous: {application: 'global', updateSet: OTHER}, updateSet: summary}

let stdout: string[]
let stderr: string[]
let useUpdateSet: jest.SpiedFunction<WorkingSetManager['useUpdateSet']>
let getCurrentUpdateSet: jest.SpiedFunction<UpdateSetManager['getCurrentUpdateSet']>
let exitCode: typeof process.exitCode

/** The lines on stderr that are the deprecation notice, from nex or from oclif. */
const notices = (): string[] => stderr.join('').split('\n').filter(line => /deprecated/i.test(line))

beforeEach(() => {
  exitCode = process.exitCode
  stdout = []
  stderr = []
  // oclif's log and logJson, and the commands' own console.log, all end here: this is stdout.
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { stdout.push(args.join(' ')) })
  // oclif prints its warnings with console.error, nex its notices with process.stderr.write: this is stderr.
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { stderr.push(`${args.join(' ')}\n`) })
  jest.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => { stderr.push(String(chunk)); return true })
  useUpdateSet = jest.spyOn(WorkingSetManager.prototype, 'useUpdateSet').mockResolvedValue(switched)
  getCurrentUpdateSet = jest.spyOn(UpdateSetManager.prototype, 'getCurrentUpdateSet')
    .mockResolvedValue({application: APP, name: 'STORY-1', state: 'in progress', sys_id: SET} as never)
})
afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = exitCode
})

describe('nex update-set current', () => {
  it('is a read: with no flag it asks for the current set and switches nothing', async () => {
    await Current.run(['--json'])
    expect(getCurrentUpdateSet).toHaveBeenCalledTimes(1)
    expect(useUpdateSet).not.toHaveBeenCalled()
    expect(JSON.parse(stdout.join('\n'))).toEqual({currentUpdateSet: {application: APP, name: 'STORY-1', state: 'in progress', sys_id: SET}})
    expect(notices()).toEqual([])
  })

  it('describes a read only: effect read, and no --set in the description, the examples or the listed flags', () => {
    expect(Current.guide.effect).toBe('read')
    expect(Current.guide.output).toBe('{currentUpdateSet{name, state, sys_id, application}}')
    const help = [Current.summary, Current.description, JSON.stringify(Current.examples), JSON.stringify(Current.guide)].join('\n')
    expect(help).not.toMatch(/--set\b/)
    expect(help).not.toMatch(/deprecat/i)
    // The flag is still declared, out of the help, and marked the way oclif marks a deprecated flag.
    expect(Current.flags.set.hidden).toBe(true)
    expect(Current.flags.set.deprecated).toEqual({to: 'nex update-set use <sys_id>'})
    expect(Object.values(Current.flags).filter(flag => !flag.hidden)).toEqual([])
  })

  it('--set still switches, as before: a Default is accepted, and the text is the same three lines', async () => {
    await Current.run(['--set', SET])
    expect(useUpdateSet).toHaveBeenCalledWith(SET, {allowDefault: true})
    expect(getCurrentUpdateSet).not.toHaveBeenCalled()
    expect(stdout).toEqual(new WorkingSetDisplayService().used(switched))
    expect(stdout[0]).toBe(`Working set: STORY-1 (${SET}); state: in progress; application: ${APP}`)
  })

  it('--set prints one deprecation line on stderr, naming nex update-set use with the same sys_id', async () => {
    await Current.run(['--set', SET])
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(`nex update-set use ${SET}`)
    expect(notices()[0]).toContain('--default-set')
    // On stderr only.
    expect(stdout.join('\n')).not.toMatch(/deprecated/i)
  })

  it('--set --json: stdout is the same one document as before, and the notice is still on stderr', async () => {
    await Current.run(['--set', SET, '--json'])
    expect(stdout).toHaveLength(1)
    expect(JSON.parse(stdout[0])).toEqual({current: switched.current, previous: switched.previous})
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(`nex update-set use ${SET}`)
  })

  it('-s is still --set', async () => {
    await Current.run(['-s', SET])
    expect(useUpdateSet).toHaveBeenCalledWith(SET, {allowDefault: true})
    expect(notices()).toHaveLength(1)
  })

  it('the notice never prints a value that is not a sys_id as part of a command', () => {
    const line = new WorkingSetDisplayService().setDeprecated('x; rm -rf ~\nForged line')
    expect(line).toContain('nex update-set use <sys_id>')
    expect(line).not.toContain('rm -rf')
    expect(line.split('\n')).toHaveLength(1)
  })
})

describe('nex update-set use', () => {
  it('refuses a Default unless told otherwise: the call to core carries no option', async () => {
    const result = await UpdateSetUse.run([SET, '--json'])
    expect(useUpdateSet).toHaveBeenCalledTimes(1)
    expect(useUpdateSet.mock.calls[0]).toEqual([SET])
    expect(result).toEqual(switched)
    expect(JSON.parse(stdout.join('\n'))).toEqual(switched)
  })

  it('--default-set lets core take an application\'s Default set', async () => {
    const result = await UpdateSetUse.run([SET, '--default-set', '--json'])
    expect(useUpdateSet.mock.calls[0]).toEqual([SET, {allowDefault: true}])
    expect(result).toEqual(switched)
  })

  it('names the flag for what it is for, not --allow-*, and says why a Default is refused', () => {
    expect(Object.keys(UpdateSetUse.flags)).toEqual(['default-set'])
    expect(Object.keys(UpdateSetUse.flags).filter(name => name.startsWith('allow-'))).toEqual([])
    expect(UpdateSetUse.flags['default-set'].description).toMatch(/Default: refuse it, because/)
    expect(UpdateSetUse.description).toMatch(/refused unless --default-set is given\. A Default is where changes land/)
  })

  it('a refused Default says how to take it on purpose, with the sys_id, and exits 1', async () => {
    useUpdateSet.mockRejectedValue(new WorkingSetError('default_update_set', {updateSet: SET}))
    await UpdateSetUse.run([SET, '--json'])
    const {error} = JSON.parse(stdout.join('\n'))
    expect(error.updateSet.code).toBe('default_update_set')
    expect(error.suggestions.join('\n')).toContain(`nex update-set use ${SET} --default-set`)
    expect(error.oclif.exit).toBe(1)
    expect(process.exitCode).toBe(1)
  })

  it('only use is told about --default-set: moving a capture into a Default, or completing one, has no such flag', () => {
    const refused = new WorkingSetError('default_update_set', {updateSet: SET})
    expect(projectWorkingSetError(refused, 'use').remediation.join('\n')).toContain('--default-set')
    for (const action of ['move-capture', 'complete', 'current --set']) {
      expect(projectWorkingSetError(refused, action).remediation.join('\n')).not.toContain('--default-set')
    }
  })
})

describe('use, current and restore name each other', () => {
  const commands = {
    'update-set current': Current,
    'update-set restore': UpdateSetRestore,
    'update-set use': UpdateSetUse,
  }

  it.each(Object.keys(commands))('nex %s names the other two in its description and in guide.seeAlso', name => {
    const command = commands[name as keyof typeof commands]
    for (const other of Object.keys(commands).filter(candidate => candidate !== name)) {
      expect(command.guide.seeAlso).toContain(other)
      expect(command.description).toContain(`nex ${other}`)
    }
  })
})
