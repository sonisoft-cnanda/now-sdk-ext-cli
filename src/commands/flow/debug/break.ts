import {Flags} from '@oclif/core'
import {type FlowDebugBreakpoint, FlowDebugger} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand, mergeBreakpoints, parseSteps} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugBreak extends FlowDebugCommand<typeof FlowDebugBreak> {
  static description = `Reads the breakpoints of a debug run, or changes them and reads them back.

With no option it lists them and changes nothing. --steps replaces the whole set, --add and --remove change it and keep the rest, and --clear removes all; give one of the four at most. Steps are the numbers Workflow Studio shows, separated by commas. nex looks each one up in the debugger's own list of places it can stop, and refuses one it cannot stop at, listing the valid steps.

The run must still be open; it need not be paused. While the run is paused inside a subflow it stepped into, breakpoints apply to that subflow. Changing breakpoints needs write but not execute, so it works under --deny-execute; under --read-only and --deny-write only the listing works.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --steps 2,3',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --add 4',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --clear',
  ]
  static flags = {
    add: Flags.string({description: 'Add breakpoints at these steps, keeping the others: 4 or 4,5.', exclusive: ['steps', 'remove', 'clear']}),
    clear: Flags.boolean({description: 'Remove every breakpoint.', exclusive: ['steps', 'add', 'remove']}),
    context: contextFlag,
    remove: Flags.string({description: 'Remove the breakpoints at these steps, keeping the others: 2 or 2,3.', exclusive: ['steps', 'add', 'clear']}),
    steps: Flags.string({char: 's', description: 'Replace the breakpoints with these steps: 2,3.', exclusive: ['add', 'remove', 'clear']}),
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['debug flow', 'breakpoint', 'stop at step', 'workflow studio debug'],
    output: '[{line, flowElementId, step{number, label, kind}, verified, message}]',
    seeAlso: ['flow debug resume', 'flow debug start', 'flow debug inspect'],
    useFor: [
      'choosing the steps a debug run stops at',
      'adding a breakpoint further on before resuming',
      'seeing which breakpoints a run holds',
    ],
    useInstead: [
      {command: 'flow debug start', for: 'setting breakpoints as the run starts: --break'},
      {command: 'flow debug resume', for: 'running to the next breakpoint once they are set'},
      {command: 'flow debug inspect', for: 'where the run is and what its steps returned'},
    ],
  }
  static summary = 'List, set, add, remove or clear the breakpoints of a debug run, by step number.'

  protected checkInput(): void {
    for (const steps of [this.flags.steps, this.flags.add, this.flags.remove]) if (steps !== undefined) parseSteps(steps)
  }

  public async run(): Promise<FlowDebugBreakpoint[]> {
    const {flags} = this
    const dbg = new FlowDebugger(this.instance)
    const ctx = flags.context
    let breakpoints: FlowDebugBreakpoint[]
    if (flags.steps !== undefined) {
      breakpoints = await dbg.setBreakpoints(ctx, parseSteps(flags.steps))
    } else if (flags.clear) {
      await dbg.clearBreakpoints(ctx)
      breakpoints = []
    } else if (flags.add !== undefined || flags.remove !== undefined) {
      const refs = mergeBreakpoints(await dbg.getBreakpoints(ctx), flags.add === undefined ? [] : parseSteps(flags.add),
        flags.remove === undefined ? [] : parseSteps(flags.remove))
      if (refs.length === 0) {
        await dbg.clearBreakpoints(ctx)
        breakpoints = []
      } else {
        breakpoints = await dbg.setBreakpoints(ctx, refs)
      }
    } else {
      breakpoints = await dbg.getBreakpoints(ctx)
    }

    this.print(new FlowDebugDisplayService().breakpoints(breakpoints))
    return breakpoints
  }
}
