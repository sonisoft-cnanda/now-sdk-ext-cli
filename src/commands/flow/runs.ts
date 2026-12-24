import {Errors, Flags} from '@oclif/core'
import {FlowExecutionReporter, type ListFlowExecutionsResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, optionalFlowFlag, SYS_ID} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowRuns extends FlowAuthoringCommand<typeof FlowRuns> {
  static description = `List flow runs (sys_flow_context), newest first. Read-only.

Filter by flow, by the record a run was triggered for, and to unfinished runs. Report one with nex flow report.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --auth dev',
    '<%= config.bin %> <%= command.id %> --record 0123456789abcdef0123456789abcdef --active --json --auth dev',
  ]
  static flags = {
    active: Flags.boolean({description: 'Only unfinished runs (queued, in progress, waiting, paused).'}),
    flow: optionalFlowFlag,
    limit: Flags.integer({default: 50, description: 'Runs to list.', max: 1000, min: 1}),
    record: Flags.string({description: 'Only runs for this source record sys_id.'}),
  }

  public async run(): Promise<ListFlowExecutionsResult> {
    const {flags} = this
    if (flags.record !== undefined && !SYS_ID.test(flags.record)) throw new Errors.CLIError('--record must be a 32-character sys_id.')
    const flowSysId = flags.flow === undefined ? undefined : await this.resolveFlowSysId(flags.flow)
    const result = await new FlowExecutionReporter(this.instance).listFlowExecutions({
      activeOnly: flags.active, flowSysId, limit: flags.limit, sourceRecord: flags.record,
    })
    if (!result.success) {
      throw new Errors.CLIError(`Could not list flow runs: ${result.errorMessage ?? 'unknown error'}`, {code: 'list_failed', exit: 1})
    }

    this.print(new FlowAuthoringDisplayService().executions(result.executions, result.hasMore))
    return result
  }
}
