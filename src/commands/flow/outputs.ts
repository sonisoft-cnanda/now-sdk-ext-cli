/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowOutputs extends AuthenticatedCommand<typeof FlowOutputs> {

  static args = {}
  static description = 'Returns the name and value of each output of the run, as sn_fd.FlowAPI.getOutputs reports them, with ' +
    'every value converted to a string. Use it to collect the outputs of a run later, for example one started ' +
    'with --mode background, once nex flow status shows it COMPLETE.\n\n' +
    'It returns the outputs and nothing else: no state and no step data. When the instance cannot return ' +
    'outputs for the context, the result has success false with the message from the instance, and the ' +
    'command still exits 0. The read is done by a background script, so --read-only and --deny-execute refuse ' +
    'it; nex flow details shows the outputs of a flow without one.'
  static examples = [
    {
      description: 'Get flow outputs',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567',
    },
    {
      description: 'Get outputs as JSON',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567 --json',
    },
  ]
  static flags = {
    'context-id': Flags.string({
      char: 'c',
      description: 'sys_id of the flow run (32 hexadecimal characters), as returned by nex flow run, test, subflow or action',
      required: true,
    }),
    'scope': Flags.string({
      description: 'Scope the background script runs in (default: global)',
      required: false,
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
    keywords: ['flow outputs', 'return values', 'result of a flow', 'getOutputs'],
    output: '{success, contextId, outputs, errorMessage, rawScriptResult}',
    seeAlso: ['flow status', 'flow details', 'flow error'],
    useFor: [
      'the values a finished flow, subflow or action run returned',
      'collecting the outputs of a run that was started in the background',
    ],
    useInstead: [
      {command: 'flow status', for: 'whether the run has finished'},
      {command: 'flow details', for: 'the inputs and outputs of every step, not only the final outputs'},
      {command: 'flow error', for: 'why the run failed'},
      {command: 'flow definition', for: 'the outputs a flow declares, without a run'},
    ],
  }
static summary = 'Get the output values of one flow, subflow or action run by its context id.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowOutputs);
    const displayService = new FlowDisplayService();

    try {
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Retrieving flow outputs: ${flags['context-id']}`);

      const result = await flowManager.getFlowOutputs(flags['context-id']);

      const lines = displayService.formatOutputsResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error getting flow outputs.", error as Error);
      this.error(error as Error);
    }
  }
}
