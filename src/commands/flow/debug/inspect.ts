import {Flags} from '@oclif/core'
import {FlowDebugger, type FlowDebugSnapshot} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugInspect extends FlowDebugCommand<typeof FlowDebugInspect> {
  static description = `Reads a debug run as it is now: its state, where it is paused, and the data of every step that has run.

Nothing is sent to the debugger, so the run does not move and --read-only allows this. While the run is paused inside a subflow it stepped into, the snapshot is of that child context. A run that has ended can still be read.

Text output cuts values longer than 200 characters and hides the engine's internal outputs (names that start with __, such as __action_status__) unless --full; --step shows one step only. --json returns the whole snapshot whatever those flags say. Values are the run's real data and can hold record contents. The context id is the root one nex flow debug start printed; nex flow debug list finds open runs.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --step 1 --full',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    context: contextFlag,
    full: Flags.boolean({description: 'Show values in full, and the engine\'s internal outputs. Default: values are cut at 200 characters.'}),
    step: Flags.integer({description: 'Only this step\'s inputs and outputs, by the step number Workflow Studio shows. Default: every step.', min: 1}),
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['debug flow', 'step data', 'step inputs', 'step outputs', 'where is the run', 'workflow studio debug'],
    output: '{rootContextId, contextId, chain[], flowName, state, rawState, pausedLines[], pausedAt{line, flowElementId, step}, steps[{reportKey, step{number, label, kind}, state, error, startTime, runTimeMs, inputs, outputs}], flowInputs, flowOutputs, error, timedOut}',
    seeAlso: ['flow debug step', 'flow debug list', 'flow debug break', 'flow details'],
    useFor: [
      'the inputs and outputs of each step of a debug run so far',
      'where a debug run is paused, or whether it has ended',
      'checking a run after a step or resume timed out',
    ],
    useInstead: [
      {command: 'flow debug step', for: 'moving the run on; this only reads it'},
      {command: 'flow details', for: 'the step data of an ordinary flow run'},
      {command: 'flow debug list', for: 'finding the context id of an open debug run'},
      {command: 'flow debug break', for: 'the breakpoints the run holds'},
    ],
  }
  static summary = 'Show where a debug run is and each step\'s inputs and outputs, without moving it.'

  public async run(): Promise<FlowDebugSnapshot> {
    const {flags} = this
    const snapshot = await new FlowDebugger(this.instance).inspect(flags.context)
    const display = new FlowDebugDisplayService()
    this.print([...display.snapshot(snapshot, {full: flags.full}), ...display.steps(snapshot, {full: flags.full, step: flags.step})])
    return snapshot
  }
}
