import {Flags} from '@oclif/core'
import {FlowSafeEdit, type FlowSafeEditReleaseResult, type FlowSafeEditStatus} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {assertConfirmed, FlowAuthoringCommand, flowFlag, SYS_ID} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export interface FlowLockStatus {
  flowSysId: string
  preview: true
  status: FlowSafeEditStatus
}

export default class FlowUnlock extends FlowAuthoringCommand<typeof FlowUnlock> {
  static description = 'A lock you still hold, from a closed tab or an interrupted command, makes nex flow update refuse the ' +
    'flow. Without --confirm nothing changes: the command shows who holds the lock. With --confirm and the ' +
    'sys_id of the flow it releases yours and shows the status before and after.\n\n' +
    'Only your own lock can be released, not that of another user. If you still have the flow open in a Flow ' +
    'Designer tab, the next save there fails. The flow itself is not changed.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note"',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef',
  ]
  static flags = {
    confirm: Flags.string({description: 'The flow\'s sys_id, repeated, to release the lease. Without it the command only reads.'}),
    flow: flowFlag,
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['edit lock', 'lease', 'safe edit', 'flow is locked', 'being edited', 'lock_refused'],
    output: 'without --confirm: {flowSysId, preview, status{canUserEdit, currentEditor}}; with it: {released, before, after}',
    seeAlso: ['flow update', 'flow health'],
    useFor: [
      'nex flow update refused with lock_refused or session_exists',
      'who has a flow open in Flow Designer',
    ],
    useInstead: [
      {command: 'flow health', for: 'whether the flow is published and can run'},
      {command: 'flow settings', for: 'the reporting and logging levels of a flow'},
      {command: 'flow cancel', for: 'a run that is stuck; this is about editing'},
      {command: 'workflow checkout', for: 'the checkout of a legacy workflow'},
    ],
  }
  static summary = 'Release your own stale Flow Designer edit lock on a flow.'

  protected checkInput(): void {
    super.checkInput()
    const {confirm, flow} = this.flags
    if (SYS_ID.test(flow) && confirm !== undefined) assertConfirmed(confirm, flow, 'flow')
  }

  public async run(): Promise<FlowLockStatus | FlowSafeEditReleaseResult> {
    const {flags} = this
    const sysId = await this.resolveFlowSysId(flags.flow)
    const safeEdit = new FlowSafeEdit(this.instance)
    const display = new FlowAuthoringDisplayService()
    if (flags.confirm === undefined) {
      const status = await safeEdit.readStatus(sysId)
      this.print(display.unlockPreview(sysId, status))
      return {flowSysId: sysId, preview: true, status}
    }

    assertConfirmed(flags.confirm, sysId, 'flow')
    const result = await safeEdit.releaseOwn(sysId)
    this.print(display.unlock(result))
    return result
  }
}
