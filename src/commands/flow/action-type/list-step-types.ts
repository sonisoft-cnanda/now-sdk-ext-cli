import {Flags} from '@oclif/core'
import {ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'

export const actionScopeFlag = Flags.string({description: 'Application scope: global or a sys_scope sys_id.', required: true})

export const optionalActionScopeFlag = Flags.string({
  description: 'The action\'s scope (global or a sys_scope sys_id); must match its record. Default: read from the record.',
})

export const actionSysIdFlag = Flags.string({char: 'i', description: 'sys_id of the custom action (sys_hub_action_type_definition).', required: true})

export default class FlowActionTypeListStepTypes extends FlowAuthoringCommand<typeof FlowActionTypeListStepTypes> {
  static description = `List the step types a custom action can be built from in a scope, as the instance defines them. Read-only.

With --json, prints the full schemas: copy one into a definition's steps for nex flow action-type create.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --scope global --auth dev',
    '<%= config.bin %> <%= command.id %> --scope global --json --auth dev | jq \'.[] | select(.step_type == "SCRIPT")\'',
  ]
  static flags = {
    scope: actionScopeFlag,
  }

  public async run(): Promise<Array<Record<string, unknown>>> {
    const types = await new ActionDesigner(this.instance).getStepTypes(this.flags.scope)
    this.print(new FlowAuthoringDisplayService().stepTypes(types))
    return types
  }
}
