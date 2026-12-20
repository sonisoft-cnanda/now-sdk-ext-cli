import {Flags} from '@oclif/core'
import {FlowDebugger, type FlowDebugSnapshot} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugStep extends FlowDebugCommand<typeof FlowDebugStep> {
  static description = `Sends one step command to a paused debug run, waits for it to settle, and shows where it is.

Step over by default: the paused step runs, for real, and the run stops at the next one. --into enters a subflow call: the subflow runs in a child context, and later commands, still given the root --context, apply to it until it finishes. --out runs the rest of the current subflow; at the top level, that is the rest of the run. A step that fails does not pause: the run ends in ERROR, and the error is shown.

The run must be paused, or the command is refused with not_paused. If it is still executing after --timeout seconds (60 by default, 3600 at most), the output says so and --json has timedOut: check it with nex flow debug inspect. Text output is the step table and the paused step's inputs and outputs, with values over 200 characters cut unless --full; --json is the whole snapshot. Stepping needs write and execute, so --read-only, --deny-write and --deny-execute each refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --into --json',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --out --timeout 300',
  ]
  static flags = {
    context: contextFlag,
    full: Flags.boolean({description: 'Show values in full, and the engine\'s internal outputs. Default: values are cut at 200 characters.'}),
    into: Flags.boolean({description: 'Step into a subflow call. Default: step over.', exclusive: ['out']}),
    out: Flags.boolean({description: 'Step out: run the rest of the current subflow.', exclusive: ['into']}),
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'step over', 'step into', 'step out', 'next step', 'workflow studio debug'],
    output: '{rootContextId, contextId, chain[], flowName, state, rawState, pausedLines[], pausedAt{line, flowElementId, step}, steps[{reportKey, step{number, label, kind}, state, error, startTime, runTimeMs, inputs, outputs}], flowInputs, flowOutputs, error, timedOut}',
    seeAlso: ['flow debug start', 'flow debug resume', 'flow debug break', 'flow debug cancel'],
    useFor: [
      'advancing a paused debug run by one step',
      'entering a subflow call to debug it: --into',
      'leaving a subflow and returning to its caller: --out',
    ],
    useInstead: [
      {command: 'flow debug resume', for: 'running on to the next breakpoint instead of one step'},
      {command: 'flow debug inspect', for: 'looking at the run without moving it'},
      {command: 'flow debug start', for: 'a run that does not exist yet; this needs its --context'},
    ],
  }
  static summary = 'Run the paused step of a debug run and stop at the next: over, into or out.'

  public async run(): Promise<FlowDebugSnapshot> {
    const {flags} = this
    const dbg = new FlowDebugger(this.instance)
    const wait = {timeoutMs: flags.timeout * 1000}
    const snapshot = flags.into ? await dbg.stepInto(flags.context, wait)
      : flags.out ? await dbg.stepOut(flags.context, wait) : await dbg.stepOver(flags.context, wait)
    this.print(new FlowDebugDisplayService().snapshot(snapshot, {full: flags.full}))
    return snapshot
  }
}
