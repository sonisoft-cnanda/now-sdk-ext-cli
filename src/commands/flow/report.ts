import {Errors, Flags} from '@oclif/core'
import {FlowExecutionReporter, type FlowExecutionReportResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, SYS_ID} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowReport extends FlowAuthoringCommand<typeof FlowReport> {
  static description = `Report one flow run: its state, snapshot, kept step data and failed steps. Read-only.

Reports its state and age, whether it ran the definition's latest snapshot, what step data its reporting
level kept, and which steps failed (joined from the flow log to the action and step).

nex flow runs lists runs; nex flow details and nex flow logs show a run's per-action detail and log.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -c 0123456789abcdef0123456789abcdef --json --auth dev',
  ]
  static flags = {
    'context-id': Flags.string({char: 'c', description: 'sys_id of the run (sys_flow_context).', required: true}),
  }

  public async run(): Promise<FlowExecutionReportResult> {
    const contextId = this.flags['context-id']
    if (!SYS_ID.test(contextId)) throw new Errors.CLIError('--context-id must be a 32-character sys_id.')
    const result = await new FlowExecutionReporter(this.instance).getFlowExecutionReport(contextId)
    if (!result.success) {
      throw new Errors.CLIError(`Could not report run ${contextId}: ${result.errorMessage ?? 'unknown error'}`, {
        code: 'report_failed', exit: 1, suggestions: ['List runs with nex flow runs to check the context id.'],
      })
    }

    this.print(new FlowAuthoringDisplayService().report(result))
    return result
  }
}
