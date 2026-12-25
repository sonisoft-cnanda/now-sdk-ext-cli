import {Flags} from '@oclif/core'
import {FlowDebugger, type FlowDebugRunToResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {usageError} from '../../../common/exit-codes.js'
import {FlowDebugCommand, interruptGuard, parseSteps, readInputs, startFlags, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FLOW_DEBUG_WARNING, FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugRun extends FlowDebugCommand<typeof FlowDebugRun> {
  static description = `For agents and scripts: start, run to the first of the --break steps, print the run there (with --json, the
whole snapshot), then cancel it, so nothing is left open. --after resume lets it run on to the end, ignoring
the other breakpoints, and reports where it got to within --timeout (a run still going then is left
running, and the output says so); --after stay leaves it paused for nex flow debug commands. Ctrl+C
cancels the run once the current call returns.

The run is real: records it creates or changes are kept. Debug a copy (nex flow copy) in a scratch app.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow x_myapp.create_task_copy --inputs \'{"table":"incident"}\' --break 3 --json',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef -i @inputs.json -b 2 --after resume',
  ]
  static flags = {
    ...startFlags(true),
    after: Flags.option({default: 'cancel', description: 'After the breakpoint: cancel the run, let it finish (resume), or leave it paused (stay).',
      options: ['cancel', 'resume', 'stay'] as const})(),
    full: Flags.boolean({description: 'Show values in full, and the engine\'s internal outputs.'}),
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'breakpoint', 'step data', 'inspect inputs and outputs', 'workflow studio debug'],
    output: '{session{contextId, flow{sysId, name, type, scope}, locations[], breakpoints[]}, snapshot{state, pausedAt, steps[], flowInputs, flowOutputs, error, ...}, final, cancel}',
    seeAlso: ['flow debug', 'flow debug start', 'flow debug inspect', 'flow copy'],
    useFor: [
      'seeing the real inputs and outputs of each step up to a chosen step',
      'debugging a flow or subflow from a script, in one call',
      'finding the step where a draft flow goes wrong',
    ],
    useInstead: [
      {command: 'flow debug', for: 'stepping through a run interactively at a prompt'},
      {command: 'flow debug start', for: 'a paused run to drive one command at a time (step, resume, inspect)'},
      {command: 'flow test', for: 'running a draft flow to the end with no breakpoint'},
      {command: 'flow details', for: 'the step data of a run that has already happened'},
      {command: 'flow test-record', for: 'running a flow against a record to the end, and whether it passed'},
      {command: 'flow run', for: 'running a published flow by its scoped name'},
    ],
  }
  static summary = "Run a flow or subflow to a breakpoint, report every step's data there, and end the run."
/** Read once, by checkInput(): an @file that is a pipe has nothing left for a second read. */
  private inputs?: Record<string, unknown>

  protected checkInput(): void {
    const {flags} = this
    if (flags.break === undefined) throw usageError('--break is required: the steps to stop at, for example --break 3.')
    parseSteps(flags.break)
    this.inputs = readInputs(flags.inputs, flags.input)
  }

  public async run(): Promise<FlowDebugRunToResult> {
    const {flags} = this
    const inputs = this.inputs ?? {}
    const dbg = new FlowDebugger(this.instance)
    const guard = interruptGuard(line => this.log(line))
    let result: FlowDebugRunToResult
    try {
      result = await dbg.runTo({
        after: flags.after, breakpoints: parseSteps(flags.break!), flow: flags.flow as string, inputs, timeoutMs: flags.timeout * 1000,
      })
      // --after cancel has already ended it; an interrupted resume or stay ends it too.
      if (guard.interrupted && !result.cancel) {
        result.cancel = await dbg.cancel(result.session.contextId)
      }
    } finally {
      guard.release()
    }

    const display = new FlowDebugDisplayService()
    const lines = [`Debug run ${result.session.contextId}: ${result.session.flow.name}`, FLOW_DEBUG_WARNING,
      ...display.snapshot(result.snapshot, {full: flags.full}).filter(line => flags.after === 'stay' || !/^(Next|End it|Check it): /.test(line)),
      ...display.steps(result.snapshot, {full: flags.full})]
    if (result.final) {
      lines.push('After resuming:', ...display.snapshot(result.final, {full: flags.full}))
      if (!['CANCELLED', 'COMPLETE', 'ERROR'].includes(result.final.state) && !result.cancel) {
        lines.push(`The run had not ended when the wait did (${result.final.state}): it is still going. ` +
          `Check it with nex flow debug inspect --context ${result.session.contextId}, or end it with nex flow debug cancel.`)
      }
    }

    if (result.cancel) lines.push(...display.cancel(result.cancel))
    this.print(lines)
    return result
  }
}
