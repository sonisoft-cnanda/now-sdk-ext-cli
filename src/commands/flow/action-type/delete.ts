import {Flags} from '@oclif/core'
import {type ActionDeleteResult, ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {assertConfirmed, FlowAuthoringCommand, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeDelete extends FlowAuthoringCommand<typeof FlowActionTypeDelete> {
  static description = `Delete a custom action and prove it is gone.

--confirm must repeat the action's sys_id. The parent row is deleted and read back as absent; step instances
still pointing at the action are reported. The platform records the delete in your current update set.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --confirm 0123456789abcdef0123456789abcdef --auth dev',
  ]
  static flags = {
    confirm: Flags.string({description: 'The action\'s sys_id, repeated.', required: true}),
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    'update-set': updateSetFlag,
  }

  public async run(): Promise<ActionDeleteResult> {
    const {flags} = this
    assertConfirmed(flags.confirm, flags['sys-id'], 'action')
    await this.expectUpdateSet(flags['update-set'])
    const result = await new ActionDesigner(this.instance).deleteAction(flags['sys-id'], {scope: flags.scope})
    this.print(new FlowAuthoringDisplayService().actionDelete(result))
    return result
  }
}
