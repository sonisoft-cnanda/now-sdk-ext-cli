/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowStatus extends AuthenticatedCommand<typeof FlowStatus> {

  static args = {}
  static description = 'Reads the sys_flow_context record of a run and returns whether it was found, its state (QUEUED, ' +
    'IN_PROGRESS, WAITING, COMPLETE, CANCELLED or ERROR), the flow name and the start and end times. It is ' +
    'the shortest answer to whether a run has finished: it has no outputs, no error text and no step data.\n\n' +
    'The context id is the 32-character sys_id that nex flow run, test, subflow and action return. An id that ' +
    'matches no run is reported as not found, with exit code 0. The read is done by a background script, so ' +
    '--read-only and --deny-execute refuse it; nex flow details reads the same run without one. --json also ' +
    'carries rawScriptResult.'
  static examples = [
    {
      description: 'Check flow execution status',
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
    keywords: ['flow context', 'sys_flow_context', 'is it finished', 'state', 'poll'],
    output: '{success, contextId, found, state, name, started, ended, errorMessage, rawScriptResult}',
    seeAlso: ['flow details', 'flow logs', 'flow outputs', 'flow error'],
    useFor: [
      'whether a flow run has finished, and how it ended',
      'polling a run that was started in background mode',
    ],
    useInstead: [
      {command: 'flow details', for: 'what each step did: state, timing, inputs and outputs, and who ran it'},
      {command: 'flow logs', for: 'the log messages the run wrote'},
      {command: 'flow outputs', for: 'the values the run returned'},
      {command: 'flow error', for: 'the error message of a failed run'},
      {command: 'flow report', for: 'which steps failed and why; it only reads, and this runs a script'},
      {command: 'flow runs', for: 'the state of many runs, or finding a context id'},
      {command: 'flow why', for: 'a flow that did not run at all for a record'},
    ],
  }
static summary = 'Show the state of one flow run by context id: state, name, started and ended.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowStatus);
    const displayService = new FlowDisplayService();

    try {
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Checking flow context status: ${flags['context-id']}`);

      const result = await flowManager.getFlowContextStatus(flags['context-id']);

      const lines = displayService.formatStatusResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error getting flow status.", error as Error);
      this.error(error as Error);
    }
  }
}
