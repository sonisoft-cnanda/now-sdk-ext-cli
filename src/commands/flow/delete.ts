import {Flags} from '@oclif/core'
import {type DeleteFlowResult, type FlowOwnedCounts, FlowRemover} from '@sonisoft/now-sdk-ext-core'

import {assertConfirmed, FlowAuthoringCommand, flowFlag, SYS_ID, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export interface FlowDeletePreview {
  flow: {name: string; sysId: string}
  owned: FlowOwnedCounts
  preview: true
}

export default class FlowDelete extends FlowAuthoringCommand<typeof FlowDelete> {
  static description = `Delete a flow or subflow, with the rows it owned counted before and after.

Without --confirm, prints what would be deleted and writes nothing. With --confirm equal to the flow's sys_id,
it deletes the flow, reads it back as gone, removes the snapshot rows the platform leaves behind (unless
--keep-snapshots) and counts what remains. An active flow is refused unless --allow-active. A flow another
user has open in Flow Designer is refused; your own edit session is released first. The platform records the
delete in your current update set as a DELETE row.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note" --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -f 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --allow-active --json --auth dev',
  ]
  static flags = {
    'allow-active': Flags.boolean({description: 'Delete the flow even when it is active.'}),
    confirm: Flags.string({description: 'The flow\'s sys_id, repeated, to delete it. Without it the command only previews.'}),
    flow: flowFlag,
    'keep-snapshots': Flags.boolean({description: 'Leave the sys_hub_flow_snapshot rows the platform does not delete.'}),
    'update-set': updateSetFlag,
  }

  public async run(): Promise<DeleteFlowResult | FlowDeletePreview> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
    // A sys_id with a wrong --confirm is refused before anything is sent.
    if (SYS_ID.test(flags.flow) && flags.confirm !== undefined) assertConfirmed(flags.confirm, flags.flow, 'flow')
    const target = await this.resolveFlowTarget(flags.flow)
    const remover = new FlowRemover(this.instance)
    if (flags.confirm === undefined) {
      const preview: FlowDeletePreview = {flow: {name: target.name, sysId: target.sysId}, owned: await remover.countOwned(target.sysId), preview: true}
      this.print(display.deletePreview(preview.flow, preview.owned))
      return preview
    }

    assertConfirmed(flags.confirm, target.sysId, 'flow')
    await this.expectUpdateSet(flags['update-set'])
    const result = await remover.delete({allowActive: flags['allow-active'], flowSysId: target.sysId, removeSnapshots: !flags['keep-snapshots']})
    this.print(display.delete(result))
    return result
  }
}
