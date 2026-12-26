/* eslint-disable perfectionist/sort-objects */

import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowDetails extends AuthenticatedCommand<typeof FlowDetails> {

  static args = {}
  static description = 'Returns the state and runtime of the run, whether it was a test run, who it ran as and what triggered ' +
    'it, then each action and subflow step in order with its state, runtime, error, inputs and outputs, and ' +
    'the outputs of the flow itself. This is the fullest view of one run, and the one to open after nex flow ' +
    'test or nex flow run.\n\n' +
    'It reads the ProcessFlow operations API that Flow Designer uses for its execution view, with a GET, so ' +
    'it works under --read-only. The step report exists only when flow operations logging was on for the run; ' +
    'when it is not available the result carries a note saying why, and only the run-level fields. ' +
    '--include-definition adds the flow definition snapshot to --json. The text output shows display values ' +
    'and leaves out log messages, which are in nex flow logs.'
  static examples = [
    {
      description: 'Get execution details after testing a flow',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567',
    },
    {
      description: 'Get details with explicit scope',
      command: '<%= config.bin %> <%= command.id %> -c d4e5f6789012345678abcdef01234567 --scope x_myapp',
    },
    {
      description: 'Get details with JSON output for scripting',
      command: '<%= config.bin %> <%= command.id %> -c d4e5f6789012345678abcdef01234567 --json',
    },
  ]
  static flags = {
    'context-id': Flags.string({
      char: 'c',
      description: 'Flow context sys_id returned by flow test, flow run, flow subflow, or flow action',
      required: true,
    }),
    'scope': Flags.string({
      description: 'Scope sys_id for the ProcessFlow API transaction scope parameter',
      required: false,
    }),
    'include-definition': Flags.boolean({
      char: 'd',
      description: 'Include the full flow definition snapshot in the response',
      required: false,
      default: false,
    }),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['execution details', 'step results', 'diagnose flow', 'operations view', 'why did it fail'],
    output: '{success, contextId, flowContext{name, state, runTime, isTestRun, executedAs, ...}, flowReport{actionOperationsReports, subflowOperationsReports, operationsOutput, ...}, flowReportAvailabilityDetails, flowDefinition, errorMessage, rawResponse}',
    seeAlso: ['flow logs', 'flow status', 'flow error', 'flow definition'],
    useFor: [
      'why a flow run failed, and at which step',
      'the inputs and outputs of each step of a run',
      'who ran a flow and what triggered it',
    ],
    useInstead: [
      {command: 'flow status', for: 'only whether the run has finished'},
      {command: 'flow logs', for: 'the log messages of the run'},
      {command: 'flow definition', for: 'what the flow is made of, with no run involved'},
      {command: 'flow debug run', for: 'stopping a new run at a step to inspect it'},
      {command: 'flow report', for: 'only the failed steps, each with its error message, also when the step report is not available'},
      {command: 'flow runs', for: 'finding the context id of a run'},
      {command: 'flow outputs', for: 'only the final output values of the run'},
      {command: 'flow why', for: 'a flow that did not run at all for a record'},
    ],
  }
  static summary = 'Show what each step of one flow run did: state, timing, inputs and outputs.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowDetails);
    const displayService = new FlowDisplayService();

    try {
      // No scope in constructor — getFlowContextDetails uses the ProcessFlow REST API directly
      const flowManager = new FlowManager(this.instance);

      this.log(`Retrieving execution details for context: ${flags['context-id']}`);

      const result = await flowManager.getFlowContextDetails(
        flags['context-id'],
        flags.scope,
        flags['include-definition'],
      );

      const lines = displayService.formatDetailsResult(result, flags.json);
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error retrieving flow execution details.", error as Error);
      this.error(error as Error);
    }
  }
}
