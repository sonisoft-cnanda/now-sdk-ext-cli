import {Flags} from '@oclif/core'
import {FlowWhy, type FlowWhyResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {FlowAuthoringCommand, flowFlag, parseRecordRef} from '../../common/flow-authoring-command.js'
import {writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowWhyCommand extends FlowAuthoringCommand<typeof FlowWhyCommand> {
  static description = 'Checks whether the flow is published and active, whether its trigger covers the table of the record ' +
    '(parent tables included), whether the trigger condition matches the record as it is now, and which runs ' +
    'exist for the record. The verdict is eligible_now, would_not_run or undetermined, with the reasons.\n\n' +
    'It is evidence about now, not about the time of the event: a matching condition does not prove that the ' +
    'record was created or updated then, and eligible_now with no runs is what a record from before the ' +
    'publish looks like. A condition with a script or a change operator (changes to, changes from) is not ' +
    'tested. The condition is tested by a query; nothing is run.\n\n' +
    '--limit is the number of runs listed (10 by default, 100 at most). The exit code is 0 whatever the ' +
    'verdict.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --record incident:INC0010001',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --record incident:fedcba9876543210fedcba9876543210 --json',
  ]
  static flags = {
    flow: flowFlag,
    limit: Flags.integer({default: 10, description: 'Newest runs to list, 1 to 100.', max: 100, min: 1}),
    record: Flags.string({description: 'The record as <table>:<sys_id|number>, for example incident:INC0010001.', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['flow did not trigger', 'flow not firing', 'trigger condition', 'did not run', 'why did the flow run'],
    output: '{flow, record{table, sysId, label}, trigger, state{ok, checks[]}, tableCoverage, condition{value, tested, matched, groups[]}, referenceComparisons[], executions{count, latest[{sysId, state, createdOn, error}], hasMore}, verdict, reasons[], interpretation}',
    seeAlso: ['flow health', 'flow runs', 'flow report', 'behavior'],
    useFor: [
      'why a flow did not run for an incident',
      'whether the trigger condition matches a record',
      'which runs of one flow a record has',
    ],
    useInstead: [
      {command: 'flow health', for: 'whether the flow can run at all, with no record in question'},
      {command: 'flow report', for: 'a run that exists and failed'},
      {command: 'flow runs', for: 'the runs of every flow for a record, or of a flow for every record'},
      {command: 'flow status', for: 'the state of one run'},
      {command: 'flow logs', for: 'what a run logged'},
      {command: 'flow error', for: 'the error message of a run'},
      {command: 'behavior', for: 'which flows and rules act on a table'},
    ],
  }
  static summary = 'Explain why a record-triggered flow did or did not run for one record.'

  protected checkInput(): void {
    super.checkInput()
    parseRecordRef(this.flags.record)
  }

  public async run(): Promise<FlowWhyResult> {
    const {flags} = this
    const {record, table} = parseRecordRef(flags.record)
    const result = await new FlowWhy(this.instance).explain({contextLimit: flags.limit, flow: flags.flow, record, recordTable: table})
    this.print(new FlowAuthoringDisplayService().why(result))
    const [run] = result.executions.latest
    if (run) writeHints([`what the newest run did: nex flow report --context-id ${run.sysId}${this.connection()}`])
    return result
  }
}
