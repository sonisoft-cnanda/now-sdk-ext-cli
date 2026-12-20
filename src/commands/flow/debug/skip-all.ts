import {FlowDebugger, type FlowDebugSnapshot} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugSkipAll extends FlowDebugCommand<typeof FlowDebugSkipAll> {
  static description = `Sends Workflow Studio's "Skip all breakpoints" to a paused debug run and waits for it to end.

No step is skipped, only the pauses: every remaining step runs for real. The run must be paused, or the command is refused with not_paused. If it has not ended after --timeout seconds (60 by default, 3600 at most), the output says it is still running and --json has timedOut: check it with nex flow debug inspect, or end it with nex flow debug cancel.

The output is the run as it ended: its state, the step table, and the error if it failed. Needs write and execute, so --read-only, --deny-write and --deny-execute each refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --timeout 600 --json',
  ]
  static flags = {
    context: contextFlag,
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'skip all breakpoints', 'run to end', 'finish debug run', 'workflow studio debug'],
    output: '{rootContextId, contextId, chain[], flowName, state, rawState, pausedLines[], pausedAt{line, flowElementId, step}, steps[{reportKey, step{number, label, kind}, state, error, startTime, runTimeMs, inputs, outputs}], flowInputs, flowOutputs, error, timedOut}',
    seeAlso: ['flow debug resume', 'flow debug cancel', 'flow debug inspect'],
    useFor: [
      'finishing a debug run without stopping at the breakpoints that are left',
      'letting the flow complete after inspecting one step',
    ],
    useInstead: [
      {command: 'flow debug resume', for: 'stopping at the next breakpoint'},
      {command: 'flow debug cancel', for: 'ending the run without executing the remaining steps; skip-all runs them'},
      {command: 'flow debug break', for: 'removing breakpoints and keeping the run paused: --clear'},
    ],
  }
  static summary = 'Run a paused debug run to the end, ignoring its breakpoints. Every step still runs.'

  public async run(): Promise<FlowDebugSnapshot> {
    const {flags} = this
    const snapshot = await new FlowDebugger(this.instance).skipAll(flags.context, {timeoutMs: flags.timeout * 1000})
    this.print(new FlowDebugDisplayService().snapshot(snapshot))
    return snapshot
  }
}
