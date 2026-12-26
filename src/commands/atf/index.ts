 
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable perfectionist/sort-objects */
 
import {Args, Command, Flags} from '@oclif/core'
import {  ATFTestExecutor, Logger, NowStringUtil, ReferenceLink, TestResult } from '@sonisoft/now-sdk-ext-core';

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { isNilOrEmpty } from '../../common/utils.js';
import {
  AtfResultFormatterService,
  TestSuiteExecutionRequest,
  TestSuiteExecutionResponse,
  TestSuiteExecutionResult,
} from '../../services/atf-result-formatter.service.js'

// Extend ATFTestExecutor with test suite methods
interface ExtendedATFTestExecutor extends ATFTestExecutor {
  executeTestSuite(testSuiteSysId: string, options?: Partial<TestSuiteExecutionRequest>): Promise<TestSuiteExecutionResponse>;
  executeTestSuiteAndWait(testSuiteSysId: string, options?: Partial<TestSuiteExecutionRequest>, pollIntervalMs?: number): Promise<TestSuiteExecutionResult>;
  executeTestSuiteByName(testSuiteName: string, options?: Partial<TestSuiteExecutionRequest>): Promise<TestSuiteExecutionResponse>;
  executeTestSuiteByNameAndWait(testSuiteName: string, options?: Partial<TestSuiteExecutionRequest>, pollIntervalMs?: number): Promise<TestSuiteExecutionResult>;
}

export class Atf extends AuthenticatedCommand<typeof Atf> {

  static args = {
  }
  static description = 'Runs one test (--test-id) or one suite (--suite-id or --suite-name) and waits for it to finish; exactly ' +
    'one of the three is required. A single test returns its sys_atf_test_result record: status, run time and ' +
    'output. A suite returns its sys_atf_test_suite_result record, with counts of tests that passed, failed, ' +
    'were skipped or had errors, and not the result of each test.\n\n' +
    'The exit code is 1 when a suite has failures or errors, and when a single test did not succeed in text ' +
    'mode; with --json a failed single test still exits 0, so read status. There is no timeout: the command ' +
    'waits until the instance reports the run complete, polling a suite every --poll-interval (5000 ms by ' +
    'default). The browser, OS, --performance and --cloud flags apply to suites only.\n\n' +
    'Tests run for real on the instance and can create and change records. A run needs write permission, and ' +
    'a single test also execute, so --read-only refuses it.'
  static examples = [
    {
      description: 'Execute a single ATF test by sys_id',
      command: '<%= config.bin %> <%= command.id %> --test-id f717a8c783103210621e78c6feaad396',
    },
    {
      description: 'Execute a test suite by sys_id and wait for completion',
      command: '<%= config.bin %> <%= command.id %> --suite-id e077e00b83103210621e78c6feaad383 --wait',
    },
    {
      description: 'Execute a test suite by name',
      command: '<%= config.bin %> <%= command.id %> --suite-name "Smoke Tests"',
    },
    {
      description: 'Execute with specific browser configuration',
      command: '<%= config.bin %> <%= command.id %> --suite-id e077e00b83103210621e78c6feaad383 --browser chrome',
    },
    {
      description: 'Execute as performance test with JSON output for CI/CD',
      command: '<%= config.bin %> <%= command.id %> --suite-id e077e00b83103210621e78c6feaad383 --performance --json',
    },
    {
      description: 'Execute with custom poll interval (10 seconds)',
      command: '<%= config.bin %> <%= command.id %> --suite-id e077e00b83103210621e78c6feaad383 --poll-interval 10000',
    },
  ]
  static flags = {
    'test-id': Flags.string({
      char: 't',
      description: 'Test sys_id to execute',
      required: false,
      exclusive: ['suite-id', 'suite-name']
    }),
    'suite-id': Flags.string({
      char: 's',
      description: 'Test Suite sys_id to execute',
      required: false,
      exclusive: ['test-id', 'suite-name']
    }),
    'suite-name': Flags.string({
      char: 'n',
      description: 'Test Suite name to execute',
      required: false,
      exclusive: ['test-id', 'suite-id']
    }),
    'wait': Flags.boolean({
      char: 'w',
      description: 'Wait for the suite to complete and return its results (default: true; there is no flag to turn it off)',
      required: false,
      default: true
    }),
    'poll-interval': Flags.integer({
      char: 'p',
      description: 'Polling interval in milliseconds while waiting for a suite',
      required: false,
      default: 5000
    }),
    'browser': Flags.string({
      char: 'b',
      description: 'Browser name for a suite run (e.g., chrome, firefox)',
      required: false
    }),
    'browser-version': Flags.string({
      description: 'Browser version for a suite run',
      required: false
    }),
    'os-name': Flags.string({
      description: 'Operating system name for a suite run',
      required: false
    }),
    'os-version': Flags.string({
      description: 'Operating system version for a suite run',
      required: false
    }),
    'performance': Flags.boolean({
      description: 'Run the suite as a performance run',
      required: false,
      default: false
    }),
    'cloud': Flags.boolean({
      description: 'Run the suite in the cloud',
      required: false,
      default: false
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false
    })
  }
static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['automated test framework', 'tests', 'test suite', 'regression', 'ci'],
    output: 'test: the sys_atf_test_result record {sys_id, test_name, status, run_time, output, test, ...}; suite: the sys_atf_test_suite_result record {sys_id, status, success, success_count, failure_count, skip_count, error_count, run_time, start_time, end_time, test_suite, ...}',
    seeAlso: ['flow test', 'query', 'exec'],
    useFor: [
      'running one ATF test and getting pass or fail',
      'running a test suite after a change, for example in CI',
      'checking that a change did not break existing tests',
    ],
    useInstead: [
      {command: 'flow test', for: 'testing a Flow Designer flow'},
      {command: 'query', for: 'finding the sys_id of a test or suite (sys_atf_test, sys_atf_test_suite), or the result of each test in a suite (sys_atf_test_result)'},
      {command: 'exec', for: 'running a script of your own rather than an ATF test'},
    ],
  }
static summary = 'Run an ATF test or test suite on the instance, wait for it, and report the result.'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Atf);
    const resultFormatter = new AtfResultFormatterService();

    // Validate that at least one execution option is provided
    if (isNilOrEmpty(flags['test-id']) && isNilOrEmpty(flags['suite-id']) && isNilOrEmpty(flags['suite-name'])) {
      this.error('You must specify either --test-id, --suite-id, or --suite-name');
      return;
    }

    try {
      const executor: ExtendedATFTestExecutor = new ATFTestExecutor(this.instance) as ExtendedATFTestExecutor;

      // Execute single test
      if (!isNilOrEmpty(flags['test-id'])) {
        this.log(`Executing ATF test: ${flags['test-id']}`);
        const result: TestResult = await executor.executeTest(flags['test-id'] as string);

        if (!result) {
          this.error('Failed to execute test or retrieve test results.');
          return;
        }

        const lines = resultFormatter.formatTestResult(result, flags.json);
        for (const line of lines) {
          flags.json ? console.log(line) : this.log(line);
        }

        if (!flags.json && result.status !== 'success') {
          this.exit(1);
        }
      }
      // Execute test suite by sys_id
      else if (!isNilOrEmpty(flags['suite-id'])) {
        this.log(`Executing ATF test suite by sys_id: ${flags['suite-id']}`);
        const options = resultFormatter.buildExecutionOptions(flags);

        if (flags.wait) {
          const result: TestSuiteExecutionResult = await executor.executeTestSuiteAndWait(
            flags['suite-id'] as string, options, flags['poll-interval']
          );

          if (!result) {
            this.error('Failed to execute test suite or retrieve results.');
            return;
          }

          const lines = resultFormatter.formatTestSuiteResult(result, flags.json);
          for (const line of lines) {
            flags.json ? console.log(line) : this.log(line);
          }

          if (Number.parseInt(result.failure_count || '0', 10) > 0 || Number.parseInt(result.error_count || '0', 10) > 0) {
            this.exit(1);
          }
        }
      }
      // Execute test suite by name
      else if (!isNilOrEmpty(flags['suite-name'])) {
        this.log(`Executing ATF test suite by name: ${flags['suite-name']}`);
        const options = resultFormatter.buildExecutionOptions(flags);

        if (flags.wait) {
          const result: TestSuiteExecutionResult = await executor.executeTestSuiteByNameAndWait(
            flags['suite-name'] as string, options, flags['poll-interval']
          );

          if (!result) {
            this.error('Failed to execute test suite or retrieve results.');
            return;
          }

          const lines = resultFormatter.formatTestSuiteResult(result, flags.json);
          for (const line of lines) {
            flags.json ? console.log(line) : this.log(line);
          }

          if (Number.parseInt(result.failure_count || '0', 10) > 0 || Number.parseInt(result.error_count || '0', 10) > 0) {
            this.exit(1);
          }
        }
      }

    } catch (error) {
      this._logger.error("Error occurred when executing ATF test/suite.", error as Error);
      this.error(error as Error);
    }
  }
}
