import {type ActionDefinition, ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {FlowAuthoringCommand} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeShow extends FlowAuthoringCommand<typeof FlowActionTypeShow> {
  static description = `Read a custom action's full definition: its inputs, outputs and steps. Read-only.

Prints a summary; step inputs and scripts are not printed. --json prints the full document, which is what
nex flow action-type update takes after you edit it.`
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --auth dev',
    '<%= config.bin %> <%= command.id %> -i 0123456789abcdef0123456789abcdef --json --auth dev > action.json',
  ]
  static flags = {
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
  }

  public async run(): Promise<ActionDefinition> {
    const definition = await new ActionDesigner(this.instance).getDefinition(this.flags['sys-id'], this.flags.scope)
    this.print(new FlowAuthoringDisplayService().actionDefinition(definition))
    return definition
  }
}
