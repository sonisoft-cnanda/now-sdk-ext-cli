import {Flags} from '@oclif/core'
import {FlowSafeEdit, type FlowSafeEditReleaseResult, type FlowSafeEditStatus} from '@sonisoft/now-sdk-ext-core'

import {assertConfirmed, FlowAuthoringCommand, flowFlag, SYS_ID} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export interface FlowLockStatus {
  flowSysId: string
  preview: true
  status: FlowSafeEditStatus
}

export default class FlowUnlock extends FlowAuthoringCommand<typeof FlowUnlock> {
  static description = `Release your own stale Flow Designer edit lease on a flow.

A lease you still hold (from a closed tab, or an interrupted command) makes nex flow update refuse the flow.
Without --confirm, prints the edit-session status (canUserEdit, currentEditor) and writes nothing. With
--confirm equal to the flow's sys_id, releases your own session and prints the status before and after.
Only your own session can be released; if a Flow Designer tab still has the flow open, its next save fails.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --auth dev',
  ]
  static flags = {
    confirm: Flags.string({description: 'The flow\'s sys_id, repeated, to release the lease. Without it the command only reads.'}),
    flow: flowFlag,
  }

  public async run(): Promise<FlowLockStatus | FlowSafeEditReleaseResult> {
    const {flags} = this
    if (SYS_ID.test(flags.flow) && flags.confirm !== undefined) assertConfirmed(flags.confirm, flags.flow, 'flow')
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
