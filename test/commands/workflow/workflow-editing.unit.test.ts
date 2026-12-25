import { expect, jest, describe, it, beforeEach, afterEach } from '@jest/globals'
import { captureOutput } from '@oclif/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Mocks are prefixed with `mock` so ts-jest's hoisting allows the factory below to close over them.
const mockWm: Record<string, jest.Mock<any>> = {
  addActivity: jest.fn<any>(),
  addCondition: jest.fn<any>(),
  addTransition: jest.fn<any>(),
  checkout: jest.fn<any>(),
  discardCheckout: jest.fn<any>(),
  exportWorkflow: jest.fn<any>(),
  findWorkflows: jest.fn<any>(),
  getActivityDefinition: jest.fn<any>(),
  getActivityUsage: jest.fn<any>(),
  getDraftVersion: jest.fn<any>(),
  getWorkflowDefinition: jest.fn<any>(),
  listActivityDefinitions: jest.fn<any>(),
  newWorkflow: jest.fn<any>(),
  publish: jest.fn<any>(),
  publishWorkflow: jest.fn<any>(),
  removeActivity: jest.fn<any>(),
  removeCondition: jest.fn<any>(),
  removeTransition: jest.fn<any>(),
  resolveWorkflow: jest.fn<any>(),
  updateActivity: jest.fn<any>(),
  updateCondition: jest.fn<any>(),
  validateWorkflow: jest.fn<any>(),
}

// unstable_mockModule, not jest.mock: this suite is ESM, and jest.mock does not intercept ESM imports.
jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  resolveSessionCredentials: async (alias: string) => (await import('@servicenow/sdk-cli/dist/auth/index.js')).getCredentials(alias),
  WorkflowManager: jest.fn().mockImplementation(() => mockWm),
  Logger: jest.fn().mockImplementation(() => ({ debug: jest.fn(), error: jest.fn(), info: jest.fn(), trace: jest.fn(), warn: jest.fn() })),
  ALLOW_ENV: 'NEX_POLICY_ALLOW',
  DENY_ENV: 'NEX_POLICY_DENY',
  allowFromEnvironment: jest.fn<any>().mockReturnValue(undefined),
  configureLogging: jest.fn(),
  redactValue: jest.fn((value: unknown) => value),
  denyFromEnvironment: jest.fn<any>().mockReturnValue(undefined),
  denyLayer: jest.fn<any>().mockReturnValue({ name: 'test-deny' }),
  flushLogs: jest.fn<any>().mockResolvedValue(undefined),
  grantLayer: jest.fn<any>().mockReturnValue({ name: 'test-grant' }),
  installPolicy: jest.fn(),
  isPolicyRefusal: jest.fn<any>().mockReturnValue(false),
  setRemediationWriter: jest.fn(),
  NowStringUtil: { isStringEmpty: (str: string | null | undefined): boolean => !str || str.trim().length === 0 },
  ServiceNowInstance: jest.fn().mockImplementation(() => ({
    getHost: jest.fn().mockReturnValue('https://test.service-now.com'),
    getUserName: jest.fn().mockReturnValue('test-user'),
  })),
}))

jest.unstable_mockModule('@servicenow/sdk-cli/dist/auth/index.js', () => ({
  getCredentials: jest.fn<any>().mockResolvedValue({
    instanceUrl: 'https://test.service-now.com', password: 'test-password', type: 'basic', username: 'test-user',
  }),
}))

const { Publish } = await import('../../../src/commands/workflow/publish.js')
const { Checkout } = await import('../../../src/commands/workflow/checkout.js')
const { Show } = await import('../../../src/commands/workflow/show.js')
const { Definitions } = await import('../../../src/commands/workflow/definitions.js')
const { List } = await import('../../../src/commands/workflow/list.js')
const { New } = await import('../../../src/commands/workflow/new.js')
const { Discard } = await import('../../../src/commands/workflow/discard.js')
const { Validate } = await import('../../../src/commands/workflow/validate.js')
const { Export } = await import('../../../src/commands/workflow/export.js')
const { ActivityAdd } = await import('../../../src/commands/workflow/activity/add.js')
const { ActivityUpdate } = await import('../../../src/commands/workflow/activity/update.js')
const { ActivityRemove } = await import('../../../src/commands/workflow/activity/remove.js')
const { TransitionAdd } = await import('../../../src/commands/workflow/transition/add.js')
const { TransitionRemove } = await import('../../../src/commands/workflow/transition/remove.js')
const { ConditionAdd } = await import('../../../src/commands/workflow/condition/add.js')
const { ConditionUpdate } = await import('../../../src/commands/workflow/condition/update.js')
const { ConditionRemove } = await import('../../../src/commands/workflow/condition/remove.js')

const { getCredentials } = await import('@servicenow/sdk-cli/dist/auth/index.js') as unknown as { getCredentials: jest.Mock<any> }

const ROOT = process.cwd()
const AUTH = ['--auth', 'test']

const DEFINITION = {
  activities: [
    { conditions: [{ name: 'Always', sysId: 'c-begin' }], name: 'Begin', sysId: 'a-begin' },
    { conditions: [{ name: 'Approved', sysId: 'c-yes' }, { name: 'Rejected', sysId: 'c-no' }], name: 'Approve', sysId: 'a-appr' },
    { conditions: [], name: 'End', sysId: 'a-end' },
  ],
  transitions: [
    { condition: 'c-begin', from: 'a-begin', sysId: 't-begin', to: 'a-appr' },
    { condition: 'c-yes', from: 'a-appr', sysId: 't-yes', to: 'a-end' },
    { condition: 'c-no', from: 'a-appr', sysId: 't-no', to: 'a-end' },
  ],
}

async function run(command: { run: (argv: string[], root: string) => Promise<unknown> }, argv: string[]) {
  return captureOutput(async () => command.run([...argv, ...AUTH], ROOT))
}

describe('workflow editing commands - Unit Tests', () => {
  let consoleSpy: ReturnType<typeof jest.spyOn>

  beforeEach(() => {
    for (const mock of Object.values(mockWm)) mock.mockReset()
    getCredentials.mockClear()
    consoleSpy = jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
      process.stdout.write(args.map(String).join(' ') + '\n')
    })
    mockWm.getDraftVersion.mockResolvedValue('draft-1')
    mockWm.getWorkflowDefinition.mockResolvedValue(DEFINITION)
  })

  afterEach(() => {
    consoleSpy.mockRestore()
    process.exitCode = undefined
  })

  describe('workflow publish', () => {
    it('validates and publishes the user\'s draft of a workflow', async () => {
      mockWm.publish.mockResolvedValue({ fullSequences: [], versionSysId: 'draft-1', warnings: [] })
      const { error, stdout } = await run(Publish, ['--workflow', 'Laptop', '--allow-warnings'])
      expect(error).toBeUndefined()
      expect(mockWm.getDraftVersion).toHaveBeenCalledWith('Laptop')
      expect(mockWm.publish).toHaveBeenCalledWith('draft-1', { allowWarnings: true })
      expect(stdout).toContain('Workflow Published')
    })

    it('prints only JSON with --json', async () => {
      mockWm.publish.mockResolvedValue({ fullSequences: [], versionSysId: 'draft-1', warnings: [] })
      const { stdout } = await run(Publish, ['--workflow', 'Laptop', '--json'])
      expect(() => JSON.parse(stdout)).not.toThrow()
      expect(stdout).not.toContain('Publishing workflow version')
    })

    it('publishes a version id without needing --start-activity', async () => {
      mockWm.publish.mockResolvedValue({ fullSequences: [], versionSysId: 'v-9', warnings: [] })
      await run(Publish, ['--version-id', 'v-9'])
      expect(mockWm.publish).toHaveBeenCalledWith('v-9', { allowWarnings: false })
      expect(mockWm.getDraftVersion).not.toHaveBeenCalled()
    })

    it('keeps the original start-activity behaviour', async () => {
      await run(Publish, ['--version-id', 'v-9', '--start-activity', 'a-1'])
      expect(mockWm.publishWorkflow).toHaveBeenCalledWith({ startActivitySysId: 'a-1', versionSysId: 'v-9' })
      expect(mockWm.publish).not.toHaveBeenCalled()
    })

    it('requires --version-id with --start-activity', async () => {
      const { error } = await run(Publish, ['--start-activity', 'a-1'])
      expect(error).toBeDefined()
      expect(mockWm.publishWorkflow).not.toHaveBeenCalled()
    })
  })

  describe('workflow checkout / discard / new', () => {
    it('checks out, forwarding --force', async () => {
      mockWm.checkout.mockResolvedValue({ alreadyCheckedOut: false, versionSysId: 'draft-1', workflowSysId: 'wf-1' })
      const { stdout } = await run(Checkout, ['Laptop', '--force'])
      expect(mockWm.checkout).toHaveBeenCalledWith('Laptop', { force: true })
      expect(stdout).toContain('Draft Version:    draft-1')
    })

    it('discards the user\'s draft', async () => {
      await run(Discard, ['Laptop'])
      expect(mockWm.discardCheckout).toHaveBeenCalledWith('draft-1')
    })

    it('creates a workflow', async () => {
      mockWm.newWorkflow.mockResolvedValue({ beginActivitySysId: 'b', beginConditionSysId: 'c', endActivitySysId: 'e', transitionSysId: 't', versionSysId: 'v', workflowSysId: 'w' })
      await run(New, ['--name', 'Laptop', '--table', 'sc_req_item'])
      expect(mockWm.newWorkflow).toHaveBeenCalledWith({ condition: undefined, conditionType: undefined, description: undefined, name: 'Laptop', table: 'sc_req_item' })
    })
  })

  describe('reading', () => {
    it('shows the user\'s draft when they have one', async () => {
      mockWm.resolveWorkflow.mockResolvedValue({ checkedOutVersion: { byCurrentUser: true, sysId: 'draft-1' }, publishedVersionSysId: 'pub-1' })
      mockWm.getWorkflowDefinition.mockResolvedValue({ ...DEFINITION, name: 'Laptop', stages: [], table: 'sc_req_item', versionSysId: 'draft-1' })
      const { stdout } = await run(Show, ['Laptop', '--no-vars'])
      expect(mockWm.getWorkflowDefinition).toHaveBeenCalledWith('draft-1', { includeVariables: false })
      expect(stdout).toContain('Approve -[Rejected]-> End')
    })

    it('lists or describes activity types', async () => {
      mockWm.listActivityDefinitions.mockResolvedValue([])
      await run(Definitions, ['--core-only', '--category', 'Timers'])
      expect(mockWm.listActivityDefinitions).toHaveBeenCalledWith({ category: 'Timers', includeDesigner: false, name: undefined })
      mockWm.getActivityDefinition.mockResolvedValue({
        attributes: '', category: 'Timers', defaultConditions: [], description: 'Pauses the workflow.\nUse it for delays.',
        name: 'Timer', script: 'var TimerActivityHandler = Class.create();', sysClassName: 'wf_activity_definition', sysId: 'd',
        variables: [{ choices: [{ label: 'Script', value: 'script' }], defaultValue: '', element: 'timer_type', hint: 'How the wait is decided', internalType: 'string', label: 'Timer based on', mandatory: false, model: 'm', order: 1, sysId: '1' }],
      })
      const { stdout } = await run(Definitions, ['Timer', '--script'])
      expect(mockWm.getActivityDefinition).toHaveBeenCalledWith('Timer', { includeScript: true })
      expect(stdout).toContain('Use it for delays.')
      expect(stdout).toContain('hint: How the wait is decided')
      expect(stdout).toContain('choices: script (Script)')
      expect(stdout).toContain('var TimerActivityHandler')
    })

    it('shows Activity Designer inputs and outputs', async () => {
      mockWm.getActivityDefinition.mockResolvedValue({
        attributes: '', category: '', defaultConditions: [{ condition: 'activityOutput.result == "success"', name: 'Success' }, { condition: '', name: 'Failure' }],
        description: '', inputs: [{ mandatory: true, name: 'UserName', type: 'STRING' }], name: 'Add User', outputs: [{ mandatory: false, name: 'result', type: 'STRING' }],
        sysClassName: 'wf_element_activity', sysId: 'd', variables: [],
      })
      const { stdout } = await run(Definitions, ['Add User'])
      expect(stdout).toContain('Inputs (set through --input JSON):')
      expect(stdout).toContain('UserName')
      expect(stdout).toContain('Failure (otherwise)')
    })

    it('shows how the instance uses a type', async () => {
      mockWm.getActivityUsage.mockResolvedValue({
        definitionName: 'Approval - User', definitionSysId: 'd', publishedActivities: 264, sampled: 50,
        fields: [
          { examples: [{ count: 11, isDefault: false, value: '${requested_for.manager}' }], name: 'users', setCount: 13 },
          { examples: [{ count: 50, isDefault: true, value: 'any' }], name: 'wait_for', setCount: 50 },
          { examples: [], name: 'groups', setCount: 0 },
        ],
      })
      const { stdout } = await run(Definitions, ['Approval - User', '--usage', '--sample', '50'])
      expect(mockWm.getActivityUsage).toHaveBeenCalledWith('Approval - User', { sampleSize: 50 })
      expect(stdout).toContain('264 activities in published workflows; 50 sampled.')
      expect(stdout).toContain('11× ${requested_for.manager}')
      expect(stdout).toContain('50× any  (default)')
      expect(stdout).toContain('never set: groups')
    })

    it('needs a type for --usage, and runs --script and --usage one at a time', async () => {
      const { error } = await run(Definitions, ['--usage'])
      expect(error?.message).toContain('need an activity type')
      expect((await run(Definitions, ['If', '--usage', '--script'])).error?.message).toContain('separate views')
    })

    it('lists workflows and validates', async () => {
      mockWm.findWorkflows.mockResolvedValue([])
      await run(List, ['--name', 'Lap'])
      expect(mockWm.findWorkflows).toHaveBeenCalledWith({ limit: 50, name: 'Lap', query: undefined, table: undefined })
      mockWm.validateWorkflow.mockResolvedValue({ items: [], summary: 'Valid', valid: true, versionSysId: 'v-1' })
      await run(Validate, ['--version', 'v-1'])
      expect(mockWm.validateWorkflow).toHaveBeenCalledWith('v-1')
    })
  })

  describe('workflow activity', () => {
    it('inserts onto the line leaving an activity, resolving names and parsing variables', async () => {
      mockWm.addActivity.mockResolvedValue({ activitySysId: 'a-new', conditions: [{ name: 'Always' }], name: 'Wait', transitionSysIds: ['t-yes', 't-new'] })
      const { error, stdout } = await run(ActivityAdd, [
        '-w', 'Laptop', '--type', 'Timer', '--name', 'Wait', '--insert-after', 'approve', '--after-exit', 'Approved',
        '--var', 'timer_type=script', '--var', 'script=answer = 5;',
      ])
      expect(error).toBeUndefined()
      expect(mockWm.addActivity).toHaveBeenCalledWith('draft-1', expect.objectContaining({
        definition: 'Timer', insertOn: 't-yes', name: 'Wait', variables: { script: 'answer = 5;', timer_type: 'script' },
      }))
      expect(stdout).toContain("Activity 'Wait' added.")
    })

    it('refuses an ambiguous --insert-after', async () => {
      const { error } = await run(ActivityAdd, ['-w', 'Laptop', '--type', 'Timer', '--name', 'Wait', '--insert-after', 'Approve'])
      expect(error?.message).toContain('2 lines leave')
      expect(mockWm.addActivity).not.toHaveBeenCalled()
    })

    it('wires from and to named activities', async () => {
      mockWm.addActivity.mockResolvedValue({ activitySysId: 'a-new', conditions: [], name: 'Log', transitionSysIds: [] })
      await run(ActivityAdd, ['-w', 'Laptop', '--type', 'Log Message', '--name', 'Log', '--from', 'Approve', '--from-exit', 'Rejected', '--to', 'End'])
      expect(mockWm.addActivity).toHaveBeenCalledWith('draft-1', expect.objectContaining({
        connectFrom: { activity: 'a-appr', condition: 'Rejected' }, connectTo: 'a-end',
      }))
    })

    it('updates and removes by name', async () => {
      await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--rename', 'Approval', '--x', '300'])
      expect(mockWm.updateActivity).toHaveBeenCalledWith('a-appr', expect.objectContaining({ name: 'Approval', x: 300 }))
      await run(ActivityRemove, ['-w', 'Laptop', '--activity', 'Approve', '--reconnect'])
      expect(mockWm.removeActivity).toHaveBeenCalledWith('a-appr', { reconnect: true })
    })
  })

  describe('workflow transition', () => {
    it('adds a transition by exit name', async () => {
      mockWm.addTransition.mockResolvedValue('t-new')
      await run(TransitionAdd, ['-w', 'Laptop', '--from', 'Approve', '--exit', 'Rejected', '--to', 'Begin'])
      expect(mockWm.addTransition).toHaveBeenCalledWith({ condition: 'Rejected', from: 'a-appr', to: 'a-begin' })
    })

    it('removes a transition found by its ends and exit, and refuses ambiguity', async () => {
      await run(TransitionRemove, ['-w', 'Laptop', '--from', 'Approve', '--to', 'End', '--exit', 'rejected'])
      expect(mockWm.removeTransition).toHaveBeenCalledWith('t-no')
      const { error } = await run(TransitionRemove, ['-w', 'Laptop', '--from', 'Approve', '--to', 'End'])
      expect(error?.message).toContain('2 transitions join')
    })
  })

  describe('workflow condition', () => {
    it('adds an exit to a named activity', async () => {
      mockWm.addCondition.mockResolvedValue('c-new')
      await run(ConditionAdd, ['-w', 'Laptop', '--activity', 'Approve', '--name', 'Later', '--condition', "activity.result == 'later'", '--order', '5'])
      expect(mockWm.addCondition).toHaveBeenCalledWith({
        activity: 'a-appr', condition: "activity.result == 'later'", elseFlag: undefined, error: undefined, name: 'Later', order: 5,
      })
    })

    it('updates and removes an exit found by name', async () => {
      await run(ConditionUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--exit', 'rejected', '--rename', 'Declined'])
      expect(mockWm.updateCondition).toHaveBeenCalledWith('c-no', { condition: undefined, name: 'Declined', order: undefined })
      await run(ConditionRemove, ['-w', 'Laptop', '--activity', 'Approve', '--exit', 'Approved'])
      expect(mockWm.removeCondition).toHaveBeenCalledWith('c-yes')
      const { error } = await run(ConditionRemove, ['-w', 'Laptop', '--activity', 'Approve', '--exit', 'Maybe'])
      expect(error?.message).toContain("no exit 'Maybe'. Exits: Approved, Rejected")
    })
  })

  describe('workflow export', () => {
    const exported = {
      activities: [{ name: 'Begin' }], format: 'now-sdk-ext/legacy-workflow@1', transitions: [],
      version: { sysId: 'v-1' }, workflow: { name: 'Laptop' },
    }

    it('prints the export as one JSON document', async () => {
      mockWm.exportWorkflow.mockResolvedValue(exported)
      const { stdout } = await run(Export, ['Laptop', '--version', 'published'])
      expect(mockWm.exportWorkflow).toHaveBeenCalledWith('Laptop', { version: 'published' })
      expect(JSON.parse(stdout)).toEqual(exported)
    })

    it('says what it wrote as JSON with --json -o', async () => {
      mockWm.exportWorkflow.mockResolvedValue(exported)
      const file = join(mkdtempSync(join(tmpdir(), 'wfexport-')), 'laptop.json')
      const { stdout } = await run(Export, ['Laptop', '-o', file, '--json'])
      expect(JSON.parse(stdout)).toEqual({ activities: 1, file, transitions: 0, versionSysId: 'v-1', workflow: 'Laptop' })
    })

    it('writes the export to a file and says so', async () => {
      mockWm.exportWorkflow.mockResolvedValue(exported)
      const file = join(mkdtempSync(join(tmpdir(), 'wfexport-')), 'laptop.json')
      const { stdout } = await run(Export, ['Laptop', '-o', file])
      expect(mockWm.exportWorkflow).toHaveBeenCalledWith('Laptop', { version: 'current' })
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(exported)
      expect(stdout).toContain("Exported 'Laptop' version v-1 (1 activities, 0 transitions)")
    })
  })

  // Exit 2: the command line cannot work. Each is refused before a credential is looked for.
  describe('command lines that cannot work', () => {
    const usage = (error: Error | undefined) => ({ exit: (error as { oclif?: { exit?: number } } | undefined)?.oclif?.exit, message: error?.message ?? '' })

    it('an activity update with no change flags is refused, and writes nothing', async () => {
      const { error, stdout } = await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve'])
      expect(usage(error)).toEqual({ exit: 2, message: expect.stringContaining('Nothing to change: pass at least one of --var, --vars-file, --rename, --stage, --input, --x and --y.') })
      expect(mockWm.updateActivity).not.toHaveBeenCalled()
      expect(getCredentials).not.toHaveBeenCalled()
      expect(stdout).not.toContain('Activity updated')
    })

    it('reads --vars-file once: a pipe has nothing left for a second read', async () => {
      const file = join(mkdtempSync(join(tmpdir(), 'wf-vars-')), 'vars.json')
      writeFileSync(file, '{"duration":"172800"}')
      // What the second reader of a pipe would get: the file is empty once it has been read.
      mockWm.updateActivity.mockResolvedValue({})
      const parse = jest.spyOn(JSON, 'parse')
      const { error } = await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--vars-file', file])
      const reads = parse.mock.calls.filter(([text]) => text === '{"duration":"172800"}').length
      parse.mockRestore()
      expect(error).toBeUndefined()
      expect(reads).toBe(1)
      expect(mockWm.updateActivity).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ variables: { duration: '172800' } }))
    })

    it('an activity update with a --vars-file that holds no variables is refused too', async () => {
      const file = join(mkdtempSync(join(tmpdir(), 'wf-vars-')), 'vars.json')
      writeFileSync(file, '{}')
      const { error } = await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--vars-file', file])
      expect(usage(error).exit).toBe(2)
      expect(mockWm.updateActivity).not.toHaveBeenCalled()
    })

    it('a condition update with no change flags is refused, and writes nothing; with --json too', async () => {
      const { error } = await run(ConditionUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--exit', 'Rejected'])
      expect(usage(error)).toEqual({ exit: 2, message: expect.stringContaining('Nothing to change: pass at least one of --condition, --rename and --order.') })
      const json = await run(ConditionUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--exit', 'Rejected', '--json'])
      expect(JSON.parse(json.stdout)).toMatchObject({ error: { message: expect.stringContaining('Nothing to change'), oclif: { exit: 2 } } })
      expect(process.exitCode).toBe(2)
      expect(mockWm.updateCondition).not.toHaveBeenCalled()
      expect(getCredentials).not.toHaveBeenCalled()
    })

    it('a draft that is not named exits 2, and publish names its own flag, --version-id', async () => {
      const publish = usage((await run(Publish, [])).error)
      expect(publish).toEqual({ exit: 2, message: 'Name the draft to work on: pass --workflow <name or sys_id>, or --version-id <draft version sys_id>.' })
      expect(usage((await run(Discard, [])).error)).toEqual({ exit: 2, message: 'Name the draft to work on: pass the workflow name or sys_id as the argument, or --version <draft version sys_id>.' })
      for (const [command, argv] of [
        [ActivityAdd, ['--type', 'Timer', '--name', 'Wait']], [ActivityRemove, ['--activity', 'Approve']], [ActivityUpdate, ['--activity', 'Approve', '--rename', 'x']],
        [ConditionAdd, ['--activity', 'Approve', '--name', 'Later', '--condition', 'true']], [ConditionRemove, ['--activity', 'Approve', '--exit', 'Approved']],
        [ConditionUpdate, ['--activity', 'Approve', '--exit', 'Approved', '--rename', 'x']],
        [TransitionAdd, ['--from', 'Approve', '--to', 'End']], [TransitionRemove, ['--from', 'Approve', '--to', 'End']],
      ] as const) {
        expect(usage((await run(command, [...argv])).error)).toEqual({ exit: 2, message: 'Name the draft to work on: pass --workflow <name or sys_id>, or --version <draft version sys_id>.' })
      }

      expect(usage((await run(TransitionRemove, ['-w', 'Laptop', '--from', 'Approve'])).error)).toEqual({ exit: 2, message: 'Name the transition: pass --transition <sys_id>, or both --from and --to.' })
      expect(getCredentials).not.toHaveBeenCalled()
      expect(mockWm.getDraftVersion).not.toHaveBeenCalled()
    })

    it('a version to read that is not named exits 2', async () => {
      for (const command of [Show, Validate]) {
        expect(usage((await run(command, [])).error)).toEqual({ exit: 2, message: expect.stringContaining('Name the workflow: pass its name or sys_id as the argument, or --version') })
      }

      expect(getCredentials).not.toHaveBeenCalled()
    })

    it('a malformed --var, --vars-file or --input exits 2', async () => {
      expect(usage((await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--var', 'novalue'])).error)).toEqual({ exit: 2, message: "--var must be key=value, got 'novalue'" })
      expect(usage((await run(ActivityAdd, ['-w', 'Laptop', '--type', 'Timer', '--name', 'Wait', '--input', '[1]'])).error)).toEqual({ exit: 2, message: '--input must be a JSON object' })
      expect(usage((await run(ActivityAdd, ['-w', 'Laptop', '--type', 'Timer', '--name', 'Wait', '--input', '{'])).error)).toEqual({ exit: 2, message: expect.stringContaining('--input is not valid JSON') })
      expect(usage((await run(ActivityAdd, ['-w', 'Laptop', '--type', 'Timer', '--name', 'Wait', '--vars-file', join(tmpdir(), 'no-such-vars.json')])).error))
        .toEqual({ exit: 2, message: expect.stringContaining('Cannot read the --vars-file') })
      expect(mockWm.addActivity).not.toHaveBeenCalled()
    })

    it('definitions refuses the list filters when a type is named: they used to be dropped without a word', async () => {
      const both = usage((await run(Definitions, ['Timer', '--category', 'Timers', '--name', 'Tim'])).error)
      expect(both).toEqual({ exit: 2, message: '--category, --name filter the list of types; they do not apply when one type ("Timer") is described.' })
      expect(usage((await run(Definitions, ['Timer', '--core-only'])).error)).toEqual({ exit: 2, message: '--core-only filters the list of types; it does not apply when one type ("Timer") is described.' })
      expect(usage((await run(Definitions, ['--usage'])).error).exit).toBe(2)
      expect(usage((await run(Definitions, ['If', '--usage', '--script'])).error).exit).toBe(2)
      expect(mockWm.getActivityDefinition).not.toHaveBeenCalled()
      expect(getCredentials).not.toHaveBeenCalled()
    })

    it('a failure of the operation still exits 1', async () => {
      mockWm.updateActivity.mockRejectedValue(new Error('Version draft-1 is not checked out'))
      const { error } = await run(ActivityUpdate, ['-w', 'Laptop', '--activity', 'Approve', '--rename', 'Approval'])
      expect(usage(error)).toEqual({ exit: 1, message: 'Version draft-1 is not checked out' })
    })
  })

  // Core words these for callers of the library. The CLI says what they are in nex.
  describe('core messages that name things of the library', () => {
    const suggestions = (error: Error | undefined) => (error as { suggestions?: string[] } | undefined)?.suggestions ?? []

    it('checkout: "Pass force" is the --force flag', async () => {
      mockWm.checkout.mockRejectedValue(new Error("Workflow 'Laptop Request' is checked out by Abel Tuter (since 2026-12-01 10:00:00). Pass force to take over the checkout."))
      const { error } = await run(Checkout, ['Laptop Request'])
      expect(error?.message).toContain('Pass force to take over the checkout.')
      expect(suggestions(error).join(' ')).toMatch(/With nex, force is the --force flag: \S+ workflow checkout "Laptop Request" --force/)
      expect((error as { oclif?: { exit?: number } }).oclif?.exit).toBe(1)
    })

    it('discard: nex has no command that deletes a workflow', async () => {
      mockWm.discardCheckout.mockRejectedValue(new Error("Version draft-1 is the only version of workflow 'Laptop'; discarding it would delete the workflow. Use deleteWorkflow() to do that."))
      const { error } = await run(Discard, ['Laptop'])
      expect(error?.message).toContain('Use deleteWorkflow() to do that.')
      expect(suggestions(error)[0]).toBe('nex has no command that deletes a workflow: deleteWorkflow() is a function of the core library, not a nex command.')
      expect((error as { oclif?: { exit?: number } }).oclif?.exit).toBe(1)
    })

    it('adds nothing to any other failure', async () => {
      mockWm.checkout.mockRejectedValue(new Error("Workflow 'Laptop' could not be checked out (no draft was returned)"))
      expect(suggestions((await run(Checkout, ['Laptop'])).error)).toEqual([])
    })
  })
})
