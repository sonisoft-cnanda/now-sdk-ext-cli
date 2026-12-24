import {type ActionDefinition, ActionDesigner, type ActionSaveResult} from '@sonisoft/now-sdk-ext-core'

import {assertNoPlaceholders, fileFlag, FlowAuthoringCommand, fullFlag, readJsonObject, slim, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeUpdate extends FlowAuthoringCommand<typeof FlowActionTypeUpdate> {
  static description = `Update a custom action with a full definition document.

Read it with nex flow action-type show --json, edit it, and pass the file. A partial document is refused
(not_full_document), and state, snapshots, the status metadata ids and reserved (__) outputs must not change.
The definition is saved once and read back. Saving an action needs write and execute.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --file action.json --auth dev',
    '<%= config.bin %> <%= command.id %> -i 0123456789abcdef0123456789abcdef -f action.json --json --auth dev',
  ]
  static flags = {
    file: fileFlag('Full action definition, as nex flow action-type show --json prints it.'),
    full: fullFlag,
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
    'update-set': updateSetFlag,
  }

  public async run(): Promise<ActionSaveResult> {
    const {flags} = this
    const definition = await readJsonObject(flags.file) as unknown as ActionDefinition
    assertNoPlaceholders(definition)
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Updating action ${flags['sys-id']}`])
    const result = await new ActionDesigner(this.instance).updateAction(flags['sys-id'], definition, {scope: flags.scope})
    this.print(new FlowAuthoringDisplayService().actionSave(result, 'Updated'))
    return slim(result, flags.full)
  }
}
