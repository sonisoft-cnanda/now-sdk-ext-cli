import {type ActionDefinition, ActionDesigner, type ActionSaveResult} from '@sonisoft/now-sdk-ext-core'

import {type CommandGuide} from '../../../common/command-guide.js'
import {fileFlag, FlowAuthoringCommand, fullFlag, slim, updateSetFlag} from '../../../common/flow-authoring-command.js'
import {actionDraftHints, writeHints} from '../../../common/hints.js'
import {FlowAuthoringDisplayService} from '../../../services/flow-authoring-display.service.js'
import {actionScopeFlag} from './list-step-types.js'

export default class FlowActionTypeCreate extends FlowAuthoringCommand<typeof FlowActionTypeCreate> {
  static description = 'The definition is one JSON object: name, inputs, outputs and steps. Each step has a client id of your ' +
    'choice (cid), a step_type from nex flow action-type list-step-types, and inputs, outputs, ' +
    'extended_inputs and extended_outputs. In a step, {{action.<name>}} refers to an input of the action; an ' +
    'output of the action takes a step output as {{step[<cid>].<output>}}.\n\n' +
    'To start from an action that exists, take nex flow action-type show --json and remove step_id and action ' +
    'from every step (and scope, when --scope is another one). The save is read back and compared with what ' +
    'was sent.\n\n' +
    'The save is captured in your current update set, which must be In progress and not a Default set. nex ' +
    'never switches it: select one with nex update-set use, and pass --update-set to have the write refused ' +
    'unless that is the one. A capture that could not be confirmed is a warning and does not change the exit ' +
    'code.\n\n' +
    'If the save cannot be proven, the action row is left in place, and the error has its sys_id and the ' +
    'command that deletes it. Needs write and execute permission, since an action can hold script. Activate ' +
    'it with nex flow publish --action.'
  static examples = [
    '<%= config.bin %> <%= command.id %> --scope global --file action.json',
    '<%= config.bin %> <%= command.id %> --scope global --file action.json --update-set 0123456789abcdef0123456789abcdef --json',
  ]
  static flags = {
    file: fileFlag('Action definition.'),
    full: fullFlag,
    scope: actionScopeFlag,
    'update-set': updateSetFlag,
  }
  static guide: CommandGuide = {
    effect: 'write',
    keywords: ['new action', 'action designer', 'reusable step', 'script step', 'custom action', 'sys_hub_action_type_definition'],
    output: '{sysId, scope, status, httpWriteConfirmed, captureContext, capture{status, ...}, warnings[]}; with --full also definition',
    seeAlso: ['flow action-type list-step-types', 'flow action-type test', 'flow publish'],
    useFor: [
      'defining a reusable action for flows, for example around a script',
    ],
    useInstead: [
      {command: 'flow action', for: 'running an action that exists; this defines one'},
      {command: 'flow action-type update', for: 'changing an action that exists'},
      {command: 'flow create', for: 'a flow, which puts actions together behind a trigger'},
      {command: 'metadata insert', for: 'a script include or another application file'},
    ],
  }
  static summary = 'Create a custom action from a JSON definition. It is saved, not activated.'

  public async run(): Promise<ActionSaveResult> {
    const {flags} = this
    const definition = await this.readDocument() as unknown as ActionDefinition
    await this.expectUpdateSet(flags['update-set'])
    this.print([`Creating action "${String(definition.name ?? definition.displayName ?? '')}" in ${flags.scope}`])
    const result = await new ActionDesigner(this.instance).createAction(flags.scope, definition)
    this.print(new FlowAuthoringDisplayService().actionSave(result, 'Created'))
    writeHints(actionDraftHints(result.sysId, this.connection()))
    return slim(result, flags.full)
  }
}
