import {Errors} from '@oclif/core'
import {FlowDebugger, type FlowDebugSession} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {FlowDebugCommand, interruptGuard, parseSteps, readInputs, startFlags, timeoutFlag} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugStart extends FlowDebugCommand<typeof FlowDebugStart> {
  static description = `Starts a Workflow Studio debug run (Test > Debug), waits for it to pause, and returns its root context id.

The flow's current draft runs, for real: records it creates or changes are kept. Debug a copy (nex flow copy) in a scratch app. The run normally pauses before its first step; one that fails or finishes first is returned as it ended. The output holds the root context id that every other nex flow debug command takes as --context, the steps the run can stop at, the breakpoints set from --break, and where the run is.

Continue it with nex flow debug step, resume or skip-all, and always end it: run it to the end, or nex flow debug cancel. A paused run holds a flow context open. nex flow debug run does all of that in one call.

Subflow inputs are checked against the subflow's declared inputs before anything runs: an unknown input and a missing mandatory one are refused. A JSON array for an array input is sent the way Workflow Studio sends it. For a flow, --inputs are its trigger outputs, as for nex flow test. An action cannot be debugged. --timeout is how long to wait for the first pause: 60 seconds by default, 3600 at most. Starting needs write and execute, so --read-only, --deny-write and --deny-execute each refuse it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow x_myapp.create_task_copy --inputs \'{"table":"incident","field_values":"short_description=Debug"}\' --break 3',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --inputs @inputs.json --json',
  ]
  static flags = {
    ...startFlags(true),
    timeout: timeoutFlag,
  }
  static guide: CommandGuide = {
    effect: 'execute',
    keywords: ['debug flow', 'breakpoint', 'paused run', 'workflow studio debug', 'flow designer debugger'],
    output: '{contextId, flow{sysId, name, type, scope}, locations[{line, flowElementId, step{number, label, kind}}], breakpoints[], snapshot{state, pausedAt, steps[], flowInputs, flowOutputs, error, ...}}',
    seeAlso: ['flow debug step', 'flow debug resume', 'flow debug inspect', 'flow debug cancel', 'flow debug list'],
    useFor: [
      'opening a paused debug run to drive with step, resume and inspect',
      'debugging a draft flow or subflow one command at a time from a script',
    ],
    useInstead: [
      {command: 'flow debug run', for: 'one call that runs to a breakpoint, reports the step data and ends the run, leaving nothing open'},
      {command: 'flow debug', for: 'the same at an interactive prompt, in a terminal'},
      {command: 'flow test', for: 'running a draft flow to the end with no breakpoint'},
      {command: 'flow run', for: 'running a published flow normally'},
    ],
  }
  static summary = 'Start a debug run of a flow or subflow and leave it paused before its first step.'
/** Read once, by checkInput(): an @file that is a pipe has nothing left for a second read. */
  private inputs?: Record<string, unknown>

  protected checkInput(): void {
    const {flags} = this
    if (flags.break !== undefined) parseSteps(flags.break)
    this.inputs = readInputs(flags.inputs, flags.input)
  }

  public async run(): Promise<FlowDebugSession> {
    const {flags} = this
    const inputs = this.inputs ?? {}
    const dbg = new FlowDebugger(this.instance)
    const guard = interruptGuard(line => this.log(line))
    try {
      const session = await dbg.start({
        breakpoints: flags.break === undefined ? undefined : parseSteps(flags.break), flow: flags.flow as string, inputs, timeoutMs: flags.timeout * 1000,
      })
      if (guard.interrupted) {
        await dbg.cancel(session.contextId)
        throw new Errors.CLIError(`Interrupted: run ${session.contextId} was cancelled.`)
      }

      this.print(new FlowDebugDisplayService().session(session))
      return session
    } finally {
      guard.release()
    }
  }
}
