/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowCancel extends AuthenticatedCommand<typeof FlowCancel> {

  static args = {}
  static description = 'Calls sn_fd.FlowAPI.cancel for the run, with --reason as the cancellation reason ("Cancelled via ' +
    'FlowManager" when omitted). It is meant for a run in the QUEUED, IN_PROGRESS or WAITING state.\n\n' +
    'The result says whether the instance accepted the cancel. A cancel the instance rejects is reported with ' +
    'success false, and the command exits 1, with the result still printed. nex flow status shows the state ' +
    'of the run afterwards. The cancel is sent by a background script, so --read-only and --deny-execute refuse it. A debug run is ended with nex flow debug ' +
    'cancel, which --deny-execute does not refuse.'
  static examples = [
    {
      description: 'Cancel a running flow',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567',
    },
    {
      description: 'Cancel with a reason',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567 --reason "No longer needed"',
    },
  ]
  static flags = {
    'context-id': Flags.string({
      char: 'c',
      description: 'sys_id of the flow run (32 hexadecimal characters), as returned by nex flow run, test, subflow or action',
      required: true,
    }),
    'reason': Flags.string({
      char: 'r',
      description: 'Cancellation reason (default: "Cancelled via FlowManager")',
      required: false,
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
    keywords: ['stop flow', 'abort', 'kill flow', 'terminate run'],
    output: '{success, contextId, errorMessage, rawScriptResult}',
    seeAlso: ['flow status', 'flow logs', 'flow debug cancel'],
    useFor: [
      'stopping a flow run that is still going',
      'ending a run that is stuck waiting',
    ],
    useInstead: [
      {command: 'flow debug cancel', for: 'ending a debug run started with nex flow debug'},
      {command: 'flow message', for: 'resuming a waiting run instead of ending it'},
      {command: 'transaction kill', for: 'stopping a running transaction on a node, which is not a flow run'},
    ],
  }
static summary = 'Cancel one queued, running or waiting flow run by its context id.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowCancel);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Cancelling flow context: ${flags['context-id']}`);

      const result = await flowManager.cancelFlow(flags['context-id'], flags.reason);

      const lines = displayService.formatCancelResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error cancelling flow.", error as Error);
      this.error(error as Error);
    }

    // A cancel the instance rejected is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }
}
