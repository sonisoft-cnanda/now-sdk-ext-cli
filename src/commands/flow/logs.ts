/* eslint-disable perfectionist/sort-objects */

import { Flags } from '@oclif/core'
import { FlowManager } from '@sonisoft/now-sdk-ext-core'

import { AuthenticatedCommand } from '../../common/authenticated-command.js'
import { type CommandGuide } from '../../common/command-guide.js'
import { FlowDisplayService } from '../../services/flow-display.service.js'

export class FlowLogs extends AuthenticatedCommand<typeof FlowLogs> {

  static args = {}
  static description = 'Returns up to --limit entries (100 by default) from sys_flow_log for the run, in execution order with ' +
    'the oldest first; --order desc reverses it. Each entry has its level, the action it came from, the ' +
    'message and the time. This is where error messages, step log output and cancellation reasons are ' +
    'written.\n\n' +
    'The instance does not report how many entries the run has in all, and there is no --offset. A read that ' +
    'reaches --limit says that more entries may exist, under the list and as more in --json: raise --limit, or ' +
    'use --order desc for the newest.\n\n' +
    'The text output names the level (ERROR, WARN, INFO, DEBUG); --json keeps the stored number: 2 error, 1 ' +
    'warning, 0 information, -1 debug. A run can have no entries: a simple run that succeeded, or one whose ' +
    'flow reporting level is off. It is a Table API read, so it works under --read-only.'
  static examples = [
    {
      description: 'Get flow execution logs',
      command: '<%= config.bin %> <%= command.id %> --context-id d4e5f6789012345678abcdef01234567',
    },
    {
      description: 'Get latest 10 log entries in reverse order',
      command: '<%= config.bin %> <%= command.id %> -c d4e5f6789012345678abcdef01234567 --limit 10 --order desc',
    },
    {
      description: 'Get logs with JSON output for scripting',
      command: '<%= config.bin %> <%= command.id %> -c d4e5f6789012345678abcdef01234567 --json',
    },
  ]
  static flags = {
    'context-id': Flags.string({
      char: 'c',
      description: 'Flow context sys_id returned by flow test, flow run, flow subflow, or flow action',
      required: true,
    }),
    'limit': Flags.integer({
      char: 'l',
      description: 'Maximum number of log entries to return, 1 or more. Default 100',
      required: false,
      default: 100,
      min: 1,
    }),
    'order': Flags.option({
      char: 'o',
      description: 'Order direction: asc (oldest first) or desc (newest first)',
      required: false,
      default: 'asc' as const,
      options: ['asc', 'desc'] as const,
    })(),
    'json': Flags.boolean({
      char: 'j',
      description: 'Output results as JSON',
      required: false,
      default: false,
    }),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['flow log', 'sys_flow_log', 'error messages', 'step log', 'cancellation reason'],
    output: '{success, contextId, entries[{sysId, level, message, action, operation, order, createdOn, createdBy}], errorMessage, rawResponse, limit, more}: more is true when the read stopped at --limit',
    seeAlso: ['flow details', 'flow error', 'query syslog'],
    useFor: [
      'the error and warning messages of a flow run',
      'what a run logged at each step',
      'why a run was cancelled',
    ],
    useInstead: [
      {command: 'flow details', for: "each step's state, inputs and outputs"},
      {command: 'flow error', for: "only the run's error message"},
      {command: 'query syslog', for: 'the system log, which is not tied to one run'},
      {command: 'log', for: 'watching the system log live'},
      {command: 'flow report', for: 'the errors in the log joined to the step that raised each'},
      {command: 'flow runs', for: 'finding the context id of a run'},
      {command: 'flow why', for: 'a flow that did not run, and so has no log'},
    ],
  }
  static summary = 'Read the log entries one flow run wrote: level, step, message and time.'

  async run(): Promise<void> {
    const { flags } = await this.parse(FlowLogs);
    const displayService = new FlowDisplayService();

    try {
      // No scope in constructor — getFlowLogs queries sys_flow_log via Table API
      const flowManager = new FlowManager(this.instance);

      this.log(`Retrieving execution logs for context: ${flags['context-id']}`);

      const result = await flowManager.getFlowLogs(flags['context-id'], {
        limit: flags.limit,
        orderDirection: flags.order,
      });

      const lines = displayService.formatLogsResult(result, flags.json, {limit: flags.limit, order: flags.order});
      for (const line of lines) {
        flags.json ? console.log(line) : this.log(line);
      }

    } catch (error) {
      this._logger.error("Error retrieving flow logs.", error as Error);
      this.error(error as Error);
    }
  }
}
