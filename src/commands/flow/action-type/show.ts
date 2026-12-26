import {type ActionDefinition, ActionDesigner} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {FlowAuthoringCommand} from '../../../common/flow-authoring-command.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionSysIdFlag, optionalActionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeShow extends FlowAuthoringCommand<typeof FlowActionTypeShow> {
  static description = 'Text output is a summary: names and types, and the type of each step; it says that step inputs and ' +
    'scripts are left out. --json is the full document, scripts included, which is what nex flow action-type ' +
    'update takes after you edit it. Values are not masked, so treat the document as sensitive.\n\n' +
    'It takes a sys_id, not a name; nex query --table sys_hub_action_type_definition finds it.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef',
    '<%= config.bin %> <%= command.id %> --sys-id 0123456789abcdef0123456789abcdef --json > action.json',
  ]
  static flags = {
    scope: optionalActionScopeFlag,
    'sys-id': actionSysIdFlag,
  }
  static guide: CommandGuide = {
    effect: 'read',
    keywords: ['action definition', 'action designer', 'action script', 'sys_hub_action_type_definition', 'step script'],
    output: 'the action document: {id, name, scope, state, inputs[], outputs[], steps[{cid, step_type, inputs[], outputs[], extended_inputs[], extended_outputs[]}], master_snapshot, latest_snapshot, action_status_metadata, ...}',
    seeAlso: ['flow action-type update', 'flow action-type test', 'flow definition'],
    useFor: [
      'the script inside a custom action (--json)',
      'a document to edit and pass to nex flow action-type update',
    ],
    useInstead: [
      {command: 'flow definition', for: 'a flow or subflow; its --type action also reads an action, but wraps it in a result that update does not take'},
      {command: 'flow action', for: 'running the action'},
      {command: 'flow export', for: 'a flow as a file to edit'},
    ],
  }
  static summary = 'Show the inputs, outputs and steps of a custom action.'

  public async run(): Promise<ActionDefinition> {
    const definition = await new ActionDesigner(this.instance).getDefinition(this.flags['sys-id'], this.flags.scope)
    this.print(new FlowAuthoringDisplayService().actionDefinition(definition))
    return definition
  }
}
