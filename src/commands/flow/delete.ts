import {Flags} from '@oclif/core'
import {type DeleteFlowResult, type FlowOwnedCounts, FlowRemover} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../common/command-guide.js'
import {assertConfirmed, FlowAuthoringCommand, flowFlag, SYS_ID, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export interface FlowDeletePreview {
  flow: {name: string; sysId: string}
  owned: FlowOwnedCounts
  preview: true
}

export default class FlowDelete extends FlowAuthoringCommand<typeof FlowDelete> {
  static description = 'Without --confirm nothing changes: the command counts the versions, triggers, steps, stages, variables ' +
    'and snapshots the flow owns. To delete, pass --confirm with the sys_id of the flow, also when --flow is ' +
    'a name.\n\n' +
    'It deletes the flow, reads back that it is gone, removes the snapshot rows that the platform leaves ' +
    'behind (unless --keep-snapshots) and counts what remains. An active flow is refused unless ' +
    '--allow-active, and so is a flow that another user has open in Flow Designer; an edit lock of your own ' +
    'is released first.\n\n' +
    'The platform records the delete in your current update set; that is not verified. nex has no undo for ' +
    'it, so export the flow first (nex flow export). Whether other flows call a subflow is not checked.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --flow "P1 incident note"',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --flow 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --allow-active --json',
  ]
  static flags = {
    'allow-active': Flags.boolean({description: 'Delete the flow even when it is active.'}),
    confirm: Flags.string({description: 'The flow\'s sys_id, repeated, to delete it. Without it the command only previews.'}),
    flow: flowFlag,
    'keep-snapshots': Flags.boolean({description: 'Leave the sys_hub_flow_snapshot rows the platform does not delete.'}),
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'mixed',
    keywords: ['remove flow', 'drop flow', 'delete subflow', 'clean up', 'sys_hub_flow'],
    output: 'without --confirm: {flow{name, sysId}, owned{versions, triggerInstances, actionInstances, logicInstances, stages, variables, snapshots}, preview}; with it: {success, flow, owned, remaining, orphaned, snapshots, releasedOwnEditSession, updateSetSysId, warnings[]}',
    seeAlso: ['flow export', 'flow runs', 'update-set current'],
    useFor: [
      'removing a scratch copy or a draft',
      'seeing what a flow owns before deleting it',
    ],
    useInstead: [
      {command: 'flow cancel', for: 'stopping one run; this deletes the flow itself'},
      {command: 'flow action-type delete', for: 'a custom action'},
      {command: 'workflow discard', for: 'dropping a draft of a legacy workflow'},
    ],
  }
  static summary = 'Delete a flow or subflow; without --confirm only shows what would be deleted.'

  protected checkInput(): void {
    super.checkInput()
    const {confirm, flow} = this.flags
    if (SYS_ID.test(flow) && confirm !== undefined) assertConfirmed(confirm, flow, 'flow')
  }

  public async run(): Promise<DeleteFlowResult | FlowDeletePreview> {
    const {flags} = this
    const display = new FlowAuthoringDisplayService()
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
