import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { BehaviorDetailOptions, BehaviorDetailsResult, BehaviorReference, ServiceNowInstance, TableBehaviorOptions, TableBehaviorResult } from '@sonisoft/now-sdk-ext-core'

const discover = jest.fn<(table: string, options: TableBehaviorOptions) => Promise<TableBehaviorResult>>()
const details = jest.fn<(refs: BehaviorReference[], options: BehaviorDetailOptions) => Promise<BehaviorDetailsResult>>()
const empty: TableBehaviorResult = { table: 'incident', ancestors: [], categories: [], dependencies: [], requestedDetails: [], warnings: [], visibility: 'accessible_configuration' }
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  BEHAVIOR_CATEGORIES: ['business_rules', 'ui_actions', 'client_scripts', 'ui_policies', 'data_policies', 'workflows', 'flows', 'state_models'],
  isPolicyRefusal: () => false,
  TableBehaviorDiscovery: jest.fn().mockImplementation(() => ({ discoverTableBehavior: discover, getBehaviorDetails: details })),
}))
jest.unstable_mockModule('../../../src/common/authenticated-command.js', () => ({
  AuthenticatedCommand: class extends Command {
    flags: Record<string, unknown> = {}
    instance = {} as ServiceNowInstance
    protected checkInput(): void {}
    // As AuthenticatedCommand does: parse, then check the input before a credential is looked for.
    async init(): Promise<void> {
      await super.init()
      const ctor = this.constructor as typeof Command
      this.flags = (await this.parse({ args: ctor.args, enableJsonFlag: true, flags: ctor.flags, strict: true })).flags
      this.checkInput()
    }

    async run(): Promise<void> {}
  },
}))
const { Behavior } = await import('../../../src/commands/behavior/index.js')
const { BehaviorDetails } = await import('../../../src/commands/behavior/details.js')
beforeEach(() => {
  jest.clearAllMocks()
  discover.mockResolvedValue(empty)
  details.mockResolvedValue({ items: [], dependencies: [], warnings: [], remainingReferences: [], requestedDetails: [], visibility: 'accessible_configuration' })
})

describe('behavior commands', () => {
  it('maps filters/details and writes exactly one JSON document', async () => {
    const { stdout, error } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--category', 'business_rules', '--details', 'scripts', '--details', 'dependencies', '--dependency-depth', '1', '--no-include-inherited', '--include-inactive', '--json'], process.cwd()))
    expect(error).toBeUndefined()
    expect(JSON.parse(stdout)).toEqual(empty)
    expect(discover).toHaveBeenCalledWith('incident', expect.objectContaining({ categories: ['business_rules'], details: ['scripts', 'dependencies'], dependencyDepth: 1, includeInherited: false, includeInactive: true }))
  })
  it('names the commands for the rest of the table on stderr, and leaves stdout one JSON document', async () => {
    const { stdout, stderr, error } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--json']))
    expect(error).toBeUndefined()
    expect(JSON.parse(stdout)).toEqual(empty)
    expect(stderr).toMatch(/^hint: rules and policies only\./)
    expect(stderr).toContain('nex table incident')
    expect(stdout).not.toContain('hint:')
  })
  it('prints no hint when NEX_HINTS=0', async () => {
    process.env.NEX_HINTS = '0'
    try {
      const { stderr } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--json']))
      expect(stderr).toBe('')
    } finally {
      delete process.env.NEX_HINTS
    }
  })
  it('retrieves known references without discovery', async () => {
    const { stdout, error } = await captureOutput(async () => BehaviorDetails.run(['--reference', `flows:sys_hub_flow:${'a'.repeat(32)}`, '--reference', `business_rules:sys_script:${'b'.repeat(32)}`, '--details', 'definitions', '--json'], process.cwd()))
    expect(error).toBeUndefined()
    expect(JSON.parse(stdout).remainingReferences).toEqual([])
    expect(details).toHaveBeenCalledWith([{ kind: 'flows', sourceTable: 'sys_hub_flow', sysId: 'a'.repeat(32) }, { kind: 'business_rules', sourceTable: 'sys_script', sysId: 'b'.repeat(32) }], expect.objectContaining({ details: ['definitions'] }))
    expect(discover).not.toHaveBeenCalled()
  })
  it('requires one category for cursor continuation', async () => {
    const { error } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--cursor', 'cursor'], process.cwd()))
    expect(error?.message).toContain('--cursor continues one category')
    expect((error as { nexUsage?: boolean }).nexUsage).toBe(true)
    expect(discover).not.toHaveBeenCalled()
  })

  it('passes --when to core as the values sys_script.when stores', async () => {
    // On a real instance display rules are stored as before_display, and async as async_always or the older async.
    await captureOutput(async () => Behavior.run(['--table', 'incident', '--category', 'business_rules', '--when', 'before', '--when', 'async', '--when', 'display', '--json']))
    expect(discover.mock.calls[0][1]).toMatchObject({ when: ['before', 'async_always', 'async', 'before_display'] })
    await captureOutput(async () => Behavior.run(['--table', 'incident', '--json']))
    expect(discover.mock.calls[1][1]).not.toHaveProperty('when')
    const { error } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--when', 'sometimes'], process.cwd()))
    expect(error?.message).toContain('Expected --when=sometimes to be one of')
  })
  it('rejects invalid categories through the parser', async () => {
    const { error } = await captureOutput(async () => Behavior.run(['--table', 'incident', '--category', 'invalid'], process.cwd()))
    expect(error).toBeDefined()
    expect(discover).not.toHaveBeenCalled()
  })
})
