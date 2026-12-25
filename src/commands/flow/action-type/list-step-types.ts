import {Flags} from '@oclif/core'
import {ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {FlowAuthoringCommand} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'

export const actionScopeFlag = Flags.string({description: 'Application scope: global or a sys_scope sys_id.', required: true})

export const optionalActionScopeFlag = Flags.string({
  description: 'The action\'s scope (global or a sys_scope sys_id); must match its record. Default: read from the record.',
})

export const actionSysIdFlag = Flags.string({char: 'i', description: 'sys_id of the custom action (sys_hub_action_type_definition).', required: true})

export default class FlowActionTypeListStepTypes extends FlowAuthoringCommand<typeof FlowActionTypeListStepTypes> {
  static description = 'Asks the instance, so it lists what this instance offers in that scope. Text output has the id, the type ' +
    'and the label of each. --json has the full schemas: copy one into the steps of a definition for nex flow ' +
    'action-type create.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --scope global',
    '<%= config.bin %> <%= command.id %> --scope global --json | jq \'.[] | select(.step_type == "SCRIPT")\'',
  ]
  static flags = {
    scope: actionScopeFlag,
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['script step', 'rest step', 'action designer', 'step schema', 'integration step'],
    output: '[{...}]: one schema for each step type, as the instance defines it',
    seeAlso: ['flow action-type create', 'flow action-type show'],
    useFor: [
      'the schema of a script step, to build a custom action',
      'which kinds of steps a custom action can have',
    ],
    useInstead: [
      {command: 'flow action-type show', for: 'the steps of an action that exists'},
      {command: 'query', for: 'the actions that exist: nex query --table sys_hub_action_type_definition'},
      {command: 'workflow definitions', for: 'activity types of legacy workflows'},
    ],
  }
  static summary = 'List the step types that a custom action can be built from in one scope.'

  public async run(): Promise<Array<Record<string, unknown>>> {
    const types = await new ActionDesigner(this.instance).getStepTypes(this.flags.scope)
    this.print(new FlowAuthoringDisplayService().stepTypes(types))
    return types
  }
}
