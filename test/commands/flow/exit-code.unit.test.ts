/**
 * The exit code of the flow commands that do something: run, test, subflow, action, copy, cancel and message.
 * A result with success false used to be printed with exit code 0. Run in process with core replaced: nothing
 * here contacts an instance or reads a credential. The results are core's shapes (FlowModels.d.ts).
 *
 * stdout is what the commands wrote through console.log, which is where oclif's this.log ends up and where these
 * commands print their JSON document themselves.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type {
  CopyFlowOptions,
  ExecuteFlowByNameOptions,
  FlowCancelResult,
  FlowCopyResult,
  FlowExecutionResult,
  FlowSendMessageResult,
  FlowTestResult,
  ServiceNowInstance,
  TestFlowOptions,
} from '@sonisoft/now-sdk-ext-core'

const executeFlow = jest.fn<(options: ExecuteFlowByNameOptions) => Promise<FlowExecutionResult>>()
const executeSubflow = jest.fn<(options: ExecuteFlowByNameOptions) => Promise<FlowExecutionResult>>()
const executeAction = jest.fn<(options: ExecuteFlowByNameOptions) => Promise<FlowExecutionResult>>()
const testFlow = jest.fn<(options: TestFlowOptions) => Promise<FlowTestResult>>()
const copyFlow = jest.fn<(options: CopyFlowOptions) => Promise<FlowCopyResult>>()
const cancelFlow = jest.fn<(contextId: string, reason?: string) => Promise<FlowCancelResult>>()
const sendFlowMessage = jest.fn<(contextId: string, message: string, payload?: string) => Promise<FlowSendMessageResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  FlowManager: jest.fn().mockImplementation(() => ({ cancelFlow, copyFlow, executeAction, executeFlow, executeSubflow, sendFlowMessage, testFlow })),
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
const { FlowRun } = await import('../../../src/commands/flow/run.js')
const { FlowSubflow } = await import('../../../src/commands/flow/subflow.js')
const { FlowAction } = await import('../../../src/commands/flow/action.js')
const { FlowTest } = await import('../../../src/commands/flow/test.js')
const { FlowCopy } = await import('../../../src/commands/flow/copy.js')
const { FlowCancel } = await import('../../../src/commands/flow/cancel.js')
const { FlowMessage } = await import('../../../src/commands/flow/message.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
const CONTEXT = 'd4e5f6789012345678abcdef01234567'
const FLOW = '887dda5583237210fdb8f7b6feaad32c'
const SCOPE = '4a5a6115402946939ee48e3fe80f60f8'
let written: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; exit?: number; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, exit: (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit, stdout: written.join('\n') }
}

const ran: FlowExecutionResult = {
  contextId: CONTEXT, debugOutput: 'Flow completed', executionDate: '2026-01-05 10:00:00', flowObjectName: 'global.my_flow',
  flowObjectType: 'flow', outputs: { approved: 'true' }, rawScriptResult: null, success: true,
}
const runFailed: FlowExecutionResult = {
  errorMessage: 'Flow global.my_flow does not exist or is not published', flowObjectName: 'global.my_flow', flowObjectType: 'flow',
  rawScriptResult: null, success: false,
}
// A background run that was started: success is true and nothing about the outcome is known yet.
const started: FlowExecutionResult = { contextId: CONTEXT, flowObjectName: 'global.my_flow', flowObjectType: 'flow', rawScriptResult: null, success: true }

/** Each command with its arguments, the result of a success and of a failure, and what the failure prints. */
const cases: Array<{ argv: string[]; command: Runnable; failed: object; failure: string; mock: jest.Mock<(...args: never[]) => Promise<unknown>>; name: string; passed: object }> = [
  { argv: ['--name', 'global.my_flow'], command: FlowRun, failed: runFailed, failure: 'Error: Flow global.my_flow does not exist or is not published', mock: executeFlow as never, name: 'flow run', passed: ran },
  {
    argv: ['--name', 'global.my_subflow'], command: FlowSubflow, failed: { ...runFailed, flowObjectType: 'subflow' } satisfies FlowExecutionResult,
    failure: 'Status:         Failed', mock: executeSubflow as never, name: 'flow subflow', passed: { ...ran, flowObjectType: 'subflow' } satisfies FlowExecutionResult,
  },
  {
    argv: ['--name', 'global.create_record'], command: FlowAction, failed: { ...runFailed, flowObjectType: 'action' } satisfies FlowExecutionResult,
    failure: 'Status:         Failed', mock: executeAction as never, name: 'flow action', passed: { ...ran, flowObjectType: 'action' } satisfies FlowExecutionResult,
  },
  {
    argv: ['--flow-id', FLOW, '--output-map', '{"current":"abc123","table_name":"incident"}'], command: FlowTest,
    failed: { errorCode: 1, errorMessage: 'Flow definition could not be read', rawResponse: null, success: false } satisfies FlowTestResult,
    failure: 'Error: Flow definition could not be read', mock: testFlow as never, name: 'flow test',
    passed: { contextId: CONTEXT, errorCode: 0, rawResponse: null, success: true } satisfies FlowTestResult,
  },
  {
    argv: ['--source-flow-id', FLOW, '--name', 'Copy', '--target-scope', SCOPE], command: FlowCopy,
    failed: { errorCode: 1, errorMessage: 'Scope not found', rawResponse: null, success: false } satisfies FlowCopyResult,
    failure: 'Error: Scope not found', mock: copyFlow as never, name: 'flow copy',
    passed: { errorCode: 0, newFlowSysId: 'c'.repeat(32), rawResponse: null, success: true } satisfies FlowCopyResult,
  },
  {
    argv: ['--context-id', CONTEXT], command: FlowCancel,
    failed: { contextId: CONTEXT, errorMessage: 'Context is already complete', rawScriptResult: null, success: false } satisfies FlowCancelResult,
    failure: 'Failed to cancel flow.', mock: cancelFlow as never, name: 'flow cancel',
    passed: { contextId: CONTEXT, rawScriptResult: null, success: true } satisfies FlowCancelResult,
  },
  {
    argv: ['--context-id', CONTEXT, '--message', 'approved'], command: FlowMessage,
    failed: { contextId: CONTEXT, errorMessage: 'Context is not waiting', rawScriptResult: null, success: false } satisfies FlowSendMessageResult,
    failure: 'Failed to send message.', mock: sendFlowMessage as never, name: 'flow message',
    passed: { contextId: CONTEXT, rawScriptResult: null, success: true } satisfies FlowSendMessageResult,
  },
]

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe.each(cases)('nex $name', ({ argv, command, failed, failure, mock, passed }) => {
  it('exits 0 when the result reports success', async () => {
    mock.mockResolvedValue(passed)
    const { error } = await run(command, argv)
    expect(error).toBeUndefined()
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('exits 1 when the result reports failure, with the result still printed; it used to exit 0', async () => {
    mock.mockResolvedValue(failed)
    const { exit, stdout } = await run(command, argv)
    expect(exit).toBe(1)
    expect(stdout).toContain(failure)
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result', async () => {
    mock.mockResolvedValue(failed)
    const { exit, stdout } = await run(command, [...argv, '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual(failed)
  })
})

describe('nex flow run --mode background', () => {
  it('exits 0 for a run that was started and not waited for', async () => {
    executeFlow.mockResolvedValue(started)
    const { error, stdout } = await run(FlowRun, ['--name', 'global.my_flow', '--mode', 'background'])
    expect(error).toBeUndefined()
    expect(executeFlow).toHaveBeenCalledWith({ inputs: undefined, mode: 'background', quick: false, scopedName: 'global.my_flow' })
    expect(stdout).toContain(`Context ID:     ${CONTEXT}`)
  })
})
