/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowError extends AuthenticatedCommand<typeof FlowError> {

  static args = {}
  static description = 'Returns the message that sn_fd.FlowAPI.getErrorMessage reports for the run, in flowErrorMessage; it is ' +
    'absent when the run has no error. errorMessage is something else: a failure of the lookup itself.\n\n' +
    'It returns that one message. For the step that failed and its inputs, use nex flow details; for ' +
    'everything the run logged, use nex flow logs. The read is done by a background script, so --read-only ' +
    'and --deny-execute refuse it.'
  static examples = [
    {
      description: 'Get flow error details',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567',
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
    keywords: ['flow error', 'failure reason', 'why did it fail', 'getErrorMessage'],
    output: '{success, contextId, flowErrorMessage, errorMessage, rawScriptResult}',
    seeAlso: ['flow details', 'flow logs', 'flow status'],
    useFor: [
      'the error message of a flow, subflow or action run that failed',
      'a one-line reason to report for a failed run',
    ],
    useInstead: [
      {command: 'flow details', for: 'which step failed, with its inputs and outputs'},
      {command: 'flow logs', for: 'every message the run logged, not only the final error'},
      {command: 'flow status', for: 'whether the run ended in ERROR at all'},
      {command: 'flow report', for: 'the error with the step that raised it; it only reads, and this runs a script'},
      {command: 'flow runs', for: 'the errors of many runs at once'},
      {command: 'flow why', for: 'a flow that did not run at all for a record'},
    ],
  }
static summary = 'Get the error message of one failed flow run by its context id.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowError);
    const displayService = new FlowDisplayService();

    try {
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Retrieving flow error: ${flags['context-id']}`);

      const result = await flowManager.getFlowError(flags['context-id']);

      const lines = displayService.formatErrorResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error getting flow error details.", error as Error);
      this.error(error as Error);
    }
  }
}
