import {Errors, Flags} from '@oclif/core'
import {FlowExecutionReporter, type FlowExecutionReportResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {FlowAuthoringCommand} from '../../common/flow-authoring-command.js'
import {writeHints} from '../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowReport extends FlowAuthoringCommand<typeof FlowReport> {
  static description = 'Returns the state and age of the run, the record it ran for, its error, whether it used the latest ' +
    'snapshot of the flow, which step data its reporting level kept, and the failed steps, each with the ' +
    'action, the step and the logged message. At most 20 error entries are read.\n\n' +
    'The failed steps come from the flow log. When the log cannot be read or holds no error entry, the report ' +
    'says so; that does not prove that no step failed. Steps that succeeded, and input and output values, are ' +
    'not shown.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --context-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context-id 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    'context-id': Flags.string({char: 'c', description: 'sys_id of the run (sys_flow_context).', required: true}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['failed step', 'why did the flow fail', 'sys_flow_context', 'diagnose run', 'execution report'],
    output: '{success, execution{sysId, name, kind, state, errorMessage, startedUtc, ageSeconds, runTimeMs, sourceTable, sourceRecord, isTestRun}, version{snapshot, latestSnapshot, isLatest, ...}, stepData{reporting, recorded, valuesRecorded}, failedSteps[{action, step, message, ...}], log{count, hasMore, readable, otherErrors[], note}}',
    seeAlso: ['flow runs', 'flow details', 'flow logs', 'flow settings'],
    useFor: [
      'which step of a run failed, and with what message',
      'whether a run used the latest published version',
      'why a run has no step data',
    ],
    useInstead: [
      {command: 'flow runs', for: 'finding the context id of a run'},
      {command: 'flow details', for: 'every step with its inputs and outputs, not only the failed ones'},
      {command: 'flow status', for: 'only the state; it needs execute permission, this does not'},
      {command: 'flow error', for: 'only the error message of the run, without the step'},
      {command: 'flow logs', for: 'every log entry of the run, not only errors'},
      {command: 'flow why', for: 'a flow that did not run at all for a record'},
    ],
  }
  static summary = 'Report one flow run: its state, which steps failed and why, and what data it kept.'

  public async run(): Promise<FlowExecutionReportResult> {
    const contextId = this.flags['context-id']
    const result = await new FlowExecutionReporter(this.instance).getFlowExecutionReport(contextId)
    if (!result.success) {
      throw new Errors.CLIError(`Could not report run ${contextId}: ${result.errorMessage ?? 'unknown error'}`, {
        code: 'report_failed', exit: 1, suggestions: ['List runs with nex flow runs to check the context id.'],
      })
    }

    this.print(new FlowAuthoringDisplayService().report(result))
    writeHints([`every step with its data: nex flow details --context-id ${contextId}${this.connection()} · the whole log: nex flow logs --context-id ${contextId}${this.connection()}`])
    return result
  }
}
