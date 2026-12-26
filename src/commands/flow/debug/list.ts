import {Flags} from '@oclif/core'
import {FlowDebugger, type FlowDebugSessionSummary} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {FlowDebugCommand} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

/** The most runs one read returns: core refuses more. */
const MAX_LIMIT = 500

export default class FlowDebugList extends FlowDebugCommand<typeof FlowDebugList> {
  static description = `Reads sys_flow_context for runs the debugger started that have not ended, newest first, 50 unless --limit.

A run left paused, by a crashed terminal or an agent that never cancelled, holds a flow context open. Find it here and end it with nex flow debug cancel. Without --created-by, runs started by any user are listed. Each row has the context id, state, start time, user and flow name. Runs that have ended (COMPLETE, CANCELLED, ERROR) are not listed. Nothing is changed.

The instance does not report how many open runs there are in all, and there is no --offset. A text list that reaches --limit says that older open runs may exist; --json is the array of runs, so compare its length with --limit: as long as it is, more may exist.`
  static examples = [
    '<%= config.bin %> <%= command.id %>',
    '<%= config.bin %> <%= command.id %> --created-by admin --limit 10 --json',
  ]
  static flags = {
    'created-by': Flags.string({description: 'Only runs started by this user name (sys_created_by). Default: any user.'}),
    limit: Flags.integer({default: 50, description: 'At most this many runs, newest first (1 to 500).', max: MAX_LIMIT, min: 1}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['debug flow', 'open debug sessions', 'paused runs', 'leftover runs', 'workflow studio debug'],
    output: '[{contextId, flowName, flowSysId, state, createdBy, createdOn}]',
    seeAlso: ['flow debug cancel', 'flow debug inspect', 'flow debug'],
    useFor: [
      'finding debug runs that were left open',
      'the context id of a run to continue or cancel',
      'checking that nothing is left paused after a debugging session',
    ],
    useInstead: [
      {command: 'flow debug inspect', for: 'the state and step data of one run'},
      {command: 'flow debug cancel', for: 'ending a run found here'},
      {command: 'query', for: 'ordinary flow runs: --table sys_flow_context; this lists only runs the debugger started'},
    ],
  }
  static summary = 'List the debug runs still open on the instance: paused, waiting or running.'

  public async run(): Promise<FlowDebugSessionSummary[]> {
    const sessions = await new FlowDebugger(this.instance).listSessions({createdBy: this.flags['created-by'], limit: this.flags.limit})
    this.print(new FlowDebugDisplayService().sessions(sessions, {limit: this.flags.limit, max: MAX_LIMIT}))
    return sessions
  }
}
