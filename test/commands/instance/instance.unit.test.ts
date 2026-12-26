import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { InstanceOverviewOptions, InstanceOverviewResult, ServiceNowInstance } from '@sonisoft/now-sdk-ext-core'

const describeInstance = jest.fn<(options: InstanceOverviewOptions) => Promise<InstanceOverviewResult>>()
const checkRequirement = jest.fn<(requirement: {verbs: string[]}) => {allowed: boolean; decidingLayer: string}>()
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  checkRequirement,
  InstanceOverview: jest.fn().mockImplementation(() => ({ describe: describeInstance })),
  isPolicyRefusal: () => false,
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({enableJsonFlag: true, flags: ctor.flags, strict: true})).flags
    }

    async run(): Promise<void> {}
  },
}))
const { default: Instance } = await import('../../../src/commands/instance/index.js')

const overview: InstanceOverviewResult = {
  application: {name: 'Global', scope: 'global', sysId: 'global'},
  instance: {alias: 'dev', url: 'https://dev.example.com'},
  status: 'complete',
  updateSet: {isDefault: true, name: 'Default', state: 'in progress', sysId: '3'.repeat(32)},
  user: {name: 'Pat', roles: ['admin'], sysId: '1'.repeat(32), userName: 'pat'},
  warnings: [],
}
let printed: string[]
async function run(argv: string[] = []): Promise<{error?: Error; result?: Record<string, unknown>; text: string}> {
  const { error, result } = await captureOutput(async () => Instance.run(argv))
  return { error, result: result as never, text: printed.join('\n') }
}

beforeEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  printed = []
  jest.spyOn(Instance.prototype, 'log').mockImplementation((line?: string) => { printed.push(line ?? '') })
  jest.spyOn(Instance.prototype, 'logJson').mockImplementation(() => {})
  describeInstance.mockResolvedValue(overview)
  checkRequirement.mockImplementation(requirement => (requirement.verbs[0] === 'write' ? {allowed: false, decidingLayer: 'command-line flag'} : {allowed: true, decidingLayer: 'default (changes permitted)'}))
})

describe('nex instance', () => {
  it('prints where the caller is, what it works in and what the run may do', async () => {
    const { error, text } = await run()
    expect(error).toBeUndefined()
    expect(text).toMatch(/^dev — https:\/\/dev\.example\.com\n/)
    expect(text).toMatch(/Application +Global \(global\)/)
    expect(text).toMatch(/write +no {4}refused by command-line flag/)
    expect(text).toMatch(/execute +yes/)
    expect(describeInstance).toHaveBeenCalledWith({applications: 25})
  })

  it('passes --applications through', async () => {
    await run(['--applications', '0'])
    expect(describeInstance).toHaveBeenCalledWith({applications: 0})
  })

  it('refuses a number of applications out of range as a usage error', async () => {
    const { error } = await run(['--applications', '500'])
    expect(error?.message).toMatch(/applications/)
    expect(describeInstance).not.toHaveBeenCalled()
  })

  it('--json returns the overview with what the run may do and what to run next, and prints no text', async () => {
    const { result, text } = await run(['--json'])
    expect(text).toBe('')
    expect(result).toMatchObject({
      application: {scope: 'global'},
      permitted: {execute: {allowed: true, decidedBy: 'default (changes permitted)'}, write: {allowed: false, decidedBy: 'command-line flag'}},
      user: {userName: 'pat'},
    })
    // The binary's name comes from the oclif config, which is not nex under the test runner.
    expect((result!.next as Array<{command: string}>).map(entry => entry.command.replace(/^\S+ /, ''))).toEqual(expect.arrayContaining(['table <table>', 'policy status']))
  })

  it('asks the policy and nothing else about what may change', async () => {
    await run()
    expect(checkRequirement.mock.calls.map(call => call[0])).toEqual([{target: 'instance', verbs: ['execute']}, {target: 'instance', verbs: ['write']}])
  })

  it('is declared read-only, with the guidance every command carries', () => {
    expect(Instance.guide.effect).toBe('read')
    expect(Instance.summary).toMatch(/^Where you are/)
  })
})
