import {Flags} from '@oclif/core'
import {FlowDebugger, type FlowDebugSnapshot} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugResume extends FlowDebugCommand<typeof FlowDebugResume> {
  static description = `Sends resume to a paused debug run, waits for it to pause again or end, and shows where it is.

The steps in between run for real. With no breakpoint ahead the run goes to its end. The run must be paused, or the command is refused with not_paused. If it is still executing after --timeout seconds (60 by default, 3600 at most), the output says so and --json has timedOut: check it later with nex flow debug inspect. A run that is waiting on something other than the debugger, such as a timer, is reported as WAITING.

Text output is the step table and the paused step's inputs and outputs, with values over 200 characters cut unless --full; --json is the whole snapshot. Resuming needs write and execute, so --read-only, --deny-write and --deny-execute each refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --timeout 300 --json',
  ]
  static flags = {
    context: contextFlag,
    full: Flags.boolean({description: 'Show values in full, and the engine\'s internal outputs. Default: values are cut at 200 characters.'}),
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'continue', 'run to breakpoint', 'workflow studio debug'],
    output: '{rootContextId, contextId, chain[], flowName, state, rawState, pausedLines[], pausedAt{line, flowElementId, step}, steps[{reportKey, step{number, label, kind}, state, error, startTime, runTimeMs, inputs, outputs}], flowInputs, flowOutputs, error, timedOut}',
    seeAlso: ['flow debug break', 'flow debug step', 'flow debug skip-all', 'flow debug inspect'],
    useFor: [
      'running a paused debug run on to its next breakpoint',
      'letting a debug run finish when no breakpoint is left',
    ],
    useInstead: [
      {command: 'flow debug skip-all', for: 'running to the end past every breakpoint'},
      {command: 'flow debug step', for: 'advancing one step at a time'},
      {command: 'flow debug cancel', for: 'ending the run without executing the remaining steps'},
      {command: 'flow message', for: 'resuming an ordinary flow run that waits for a message; this is for debug runs'},
    ],
  }
  static summary = 'Resume a paused debug run to its next breakpoint, or to the end.'

  public async run(): Promise<FlowDebugSnapshot> {
    const {flags} = this
    const snapshot = await new FlowDebugger(this.instance).resume(flags.context, {timeoutMs: flags.timeout * 1000})
    this.print(new FlowDebugDisplayService().snapshot(snapshot, {full: flags.full}))
    return snapshot
  }
}
