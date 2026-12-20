import {type FlowDebugCancelResult, FlowDebugger} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {contextFlag, FlowDebugCommand} from '../../../common/flow-debug-command.js'
import {FlowDebugDisplayService} from '../../../services/flow-debug-display.service.js'

export default class FlowDebugCancel extends FlowDebugCommand<typeof FlowDebugCancel> {
  static description = `Cancels a debug run by its root context id, with the subflow contexts below it, and reports the state read back.

The steps that have not run are not executed; what the run already created or changed stays. It is safe to repeat: a run that had already ended is reported as such and nothing is sent. It refuses a flow context the debugger did not start (not_a_debug_session), so it cannot end an ordinary flow run: that is nex flow cancel.

It needs write, not execute, so it still works under --deny-execute; --read-only and --deny-write refuse it. Always end a debug run you started: a paused one holds a flow context open.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --context 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    context: contextFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['debug flow', 'stop debug run', 'end debug session', 'clean up', 'workflow studio debug'],
    output: '{contextId, before, after, cancelled, alreadyEnded}',
    seeAlso: ['flow debug list', 'flow debug skip-all', 'flow cancel'],
    useFor: [
      'ending a debug run when you are done with it',
      'cleaning up a debug run left paused by a crashed terminal or script',
    ],
    useInstead: [
      {command: 'flow cancel', for: 'an ordinary flow run; this refuses a context the debugger did not start'},
      {command: 'flow debug skip-all', for: 'letting the run finish its remaining steps instead of dropping them'},
      {command: 'flow debug list', for: 'finding the context ids of open debug runs'},
    ],
  }
  static summary = 'End a debug run and any subflow it stepped into, then read its state back.'

  public async run(): Promise<FlowDebugCancelResult> {
    const result = await new FlowDebugger(this.instance).cancel(this.flags.context)
    this.print(new FlowDebugDisplayService().cancel(result))
    return result
  }
}
