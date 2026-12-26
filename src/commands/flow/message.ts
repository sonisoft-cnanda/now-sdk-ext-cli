/* eslint-disable perfectionist/sort-objects */
 
import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowMessage extends AuthenticatedCommand<typeof FlowMessage> {

  static args = {}
  static description = 'Calls sn_fd.FlowAPI.sendMessage for the run with --message and, when given, --payload. It is for a run ' +
    'in the WAITING state, for example one paused at a Wait for Message step. --payload is passed through as ' +
    'text.\n\n' +
    'The result says whether the instance accepted the message, not whether the flow resumed: check with nex ' +
    'flow status. A message the instance rejects is reported with success false, and the command exits 1, ' +
    'with the result still printed. The message is sent by a background script, so --read-only and ' +
    '--deny-execute refuse it.'
  static examples = [
    {
      description: 'Send a message to resume a waiting flow',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567 --message "approved"',
    },
    {
      description: 'Send a message with a JSON payload',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567 --message "data_ready" --payload \'{"status":"ok"}\'',
    },
  ]
  static flags = {
    'context-id': Flags.string({
      char: 'c',
      description: 'sys_id of the flow run (32 hexadecimal characters), as returned by nex flow run, test, subflow or action',
      required: true,
    }),
    'message': Flags.string({
      char: 'm',
      description: 'Message to send to the flow',
      required: true,
    }),
    'payload': Flags.string({
      char: 'p',
      description: 'Optional payload to send with the message, passed as text (for example a JSON string)',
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
    keywords: ['resume flow', 'wait for message', 'sendMessage', 'paused flow', 'unblock'],
    output: '{success, contextId, errorMessage, rawScriptResult}',
    seeAlso: ['flow status', 'flow cancel', 'flow details'],
    useFor: [
      'resuming a flow that is paused at a Wait for Message step',
      'passing data to a waiting flow run',
    ],
    useInstead: [
      {command: 'flow cancel', for: 'ending a waiting run instead of resuming it'},
      {command: 'flow status', for: 'checking that the run is WAITING first'},
      {command: 'flow debug resume', for: 'continuing a debug run that is paused at a breakpoint'},
    ],
  }
static summary = 'Send a message to a flow run that is waiting, so that it resumes.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowMessage);
    const displayService = new FlowDisplayService();
    let failed = false;

    try {
      const flowManager = new FlowManager(this.instance, flags.scope);

      this.log(`Sending message to flow context: ${flags['context-id']}`);

      const result = await flowManager.sendFlowMessage(
        flags['context-id'],
        flags.message,
        flags.payload,
      );

      const lines = displayService.formatMessageResult(result, flags.json ?? false);
      for (const line of lines) {
        (flags.json ?? false) ? console.log(line) : this.log(line);
      }

      failed = !result.success;
    } catch (error) {
      this._logger.error("Error sending flow message.", error as Error);
      this.error(error as Error);
    }

    // A message the instance rejected is a failure of the command: it used to exit 0 with success: false.
    if (failed) this.exit(1);
  }
}
