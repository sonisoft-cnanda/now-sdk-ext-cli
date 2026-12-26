/* eslint-disable perfectionist/sort-objects */

import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { flowRunHints, writeHints } from '../../common/hints.js'
import { jsonObjectFlag } from '../../common/json-flag.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowTest extends AuthenticatedCommand<typeof FlowTest> {

  static args = {}
  static description = 'Sends the current definition of the flow and the trigger values in --output-map to the API behind the ' +
    'Test button of Flow Designer, and returns the context id of the test run. The flow need not be ' +
    'published; nex flow run needs a published flow and takes inputs instead of trigger values.\n\n' +
    'The test really runs the flow: records it creates or changes are kept, and --read-only, --deny-write and ' +
    '--deny-execute each refuse it. The result holds the context id, not the outcome: read that with nex flow ' +
    'details or nex flow status. A test that could not be started is reported with success false, and the ' +
    'command exits 1, with the result still printed. --flow-id takes a sys_id or a scoped name, and the ' +
    'transaction scope comes from the flow definition unless --scope is given.'
  static examples = [
    {
      description: 'Test a flow by sys_id',
      command: '<%= config.bin %> <%= command.id %> --flow-id 887dda5583237210fdb8f7b6feaad32c --output-map \'{"current":"0ecd7552db252200a6a2b31be0b8f5e6","table_name":"change_request"}\'',
    },
    {
      description: 'Test a flow by scoped name with explicit scope',
      command: '<%= config.bin %> <%= command.id %> -f x_myapp.my_flow -o \'{"current":"abc123","table_name":"incident"}\' --scope x_myapp',
    },
    {
      description: 'Test with JSON output',
      command: '<%= config.bin %> <%= command.id %> -f 887dda5583237210fdb8f7b6feaad32c -o \'{"current":"abc123"}\' --json',
    },
  ]
  static flags = {
    'flow-id': Flags.string({
      char: 'f',
      description: 'Flow sys_id or scoped name (e.g. x_myapp.my_flow)',
      required: true,
    }),
    'output-map': Flags.string({
      char: 'o',
      description: 'JSON mapping of trigger output variable names to test values (e.g. \'{"current":"<sys_id>","table_name":"change_request"}\')',
      required: true,
    }),
    'scope': Flags.string({
      description: 'Scope sys_id for transaction scope (auto-resolved from flow definition if omitted)',
      required: false,
    }),
    'synchronous': Flags.boolean({
      description: 'Run the test synchronously (default: true). Turn it off with --no-synchronous.',
      required: false,
      default: true,
      allowNo: true,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['test flow', 'draft flow', 'unpublished flow', 'trigger record', 'flow designer'],
    output: '{success, contextId, errorCode, errorMessage, rawResponse}',
    seeAlso: ['flow details', 'flow status', 'flow logs', 'flow copy'],
    useFor: [
      'trying a flow before publishing it',
      'testing a record-triggered flow against a chosen record',
      'running a draft flow again after changing it',
    ],
    useInstead: [
      {command: 'flow run', for: 'a published flow, by scoped name, with inputs'},
      {command: 'flow debug run', for: "pausing at a step and reading every step's data"},
      {command: 'flow subflow', for: 'running a published subflow'},
      {command: 'flow definition', for: 'reading the flow without running it'},
      {command: 'atf', for: 'running Automated Test Framework tests'},
      {command: 'flow test-record', for: 'a flow with a record trigger, or a subflow: it takes only the record or the inputs, works out the trigger values, and with --wait says whether the run passed'},
      {command: 'flow action-type test', for: 'a custom action'},
    ],
  }
static summary = 'Run a flow in its saved state, published or not, as the Test button does.'

  /** Before the credential is looked for: an --output-map that is not a JSON object is a mistake in the command line. */
  protected checkInput(): void {
    this.readOutputMap();
  }

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowTest);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      const outputMap = this.readOutputMap();

      // Constructor scope sets the auth/session context; testFlow scope sets the transaction scope
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Testing flow: ${flags['flow-id']} (${flags.synchronous ? 'synchronous' : 'asynchronous'})`);

      const result = await flowManager.testFlow({
        flowId: flags['flow-id'],
        outputMap,
        scope: flags.scope,
        runOnThread: flags.synchronous,
      });

      const lines = displayService.formatTestResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      writeHints([...flowRunHints((result as {contextId?: unknown}).contextId, 'nex', {failed: !result.success})]);

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error testing flow.", error as Error);
      this.error(error as Error);
    }

    // A test that could not be started is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }

  private readOutputMap(): Record<string, string> {
    return jsonObjectFlag('output-map', this.flags['output-map'] as string, '{"current":"<sys_id>","table_name":"incident"}') as Record<string, string>;
  }
}
