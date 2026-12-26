/**
 * nex atf: the exit code, and --no-wait. A failed single test exited 1 in text mode and 0 with --json, and --wait
 * could not be turned off. Run in process with core replaced: nothing here contacts an instance or reads a
 * credential. The results are core's shapes (ATFTestExecutor.d.ts): TestResult, TestSuiteExecutionResult and
 * TestSuiteExecutionResponse.
 *
 * stdout is what the command wrote through console.log, which is where oclif's this.log ends up and where this
 * command prints its JSON document itself.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Command } from '@oclif/core'
import { captureOutput } from '@oclif/test'
import type { ServiceNowInstance, TestResult, TestSuiteExecutionRequest, TestSuiteExecutionResponse, TestSuiteExecutionResult } from '@sonisoft/now-sdk-ext-core'

type Options = Partial<TestSuiteExecutionRequest>
const executeTest = jest.fn<(testId: string) => Promise<TestResult>>()
const executeTestSuite = jest.fn<(suite: string, options?: Options) => Promise<TestSuiteExecutionResponse>>()
const executeTestSuiteByName = jest.fn<(suite: string, options?: Options) => Promise<TestSuiteExecutionResponse>>()
const executeTestSuiteAndWait = jest.fn<(suite: string, options?: Options, pollIntervalMs?: number) => Promise<TestSuiteExecutionResult>>()
const executeTestSuiteByNameAndWait = jest.fn<(suite: string, options?: Options, pollIntervalMs?: number) => Promise<TestSuiteExecutionResult>>()

jest.unstable_mockModule('@sonisoft/now-sdk-ext-core', () => ({
  ATFTestExecutor: jest.fn().mockImplementation(() => ({ executeTest, executeTestSuite, executeTestSuiteAndWait, executeTestSuiteByName, executeTestSuiteByNameAndWait })),
  isPolicyRefusal: () => false,
  Logger: jest.fn(),
  NowStringUtil: {},
  ReferenceLink: {},
  TestResult: {},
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
const { Atf } = await import('../../../src/commands/atf/index.js')

type Runnable = { run(argv: string[]): Promise<unknown> }
let written: string[]

async function run(command: Runnable, argv: string[]): Promise<{ error?: Error; exit?: number; stdout: string }> {
  const { error } = await captureOutput(async () => command.run(argv))
  return { error, exit: (error as undefined | { oclif?: { exit?: number } })?.oclif?.exit, stdout: written.join('\n') }
}

const TEST = 'f717a8c783103210621e78c6feaad396'
const SUITE = 'e077e00b83103210621e78c6feaad383'
const TRACKER = '1'.repeat(32)
const link = (table: string, value: string) => ({ link: `https://dev.service-now.com/api/now/table/${table}/${value}`, value })
const passedTest: TestResult = {
  end_time_millis: '1767607200000', execution_tracker: link('sys_execution_tracker', TRACKER), output: 'All steps passed',
  rollback_context: link('sys_rollback_context', '2'.repeat(32)), root_tracker_id: link('sys_execution_tracker', TRACKER), run_time: '00:00:10',
  status: 'success', sys_id: '3'.repeat(32), test: link('sys_atf_test', TEST), test_name: 'Verify login',
}
const failedTest: TestResult = { ...passedTest, output: 'Step 2 failed: field state is not 2', status: 'failure' }
const passedSuite: TestSuiteExecutionResult = {
  base_suite_result: link('sys_atf_test_suite_result', '4'.repeat(32)), end_time: '2026-01-05 10:01:00', error_count: '0',
  execution_tracker: link('sys_execution_tracker', TRACKER), failure_count: '0', number: 'TSR0001001', parent: '', run_time: '00:01:00',
  schedule_run: link('sys_atf_schedule_run', '5'.repeat(32)), skip_count: '0', start_time: '2026-01-05 10:00:00', status: 'success', success: 'true',
  success_count: '5', sys_id: '4'.repeat(32), test_suite: link('sys_atf_test_suite', SUITE),
}
const failedSuite: TestSuiteExecutionResult = { ...passedSuite, failure_count: '2', status: 'failure', success: 'false', success_count: '3' }
// What POST /api/sn_cicd/testsuite/run returns: the run is pending, and only its progress id is known.
const startedSuite: TestSuiteExecutionResponse = {
  error: '', links: { progress: { id: TRACKER, url: `https://dev.service-now.com/api/sn_cicd/progress/${TRACKER}` } }, percent_complete: 0,
  status: '0', status_detail: '', status_label: 'Pending', status_message: '',
}

beforeEach(() => {
  jest.clearAllMocks()
  written = []
  jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => { written.push(args.join(' ')) })
  executeTest.mockResolvedValue(passedTest)
  executeTestSuiteAndWait.mockResolvedValue(passedSuite)
  executeTestSuiteByNameAndWait.mockResolvedValue(passedSuite)
  executeTestSuite.mockResolvedValue(startedSuite)
  executeTestSuiteByName.mockResolvedValue(startedSuite)
})

afterEach(() => {
  jest.restoreAllMocks()
  process.exitCode = undefined
})

describe('nex atf --test-id', () => {
  it('exits 0 when the test succeeded, in text and --json mode', async () => {
    expect((await run(Atf, ['--test-id', TEST])).error).toBeUndefined()
    expect((await run(Atf, ['--test-id', TEST, '--json'])).error).toBeUndefined()
    expect(executeTest).toHaveBeenCalledWith(TEST)
  })

  it('exits 1 when the test did not succeed', async () => {
    executeTest.mockResolvedValue(failedTest)
    const { exit, stdout } = await run(Atf, ['--test-id', TEST])
    expect(exit).toBe(1)
    expect(stdout).toContain('Status: failure')
    expect(stdout).toContain('Step 2 failed: field state is not 2')
  })

  it('exits 1 with --json too, and stdout is still one JSON document: the result; it used to exit 0', async () => {
    executeTest.mockResolvedValue(failedTest)
    const { exit, stdout } = await run(Atf, ['--test-id', TEST, '--json'])
    expect(exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(stdout)).toEqual(failedTest)
  })

  it('refuses --no-wait as a usage error: a single test is always waited for', async () => {
    const { error, exit } = await run(Atf, ['--test-id', TEST, '--no-wait'])
    expect(exit).toBe(2)
    expect(error?.message).toContain('--no-wait applies to a suite')
    expect(executeTest).not.toHaveBeenCalled()
  })
})

describe('nex atf with a suite', () => {
  it('waits by default, and exits 0 when no test failed', async () => {
    const { error, stdout } = await run(Atf, ['--suite-id', SUITE])
    expect(error).toBeUndefined()
    expect(executeTestSuiteAndWait).toHaveBeenCalledWith(SUITE, { is_performance_run: false, run_in_cloud: false }, 5000)
    expect(executeTestSuite).not.toHaveBeenCalled()
    expect(stdout).toContain('✓ All tests passed!')
    expect((await run(Atf, ['--suite-name', 'Smoke Tests', '--wait'])).error).toBeUndefined()
    expect(executeTestSuiteByNameAndWait).toHaveBeenCalledWith('Smoke Tests', { is_performance_run: false, run_in_cloud: false }, 5000)
  })

  it('exits 1 when a test failed, in text and --json mode, with the result still printed', async () => {
    executeTestSuiteAndWait.mockResolvedValue(failedSuite)
    const text = await run(Atf, ['--suite-id', SUITE])
    expect(text.exit).toBe(1)
    expect(text.stdout).toContain('✗ 2 test(s) failed, 0 error(s)')
    written = []
    const json = await run(Atf, ['--suite-id', SUITE, '--json'])
    expect(json.exit).toBe(1)
    expect(process.exitCode).toBe(1)
    expect(JSON.parse(json.stdout)).toEqual(failedSuite)
  })

  it('exits 1 when the suite reports success false with no failed test, and does not say that all tests passed', async () => {
    executeTestSuiteByNameAndWait.mockResolvedValue({ ...passedSuite, status: 'canceled', success: 'false', success_count: '1' })
    const { exit, stdout } = await run(Atf, ['--suite-name', 'Smoke Tests'])
    expect(exit).toBe(1)
    expect(stdout).toContain('✗ The suite did not succeed (status: canceled)')
    expect(stdout).not.toContain('All tests passed')
  })
})

describe('nex atf --no-wait', () => {
  it('starts the suite, returns its progress id and exits 0; the flag used to be impossible to give', async () => {
    const { error, stdout } = await run(Atf, ['--suite-id', SUITE, '--no-wait', '--browser', 'chrome'])
    expect(error).toBeUndefined()
    expect(executeTestSuite).toHaveBeenCalledWith(SUITE, { browser_name: 'chrome', is_performance_run: false, run_in_cloud: false })
    expect(executeTestSuiteAndWait).not.toHaveBeenCalled()
    expect(stdout).toContain('=== Test Suite Started ===')
    expect(stdout).toContain(`Progress ID: ${TRACKER}`)
    expect(stdout).toContain('Status: Pending')
  })

  it('--json is one JSON document: what the instance returned for the start', async () => {
    const { error, stdout } = await run(Atf, ['--suite-name', 'Smoke Tests', '--no-wait', '--json'])
    expect(error).toBeUndefined()
    expect(executeTestSuiteByName).toHaveBeenCalledWith('Smoke Tests', { is_performance_run: false, run_in_cloud: false })
    expect(executeTestSuiteByNameAndWait).not.toHaveBeenCalled()
    expect(JSON.parse(stdout)).toEqual(startedSuite)
  })

  it('exits 1 when the instance reports that the start failed', async () => {
    const refused: TestSuiteExecutionResponse = { ...startedSuite, error: 'Test suite is not active', status: '3', status_label: 'Failed' }
    executeTestSuite.mockResolvedValue(refused)
    const { exit, stdout } = await run(Atf, ['--suite-id', SUITE, '--no-wait'])
    expect(exit).toBe(1)
    expect(stdout).toContain('Error: Test suite is not active')
    expect(stdout).toContain('✗ The suite was not started')
  })
})
