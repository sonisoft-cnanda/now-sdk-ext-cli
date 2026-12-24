import {Flags} from '@oclif/core'
import {FlowCopier, type FlowCopyVerifiedResult} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand, updateSetFlag} from '../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../services/flow-authoring-display.service.js'

export default class FlowCopyVerified extends FlowAuthoringCommand<typeof FlowCopyVerified> {
  static description = `Copy a flow and prove the copy is complete and captured in your update set.

The copy is saved, versioned, its edit lease released, captured in your current update set, the source left
unchanged, and the copy's trigger types and action types proven equal to the source's.

Unlike nex flow copy (one unverified call), a copy that is not captured fails here, and the error names the
stage and the copy's sys_id; nothing is retried or deleted. The source must be a flow, not a subflow, and the
name must be unused in the target scope. Without --target-scope the copy lands in the source's scope.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --source "P1 incident note" --name "P1 incident note (copy)" --auth dev',
    '<%= config.bin %> <%= command.id %> -s 0123456789abcdef0123456789abcdef -n "My copy" -t global --update-set fedcba9876543210fedcba9876543210 --json --auth dev',
  ]
  static flags = {
    name: Flags.string({char: 'n', description: 'Name of the copy (unused in the target scope, at most 100 characters).', required: true}),
    source: Flags.string({char: 's', description: 'Source flow: its sys_id, or its exact name.', required: true}),
    'target-scope': Flags.string({char: 't', description: 'Scope of the copy: global or a sys_scope sys_id. Default: the source\'s scope.'}),
    'update-set': updateSetFlag,
  }

  public async run(): Promise<FlowCopyVerifiedResult> {
    const {flags} = this
    const sourceFlowId = await this.resolveFlowSysId(flags.source)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Copying ${sourceFlowId} to "${flags.name}"`])
    const result = await new FlowCopier(this.instance).copyVerified({name: flags.name, sourceFlowId, targetScope: flags['target-scope']})
    this.print(new FlowAuthoringDisplayService().copy(result, flags.name))
    return result
  }
}
