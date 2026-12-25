import {Errors, Flags} from '@oclif/core'
import {FlowExecutionReporter, type ListFlowExecutionsResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {FlowAuthoringCommand, optionalFlowFlag, requireSysIdFlag, SYS_ID} from '../../common/flow-authoring-command.js'
import {writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowRuns extends FlowAuthoringCommand<typeof FlowRuns> {
  static description = 'Without a filter it lists the runs of every flow, custom action tests included. --flow, --record and ' +
    '--active narrow it and can be combined. Returns --limit runs (50 by default, 1000 at most) and says when ' +
    'there are more; there is no paging.\n\n' +
    'Times are UTC. No runs does not prove that the flow never ran: the platform may have cleaned up old ' +
    'runs, and runs you may not read are not listed. The first column is the context id that nex flow report, ' +
    'details and logs take.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note"',
    '<%= config.bin %> <%= command.id %> --record 0123456789abcdef0123456789abcdef --active --json',
  ]
  static flags = {
    active: Flags.boolean({description: 'Only unfinished runs (queued, in progress, waiting, paused).'}),
    flow: optionalFlowFlag,
    limit: Flags.integer({default: 50, description: 'Runs to list, 1 to 1000.', max: 1000, min: 1}),
    record: Flags.string({description: 'Only runs for this source record sys_id.'}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['flow executions', 'sys_flow_context', 'run history', 'context id', 'running flows', 'stuck flows'],
    output: '{success, executions[{sysId, name, state, createdUtc, runTimeMs, sourceRecord, errorMessage}], hasMore}: sysId is the context id',
    seeAlso: ['flow report', 'flow why', 'flow cancel'],
    useFor: [
      'the latest runs of a flow, and which failed',
      'which flows ran for a record',
      'runs that are still going or waiting (--active)',
    ],
    useInstead: [
      {command: 'flow report', for: 'one run in depth, with the step that failed'},
      {command: 'flow status', for: 'the state of one run whose context id you have'},
      {command: 'flow details', for: 'the steps of one run'},
      {command: 'flow why', for: 'why there is no run for a record'},
      {command: 'flow debug list', for: 'debug runs'},
    ],
  }
  static summary = 'List flow runs, newest first: context id, state, start time, duration and error.'

  protected checkInput(): void {
    super.checkInput()
    requireSysIdFlag('record', this.flags.record, 'The sys_id of a task by its number: nex task find --number INC0010001')
  }

  public async run(): Promise<ListFlowExecutionsResult> {
    const {flags} = this
    const flowSysId = flags.flow === undefined ? undefined : await this.resolveFlowSysId(flags.flow)
    const result = await new FlowExecutionReporter(this.instance).listFlowExecutions({
      activeOnly: flags.active, flowSysId, limit: flags.limit, sourceRecord: flags.record,
    })
    if (!result.success) {
      throw new Errors.CLIError(`Could not list flow runs: ${result.errorMessage ?? 'unknown error'}`, {code: 'list_failed', exit: 1})
    }

    this.print(new FlowAuthoringDisplayService().executions(result.executions, result.hasMore))
    // The run a reader most likely wants next: the newest that failed, else the newest.
    const next = result.executions.find(run => run.state === 'ERROR' || run.errorMessage) ?? result.executions[0]
    if (next && SYS_ID.test(next.sysId)) writeHints([`one run, with the step that failed if any: nex flow report --context-id ${next.sysId}${this.connection()}`])
    return result
  }
}
