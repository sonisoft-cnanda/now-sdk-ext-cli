import {type ActionDefinition, ActionDesigner, type ActionSaveResult} from '@sonisoft/now-sdk-ext-core'

import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, fullFlag, readJsonObject, slim, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeCreate extends FlowAuthoringCommand<typeof FlowActionTypeCreate> {
  static description = `Create a custom action from a full definition: { name, inputs, outputs, steps }.

Each step carries a client id (cid), a step_type from nex flow action-type list-step-types, and inputs,
outputs, extended_inputs and extended_outputs. In a step, refer to an action input as {{action.<name>}}; an
action output takes a step output as {{step[<cid>].<output>}}. The definition is saved once and read back.

If the save is not proven, the parent row is left in place: the error prints its sys_id and the exact
delete command. Saving an action needs write and execute (it can carry script steps).`
  static examples = [
    '<%= config.bin %> <%= command.id %> --scope global --file action.json --auth dev',
    '<%= config.bin %> <%= command.id %> --scope global -f action.json --update-set 0123456789abcdef0123456789abcdef --json --auth dev',
  ]
  static flags = {
    file: fileFlag('Action definition.'),
    full: fullFlag,
    scope: actionScopeFlag,
    'update-set': updateSetFlag,
  }

  public async run(): Promise<ActionSaveResult> {
    const {flags} = this
    const definition = await readJsonObject(flags.file) as unknown as ActionDefinition
    assertNoPlaceholders(definition)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Creating action "${String(definition.name ?? definition.displayName ?? '')}" in ${flags.scope}`])
    const result = await new ActionDesigner(this.instance).createAction(flags.scope, definition)
    this.print(new FlowAuthoringDisplayService().actionSave(result, 'Created'))
    return slim(result, flags.full)
  }
}
