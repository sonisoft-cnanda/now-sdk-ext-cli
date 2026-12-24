import {Flags} from '@oclif/core'
import {FlowWhy, type FlowWhyResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, flowFlag, parseRecordRef} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowWhyCommand extends FlowAuthoringCommand<typeof FlowWhyCommand> {
  static description = `Explain why a record-triggered flow did or did not run for one record. Read-only.

Checks the flow's state, whether its trigger covers the record's table (parent tables included), whether the
trigger condition matches the record now (tested by the platform's query engine, never run as a script), and
which runs exist for the record. Sections: Flow state, Trigger, Condition now, Reference warnings,
Executions, Verdict (eligible_now, would_not_run or undetermined).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --record incident:INC0010001 --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --record incident:fedcba9876543210fedcba9876543210 --json --auth dev',
  ]
  static flags = {
    flow: flowFlag,
    limit: Flags.integer({default: 10, description: 'Newest runs to list.', max: 100, min: 1}),
    record: Flags.string({description: 'The record as <table>:<sys_id|number>, for example incident:INC0010001.', required: true}),
  }

  public async run(): Promise<FlowWhyResult> {
    const {flags} = this
    const {record, table} = parseRecordRef(flags.record)
    const result = await new FlowWhy(this.instance).explain({contextLimit: flags.limit, flow: flags.flow, record, recordTable: table})
    this.print(new FlowAuthoringDisplayService().why(result))
    return result
  }
}
